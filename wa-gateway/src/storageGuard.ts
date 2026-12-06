import crypto from 'node:crypto';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { logEvent } from './logger.js';

export interface StorageCheckResult {
  sessionsRoot: string;
  writable: boolean;
  mountVerified: boolean;
  mountPlatformSupported: boolean;
  mountPoint: string | null;
  fsType: string | null;
  freeBytes: number | null;
  totalBytes: number | null;
  freeMb: number | null;
  warnings: string[];
}

export interface GatewayMetaState {
  restartCount: number;
  lastStartedAt: string;
  lastPid: number;
  lastHostname: string;
  previousStopReason: string | null;
  previousStoppedAt: string | null;
}

interface LockFilePayload {
  instanceId: string;
  pid: number;
  hostname: string;
  containerId: string;
  startedAt: string;
  heartbeatAt: string;
}

const META_FILE = '.gateway_meta.json';
const LOCK_STALE_MS = 25_000;
const HEARTBEAT_INTERVAL_MS = 5_000;
const MAX_ARCHIVES_PER_TENANT = 10;

export class SessionLockConflictError extends Error {
  constructor(message: string) {
    super(message);
    this.name = 'SessionLockConflictError';
  }
}

function writeFileSyncAtomic(filePath: string, content: string): void {
  const tmpPath = `${filePath}.tmp.${process.pid}.${Date.now()}`;
  const fd = fs.openSync(tmpPath, 'w', 0o600);
  try {
    fs.writeFileSync(fd, content, 'utf8');
    fs.fsyncSync(fd);
  } finally {
    fs.closeSync(fd);
  }
  fs.renameSync(tmpPath, filePath);
}

function getContainerMarker(): string {
  if (process.platform !== 'linux') {
    return `${os.hostname()}:${process.platform}`;
  }
  try {
    const cgroup = fs.readFileSync('/proc/self/cgroup', 'utf8');
    const match = cgroup.match(/([a-f0-9]{12,64})/i);
    if (match?.[1]) return match[1].slice(0, 16);
  } catch {
    // Ignore
  }
  try {
    const mountinfo = fs.readFileSync('/proc/self/mountinfo', 'utf8');
    const match = mountinfo.match(/\/docker\/containers\/([a-f0-9]{12,64})/i);
    if (match?.[1]) return match[1].slice(0, 16);
  } catch {
    // Ignore
  }
  return os.hostname();
}

function isPidAlive(pid: number): boolean {
  if (!Number.isInteger(pid) || pid <= 0) return false;
  try {
    process.kill(pid, 0);
    return true;
  } catch (err) {
    const code = (err as NodeJS.ErrnoException)?.code;
    return code === 'EPERM';
  }
}

function inspectLinuxMount(targetPath: string): {
  supported: boolean;
  mountPoint: string | null;
  fsType: string | null;
  isOverlayRoot: boolean;
} {
  if (process.platform !== 'linux' || !fs.existsSync('/proc/mounts')) {
    return { supported: false, mountPoint: null, fsType: null, isOverlayRoot: false };
  }

  try {
    const resolved = fs.realpathSync(targetPath);
    const lines = fs.readFileSync('/proc/mounts', 'utf8').split('\n');
    let bestMount: string | null = null;
    let bestFs: string | null = null;

    for (const line of lines) {
      if (!line.trim()) continue;
      const parts = line.split(' ');
      if (parts.length < 3) continue;
      const mountPoint = parts[1].replace(/\\040/g, ' ');
      const fsType = parts[2];
      const matches =
        resolved === mountPoint ||
        mountPoint === '/' ||
        resolved.startsWith(mountPoint.endsWith('/') ? mountPoint : `${mountPoint}/`);
      if (matches && (!bestMount || mountPoint.length > bestMount.length)) {
        bestMount = mountPoint;
        bestFs = fsType;
      }
    }

    const isOverlayRoot = bestMount === '/' || bestFs === 'overlay';
    return {
      supported: true,
      mountPoint: bestMount,
      fsType: bestFs,
      isOverlayRoot,
    };
  } catch {
    return { supported: false, mountPoint: null, fsType: null, isOverlayRoot: false };
  }
}

/**
 * Verifies the session root directory exists, is writable with fsync,
 * inspects free disk space, and warns/fails if running on ephemeral container overlayfs.
 */
export function verifySessionsStorage(
  sessionsRoot: string,
  requireMount = false
): StorageCheckResult {
  const absRoot = path.resolve(sessionsRoot);
  fs.mkdirSync(absRoot, { recursive: true });

  const probePath = path.join(absRoot, `.write_probe.${process.pid}.${Date.now()}`);
  const fd = fs.openSync(probePath, 'w', 0o600);
  try {
    fs.writeFileSync(fd, 'ok', 'utf8');
    fs.fsyncSync(fd);
  } finally {
    fs.closeSync(fd);
  }
  fs.unlinkSync(probePath);

  let freeBytes: number | null = null;
  let totalBytes: number | null = null;
  let freeMb: number | null = null;
  try {
    const statfs = fs.statfsSync(absRoot);
    freeBytes = Number(statfs.bavail) * Number(statfs.bsize);
    totalBytes = Number(statfs.blocks) * Number(statfs.bsize);
    freeMb = Math.round((freeBytes / (1024 * 1024)) * 10) / 10;
  } catch {
    // Ignore on platforms where statfsSync fails
  }

  const mountInfo = inspectLinuxMount(absRoot);
  const warnings: string[] = [];

  if (mountInfo.supported && mountInfo.isOverlayRoot) {
    const msg = `Sessions path "${absRoot}" is on "${mountInfo.mountPoint}" (${mountInfo.fsType}), not a dedicated volume/bind mount. Container rebuilds can lose WhatsApp keys!`;
    warnings.push(msg);
    if (requireMount) {
      throw new Error(`WA_REQUIRE_MOUNT=true: ${msg}`);
    }
  }

  if (freeMb !== null && freeMb < 256) {
    warnings.push(`Low free disk space on "${absRoot}": ${freeMb} MB remaining`);
  }

  const mountVerified = !mountInfo.supported || !mountInfo.isOverlayRoot;

  return {
    sessionsRoot: absRoot,
    writable: true,
    mountVerified,
    mountPlatformSupported: mountInfo.supported,
    mountPoint: mountInfo.mountPoint,
    fsType: mountInfo.fsType,
    freeBytes,
    totalBytes,
    freeMb,
    warnings,
  };
}

export function recordProcessStartupMeta(sessionsRoot: string): GatewayMetaState {
  const absRoot = path.resolve(sessionsRoot);
  const metaPath = path.join(absRoot, META_FILE);
  let prev: Partial<GatewayMetaState> = {};

  if (fs.existsSync(metaPath)) {
    try {
      prev = JSON.parse(fs.readFileSync(metaPath, 'utf8')) as Partial<GatewayMetaState>;
    } catch {
      prev = {};
    }
  }

  const next: GatewayMetaState = {
    restartCount: (typeof prev.restartCount === 'number' ? prev.restartCount : 0) + 1,
    lastStartedAt: new Date().toISOString(),
    lastPid: process.pid,
    lastHostname: os.hostname(),
    previousStopReason: typeof prev.previousStopReason === 'string' ? prev.previousStopReason : null,
    previousStoppedAt: typeof prev.previousStoppedAt === 'string' ? prev.previousStoppedAt : null,
  };

  writeFileSyncAtomic(metaPath, JSON.stringify(next, null, 2));
  return next;
}

export function recordProcessStopMeta(sessionsRoot: string, reason: string): void {
  const absRoot = path.resolve(sessionsRoot);
  const metaPath = path.join(absRoot, META_FILE);
  let prev: Partial<GatewayMetaState> = {};

  if (fs.existsSync(metaPath)) {
    try {
      prev = JSON.parse(fs.readFileSync(metaPath, 'utf8')) as Partial<GatewayMetaState>;
    } catch {
      prev = {};
    }
  }

  const next: GatewayMetaState = {
    restartCount: typeof prev.restartCount === 'number' ? prev.restartCount : 1,
    lastStartedAt: typeof prev.lastStartedAt === 'string' ? prev.lastStartedAt : new Date().toISOString(),
    lastPid: process.pid,
    lastHostname: os.hostname(),
    previousStopReason: reason,
    previousStoppedAt: new Date().toISOString(),
  };

  try {
    writeFileSyncAtomic(metaPath, JSON.stringify(next, null, 2));
  } catch (err) {
    logEvent('warn', {
      event: 'meta_stop_write_failed',
      error: (err as Error).message,
    });
  }
}

/**
 * Moves/archives a session directory into `<sessionsRoot>/archives/` instead of deleting evidence.
 */
export function archiveSessionDir(
  sessionsRoot: string,
  sessionDir: string,
  tenantId: string,
  reason: string
): string | null {
  if (!fs.existsSync(sessionDir)) return null;
  const entries = fs.readdirSync(sessionDir);
  if (entries.length === 0) return null;

  const absRoot = path.resolve(sessionsRoot);
  const archivesDir = path.join(absRoot, 'archives');
  fs.mkdirSync(archivesDir, { recursive: true });

  const safeReason = reason.replace(/[^a-zA-Z0-9_-]/g, '_');
  const stamp = new Date().toISOString().replace(/[:.]/g, '-');
  const targetDir = path.join(archivesDir, `session_${tenantId}_${safeReason}_${stamp}`);

  try {
    fs.renameSync(sessionDir, targetDir);
  } catch {
    fs.cpSync(sessionDir, targetDir, { recursive: true });
    fs.rmSync(sessionDir, { recursive: true, force: true });
  }

  // Prune older archives beyond retention cap so disk never fills indefinitely
  try {
    const prefix = `session_${tenantId}_`;
    const allArchives = fs
      .readdirSync(archivesDir, { withFileTypes: true })
      .filter((d) => d.isDirectory() && d.name.startsWith(prefix))
      .map((d) => ({
        name: d.name,
        fullPath: path.join(archivesDir, d.name),
        mtimeMs: fs.statSync(path.join(archivesDir, d.name)).mtimeMs,
      }))
      .sort((a, b) => b.mtimeMs - a.mtimeMs);

    for (const stale of allArchives.slice(MAX_ARCHIVES_PER_TENANT)) {
      fs.rmSync(stale.fullPath, { recursive: true, force: true });
    }
  } catch {
    // Non-fatal archive pruning error
  }

  return targetDir;
}

/**
 * Per-tenant process/container lock file with heartbeat so two containers or processes
 * can never run Baileys concurrently against the same session folder.
 */
export class SessionProcessLock {
  private readonly lockPath: string;
  private readonly instanceId = crypto.randomUUID();
  private readonly containerId = getContainerMarker();
  private heartbeatTimer: NodeJS.Timeout | null = null;
  private acquired = false;

  constructor(
    private readonly sessionsRoot: string,
    private readonly tenantId: string
  ) {
    this.lockPath = path.join(path.resolve(sessionsRoot), `.gateway_${tenantId}.lock`);
  }

  acquire(): void {
    if (this.acquired) return;
    fs.mkdirSync(path.resolve(this.sessionsRoot), { recursive: true });

    const payload: LockFilePayload = {
      instanceId: this.instanceId,
      pid: process.pid,
      hostname: os.hostname(),
      containerId: this.containerId,
      startedAt: new Date().toISOString(),
      heartbeatAt: new Date().toISOString(),
    };

    try {
      const fd = fs.openSync(this.lockPath, 'wx', 0o600);
      try {
        fs.writeFileSync(fd, JSON.stringify(payload, null, 2), 'utf8');
        fs.fsyncSync(fd);
      } finally {
        fs.closeSync(fd);
      }
      this.acquired = true;
      this.startHeartbeat();
      return;
    } catch (err) {
      if ((err as NodeJS.ErrnoException)?.code !== 'EEXIST') {
        throw err;
      }
    }

    // Lock file already exists — inspect whether holder is still alive
    let existing: Partial<LockFilePayload> | null = null;
    try {
      existing = JSON.parse(fs.readFileSync(this.lockPath, 'utf8')) as Partial<LockFilePayload>;
    } catch {
      existing = null;
    }

    if (existing && existing.instanceId !== this.instanceId) {
      const hbMs = existing.heartbeatAt ? Date.parse(existing.heartbeatAt) : 0;
      const ageMs = Number.isFinite(hbMs) && hbMs > 0 ? Date.now() - hbMs : Number.POSITIVE_INFINITY;
      const sameContainer =
        existing.containerId === this.containerId && existing.hostname === os.hostname();

      if (ageMs < LOCK_STALE_MS) {
        if (!sameContainer) {
          throw new SessionLockConflictError(
            `Another wa-gateway container/host holds session "${this.tenantId}" (hostname=${existing.hostname}, pid=${existing.pid}, container=${existing.containerId}, heartbeatAgeMs=${Math.round(ageMs)})`
          );
        }
        if (typeof existing.pid === 'number' && existing.pid !== process.pid && isPidAlive(existing.pid)) {
          throw new SessionLockConflictError(
            `Another wa-gateway process holds session "${this.tenantId}" (pid=${existing.pid}, heartbeatAgeMs=${Math.round(ageMs)})`
          );
        }
      }

      logEvent('warn', {
        event: 'session_lock_stale_reclaimed',
        tenantId: this.tenantId,
        previousPid: existing.pid,
        previousHostname: existing.hostname,
        previousContainerId: existing.containerId,
        heartbeatAgeMs: Number.isFinite(ageMs) ? Math.round(ageMs) : null,
      });
    }

    writeFileSyncAtomic(this.lockPath, JSON.stringify(payload, null, 2));
    this.acquired = true;
    this.startHeartbeat();
  }

  release(): void {
    if (this.heartbeatTimer) {
      clearInterval(this.heartbeatTimer);
      this.heartbeatTimer = null;
    }
    if (!this.acquired) return;
    this.acquired = false;
    try {
      if (fs.existsSync(this.lockPath)) {
        const current = JSON.parse(fs.readFileSync(this.lockPath, 'utf8')) as Partial<LockFilePayload>;
        if (current.instanceId === this.instanceId) {
          fs.unlinkSync(this.lockPath);
        }
      }
    } catch {
      // Best-effort unlock
    }
  }

  isHeld(): boolean {
    return this.acquired;
  }

  private startHeartbeat(): void {
    if (this.heartbeatTimer) clearInterval(this.heartbeatTimer);
    this.heartbeatTimer = setInterval(() => {
      if (!this.acquired) return;
      try {
        const payload: LockFilePayload = {
          instanceId: this.instanceId,
          pid: process.pid,
          hostname: os.hostname(),
          containerId: this.containerId,
          startedAt: new Date().toISOString(),
          heartbeatAt: new Date().toISOString(),
        };
        if (fs.existsSync(this.lockPath)) {
          try {
            const current = JSON.parse(fs.readFileSync(this.lockPath, 'utf8')) as Partial<LockFilePayload>;
            if (current.instanceId === this.instanceId && current.startedAt) {
              payload.startedAt = current.startedAt;
            }
          } catch {
            // Overwrite with current instance lock
          }
        }
        writeFileSyncAtomic(this.lockPath, JSON.stringify(payload, null, 2));
      } catch (err) {
        logEvent('warn', {
          event: 'session_lock_heartbeat_failed',
          tenantId: this.tenantId,
          error: (err as Error).message,
        });
      }
    }, HEARTBEAT_INTERVAL_MS);
    this.heartbeatTimer.unref();
  }
}
