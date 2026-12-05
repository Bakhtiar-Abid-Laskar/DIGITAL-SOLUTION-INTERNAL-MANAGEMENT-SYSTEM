import fs from 'node:fs';
import path from 'node:path';
import pino from 'pino';
import QRCode from 'qrcode';
import {
  Browsers,
  DisconnectReason,
  fetchLatestWaWebVersion,
  makeCacheableSignalKeyStore,
  makeWASocket,
  useMultiFileAuthState,
  type WAMessageUpdate,
  type WASocket,
  type WAVersion,
} from '@whiskeysockets/baileys';
import {
  DEFAULT_TENANT_ID,
  fetchAttachmentBuffer,
  formatPairingCode,
  hasValidCredsFile,
  normalizePhoneForWhatsApp,
  resolveSessionDir,
  sanitizeTenantId,
  toWhatsAppJid,
} from './helpers.js';

export type SessionState =
  | 'DISCONNECTED'
  | 'INITIALIZING'
  | 'QR_READY'
  | 'CODE_READY'
  | 'AUTHENTICATING'
  | 'CONNECTED'
  | 'FAILED';

export interface AttachmentInput {
  url?: string;
  buffer?: Buffer;
  name?: string;
  mimetype?: string;
}

export interface SendMessageInput {
  phone: string;
  message: string;
  attachments?: AttachmentInput[];
}

export interface SendMessageResult {
  success: boolean;
  messageId?: string;
  error?: string;
  permanentFailure?: boolean;
}

export interface SessionStatusPayload {
  tenantId: string;
  status: SessionState;
  phoneNumber: string | null;
  qrDataUrl: string | null;
  pairingCode: string | null;
  lastError: string | null;
  updatedAt: string;
}

export interface SessionEventsEmitter {
  emitStatus(tenantId: string, payload: SessionStatusPayload): void;
  emitQr(tenantId: string, qrDataUrl: string): void;
  emitAuthenticated(tenantId: string, phoneNumber: string | null): void;
  emitReady(tenantId: string, phoneNumber: string | null): void;
  emitDisconnected(tenantId: string, reason: string): void;
}

interface SessionRecord {
  tenantId: string;
  sessionDir: string;
  sock: WASocket | null;
  status: SessionState;
  phoneNumber: string | null;
  qrDataUrl: string | null;
  pairingCode: string | null;
  lastError: string | null;
  updatedAt: string;
  watchdogTimer: NodeJS.Timeout | null;
  reconnectTimer: NodeJS.Timeout | null;
  epoch: number;
}

const FALLBACK_WA_VERSION: WAVersion = [2, 3000, 1043857760];
const STARTUP_WATCHDOG_MS = 45_000;
const RESTART_DELAY_MS = 1_000;
const silentLogger = pino({ level: 'silent' });

export class WhatsAppService {
  private readonly sessions = new Map<string, SessionRecord>();
  private readonly initLocks = new Map<string, Promise<SessionStatusPayload>>();
  private emitter: SessionEventsEmitter | null = null;
  private onMessagesUpdateCallback: ((updates: WAMessageUpdate[]) => Promise<void>) | null = null;
  private onConnectedCallback: ((tenantId: string) => void) | null = null;

  constructor(private readonly sessionsRoot: string) {
    fs.mkdirSync(path.resolve(this.sessionsRoot), { recursive: true });
  }

  setEmitter(emitter: SessionEventsEmitter): void {
    this.emitter = emitter;
  }

  setMessagesUpdateHandler(handler: (updates: WAMessageUpdate[]) => Promise<void>): void {
    this.onMessagesUpdateCallback = handler;
  }

  setConnectedHandler(handler: (tenantId: string) => void): void {
    this.onConnectedCallback = handler;
  }

  getStatus(tenantId: string = DEFAULT_TENANT_ID): SessionStatusPayload {
    const safeId = sanitizeTenantId(tenantId);
    const rec = this.sessions.get(safeId);
    if (!rec) {
      return {
        tenantId: safeId,
        status: 'DISCONNECTED',
        phoneNumber: null,
        qrDataUrl: null,
        pairingCode: null,
        lastError: null,
        updatedAt: new Date().toISOString(),
      };
    }
    return this.toPayload(rec);
  }

  isConnected(tenantId: string = DEFAULT_TENANT_ID): boolean {
    const safeId = sanitizeTenantId(tenantId);
    return this.sessions.get(safeId)?.status === 'CONNECTED';
  }

  /**
   * Scans the persistent sessions volume for saved sessions with valid creds.json and reconnects them.
   */
  async restoreSavedSessions(): Promise<void> {
    const rootAbs = path.resolve(this.sessionsRoot);
    if (!fs.existsSync(rootAbs)) return;

    const entries = fs.readdirSync(rootAbs, { withFileTypes: true });
    for (const entry of entries) {
      if (!entry.isDirectory() || !entry.name.startsWith('session_')) continue;
      const rawTenantId = entry.name.slice('session_'.length);
      let safeId: string;
      try {
        safeId = sanitizeTenantId(rawTenantId);
      } catch {
        continue;
      }
      const dirPath = resolveSessionDir(rootAbs, safeId);
      if (hasValidCredsFile(dirPath)) {
        try {
          await this.initializeSession(safeId, false);
        } catch (err) {
          console.error(`[wa-gateway] Failed restoring session "${safeId}":`, (err as Error).message);
        }
      }
    }
  }

  /**
   * Idempotently initializes a Baileys socket for a tenant.
   */
  async initializeSession(
    tenantId: string = DEFAULT_TENANT_ID,
    forceNew = false
  ): Promise<SessionStatusPayload> {
    const safeId = sanitizeTenantId(tenantId);
    const existingLock = this.initLocks.get(safeId);
    if (existingLock) {
      return existingLock;
    }

    const promise = this.doInitializeSession(safeId, { forceNew }).finally(() => {
      this.initLocks.delete(safeId);
    });
    this.initLocks.set(safeId, promise);
    return promise;
  }

  private async runSerializedInit(
    safeId: string,
    options: { forceNew: boolean; bypassGuard?: boolean; preserveDir?: boolean }
  ): Promise<SessionStatusPayload> {
    const existingLock = this.initLocks.get(safeId);
    if (existingLock) {
      await existingLock.catch(() => undefined);
    }

    const promise = this.doInitializeSession(safeId, options).finally(() => {
      this.initLocks.delete(safeId);
    });
    this.initLocks.set(safeId, promise);
    return promise;
  }

  private async doInitializeSession(
    safeId: string,
    options: { forceNew: boolean; bypassGuard?: boolean; preserveDir?: boolean }
  ): Promise<SessionStatusPayload> {
    const { forceNew, bypassGuard = false, preserveDir = false } = options;
    const sessionDir = resolveSessionDir(this.sessionsRoot, safeId);
    const current = this.sessions.get(safeId);

    if (!forceNew && !bypassGuard && current) {
      if (
        current.status === 'CONNECTED' ||
        current.status === 'QR_READY' ||
        current.status === 'CODE_READY' ||
        current.status === 'INITIALIZING' ||
        current.status === 'AUTHENTICATING'
      ) {
        return this.toPayload(current);
      }
    }

    if (current) {
      this.clearTimers(current);
      this.closeSocketSafely(current.sock);
    }

    // Clear unregistered, failed, or explicitly forced auth state before starting a new handshake
    // (never wipe during an in-flight 515 restartRequired reconnect where preserveDir=true)
    if (!preserveDir && (forceNew || current?.status === 'FAILED' || !hasValidCredsFile(sessionDir))) {
      fs.rmSync(sessionDir, { recursive: true, force: true });
    }
    fs.mkdirSync(sessionDir, { recursive: true });

    const epoch = (current?.epoch ?? 0) + 1;
    const record: SessionRecord = {
      tenantId: safeId,
      sessionDir,
      sock: null,
      status: 'INITIALIZING',
      phoneNumber: null,
      qrDataUrl: null,
      pairingCode: null,
      lastError: null,
      updatedAt: new Date().toISOString(),
      watchdogTimer: null,
      reconnectTimer: null,
      epoch,
    };
    this.sessions.set(safeId, record);
    this.emitStatus(record);
    this.startWatchdog(record);

    const version = await this.resolveWaVersionWithFallback();
    const { state, saveCreds } = await useMultiFileAuthState(sessionDir);

    // If session was replaced/disconnected while awaiting async setup, abort.
    if (this.sessions.get(safeId)?.epoch !== epoch) {
      return this.getStatus(safeId);
    }

    const sock = makeWASocket({
      version,
      logger: silentLogger,
      printQRInTerminal: false,
      browser: Browsers.macOS('Chrome'),
      auth: {
        creds: state.creds,
        keys: makeCacheableSignalKeyStore(state.keys, silentLogger),
      },
      syncFullHistory: false,
      shouldSyncHistoryMessage: () => true,
      markOnlineOnConnect: true,
      connectTimeoutMs: 60_000,
      keepAliveIntervalMs: 25_000,
    });

    record.sock = sock;

    sock.ev.on('creds.update', async () => {
      try {
        await saveCreds();
        if (this.sessions.get(safeId)?.epoch !== epoch) return;
        const isLinked = Boolean(state.creds.registered || state.creds.account);
        if (isLinked && (record.status === 'QR_READY' || record.status === 'CODE_READY')) {
          record.status = 'AUTHENTICATING';
          record.qrDataUrl = null;
          record.pairingCode = null;
          record.lastError = null;
          record.updatedAt = new Date().toISOString();
          const rawId = state.creds.me?.id || '';
          const phone = rawId ? rawId.split(':')[0].split('@')[0] : null;
          this.startWatchdog(record);
          this.emitter?.emitAuthenticated(record.tenantId, phone);
          this.emitStatus(record);
        }
      } catch (err) {
        console.error(`[wa-gateway] Failed saving credentials for "${safeId}":`, (err as Error).message);
      }
    });

    sock.ev.on('messages.update', (updates) => {
      if (this.onMessagesUpdateCallback) {
        void this.onMessagesUpdateCallback(updates).catch((err) => {
          console.error('[wa-gateway] messages.update handler error:', (err as Error).message);
        });
      }
    });

    sock.ev.on('connection.update', (update) => {
      if (this.sessions.get(safeId)?.epoch !== epoch) return;
      void this.handleConnectionUpdate(record, update);
    });

    return this.toPayload(record);
  }

  private async handleConnectionUpdate(
    record: SessionRecord,
    update: {
      connection?: string;
      lastDisconnect?: { error?: unknown };
      qr?: string;
    }
  ): Promise<void> {
    const { connection, lastDisconnect, qr } = update;

    if (qr && record.status !== 'CODE_READY') {
      try {
        const qrDataUrl = await QRCode.toDataURL(qr);
        this.clearWatchdog(record);
        record.status = 'QR_READY';
        record.qrDataUrl = qrDataUrl;
        record.pairingCode = null;
        record.lastError = null;
        record.updatedAt = new Date().toISOString();
        console.info(`[wa-gateway] QR ready for "${record.tenantId}"`);
        this.emitStatus(record);
        this.emitter?.emitQr(record.tenantId, qrDataUrl);
      } catch (err) {
        console.error(`[wa-gateway] QR generation error for "${record.tenantId}":`, (err as Error).message);
      }
    }

    if (connection === 'connecting') {
      if (record.status === 'QR_READY' || record.status === 'CODE_READY') {
        record.status = 'AUTHENTICATING';
        record.qrDataUrl = null;
        record.updatedAt = new Date().toISOString();
        console.info(`[wa-gateway] Authenticating session "${record.tenantId}"`);
        this.startWatchdog(record);
        this.emitStatus(record);
      }
    } else if (connection === 'open') {
      this.clearTimers(record);
      const rawId = record.sock?.user?.id || '';
      const phone = rawId ? rawId.split(':')[0].split('@')[0] : null;
      record.status = 'CONNECTED';
      record.phoneNumber = phone;
      record.qrDataUrl = null;
      record.pairingCode = null;
      record.lastError = null;
      record.updatedAt = new Date().toISOString();
      console.info(`[wa-gateway] Session "${record.tenantId}" CONNECTED`);
      this.emitter?.emitAuthenticated(record.tenantId, phone);
      this.emitter?.emitReady(record.tenantId, phone);
      this.emitStatus(record);
      this.onConnectedCallback?.(record.tenantId);
    } else if (connection === 'close') {
      this.clearWatchdog(record);
      const statusCode = this.extractStatusCode(lastDisconnect?.error);
      console.info(`[wa-gateway] Session "${record.tenantId}" closed (code=${statusCode ?? 'unknown'})`);

      if (statusCode === DisconnectReason.restartRequired) {
        this.closeSocketSafely(record.sock);
        record.sock = null;
        record.status = 'AUTHENTICATING';
        record.qrDataUrl = null;
        record.pairingCode = null;
        record.lastError = null;
        record.updatedAt = new Date().toISOString();
        this.startWatchdog(record);
        this.emitStatus(record);
        record.reconnectTimer = setTimeout(() => {
          void this.runSerializedInit(record.tenantId, {
            forceNew: false,
            bypassGuard: true,
            preserveDir: true,
          }).catch((err) => {
            console.error('[wa-gateway] 515 restart reconnect error:', (err as Error).message);
          });
        }, RESTART_DELAY_MS);
        return;
      }

      if (statusCode === DisconnectReason.loggedOut || statusCode === 401) {
        this.closeSocketSafely(record.sock);
        record.sock = null;
        fs.rmSync(record.sessionDir, { recursive: true, force: true });
        this.sessions.delete(record.tenantId);
        this.emitter?.emitDisconnected(record.tenantId, 'logged_out');
        this.emitter?.emitStatus(record.tenantId, this.getStatus(record.tenantId));
        return;
      }

      if (statusCode === DisconnectReason.connectionReplaced) {
        this.closeSocketSafely(record.sock);
        record.sock = null;
        record.status = 'DISCONNECTED';
        record.qrDataUrl = null;
        record.pairingCode = null;
        record.lastError =
          'Session replaced by another instance or linked device (close_440). Ensure only one gateway instance is running before reconnecting.';
        record.updatedAt = new Date().toISOString();
        this.emitter?.emitDisconnected(record.tenantId, 'connection_replaced');
        this.emitStatus(record);
        return;
      }

      if (statusCode === DisconnectReason.badSession) {
        this.closeSocketSafely(record.sock);
        record.sock = null;
        // Purge corrupted auth keys immediately so restarts or new QR links never reload broken credentials
        fs.rmSync(record.sessionDir, { recursive: true, force: true });
        record.status = 'FAILED';
        record.phoneNumber = null;
        record.qrDataUrl = null;
        record.pairingCode = null;
        record.lastError =
          'Corrupted WhatsApp session (close_500). Saved keys were cleared — generate a new QR code or pairing code to re-link.';
        record.updatedAt = new Date().toISOString();
        this.emitter?.emitDisconnected(record.tenantId, 'bad_session');
        this.emitStatus(record);
        return;
      }

      const reason = statusCode ? `close_${statusCode}` : 'connection_closed';
      const isRegistered = hasValidCredsFile(record.sessionDir);
      const wasWaitingScan = record.status === 'QR_READY' || record.status === 'CODE_READY';
      this.closeSocketSafely(record.sock);
      record.sock = null;
      record.status = 'DISCONNECTED';
      record.qrDataUrl = null;
      record.pairingCode = null;
      record.lastError =
        !isRegistered && (statusCode === DisconnectReason.timedOut || statusCode === 408 || wasWaitingScan)
          ? 'QR / pairing timed out before linking. Click "Generate QR Code" to try again.'
          : `Disconnected (${reason})`;
      record.updatedAt = new Date().toISOString();
      this.emitter?.emitDisconnected(record.tenantId, reason);
      this.emitStatus(record);

      if (isRegistered) {
        record.reconnectTimer = setTimeout(() => {
          void this.initializeSession(record.tenantId, false);
        }, 3000);
      } else {
        fs.rmSync(record.sessionDir, { recursive: true, force: true });
      }
    }
  }

  /**
   * Requests an 8-character pairing code formatted ABCD-1234 for phone linking.
   */
  async requestPairingCode(
    tenantId: string = DEFAULT_TENANT_ID,
    phoneNumber: string
  ): Promise<SessionStatusPayload> {
    const safeId = sanitizeTenantId(tenantId);
    const digits = normalizePhoneForWhatsApp(phoneNumber);
    if (!digits) {
      throw new Error('Invalid phone number for WhatsApp pairing');
    }

    let record = this.sessions.get(safeId);
    if (record?.status === 'CONNECTED') {
      return this.toPayload(record);
    }

    // Start a clean session so the Noise/WebSocket handshake is open before requestPairingCode
    await this.runSerializedInit(safeId, { forceNew: true, bypassGuard: true });
    record = this.sessions.get(safeId);

    // Wait up to 12s for Noise handshake (QR_READY means socket completed hello & server is ready for IQ stanzas)
    const waitDeadline = Date.now() + 12_000;
    while (
      record &&
      record.status !== 'QR_READY' &&
      record.status !== 'FAILED' &&
      record.status !== 'DISCONNECTED' &&
      record.status !== 'CONNECTED' &&
      Date.now() < waitDeadline
    ) {
      await new Promise((r) => setTimeout(r, 150));
      record = this.sessions.get(safeId);
    }

    if (record?.status === 'CONNECTED') {
      return this.toPayload(record);
    }

    if (!record?.sock || record.status === 'FAILED' || record.status === 'DISCONNECTED') {
      throw new Error(record?.lastError || 'WhatsApp socket is not ready for pairing');
    }

    try {
      const rawCode = await record.sock.requestPairingCode(digits);
      const formatted = formatPairingCode(rawCode);

      this.clearWatchdog(record);
      record.status = 'CODE_READY';
      record.pairingCode = formatted;
      record.qrDataUrl = null;
      record.lastError = null;
      record.updatedAt = new Date().toISOString();
      this.emitStatus(record);

      return this.toPayload(record);
    } catch (err) {
      console.error(`[wa-gateway] requestPairingCode error for "${safeId}":`, (err as Error).message);
      throw err;
    }
  }

  /**
   * Sends a text message and/or attachments to a customer. Never logs phone numbers or message content.
   */
  async sendMessage(
    tenantId: string = DEFAULT_TENANT_ID,
    input: SendMessageInput
  ): Promise<SendMessageResult> {
    const safeId = sanitizeTenantId(tenantId);
    const record = this.sessions.get(safeId);
    if (!record || record.status !== 'CONNECTED' || !record.sock) {
      return {
        success: false,
        error: 'WhatsApp session is not connected',
      };
    }

    const jid = toWhatsAppJid(input.phone);
    if (!jid) {
      return {
        success: false,
        error: 'Invalid customer phone number',
        permanentFailure: true,
      };
    }

    const sock = record.sock;

    try {
      const checks = await sock.onWhatsApp(jid);
      const match = Array.isArray(checks) ? checks[0] : undefined;
      if (!match || !match.exists) {
        return {
          success: false,
          error: 'not on WhatsApp',
          permanentFailure: true,
        };
      }

      const targetJid = match.jid || jid;
      const captionText = input.message || '';
      const attachments = Array.isArray(input.attachments) ? input.attachments : [];

      if (attachments.length > 0) {
        let lastMsgId: string | undefined;
        for (let idx = 0; idx < attachments.length; idx++) {
          const att = attachments[idx];
          let buffer: Buffer;
          let contentType: string | undefined;

          if (att.buffer && Buffer.isBuffer(att.buffer)) {
            buffer = att.buffer;
          } else if (att.url) {
            const downloaded = await fetchAttachmentBuffer(att.url);
            buffer = downloaded.buffer;
            contentType = downloaded.contentType;
          } else {
            throw new Error('Attachment requires buffer or url');
          }

          const resolvedMime = (att.mimetype || contentType || 'application/octet-stream').split(';')[0].trim();
          const caption = idx === 0 && captionText ? captionText : undefined;

          if (resolvedMime.startsWith('image/')) {
            const sent = await sock.sendMessage(targetJid, {
              image: buffer,
              mimetype: resolvedMime,
              caption,
            });
            lastMsgId = sent?.key?.id ?? lastMsgId;
          } else {
            const sent = await sock.sendMessage(targetJid, {
              document: buffer,
              fileName: att.name || 'document',
              mimetype: resolvedMime,
              caption,
            });
            lastMsgId = sent?.key?.id ?? lastMsgId;
          }
        }
        return { success: true, messageId: lastMsgId };
      }

      const sent = await sock.sendMessage(targetJid, { text: captionText });
      return {
        success: true,
        messageId: sent?.key?.id ?? undefined,
      };
    } catch (err) {
      return {
        success: false,
        error: (err as Error).message || 'Failed to send WhatsApp message',
      };
    }
  }

  /**
   * Disconnects the active socket and optionally wipes persisted credentials.
   */
  async disconnect(
    tenantId: string = DEFAULT_TENANT_ID,
    wipeAuth = false
  ): Promise<SessionStatusPayload> {
    const safeId = sanitizeTenantId(tenantId);
    const sessionDir = resolveSessionDir(this.sessionsRoot, safeId);
    const record = this.sessions.get(safeId);

    if (record) {
      this.clearTimers(record);
      record.epoch += 1;
      if (wipeAuth && record.sock && record.status === 'CONNECTED') {
        try {
          await record.sock.logout();
        } catch {
          // Proceed with local cleanup even if remote logout fails
        }
      }
      this.closeSocketSafely(record.sock);
      record.sock = null;
      this.sessions.delete(safeId);
    }

    if (wipeAuth) {
      fs.rmSync(sessionDir, { recursive: true, force: true });
    }

    this.emitter?.emitDisconnected(safeId, wipeAuth ? 'manual_wipe' : 'manual_disconnect');
    const payload = this.getStatus(safeId);
    this.emitter?.emitStatus(safeId, payload);
    return payload;
  }

  async shutdownAll(): Promise<void> {
    for (const record of this.sessions.values()) {
      this.clearTimers(record);
      record.epoch += 1;
      this.closeSocketSafely(record.sock);
    }
    this.sessions.clear();
  }

  private async resolveWaVersionWithFallback(): Promise<WAVersion> {
    try {
      const result = await Promise.race([
        fetchLatestWaWebVersion({ signal: AbortSignal.timeout(5000) }),
        new Promise<null>((resolve) => setTimeout(() => resolve(null), 5000)),
      ]);
      if (result && Array.isArray(result.version) && result.version.length === 3 && !result.error) {
        return result.version;
      }
    } catch {
      // Fallback below
    }
    return FALLBACK_WA_VERSION;
  }

  private startWatchdog(record: SessionRecord): void {
    this.clearWatchdog(record);
    const activeEpoch = record.epoch;
    record.watchdogTimer = setTimeout(() => {
      if (this.sessions.get(record.tenantId)?.epoch !== activeEpoch) return;
      if (record.status === 'INITIALIZING' || record.status === 'AUTHENTICATING') {
        this.closeSocketSafely(record.sock);
        record.sock = null;
        record.status = 'FAILED';
        record.qrDataUrl = null;
        record.pairingCode = null;
        record.lastError = 'Startup watchdog timeout (45s)';
        record.updatedAt = new Date().toISOString();
        this.emitStatus(record);
      }
    }, STARTUP_WATCHDOG_MS);
  }

  private clearWatchdog(record: SessionRecord): void {
    if (record.watchdogTimer) {
      clearTimeout(record.watchdogTimer);
      record.watchdogTimer = null;
    }
  }

  private clearTimers(record: SessionRecord): void {
    this.clearWatchdog(record);
    if (record.reconnectTimer) {
      clearTimeout(record.reconnectTimer);
      record.reconnectTimer = null;
    }
  }

  private closeSocketSafely(sock: WASocket | null): void {
    if (!sock) return;
    try {
      sock.end(undefined);
    } catch {
      // Ignore socket close errors
    }
  }

  private extractStatusCode(error: unknown): number | undefined {
    if (!error || typeof error !== 'object') return undefined;
    const maybeBoom = error as { output?: { statusCode?: number }; statusCode?: number };
    return maybeBoom.output?.statusCode ?? maybeBoom.statusCode;
  }

  private emitStatus(record: SessionRecord): void {
    this.emitter?.emitStatus(record.tenantId, this.toPayload(record));
  }

  private toPayload(record: SessionRecord): SessionStatusPayload {
    return {
      tenantId: record.tenantId,
      status: record.status,
      phoneNumber: record.phoneNumber,
      qrDataUrl: record.qrDataUrl,
      pairingCode: record.pairingCode,
      lastError: record.lastError,
      updatedAt: record.updatedAt,
    };
  }
}
