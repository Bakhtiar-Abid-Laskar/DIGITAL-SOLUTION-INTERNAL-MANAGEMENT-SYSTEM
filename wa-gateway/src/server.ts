import http from 'node:http';
import os from 'node:os';
import { createClient } from '@supabase/supabase-js';
import express, { type NextFunction, type Request, type Response } from 'express';
import { DEFAULT_TENANT_ID, timingSafeSecretEquals } from './helpers.js';
import { getMemorySummaryMb, logEvent } from './logger.js';
import { OutboxWorker } from './outbox.js';
import { type AttachmentInput, WhatsAppService } from './session.js';
import { attachSocketServer } from './socket.js';
import {
  SessionLockConflictError,
  recordProcessStartupMeta,
  recordProcessStopMeta,
  verifySessionsStorage,
  type GatewayMetaState,
  type StorageCheckResult,
} from './storageGuard.js';

const PORT = Number(process.env.PORT || 4000);
const WA_GATEWAY_SECRET = process.env.WA_GATEWAY_SECRET?.trim() || '';
const SUPABASE_URL = process.env.SUPABASE_URL?.trim() || '';
const SUPABASE_SERVICE_ROLE_KEY = process.env.SUPABASE_SERVICE_ROLE_KEY?.trim() || '';
const ADMIN_ORIGIN_RAW = process.env.ADMIN_ORIGIN?.trim() || '';
const SESSIONS_DIR = process.env.WA_SESSIONS_DIR?.trim() || '/data/.wa_sessions';
const REQUIRE_MOUNT = process.env.WA_REQUIRE_MOUNT === 'true';

if (!WA_GATEWAY_SECRET) {
  console.error('[wa-gateway] FATAL: WA_GATEWAY_SECRET environment variable is required.');
  process.exit(1);
}
if (!SUPABASE_URL || !SUPABASE_SERVICE_ROLE_KEY) {
  console.error('[wa-gateway] FATAL: SUPABASE_URL and SUPABASE_SERVICE_ROLE_KEY are required.');
  process.exit(1);
}

const allowedOrigins = ADMIN_ORIGIN_RAW.split(',')
  .map((o) => o.trim())
  .filter(Boolean);

const supabase = createClient(SUPABASE_URL, SUPABASE_SERVICE_ROLE_KEY);
const whatsappService = new WhatsAppService(SESSIONS_DIR);
const outboxWorker = new OutboxWorker({
  supabase,
  supabaseUrl: SUPABASE_URL,
  serviceRoleKey: SUPABASE_SERVICE_ROLE_KEY,
  whatsappService,
  tenantId: DEFAULT_TENANT_ID,
});

whatsappService.setMessagesUpdateHandler((updates) => outboxWorker.handleMessagesUpdate(updates));
whatsappService.setConnectedHandler(() => outboxWorker.triggerPoll());

let storageCheckResult: StorageCheckResult | null = null;
let gatewayMeta: GatewayMetaState | null = null;

const app = express();
app.use(express.json({ limit: '5mb' }));

// Strict CORS limited to configured ADMIN_ORIGIN values
app.use((req: Request, res: Response, next: NextFunction) => {
  const origin = req.headers.origin;
  if (origin) {
    if (!allowedOrigins.includes(origin)) {
      res.status(403).json({ error: 'CORS origin not allowed' });
      return;
    }
    res.setHeader('Access-Control-Allow-Origin', origin);
    res.setHeader('Vary', 'Origin');
    res.setHeader('Access-Control-Allow-Credentials', 'true');
    res.setHeader('Access-Control-Allow-Headers', 'Content-Type, x-gateway-secret');
    res.setHeader('Access-Control-Allow-Methods', 'GET, POST, OPTIONS');
  }
  if (req.method === 'OPTIONS') {
    res.status(204).end();
    return;
  }
  next();
});

app.get('/health', (_req: Request, res: Response) => {
  const commit = process.env.APP_COMMIT_SHA || process.env.RAILWAY_GIT_COMMIT_SHA || null;
  const snapshot = whatsappService.getHealthSnapshot(DEFAULT_TENANT_ID);
  const mem = getMemorySummaryMb();

  res.status(200).json({
    ok: true,
    service: 'wa-gateway',
    commit: commit ? commit.slice(0, 7) : null,
    pid: process.pid,
    hostname: os.hostname(),
    uptimeSeconds: Math.floor(process.uptime()),
    connected: snapshot.connected,
    status: snapshot.status,
    lastMessageSentAt: snapshot.lastMessageSentAt,
    sessionAgeSeconds: snapshot.sessionAgeSeconds,
    reconnectCountLastHour: snapshot.reconnectCountLastHour,
    lastDisconnectCode: snapshot.lastDisconnectCode,
    lastDisconnectAt: snapshot.lastDisconnectAt,
    disconnectedSince: snapshot.disconnectedSince,
    lastError: snapshot.lastError,
    restartCount: gatewayMeta?.restartCount ?? null,
    storageMounted: storageCheckResult?.mountVerified ?? null,
    diskFreeMb: storageCheckResult?.freeMb ?? null,
    memoryRssMb: mem.rssMb,
    memoryHeapUsedMb: mem.heapUsedMb,
  });
});

// Shared-secret authentication on every endpoint below
function requireGatewaySecret(req: Request, res: Response, next: NextFunction): void {
  const provided = req.header('x-gateway-secret');
  if (!timingSafeSecretEquals(provided, WA_GATEWAY_SECRET)) {
    res.status(401).json({ error: 'Unauthorized' });
    return;
  }
  next();
}

app.use(requireGatewaySecret);

app.get('/status', (_req: Request, res: Response) => {
  res.json(whatsappService.getStatus(DEFAULT_TENANT_ID));
});

app.post('/connect', (req: Request, res: Response) => {
  const forceNew = Boolean(req.body?.forceNew ?? req.body?.force);
  void whatsappService.initializeSession(DEFAULT_TENANT_ID, forceNew).catch((err) => {
    logEvent('error', {
      event: 'http_connect_init_error',
      tenantId: DEFAULT_TENANT_ID,
      forceNew,
      error: (err as Error).message,
    });
  });
  res.status(202).json(whatsappService.getStatus(DEFAULT_TENANT_ID));
});

app.post('/pair-code', async (req: Request, res: Response) => {
  const phoneNumber = typeof req.body?.phoneNumber === 'string' ? req.body.phoneNumber : '';
  if (!phoneNumber.trim()) {
    res.status(400).json({ error: 'phoneNumber is required' });
    return;
  }
  try {
    const status = await whatsappService.requestPairingCode(DEFAULT_TENANT_ID, phoneNumber);
    res.json(status);
  } catch (err) {
    const code = err instanceof SessionLockConflictError ? 409 : 400;
    res.status(code).json({ error: (err as Error).message });
  }
});

app.post('/send', async (req: Request, res: Response) => {
  const phone = typeof req.body?.phone === 'string' ? req.body.phone : '';
  const message = typeof req.body?.message === 'string' ? req.body.message : '';
  const attachments = Array.isArray(req.body?.attachments)
    ? (req.body.attachments as AttachmentInput[])
    : undefined;

  if (!phone.trim() || (!message.trim() && (!attachments || attachments.length === 0))) {
    res.status(400).json({ error: 'phone and message (or attachments) are required' });
    return;
  }

  const result = await whatsappService.sendMessage(DEFAULT_TENANT_ID, {
    phone,
    message,
    attachments,
  });

  if (!result.success) {
    const statusCode = result.permanentFailure
      ? 422
      : result.rateLimited
        ? 429
        : result.notConnected
          ? 503
          : 502;
    res.status(statusCode).json(result);
    return;
  }
  res.json(result);
});

app.post('/disconnect', async (req: Request, res: Response) => {
  const wipeAuth = Boolean(req.body?.wipeAuth);
  try {
    const status = await whatsappService.disconnect(DEFAULT_TENANT_ID, wipeAuth);
    res.json(status);
  } catch (err) {
    res.status(500).json({ error: (err as Error).message });
  }
});

const httpServer = http.createServer(app);
attachSocketServer({
  httpServer,
  allowedOrigins,
  supabase,
  whatsappService,
});

async function start(): Promise<void> {
  storageCheckResult = verifySessionsStorage(SESSIONS_DIR, REQUIRE_MOUNT);
  whatsappService.setStorageCheckResult(storageCheckResult);
  gatewayMeta = recordProcessStartupMeta(SESSIONS_DIR);

  const mem = getMemorySummaryMb();
  logEvent('info', {
    event: 'process_start',
    nodeVersion: process.version,
    platform: process.platform,
    arch: process.arch,
    sessionsDir: storageCheckResult.sessionsRoot,
    mountVerified: storageCheckResult.mountVerified,
    mountPoint: storageCheckResult.mountPoint,
    fsType: storageCheckResult.fsType,
    diskFreeMb: storageCheckResult.freeMb,
    restartCount: gatewayMeta.restartCount,
    previousStopReason: gatewayMeta.previousStopReason,
    previousStoppedAt: gatewayMeta.previousStoppedAt,
    memoryRssMb: mem.rssMb,
    memoryHeapUsedMb: mem.heapUsedMb,
  });

  for (const warning of storageCheckResult.warnings) {
    logEvent('warn', {
      event: 'storage_warning',
      message: warning,
    });
  }

  await whatsappService.restoreSavedSessions(gatewayMeta.restartCount);
  outboxWorker.start();
  httpServer.listen(PORT, () => {
    logEvent('info', {
      event: 'http_listening',
      port: PORT,
    });
  });
}

let shuttingDown = false;

async function shutdown(signal: string): Promise<void> {
  if (shuttingDown) return;
  shuttingDown = true;

  logEvent('info', {
    event: 'process_shutdown_start',
    signal,
  });
  recordProcessStopMeta(SESSIONS_DIR, signal);

  const forceExitTimer = setTimeout(() => {
    logEvent('warn', {
      event: 'process_shutdown_timeout',
      signal,
    });
    process.exit(1);
  }, 25_000);
  forceExitTimer.unref();

  await outboxWorker.drainAndStop(10_000);
  await whatsappService.shutdownAll();

  httpServer.close(() => {
    clearTimeout(forceExitTimer);
    logEvent('info', {
      event: 'process_shutdown_complete',
      signal,
    });
    process.exit(0);
  });
}

process.on('SIGTERM', () => void shutdown('SIGTERM'));
process.on('SIGINT', () => void shutdown('SIGINT'));
process.on('unhandledRejection', (reason) => {
  const err = reason instanceof Error ? reason : new Error(String(reason));
  logEvent('error', {
    event: 'unhandled_rejection',
    error: err.message,
    stack: err.stack,
  });
});
process.on('uncaughtException', (err) => {
  logEvent('error', {
    event: 'uncaught_exception',
    error: err.message,
    stack: err.stack,
  });
  void shutdown('uncaughtException');
});

void start().catch((err) => {
  logEvent('error', {
    event: 'process_startup_failure',
    error: (err as Error).message,
    stack: (err as Error).stack,
  });
  process.exit(1);
});
