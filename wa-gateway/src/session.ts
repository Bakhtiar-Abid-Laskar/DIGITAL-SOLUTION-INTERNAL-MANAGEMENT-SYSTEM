import fs from 'node:fs';
import path from 'node:path';
import QRCode from 'qrcode';
import {
  Browsers,
  DisconnectReason,
  fetchLatestWaWebVersion,
  makeCacheableSignalKeyStore,
  makeWASocket,
  proto,
  type WAMessageUpdate,
  type WASocket,
  type WAVersion,
} from '@whiskeysockets/baileys';
import {
  CorruptCredsError,
  inspectSessionDirectory,
  useAtomicMultiFileAuthState,
  type AtomicAuthHandle,
} from './atomicAuth.js';
import {
  DEFAULT_TENANT_ID,
  fetchAttachmentBuffer,
  formatPairingCode,
  hasRecoverableSession,
  normalizePhoneForWhatsApp,
  resolveSessionDir,
  sanitizeTenantId,
  toWhatsAppJid,
} from './helpers.js';
import {
  createBaileysLogger,
  getMemorySummaryMb,
  logEvent,
  serializeDisconnectError,
} from './logger.js';
import {
  SessionLockConflictError,
  SessionProcessLock,
  archiveSessionDir,
  type StorageCheckResult,
} from './storageGuard.js';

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
  notConnected?: boolean;
  rateLimited?: boolean;
}

export interface SessionStatusPayload {
  tenantId: string;
  status: SessionState;
  phoneNumber: string | null;
  qrDataUrl: string | null;
  pairingCode: string | null;
  lastError: string | null;
  updatedAt: string;
  lastDisconnectCode: number | string | null;
  lastDisconnectAt: string | null;
  disconnectedSince: string | null;
  lastMessageSentAt: string | null;
  sessionAgeSeconds: number | null;
  reconnectCountLastHour: number;
}

export interface GatewayHealthSnapshot {
  connected: boolean;
  status: SessionState;
  lastMessageSentAt: string | null;
  sessionAgeSeconds: number | null;
  reconnectCountLastHour: number;
  lastDisconnectCode: number | string | null;
  lastDisconnectAt: string | null;
  disconnectedSince: string | null;
  lastError: string | null;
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
  auth: AtomicAuthHandle | null;
  lock: SessionProcessLock | null;
  status: SessionState;
  phoneNumber: string | null;
  qrDataUrl: string | null;
  pairingCode: string | null;
  lastError: string | null;
  updatedAt: string;
  watchdogTimer: NodeJS.Timeout | null;
  reconnectTimer: NodeJS.Timeout | null;
  stableOpenTimer: NodeJS.Timeout | null;
  epoch: number;
  badSessionRetries: number;
  transientRetries: number;
  lastDisconnectCode: number | string | null;
  lastDisconnectAt: string | null;
  disconnectedSince: string | null;
  lastMessageSentAt: string | null;
  reconnectTimestampsMs: number[];
  sendTimestampsMs: number[];
  lastSendFinishedMs: number;
  sendTail: Promise<void>;
}

const FALLBACK_WA_VERSION: WAVersion = [2, 3000, 1056491763];
const STARTUP_WATCHDOG_MS = 45_000;
const RESTART_515_DELAY_MS = 1_000;
const STABLE_OPEN_RESET_MS = 15_000;
const BAD_SESSION_MAX_RETRIES = Math.max(1, Number(process.env.WA_BAD_SESSION_MAX_RETRIES || 5));
const TRANSIENT_MAX_RETRIES = Math.max(3, Number(process.env.WA_TRANSIENT_MAX_RETRIES || 20));
const MAX_SENDS_PER_MINUTE = Math.max(1, Number(process.env.WA_MAX_SENDS_PER_MINUTE || 12));
const MIN_SEND_GAP_MS = Math.max(500, Number(process.env.WA_MIN_SEND_GAP_MS || 1200));
const ONE_HOUR_MS = 60 * 60 * 1000;
const ONE_MINUTE_MS = 60 * 1000;

function computeBackoffWithJitterMs(attempt: number, baseMs: number, maxMs: number): number {
  const exp = Math.max(0, attempt - 1);
  const raw = Math.min(maxMs, baseMs * Math.pow(2, exp));
  const jitter = 0.8 + Math.random() * 0.4; // +/- 20%
  return Math.round(raw * jitter);
}

export class WhatsAppService {
  private readonly sessions = new Map<string, SessionRecord>();
  private readonly initLocks = new Map<string, Promise<SessionStatusPayload>>();
  private emitter: SessionEventsEmitter | null = null;
  private onMessagesUpdateCallback: ((updates: WAMessageUpdate[]) => Promise<void>) | null = null;
  private onConnectedCallback: ((tenantId: string) => void) | null = null;
  private storageCheck: StorageCheckResult | null = null;

  constructor(private readonly sessionsRoot: string) {
    fs.mkdirSync(path.resolve(this.sessionsRoot), { recursive: true });
  }

  setStorageCheckResult(result: StorageCheckResult): void {
    this.storageCheck = result;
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
        lastDisconnectCode: null,
        lastDisconnectAt: null,
        disconnectedSince: null,
        lastMessageSentAt: null,
        sessionAgeSeconds: null,
        reconnectCountLastHour: 0,
      };
    }
    return this.toPayload(rec);
  }

  getHealthSnapshot(tenantId: string = DEFAULT_TENANT_ID): GatewayHealthSnapshot {
    const payload = this.getStatus(tenantId);
    return {
      connected: payload.status === 'CONNECTED',
      status: payload.status,
      lastMessageSentAt: payload.lastMessageSentAt,
      sessionAgeSeconds: payload.sessionAgeSeconds,
      reconnectCountLastHour: payload.reconnectCountLastHour,
      lastDisconnectCode: payload.lastDisconnectCode,
      lastDisconnectAt: payload.lastDisconnectAt,
      disconnectedSince: payload.disconnectedSince,
      lastError: payload.lastError,
    };
  }

  isConnected(tenantId: string = DEFAULT_TENANT_ID): boolean {
    const safeId = sanitizeTenantId(tenantId);
    const rec = this.sessions.get(safeId);
    if (!rec || rec.status !== 'CONNECTED' || !rec.sock) return false;
    const ws = (rec.sock as unknown as { ws?: { isOpen?: boolean } }).ws;
    return ws?.isOpen !== false;
  }

  /**
   * Scans the persistent sessions volume for saved sessions with valid or backup-recoverable
   * creds.json and reconnects them.
   */
  async restoreSavedSessions(restartCount?: number): Promise<void> {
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
      const inspection = inspectSessionDirectory(dirPath, safeId);
      const recoverable = hasRecoverableSession(dirPath);
      const mem = getMemorySummaryMb();

      logEvent('info', {
        event: 'session_startup_scan',
        tenantId: safeId,
        sessionDir: dirPath,
        fileCount: inspection.fileCount,
        totalBytes: inspection.totalBytes,
        lastModifiedIso: inspection.lastModifiedIso,
        credsStatus: inspection.credsStatus,
        credsRegistered: inspection.credsRegistered,
        backupCount: inspection.backupCount,
        tmpFilesCleaned: inspection.tmpFilesCleaned,
        recoverable,
        restartCount: restartCount ?? null,
        diskFreeMb: this.storageCheck?.freeMb ?? null,
        mountVerified: this.storageCheck?.mountVerified ?? null,
        memoryRssMb: mem.rssMb,
        memoryHeapUsedMb: mem.heapUsedMb,
      });

      if (recoverable) {
        try {
          await this.initializeSession(safeId, false);
        } catch (err) {
          logEvent('error', {
            event: 'session_restore_failed',
            tenantId: safeId,
            error: (err as Error).message,
          });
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
    if (forceNew) {
      return this.runSerializedInit(safeId, { forceNew: true, bypassGuard: true });
    }
    const existingLock = this.initLocks.get(safeId);
    if (existingLock) {
      return existingLock;
    }

    const promise = this.doInitializeSession(safeId, { forceNew: false }).finally(() => {
      this.initLocks.delete(safeId);
    });
    this.initLocks.set(safeId, promise);
    return promise;
  }

  private async runSerializedInit(
    safeId: string,
    options: { forceNew: boolean; bypassGuard?: boolean; preserveDir?: boolean; isReconnect?: boolean }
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
    options: {
      forceNew: boolean;
      bypassGuard?: boolean;
      preserveDir?: boolean;
      isReconnect?: boolean;
    }
  ): Promise<SessionStatusPayload> {
    const { forceNew, bypassGuard = false, preserveDir = false, isReconnect = false } = options;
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

    const lock = current?.lock ?? new SessionProcessLock(this.sessionsRoot, safeId);
    try {
      lock.acquire();
    } catch (err) {
      if (err instanceof SessionLockConflictError) {
        logEvent('error', {
          event: 'session_lock_conflict_refused',
          tenantId: safeId,
          error: err.message,
        });
      }
      throw err;
    }

    if (current) {
      this.clearTimers(current);
      await this.teardownSocket(current);
    }

    // Only archive/clear if explicitly forced (fresh link) or directory has no recoverable credentials
    if (!preserveDir && (forceNew || !hasRecoverableSession(sessionDir))) {
      if (fs.existsSync(sessionDir)) {
        const archiveReason = forceNew ? 'forced_relink' : 'unregistered_reset';
        const archived = archiveSessionDir(this.sessionsRoot, sessionDir, safeId, archiveReason);
        if (archived) {
          logEvent('info', {
            event: 'session_dir_archived',
            tenantId: safeId,
            reason: archiveReason,
            archivePath: archived,
          });
        }
      }
    }
    fs.mkdirSync(sessionDir, { recursive: true });

    const epoch = (current?.epoch ?? 0) + 1;
    const socketId = `${safeId}#${epoch}`;
    const nowIso = new Date().toISOString();
    const reconnectHistory = current ? [...current.reconnectTimestampsMs] : [];
    if (isReconnect) {
      reconnectHistory.push(Date.now());
    }

    const record: SessionRecord = {
      tenantId: safeId,
      sessionDir,
      sock: null,
      auth: null,
      lock,
      status: 'INITIALIZING',
      phoneNumber: current?.phoneNumber ?? null,
      qrDataUrl: null,
      pairingCode: null,
      lastError: current?.lastError ?? null,
      updatedAt: nowIso,
      watchdogTimer: null,
      reconnectTimer: null,
      stableOpenTimer: null,
      epoch,
      badSessionRetries: forceNew ? 0 : current?.badSessionRetries ?? 0,
      transientRetries: forceNew ? 0 : current?.transientRetries ?? 0,
      lastDisconnectCode: current?.lastDisconnectCode ?? null,
      lastDisconnectAt: current?.lastDisconnectAt ?? null,
      disconnectedSince: current?.disconnectedSince ?? null,
      lastMessageSentAt: current?.lastMessageSentAt ?? null,
      reconnectTimestampsMs: this.pruneOldTimestamps(reconnectHistory, ONE_HOUR_MS),
      sendTimestampsMs: current ? this.pruneOldTimestamps(current.sendTimestampsMs, ONE_MINUTE_MS) : [],
      lastSendFinishedMs: current?.lastSendFinishedMs ?? 0,
      sendTail: current?.sendTail ?? Promise.resolve(),
    };
    this.sessions.set(safeId, record);
    this.emitStatus(record);
    this.startWatchdog(record);

    const version = await this.resolveWaVersionWithFallback();
    let authHandle: AtomicAuthHandle;
    try {
      authHandle = await useAtomicMultiFileAuthState(sessionDir, safeId, socketId);
    } catch (err) {
      if (err instanceof CorruptCredsError) {
        const archived = archiveSessionDir(this.sessionsRoot, sessionDir, safeId, 'corrupt_creds_unrecoverable');
        logEvent('error', {
          event: 'session_startup_banner',
          tenantId: safeId,
          socketId,
          banner: 'corrupt',
          archivePath: archived,
          error: err.message,
        });
        this.clearWatchdog(record);
        record.status = 'FAILED';
        record.phoneNumber = null;
        record.lastError =
          'WhatsApp session file was corrupt with no valid backup. Archive created — generate a new QR or pairing code.';
        record.disconnectedSince = record.disconnectedSince ?? new Date().toISOString();
        record.updatedAt = new Date().toISOString();
        this.emitStatus(record);
        return this.toPayload(record);
      }
      throw err;
    }

    record.auth = authHandle;

    logEvent('info', {
      event: 'session_startup_banner',
      tenantId: safeId,
      socketId,
      banner: authHandle.startupBanner,
      fileCount: authHandle.inspection.fileCount,
      totalBytes: authHandle.inspection.totalBytes,
      lastModifiedIso: authHandle.inspection.lastModifiedIso,
      credsRegistered: Boolean(authHandle.state.creds.registered || authHandle.state.creds.account),
      backupCount: authHandle.inspection.backupCount,
      diskFreeMb: this.storageCheck?.freeMb ?? null,
      lockHeld: lock.isHeld(),
    });

    // If session was replaced/disconnected while awaiting async setup, abort cleanly.
    if (this.sessions.get(safeId)?.epoch !== epoch) {
      await authHandle.flush();
      return this.getStatus(safeId);
    }

    const baileysLogger = createBaileysLogger(safeId, socketId);
    const sock = makeWASocket({
      version,
      logger: baileysLogger,
      printQRInTerminal: false,
      browser: Browsers.macOS('Chrome'),
      auth: {
        creds: authHandle.state.creds,
        keys: makeCacheableSignalKeyStore(authHandle.state.keys, baileysLogger),
      },
      syncFullHistory: false,
      shouldSyncHistoryMessage: ({ syncType }) =>
        syncType !== proto.HistorySync.HistorySyncType.FULL,
      markOnlineOnConnect: true,
      connectTimeoutMs: 60_000,
      keepAliveIntervalMs: 25_000,
    });

    record.sock = sock;

    sock.ev.on('creds.update', (update) => {
      if (this.sessions.get(safeId)?.epoch !== epoch) return;
      authHandle.scheduleCredsUpdate(update);
      const isLinked = Boolean(authHandle.state.creds.registered || authHandle.state.creds.account);
      if (isLinked && (record.status === 'QR_READY' || record.status === 'CODE_READY')) {
        record.status = 'AUTHENTICATING';
        record.qrDataUrl = null;
        record.pairingCode = null;
        record.lastError = null;
        record.updatedAt = new Date().toISOString();
        const rawId = authHandle.state.creds.me?.id || '';
        const phone = rawId ? rawId.split(':')[0].split('@')[0] : null;
        this.startWatchdog(record);
        this.emitter?.emitAuthenticated(record.tenantId, phone);
        this.emitStatus(record);
      }
    });

    sock.ev.on('messages.update', (updates) => {
      if (this.sessions.get(safeId)?.epoch !== epoch) return;
      if (this.onMessagesUpdateCallback) {
        void this.onMessagesUpdateCallback(updates).catch((err) => {
          logEvent('error', {
            event: 'messages_update_handler_error',
            tenantId: safeId,
            socketId,
            error: (err as Error).message,
          });
        });
      }
    });

    sock.ev.on('connection.update', (update) => {
      if (this.sessions.get(safeId)?.epoch !== epoch) return;
      void this.handleConnectionUpdate(record, socketId, update);
    });

    return this.toPayload(record);
  }

  private async handleConnectionUpdate(
    record: SessionRecord,
    socketId: string,
    update: {
      connection?: string;
      lastDisconnect?: { error?: unknown; date?: Date };
      qr?: string;
      receivedPendingNotifications?: boolean;
      isNewLogin?: boolean;
    }
  ): Promise<void> {
    const { connection, lastDisconnect, qr } = update;
    const expectedEpoch = record.epoch;

    if (connection || lastDisconnect) {
      const disconnectDetail = serializeDisconnectError(lastDisconnect?.error);
      logEvent('info', {
        event: 'connection_update',
        tenantId: record.tenantId,
        socketId,
        connection: connection ?? null,
        receivedPendingNotifications: update.receivedPendingNotifications ?? null,
        isNewLogin: update.isNewLogin ?? null,
        statusCode: disconnectDetail.statusCode ?? null,
        errorMessage: disconnectDetail.message ?? null,
        errorStack: disconnectDetail.stack ?? null,
        errorData: disconnectDetail.data ?? null,
        errorOutput: disconnectDetail.output ?? null,
      });
    }

    if (qr && record.status !== 'CODE_READY') {
      try {
        const qrDataUrl = await QRCode.toDataURL(qr);
        if (this.sessions.get(record.tenantId)?.epoch !== expectedEpoch) return;
        this.clearWatchdog(record);
        record.status = 'QR_READY';
        record.qrDataUrl = qrDataUrl;
        record.pairingCode = null;
        record.lastError = null;
        record.updatedAt = new Date().toISOString();
        logEvent('info', {
          event: 'qr_ready',
          tenantId: record.tenantId,
          socketId,
        });
        this.emitStatus(record);
        this.emitter?.emitQr(record.tenantId, qrDataUrl);
      } catch (err) {
        logEvent('error', {
          event: 'qr_generation_error',
          tenantId: record.tenantId,
          socketId,
          error: (err as Error).message,
        });
      }
    }

    if (connection === 'connecting') {
      if (record.status === 'QR_READY' || record.status === 'CODE_READY') {
        record.status = 'AUTHENTICATING';
        record.qrDataUrl = null;
        record.updatedAt = new Date().toISOString();
        logEvent('info', {
          event: 'session_authenticating',
          tenantId: record.tenantId,
          socketId,
        });
        this.startWatchdog(record);
        this.emitStatus(record);
      }
    } else if (connection === 'open') {
      this.clearTimers(record);
      const rawId = record.sock?.user?.id || record.auth?.state.creds.me?.id || '';
      const phone = rawId ? rawId.split(':')[0].split('@')[0] : null;
      record.status = 'CONNECTED';
      record.phoneNumber = phone;
      record.qrDataUrl = null;
      record.pairingCode = null;
      record.lastError = null;
      record.disconnectedSince = null;
      record.transientRetries = 0;
      record.updatedAt = new Date().toISOString();

      // Reset badSession retry counter only after the connection remains healthy for 15s
      record.stableOpenTimer = setTimeout(() => {
        if (this.sessions.get(record.tenantId)?.epoch !== expectedEpoch) return;
        record.badSessionRetries = 0;
      }, STABLE_OPEN_RESET_MS);
      record.stableOpenTimer.unref();

      logEvent('info', {
        event: 'session_connected',
        tenantId: record.tenantId,
        socketId,
      });
      this.emitter?.emitAuthenticated(record.tenantId, phone);
      this.emitter?.emitReady(record.tenantId, phone);
      this.emitStatus(record);
      this.onConnectedCallback?.(record.tenantId);
    } else if (connection === 'close') {
      this.clearTimers(record);
      const detail = serializeDisconnectError(lastDisconnect?.error);
      const statusCode = detail.statusCode;
      const nowIso = new Date().toISOString();

      record.lastDisconnectCode = statusCode ?? 'unknown';
      record.lastDisconnectAt = nowIso;
      if (!record.disconnectedSince) {
        record.disconnectedSince = nowIso;
      }

      await this.teardownSocket(record);

      // 1. 515 restartRequired (normal post-QR/pairing stream restart): flush auth & immediate fresh socket
      if (statusCode === DisconnectReason.restartRequired) {
        record.status = 'AUTHENTICATING';
        record.qrDataUrl = null;
        record.pairingCode = null;
        record.lastError = null;
        record.updatedAt = nowIso;
        this.startWatchdog(record);
        this.emitStatus(record);
        record.reconnectTimer = setTimeout(() => {
          void this.runSerializedInit(record.tenantId, {
            forceNew: false,
            bypassGuard: true,
            preserveDir: true,
            isReconnect: true,
          }).catch((err) => {
            logEvent('error', {
              event: 'reconnect_515_failed',
              tenantId: record.tenantId,
              error: (err as Error).message,
            });
          });
        }, RESTART_515_DELAY_MS);
        return;
      }

      // 2. Hard WhatsApp-side terminal deauthorization (401 loggedOut / 403 forbidden / 411 multideviceMismatch)
      if (
        statusCode === DisconnectReason.loggedOut ||
        statusCode === 401 ||
        statusCode === DisconnectReason.forbidden ||
        statusCode === DisconnectReason.multideviceMismatch
      ) {
        const reasonTag =
          statusCode === DisconnectReason.forbidden
            ? 'forbidden_403'
            : statusCode === DisconnectReason.multideviceMismatch
              ? 'multidevice_mismatch_411'
              : 'logged_out_401';
        const archived = archiveSessionDir(this.sessionsRoot, record.sessionDir, record.tenantId, reasonTag);
        logEvent('error', {
          event: 'session_terminal_disconnect',
          tenantId: record.tenantId,
          socketId,
          statusCode,
          reasonTag,
          archivedTo: archived,
        });
        record.lock?.release();
        this.sessions.delete(record.tenantId);
        this.emitter?.emitDisconnected(record.tenantId, reasonTag);
        this.emitter?.emitStatus(record.tenantId, this.getStatus(record.tenantId));
        return;
      }

      // 3. 440 connectionReplaced: another socket/instance took over — NEVER reconnect-loop, NEVER delete keys
      if (statusCode === DisconnectReason.connectionReplaced) {
        record.status = 'DISCONNECTED';
        record.qrDataUrl = null;
        record.pairingCode = null;
        record.lastError =
          'Session replaced by another instance or linked device (close_440). Verify only one gateway container is running before reconnecting.';
        record.updatedAt = nowIso;
        logEvent('error', {
          event: 'session_connection_replaced_440',
          tenantId: record.tenantId,
          socketId,
        });
        this.emitter?.emitDisconnected(record.tenantId, 'connection_replaced');
        this.emitStatus(record);
        return;
      }

      // 4. 500 badSession: NEVER delete keys on first 500 — verify/restore creds backup & retry with backoff
      if (statusCode === DisconnectReason.badSession) {
        record.badSessionRetries += 1;
        const credsRecovery = record.auth
          ? await record.auth.verifyOrRestoreCreds()
          : hasRecoverableSession(record.sessionDir)
            ? 'ok'
            : 'unrecoverable';

        logEvent('warn', {
          event: 'session_bad_500_recovery_check',
          tenantId: record.tenantId,
          socketId,
          attempt: record.badSessionRetries,
          maxAttempts: BAD_SESSION_MAX_RETRIES,
          credsRecovery,
          errorMessage: detail.message ?? null,
          errorData: detail.data ?? null,
        });

        if (credsRecovery !== 'unrecoverable' && record.badSessionRetries <= BAD_SESSION_MAX_RETRIES) {
          const delayMs = computeBackoffWithJitterMs(record.badSessionRetries, 5_000, 120_000);
          record.status = 'DISCONNECTED';
          record.qrDataUrl = null;
          record.pairingCode = null;
          record.lastError = `WhatsApp reported badSession (close_500, attempt ${record.badSessionRetries}/${BAD_SESSION_MAX_RETRIES}). Preserving keys and retrying in ${Math.round(delayMs / 1000)}s.`;
          record.updatedAt = nowIso;
          this.emitter?.emitDisconnected(record.tenantId, 'bad_session_retrying');
          this.emitStatus(record);

          record.reconnectTimer = setTimeout(() => {
            void this.runSerializedInit(record.tenantId, {
              forceNew: false,
              bypassGuard: true,
              preserveDir: true,
              isReconnect: true,
            }).catch((err) => {
              logEvent('error', {
                event: 'bad_session_retry_failed',
                tenantId: record.tenantId,
                error: (err as Error).message,
              });
            });
          }, delayMs);
          return;
        }

        const archived = archiveSessionDir(
          this.sessionsRoot,
          record.sessionDir,
          record.tenantId,
          'bad_session_500_exhausted'
        );
        logEvent('error', {
          event: 'session_bad_500_exhausted_archived',
          tenantId: record.tenantId,
          socketId,
          attempts: record.badSessionRetries,
          archivedTo: archived,
        });
        record.lock?.release();
        record.lock = null;
        record.status = 'FAILED';
        record.phoneNumber = null;
        record.qrDataUrl = null;
        record.pairingCode = null;
        record.lastError =
          'WhatsApp session recovery failed after repeated close_500 errors. Session archived for forensics — generate a new QR code or pairing code to re-link.';
        record.updatedAt = nowIso;
        this.emitter?.emitDisconnected(record.tenantId, 'bad_session');
        this.emitStatus(record);
        return;
      }

      // 5. Transient disconnects (428 connectionClosed, 408 timedOut/connectionLost, 503 unavailableService, etc.)
      const reason = statusCode ? `close_${statusCode}` : 'connection_closed';
      const isRegistered = Boolean(
        record.auth?.state.creds.registered ||
          record.auth?.state.creds.account ||
          hasRecoverableSession(record.sessionDir)
      );
      const wasWaitingScan = record.status === 'QR_READY' || record.status === 'CODE_READY';

      record.status = 'DISCONNECTED';
      record.qrDataUrl = null;
      record.pairingCode = null;
      record.updatedAt = nowIso;

      if (isRegistered) {
        record.transientRetries += 1;
        if (record.transientRetries <= TRANSIENT_MAX_RETRIES) {
          const delayMs = computeBackoffWithJitterMs(record.transientRetries, 3_000, 300_000);
          record.lastError = `Disconnected (${reason}). Reconnecting in ${Math.round(delayMs / 1000)}s (attempt ${record.transientRetries}/${TRANSIENT_MAX_RETRIES}).`;
          this.emitter?.emitDisconnected(record.tenantId, reason);
          this.emitStatus(record);

          record.reconnectTimer = setTimeout(() => {
            void this.runSerializedInit(record.tenantId, {
              forceNew: false,
              bypassGuard: true,
              preserveDir: true,
              isReconnect: true,
            }).catch((err) => {
              logEvent('error', {
                event: 'transient_reconnect_failed',
                tenantId: record.tenantId,
                error: (err as Error).message,
              });
            });
          }, delayMs);
        } else {
          record.lastError = `Disconnected (${reason}) after ${TRANSIENT_MAX_RETRIES} reconnect attempts. Click Refresh/Reconnect when network recovers.`;
          logEvent('error', {
            event: 'transient_reconnect_cap_reached',
            tenantId: record.tenantId,
            socketId,
            attempts: record.transientRetries,
            reason,
          });
          this.emitter?.emitDisconnected(record.tenantId, reason);
          this.emitStatus(record);
        }
      } else {
        record.lastError =
          statusCode === DisconnectReason.timedOut || statusCode === 408 || wasWaitingScan
            ? 'QR / pairing timed out before linking. Click "Generate QR Code" to try again.'
            : `Disconnected (${reason})`;
        archiveSessionDir(this.sessionsRoot, record.sessionDir, record.tenantId, 'unregistered_closed');
        this.emitter?.emitDisconnected(record.tenantId, reason);
        this.emitStatus(record);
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

    await this.runSerializedInit(safeId, { forceNew: true, bypassGuard: true });
    record = this.sessions.get(safeId);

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
      logEvent('error', {
        event: 'pairing_code_error',
        tenantId: safeId,
        error: (err as Error).message,
      });
      throw err;
    }
  }

  /**
   * Sends a text message and/or attachments via a per-tenant serialized gate with rate limiting.
   * Never logs customer phone numbers or message body.
   */
  async sendMessage(
    tenantId: string = DEFAULT_TENANT_ID,
    input: SendMessageInput
  ): Promise<SendMessageResult> {
    const safeId = sanitizeTenantId(tenantId);
    const record = this.sessions.get(safeId);
    if (!record || !this.isConnected(safeId) || !record.sock) {
      return {
        success: false,
        error: 'WhatsApp session is not connected',
        notConnected: true,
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

    const runSend = async (): Promise<SendMessageResult> => {
      if (!this.isConnected(safeId) || !record.sock) {
        return {
          success: false,
          error: 'WhatsApp session is not connected',
          notConnected: true,
        };
      }

      // Per-minute rate cap check (sliding 60s window)
      record.sendTimestampsMs = this.pruneOldTimestamps(record.sendTimestampsMs, ONE_MINUTE_MS);
      if (record.sendTimestampsMs.length >= MAX_SENDS_PER_MINUTE) {
        return {
          success: false,
          error: `Per-minute send limit reached (${MAX_SENDS_PER_MINUTE}/min); deferred`,
          rateLimited: true,
        };
      }

      // Minimum inter-send pacing + small jitter across HTTP /send and outbox
      const sinceLast = Date.now() - record.lastSendFinishedMs;
      if (record.lastSendFinishedMs > 0 && sinceLast < MIN_SEND_GAP_MS) {
        const waitMs = MIN_SEND_GAP_MS - sinceLast + Math.floor(Math.random() * 400);
        await new Promise((r) => setTimeout(r, waitMs));
      }

      if (!this.isConnected(safeId) || !record.sock) {
        return {
          success: false,
          error: 'WhatsApp session closed before dispatch',
          notConnected: true,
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

            const resolvedMime = (att.mimetype || contentType || 'application/octet-stream')
              .split(';')[0]
              .trim();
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
          const nowMs = Date.now();
          record.lastSendFinishedMs = nowMs;
          record.sendTimestampsMs.push(nowMs);
          record.lastMessageSentAt = new Date(nowMs).toISOString();
          return { success: true, messageId: lastMsgId };
        }

        const sent = await sock.sendMessage(targetJid, { text: captionText });
        const nowMs = Date.now();
        record.lastSendFinishedMs = nowMs;
        record.sendTimestampsMs.push(nowMs);
        record.lastMessageSentAt = new Date(nowMs).toISOString();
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
    };

    const next = record.sendTail.then(runSend, runSend);
    record.sendTail = next.then(
      () => undefined,
      () => undefined
    );
    return next;
  }

  /**
   * Disconnects the active socket and optionally archives & unlinks persisted credentials.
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
          // Proceed with local archive even if remote logout fails
        }
      }
      await this.teardownSocket(record);
      record.lock?.release();
      this.sessions.delete(safeId);
    }

    if (wipeAuth) {
      const archived = archiveSessionDir(this.sessionsRoot, sessionDir, safeId, 'manual_unlink');
      logEvent('info', {
        event: 'session_manual_unlink',
        tenantId: safeId,
        archivedTo: archived,
      });
    }

    this.emitter?.emitDisconnected(safeId, wipeAuth ? 'manual_wipe' : 'manual_disconnect');
    const payload = this.getStatus(safeId);
    this.emitter?.emitStatus(safeId, payload);
    return payload;
  }

  /**
   * Gracefully flushes auth writes, closes sockets cleanly, and releases process locks.
   */
  async shutdownAll(): Promise<void> {
    for (const record of this.sessions.values()) {
      this.clearTimers(record);
      record.epoch += 1;
      await this.teardownSocket(record);
      record.lock?.release();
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
        record.epoch += 1;
        void this.teardownSocket(record).finally(() => {
          record.status = 'FAILED';
          record.qrDataUrl = null;
          record.pairingCode = null;
          record.lastError = 'Startup watchdog timeout (45s)';
          record.lastDisconnectCode = 'watchdog_timeout';
          record.lastDisconnectAt = new Date().toISOString();
          record.disconnectedSince = record.disconnectedSince ?? record.lastDisconnectAt;
          record.updatedAt = record.lastDisconnectAt;
          logEvent('error', {
            event: 'session_watchdog_timeout',
            tenantId: record.tenantId,
            socketId: `${record.tenantId}#${activeEpoch}`,
          });
          this.emitStatus(record);
        });
      }
    }, STARTUP_WATCHDOG_MS);
    record.watchdogTimer.unref();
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
    if (record.stableOpenTimer) {
      clearTimeout(record.stableOpenTimer);
      record.stableOpenTimer = null;
    }
  }

  private async teardownSocket(record: SessionRecord): Promise<void> {
    if (record.auth) {
      await record.auth.flush().catch((err) => {
        logEvent('error', {
          event: 'auth_flush_on_teardown_error',
          tenantId: record.tenantId,
          error: (err as Error).message,
        });
      });
    }

    const sock = record.sock;
    record.sock = null;
    if (!sock) return;

    try {
      sock.ev.removeAllListeners('creds.update');
      sock.ev.removeAllListeners('messages.update');
      sock.ev.removeAllListeners('connection.update');
    } catch {
      // Ignore listener removal errors
    }

    try {
      sock.end(undefined);
    } catch {
      // Ignore socket close errors
    }
  }

  private pruneOldTimestamps(list: number[], windowMs: number): number[] {
    const cutoff = Date.now() - windowMs;
    return list.filter((ts) => ts >= cutoff);
  }

  private emitStatus(record: SessionRecord): void {
    this.emitter?.emitStatus(record.tenantId, this.toPayload(record));
  }

  private toPayload(record: SessionRecord): SessionStatusPayload {
    record.reconnectTimestampsMs = this.pruneOldTimestamps(record.reconnectTimestampsMs, ONE_HOUR_MS);
    return {
      tenantId: record.tenantId,
      status: record.status,
      phoneNumber: record.phoneNumber,
      qrDataUrl: record.qrDataUrl,
      pairingCode: record.pairingCode,
      lastError: record.lastError,
      updatedAt: record.updatedAt,
      lastDisconnectCode: record.lastDisconnectCode,
      lastDisconnectAt: record.lastDisconnectAt,
      disconnectedSince: record.disconnectedSince,
      lastMessageSentAt: record.lastMessageSentAt,
      sessionAgeSeconds: record.auth?.getCredsAgeSeconds() ?? null,
      reconnectCountLastHour: record.reconnectTimestampsMs.length,
    };
  }
}
