import os from 'node:os';
import pino from 'pino';

export type LogLevel = 'info' | 'warn' | 'error';

export interface LogFields {
  event: string;
  tenantId?: string;
  socketId?: string | null;
  [key: string]: unknown;
}

const HOSTNAME = os.hostname();
const PID = process.pid;

function sanitizeValue(key: string, value: unknown): unknown {
  const lower = key.toLowerCase();
  if (
    lower.includes('secret') ||
    lower.includes('token') ||
    lower.includes('password') ||
    lower.includes('apikey') ||
    lower.includes('service_role')
  ) {
    return '[REDACTED]';
  }
  return value;
}

export function logEvent(level: LogLevel, fields: LogFields): void {
  const safeFields: Record<string, unknown> = {};
  for (const [k, v] of Object.entries(fields)) {
    if (v !== undefined) {
      safeFields[k] = sanitizeValue(k, v);
    }
  }

  const record = {
    timestamp: new Date().toISOString(),
    level,
    pid: PID,
    hostname: HOSTNAME,
    ...safeFields,
  };

  const line = JSON.stringify(record);
  if (level === 'error') {
    console.error(line);
  } else if (level === 'warn') {
    console.warn(line);
  } else {
    console.info(line);
  }
}

export function serializeDisconnectError(error: unknown): {
  statusCode?: number;
  message?: string;
  stack?: string;
  data?: unknown;
  output?: unknown;
} {
  if (!error) return {};
  if (error instanceof Error) {
    const boom = error as Error & {
      output?: { statusCode?: number; payload?: unknown };
      statusCode?: number;
      data?: unknown;
    };
    return {
      statusCode: boom.output?.statusCode ?? boom.statusCode,
      message: boom.message,
      stack: boom.stack,
      data: boom.data,
      output: boom.output,
    };
  }
  if (typeof error === 'object') {
    const obj = error as Record<string, unknown>;
    return {
      statusCode:
        typeof (obj.output as Record<string, unknown> | undefined)?.statusCode === 'number'
          ? ((obj.output as Record<string, unknown>).statusCode as number)
          : typeof obj.statusCode === 'number'
            ? obj.statusCode
            : undefined,
      message: typeof obj.message === 'string' ? obj.message : undefined,
      data: obj.data,
      output: obj.output,
    };
  }
  return { message: String(error) };
}

export function createBaileysLogger(tenantId: string, socketId: string): pino.Logger {
  const level = (process.env.WA_BAILEYS_LOG_LEVEL || 'warn').trim();
  return pino({
    level,
    base: {
      service: 'wa-gateway',
      component: 'baileys',
      pid: PID,
      hostname: HOSTNAME,
      tenantId,
      socketId,
    },
    timestamp: () => `,"timestamp":"${new Date().toISOString()}"`,
  });
}

export function getMemorySummaryMb(): {
  rssMb: number;
  heapUsedMb: number;
  heapTotalMb: number;
} {
  const mem = process.memoryUsage();
  const toMb = (bytes: number) => Math.round((bytes / (1024 * 1024)) * 10) / 10;
  return {
    rssMb: toMb(mem.rss),
    heapUsedMb: toMb(mem.heapUsed),
    heapTotalMb: toMb(mem.heapTotal),
  };
}
