import fs from 'node:fs';
import fsp from 'node:fs/promises';
import path from 'node:path';
import {
  BufferJSON,
  initAuthCreds,
  proto,
  type AuthenticationCreds,
  type AuthenticationState,
  type SignalDataSet,
  type SignalDataTypeMap,
  type SignalKeyStore,
} from '@whiskeysockets/baileys';
import { logEvent } from './logger.js';

export type CredsStartupBanner = 'loaded' | 'restored_from_backup' | 'empty' | 'corrupt';

export interface SessionDirInspection {
  sessionDir: string;
  fileCount: number;
  totalBytes: number;
  lastModifiedIso: string | null;
  credsStatus: 'valid' | 'missing' | 'corrupt';
  credsRegistered: boolean;
  credsCreatedAtIso: string | null;
  backupCount: number;
  tmpFilesCleaned: number;
}

export interface AtomicAuthHandle {
  state: AuthenticationState;
  startupBanner: CredsStartupBanner;
  inspection: SessionDirInspection;
  saveCreds: (immediate?: boolean) => Promise<void>;
  scheduleCredsUpdate: (update: Partial<AuthenticationCreds>) => void;
  flush: () => Promise<void>;
  verifyOrRestoreCreds: () => Promise<'ok' | 'restored' | 'unrecoverable'>;
  getCredsAgeSeconds: () => number | null;
}

const BACKUP_DIR_NAME = '.creds_backups';
const CORRUPT_DIR_NAME = '.corrupt';
const BACKUP_COUNT = 3;
const CREDS_DEBOUNCE_MS = 150;
const TYPES_WITH_PREFIX_COLLISIONS = ['sender-key', 'sender-key-memory'] as const;

let tempSeq = 0;

export class CorruptCredsError extends Error {
  constructor(message: string) {
    super(message);
    this.name = 'CorruptCredsError';
  }
}

function fixFileName(file: string): string {
  return file.replace(/\//g, '__').replace(/\\/g, '__').replace(/:/g, '-');
}

function decodeIdForType(type: string, encodedId: string): string {
  if (type === 'sender-key') {
    return encodedId.replace(/--/g, '::');
  }
  if (type === 'app-state-sync-key') {
    return encodedId.replace(/__/g, '/');
  }
  return encodedId;
}

function isCredsStructurallyValid(parsed: unknown): parsed is AuthenticationCreds {
  if (!parsed || typeof parsed !== 'object') return false;
  const obj = parsed as Record<string, unknown>;
  return Boolean(obj.noiseKey && obj.signedIdentityKey && obj.signedPreKey);
}

function tryParseJsonFile<T = unknown>(
  filePath: string
): { ok: true; value: T; raw: string } | { ok: false; missing: boolean; error?: string } {
  if (!fs.existsSync(filePath)) {
    return { ok: false, missing: true };
  }
  try {
    const raw = fs.readFileSync(filePath, 'utf8');
    if (!raw || raw.trim().length < 2) {
      return { ok: false, missing: false, error: 'Empty or truncated file' };
    }
    const parsed = JSON.parse(raw, BufferJSON.reviver) as T;
    return { ok: true, value: parsed, raw };
  } catch (err) {
    return { ok: false, missing: false, error: (err as Error).message };
  }
}

async function atomicWriteRaw(filePath: string, payload: string): Promise<void> {
  tempSeq += 1;
  const tmpPath = `${filePath}.tmp.${process.pid}.${tempSeq}`;
  const fh = await fsp.open(tmpPath, 'w', 0o600);
  try {
    await fh.writeFile(payload, 'utf8');
    await fh.sync();
  } finally {
    await fh.close();
  }
  await fsp.rename(tmpPath, filePath);
}

async function quarantineCorruptFile(
  sessionDir: string,
  filePath: string,
  tenantId: string,
  reason: string
): Promise<string | null> {
  try {
    if (!fs.existsSync(filePath)) return null;
    const corruptDir = path.join(sessionDir, CORRUPT_DIR_NAME);
    await fsp.mkdir(corruptDir, { recursive: true });
    const base = path.basename(filePath);
    const dest = path.join(corruptDir, `${base}.${Date.now()}`);
    await fsp.rename(filePath, dest);
    logEvent('error', {
      event: 'auth_file_quarantined',
      tenantId,
      file: base,
      quarantinePath: dest,
      reason,
    });
    return dest;
  } catch (err) {
    logEvent('error', {
      event: 'auth_file_quarantine_failed',
      tenantId,
      file: path.basename(filePath),
      error: (err as Error).message,
    });
    return null;
  }
}

function getBackupPaths(sessionDir: string): string[] {
  const backupDir = path.join(sessionDir, BACKUP_DIR_NAME);
  const paths: string[] = [];
  for (let i = 1; i <= BACKUP_COUNT; i += 1) {
    paths.push(path.join(backupDir, `creds.bak.${i}.json`));
  }
  paths.push(path.join(sessionDir, 'creds.json.bak'));
  return paths;
}

async function rotateCredsBackupFromExisting(sessionDir: string, currentRaw: string): Promise<void> {
  const backupDir = path.join(sessionDir, BACKUP_DIR_NAME);
  await fsp.mkdir(backupDir, { recursive: true });

  for (let i = BACKUP_COUNT; i >= 2; i -= 1) {
    const src = path.join(backupDir, `creds.bak.${i - 1}.json`);
    const dst = path.join(backupDir, `creds.bak.${i}.json`);
    if (fs.existsSync(src)) {
      const content = await fsp.readFile(src, 'utf8');
      await atomicWriteRaw(dst, content);
    }
  }
  await atomicWriteRaw(path.join(backupDir, 'creds.bak.1.json'), currentRaw);
}

/**
 * Inspects a session directory at startup without mutating auth keys,
 * while cleaning orphaned `.tmp.` files left behind by previous mid-write crashes.
 */
export function inspectSessionDirectory(sessionDir: string, tenantId: string): SessionDirInspection {
  fs.mkdirSync(sessionDir, { recursive: true });

  let fileCount = 0;
  let totalBytes = 0;
  let maxMtimeMs = 0;
  let tmpFilesCleaned = 0;

  const entries = fs.readdirSync(sessionDir, { withFileTypes: true });
  for (const entry of entries) {
    if (!entry.isFile()) continue;
    const full = path.join(sessionDir, entry.name);
    if (entry.name.includes('.tmp')) {
      try {
        fs.unlinkSync(full);
        tmpFilesCleaned += 1;
        logEvent('warn', {
          event: 'auth_stale_tmp_cleaned',
          tenantId,
          file: entry.name,
        });
      } catch {
        // Ignore cleanup failure
      }
      continue;
    }

    try {
      const st = fs.statSync(full);
      fileCount += 1;
      totalBytes += st.size;
      if (st.mtimeMs > maxMtimeMs) {
        maxMtimeMs = st.mtimeMs;
      }
    } catch {
      // Ignore vanished file
    }
  }

  const credsPath = path.join(sessionDir, 'creds.json');
  const parsedCreds = tryParseJsonFile<AuthenticationCreds>(credsPath);
  let credsStatus: 'valid' | 'missing' | 'corrupt' = 'missing';
  let credsRegistered = false;
  let credsCreatedAtIso: string | null = null;

  if (parsedCreds.ok) {
    if (isCredsStructurallyValid(parsedCreds.value)) {
      credsStatus = 'valid';
      credsRegistered = Boolean(parsedCreds.value.registered || parsedCreds.value.account);
    } else {
      credsStatus = 'corrupt';
    }
    try {
      const st = fs.statSync(credsPath);
      const createdMs = st.birthtimeMs > 0 ? st.birthtimeMs : st.ctimeMs;
      credsCreatedAtIso = new Date(createdMs).toISOString();
    } catch {
      credsCreatedAtIso = null;
    }
  } else if (!parsedCreds.missing) {
    credsStatus = 'corrupt';
  }

  const backupCount = getBackupPaths(sessionDir).filter((p) => {
    const res = tryParseJsonFile(p);
    return res.ok && isCredsStructurallyValid(res.value);
  }).length;

  return {
    sessionDir,
    fileCount,
    totalBytes,
    lastModifiedIso: maxMtimeMs > 0 ? new Date(maxMtimeMs).toISOString() : null,
    credsStatus,
    credsRegistered,
    credsCreatedAtIso,
    backupCount,
    tmpFilesCleaned,
  };
}

/**
 * Atomic, serialized, backup-protected multi-file auth state replacing Baileys'
 * non-atomic `useMultiFileAuthState`.
 */
export async function useAtomicMultiFileAuthState(
  sessionDir: string,
  tenantId: string,
  socketId: string
): Promise<AtomicAuthHandle> {
  const inspection = inspectSessionDirectory(sessionDir, tenantId);
  const credsPath = path.join(sessionDir, 'creds.json');

  let writeTail: Promise<void> = Promise.resolve();
  let pendingWrites = 0;
  let debounceTimer: NodeJS.Timeout | null = null;
  let pendingCredsFlushResolvers: Array<() => void> = [];

  const enqueueWrite = <T>(fn: () => Promise<T>): Promise<T> => {
    pendingWrites += 1;
    const run = writeTail.then(fn, fn);
    writeTail = run.then(
      () => undefined,
      () => undefined
    );
    return run.finally(() => {
      pendingWrites -= 1;
    });
  };

  let creds: AuthenticationCreds;
  let startupBanner: CredsStartupBanner;

  const findAndLoadBestBackup = (): { creds: AuthenticationCreds; raw: string; path: string } | null => {
    for (const candidate of getBackupPaths(sessionDir)) {
      const res = tryParseJsonFile<AuthenticationCreds>(candidate);
      if (res.ok && isCredsStructurallyValid(res.value)) {
        return { creds: res.value, raw: res.raw, path: candidate };
      }
    }
    return null;
  };

  const primary = tryParseJsonFile<AuthenticationCreds>(credsPath);
  if (primary.ok && isCredsStructurallyValid(primary.value)) {
    creds = primary.value;
    startupBanner = 'loaded';
  } else {
    const primaryMissing = !primary.ok && primary.missing;
    if (!primaryMissing) {
      await quarantineCorruptFile(
        sessionDir,
        credsPath,
        tenantId,
        primary.ok ? 'Missing required auth key fields' : primary.error || 'JSON parse error'
      );
    }

    const restored = findAndLoadBestBackup();
    if (restored) {
      await atomicWriteRaw(credsPath, restored.raw);
      creds = restored.creds;
      startupBanner = 'restored_from_backup';
      logEvent('warn', {
        event: 'auth_creds_restored_from_backup',
        tenantId,
        socketId,
        backupSource: path.basename(restored.path),
        registered: Boolean(creds.registered || creds.account),
      });
    } else if (!primaryMissing && inspection.fileCount > 1) {
      startupBanner = 'corrupt';
      throw new CorruptCredsError(
        `creds.json for "${tenantId}" is corrupt and no valid backup exists in ${BACKUP_DIR_NAME}`
      );
    } else {
      creds = initAuthCreds();
      startupBanner = 'empty';
    }
  }

  let credsDirty = false;
  let lastCredsSnapshotMtimeMs: number | null = fs.existsSync(credsPath)
    ? fs.statSync(credsPath).birthtimeMs || fs.statSync(credsPath).ctimeMs
    : null;

  const persistCredsNow = async (reason: string): Promise<void> => {
    credsDirty = false;
    const startMs = Date.now();
    await enqueueWrite(async () => {
      const serialized = JSON.stringify(creds, BufferJSON.replacer);
      const reparsed = JSON.parse(serialized, BufferJSON.reviver) as unknown;
      if (!isCredsStructurallyValid(reparsed)) {
        throw new Error('Refusing to persist structurally invalid creds.json');
      }

      const current = tryParseJsonFile<AuthenticationCreds>(credsPath);
      if (current.ok && isCredsStructurallyValid(current.value) && current.raw !== serialized) {
        await rotateCredsBackupFromExisting(sessionDir, current.raw);
      }

      await atomicWriteRaw(credsPath, serialized);
      if (!lastCredsSnapshotMtimeMs) {
        try {
          const st = fs.statSync(credsPath);
          lastCredsSnapshotMtimeMs = st.birthtimeMs || st.ctimeMs;
        } catch {
          // Ignore
        }
      }
      logEvent('info', {
        event: 'auth_creds_written',
        tenantId,
        socketId,
        reason,
        durationMs: Date.now() - startMs,
        bytes: Buffer.byteLength(serialized, 'utf8'),
        registered: Boolean(creds.registered || creds.account),
      });
    });
  };

  const resolvePendingCredsFlushers = (): void => {
    const resolvers = pendingCredsFlushResolvers;
    pendingCredsFlushResolvers = [];
    for (const r of resolvers) r();
  };

  const saveCreds = async (immediate = true): Promise<void> => {
    if (immediate) {
      if (debounceTimer) {
        clearTimeout(debounceTimer);
        debounceTimer = null;
      }
      await persistCredsNow('immediate');
      resolvePendingCredsFlushers();
      return;
    }

    credsDirty = true;
    return new Promise<void>((resolve) => {
      pendingCredsFlushResolvers.push(resolve);
      if (debounceTimer) {
        clearTimeout(debounceTimer);
      }
      debounceTimer = setTimeout(() => {
        debounceTimer = null;
        void persistCredsNow('debounced')
          .catch((err) => {
            logEvent('error', {
              event: 'auth_creds_write_error',
              tenantId,
              socketId,
              error: (err as Error).message,
            });
          })
          .finally(() => {
            resolvePendingCredsFlushers();
          });
      }, CREDS_DEBOUNCE_MS);
    });
  };

  const scheduleCredsUpdate = (update: Partial<AuthenticationCreds>): void => {
    const urgent = Boolean(
      update.registered !== undefined ||
        update.me !== undefined ||
        update.account !== undefined ||
        update.signedPreKey !== undefined ||
        update.pairingCode !== undefined
    );
    void saveCreds(urgent).catch((err) => {
      logEvent('error', {
        event: 'auth_creds_write_error',
        tenantId,
        socketId,
        urgent,
        error: (err as Error).message,
      });
    });
  };

  const readKeyData = async (file: string): Promise<unknown> => {
    const filePath = path.join(sessionDir, fixFileName(file));
    const parsed = tryParseJsonFile(filePath);
    if (parsed.ok) return parsed.value;

    if (!parsed.missing) {
      logEvent('error', {
        event: 'auth_key_corrupt',
        tenantId,
        socketId,
        file: path.basename(filePath),
        error: parsed.error || 'JSON parse error',
      });
      await quarantineCorruptFile(sessionDir, filePath, tenantId, parsed.error || 'JSON parse error');
    }

    const legacyBak = tryParseJsonFile(`${filePath}.bak`);
    if (legacyBak.ok) {
      logEvent('warn', {
        event: 'auth_key_restored_from_bak',
        tenantId,
        socketId,
        file: path.basename(filePath),
      });
      return legacyBak.value;
    }
    return null;
  };

  const writeKeyData = async (data: unknown, file: string): Promise<void> => {
    const filePath = path.join(sessionDir, fixFileName(file));
    const serialized = JSON.stringify(data, BufferJSON.replacer);
    await atomicWriteRaw(filePath, serialized);
  };

  const removeKeyData = async (file: string): Promise<void> => {
    const filePath = path.join(sessionDir, fixFileName(file));
    for (const candidate of [filePath, `${filePath}.bak`]) {
      try {
        await fsp.unlink(candidate);
      } catch (err) {
        if ((err as NodeJS.ErrnoException)?.code !== 'ENOENT') {
          throw err;
        }
      }
    }
  };

  async function* iterateType(type: keyof SignalDataTypeMap): AsyncGenerator<{ id: string; filename: string }> {
    const entries = await fsp.readdir(sessionDir).catch(() => []);
    const prefix = `${fixFileName(type)}-`;
    const longerPrefixes = TYPES_WITH_PREFIX_COLLISIONS.filter(
      (other) => other !== type && other.startsWith(`${type}-`)
    ).map((other) => `${fixFileName(other)}-`);

    for (const filename of entries) {
      if (!filename.startsWith(prefix) || !filename.endsWith('.json')) continue;
      if (longerPrefixes.some((p) => filename.startsWith(p))) continue;
      if (filename.includes('.tmp') || filename.endsWith('.bak')) continue;
      const encodedId = filename.slice(prefix.length, -'.json'.length);
      yield { id: decodeIdForType(type, encodedId), filename };
    }
  }

  const keys: SignalKeyStore = {
    get: async <T extends keyof SignalDataTypeMap>(type: T, ids: string[]) => {
      // Wait for any queued write touching keys before reading
      await writeTail;
      const data: { [id: string]: SignalDataTypeMap[T] } = {};
      await Promise.all(
        ids.map(async (id) => {
          let value = await readKeyData(`${type}-${id}.json`);
          if (type === 'app-state-sync-key' && value) {
            value = proto.Message.AppStateSyncKeyData.fromObject(value as Record<string, unknown>);
          }
          if (value !== null && value !== undefined) {
            data[id] = value as SignalDataTypeMap[T];
          }
        })
      );
      return data;
    },
    set: async (data: SignalDataSet) => {
      const startMs = Date.now();
      const writes: Array<{ file: string; value: unknown }> = [];
      const deletions: string[] = [];

      for (const category of Object.keys(data) as Array<keyof SignalDataTypeMap>) {
        const bucket = data[category];
        if (!bucket) continue;
        for (const id of Object.keys(bucket)) {
          const value = bucket[id];
          const file = `${category}-${id}.json`;
          if (value) {
            writes.push({ file, value });
          } else {
            deletions.push(file);
          }
        }
      }

      if (writes.length === 0 && deletions.length === 0) return;

      try {
        await enqueueWrite(async () => {
          for (const w of writes) {
            await writeKeyData(w.value, w.file);
          }
          for (const del of deletions) {
            await removeKeyData(del);
          }
        });
        logEvent('info', {
          event: 'auth_keys_written',
          tenantId,
          socketId,
          writes: writes.length,
          deletions: deletions.length,
          durationMs: Date.now() - startMs,
        });
      } catch (err) {
        logEvent('error', {
          event: 'auth_keys_write_error',
          tenantId,
          socketId,
          writes: writes.length,
          deletions: deletions.length,
          durationMs: Date.now() - startMs,
          error: (err as Error).message,
        });
        throw err;
      }
    },
    clear: async () => {
      await enqueueWrite(async () => {
        const entries = await fsp.readdir(sessionDir).catch(() => []);
        await Promise.all(
          entries
            .filter(
              (f) =>
                f !== 'creds.json' &&
                (f.endsWith('.json') || f.includes('.tmp') || f.endsWith('.json.bak'))
            )
            .map((f) => fsp.unlink(path.join(sessionDir, f)).catch(() => undefined))
        );
      });
    },
    list: async function* <T extends keyof SignalDataTypeMap>(type: T) {
      await writeTail;
      for await (const entry of iterateType(type)) {
        let value = await readKeyData(entry.filename);
        if (type === 'app-state-sync-key' && value) {
          value = proto.Message.AppStateSyncKeyData.fromObject(value as Record<string, unknown>);
        }
        if (value !== null && value !== undefined) {
          yield [entry.id, value as SignalDataTypeMap[T]] as const;
        }
      }
    },
    listIds: async function* <T extends keyof SignalDataTypeMap>(type: T) {
      await writeTail;
      for await (const entry of iterateType(type)) {
        yield entry.id;
      }
    },
  };

  return {
    state: { creds, keys },
    startupBanner,
    inspection,
    saveCreds: (immediate = true) => saveCreds(immediate),
    scheduleCredsUpdate,
    flush: async () => {
      if (debounceTimer) {
        clearTimeout(debounceTimer);
        debounceTimer = null;
      }
      if (credsDirty) {
        await persistCredsNow('flush').catch((err) => {
          logEvent('error', {
            event: 'auth_creds_flush_error',
            tenantId,
            socketId,
            error: (err as Error).message,
          });
        });
        resolvePendingCredsFlushers();
      }
      while (pendingWrites > 0 || credsDirty) {
        await writeTail;
      }
    },
    verifyOrRestoreCreds: async () => {
      return enqueueWrite(async () => {
        const check = tryParseJsonFile<AuthenticationCreds>(credsPath);
        if (check.ok && isCredsStructurallyValid(check.value)) {
          return 'ok' as const;
        }
        const checkMissing = !check.ok && check.missing;
        if (!checkMissing) {
          await quarantineCorruptFile(
            sessionDir,
            credsPath,
            tenantId,
            check.ok ? 'Invalid creds structure' : check.error || 'Corrupt JSON'
          );
        }
        const restored = findAndLoadBestBackup();
        if (restored) {
          await atomicWriteRaw(credsPath, restored.raw);
          Object.assign(creds, restored.creds);
          logEvent('warn', {
            event: 'auth_creds_restored_during_recovery',
            tenantId,
            socketId,
            backupSource: path.basename(restored.path),
          });
          return 'restored' as const;
        }
        return 'unrecoverable' as const;
      });
    },
    getCredsAgeSeconds: () => {
      if (!lastCredsSnapshotMtimeMs) return null;
      return Math.max(0, Math.floor((Date.now() - lastCredsSnapshotMtimeMs) / 1000));
    },
  };
}
