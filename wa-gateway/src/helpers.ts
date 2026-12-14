import crypto from 'node:crypto';
import fs from 'node:fs';
import path from 'node:path';

export const DEFAULT_TENANT_ID = 'default';

/**
 * Sanitizes a tenant identifier so it can never escape the sessions directory.
 */
export function sanitizeTenantId(tenantId?: string | null): string {
  const cleaned = String(tenantId || DEFAULT_TENANT_ID).replace(/[^a-zA-Z0-9_-]/g, '');
  if (!cleaned) {
    throw new Error('Invalid tenantId');
  }
  return cleaned;
}

/**
 * Resolves the auth-state directory for a tenant and guarantees it stays inside sessionsRoot.
 */
export function resolveSessionDir(sessionsRoot: string, tenantId: string): string {
  const safeId = sanitizeTenantId(tenantId);
  const rootAbs = path.resolve(sessionsRoot);
  const targetAbs = path.resolve(rootAbs, `session_${safeId}`);
  if (targetAbs !== rootAbs && !targetAbs.startsWith(rootAbs + path.sep)) {
    throw new Error('Path traversal rejected for session directory');
  }
  return targetAbs;
}

function isCredsJsonValid(filePath: string): boolean {
  if (!fs.existsSync(filePath)) return false;
  try {
    const raw = fs.readFileSync(filePath, 'utf8');
    if (!raw || raw.trim().length < 2) return false;
    const parsed = JSON.parse(raw) as Record<string, unknown>;
    const hasKeys = Boolean(parsed && typeof parsed === 'object' && (parsed.noiseKey || parsed.signedIdentityKey));
    const isRegistered = Boolean(parsed?.registered === true || parsed?.account);
    return hasKeys && isRegistered;
  } catch {
    return false;
  }
}

/**
 * Checks whether a session directory holds a structurally valid Baileys creds.json.
 */
export function hasValidCredsFile(sessionDir: string): boolean {
  return isCredsJsonValid(path.join(sessionDir, 'creds.json'));
}

/**
 * Returns true if creds.json OR any rolling backup inside .creds_backups / creds.json.bak
 * holds a valid registered session (so crash-recovery runs on boot).
 */
export function hasRecoverableSession(sessionDir: string): boolean {
  if (hasValidCredsFile(sessionDir)) return true;
  const candidates = [
    path.join(sessionDir, '.creds_backups', 'creds.bak.1.json'),
    path.join(sessionDir, '.creds_backups', 'creds.bak.2.json'),
    path.join(sessionDir, '.creds_backups', 'creds.bak.3.json'),
    path.join(sessionDir, 'creds.json.bak'),
  ];
  return candidates.some((candidate) => isCredsJsonValid(candidate));
}

/**
 * Reuses the exact phone normalization logic from packages/shared/src/whatsappTemplates.ts.
 * Output format: E.164 digits without "+" (e.g. "919876543210"), or null if invalid.
 */
export function normalizePhoneForWhatsApp(input?: string | null): string | null {
  if (!input || typeof input !== 'string') return null;
  let digits = input.replace(/\D/g, '');
  if (!digits) return null;

  // Strip international 00 prefix (e.g. 00919876543210 -> 919876543210)
  if (digits.startsWith('00')) {
    digits = digits.slice(2);
  }

  // 10-digit Indian mobile (6–9 prefix)
  if (digits.length === 10 && /^[6-9]/.test(digits)) {
    return `91${digits}`;
  }

  // 11-digit starting with 0 (09876543210)
  if (digits.length === 11 && digits.startsWith('0') && /^[6-9]/.test(digits.slice(1))) {
    return `91${digits.slice(1)}`;
  }

  // 12-digit starting with 91 (919876543210)
  if (digits.length === 12 && digits.startsWith('91') && /^[6-9]/.test(digits.slice(2))) {
    return digits;
  }

  // Generic international fallback (11–15 digits, not leading 0)
  if (digits.length >= 11 && digits.length <= 15 && !digits.startsWith('0')) {
    return digits;
  }

  return null;
}

/**
 * Converts a phone string into a WhatsApp JID (<digits>@s.whatsapp.net) or null if invalid.
 */
export function toWhatsAppJid(input?: string | null): string | null {
  const digits = normalizePhoneForWhatsApp(input);
  return digits ? `${digits}@s.whatsapp.net` : null;
}

/**
 * Formats an 8-character Baileys pairing code as ABCD-1234.
 */
export function formatPairingCode(rawCode: string): string {
  const clean = String(rawCode || '').replace(/[^a-zA-Z0-9]/g, '').toUpperCase();
  if (clean.length === 8) {
    return `${clean.slice(0, 4)}-${clean.slice(4)}`;
  }
  return clean;
}

/**
 * Constant-time shared-secret comparison; fails closed when either input is missing/empty.
 */
export function timingSafeSecretEquals(provided?: string | null, expected?: string | null): boolean {
  if (!provided || !expected) return false;
  const a = Buffer.from(provided, 'utf8');
  const b = Buffer.from(expected, 'utf8');
  if (a.length === 0 || a.length !== b.length) return false;
  return crypto.timingSafeEqual(a, b);
}

/**
 * Extracts bucket + object path from Supabase Storage signed/public/authenticated URLs so
 * the gateway can re-download or re-sign expired attachment URLs via service_role.
 */
export function parseSupabaseStorageObjectUrl(
  rawUrl: string | null | undefined
): { bucket: string; path: string } | null {
  if (!rawUrl || typeof rawUrl !== 'string') return null;
  const trimmed = rawUrl.trim();
  if (!trimmed.startsWith('http://') && !trimmed.startsWith('https://')) {
    return null;
  }

  try {
    const parsed = new URL(trimmed);
    const decodedPath = decodeURIComponent(parsed.pathname);
    for (const marker of [
      '/storage/v1/object/sign/',
      '/storage/v1/object/public/',
      '/storage/v1/object/authenticated/',
    ]) {
      const idx = decodedPath.indexOf(marker);
      if (idx !== -1) {
        const rest = decodedPath.slice(idx + marker.length).replace(/^\/+/, '');
        const slashIdx = rest.indexOf('/');
        if (slashIdx > 0 && slashIdx < rest.length - 1) {
          return {
            bucket: rest.slice(0, slashIdx),
            path: rest.slice(slashIdx + 1),
          };
        }
      }
    }
    return null;
  } catch {
    return null;
  }
}

/**
 * Normalizes Google Drive sharing links to direct download URLs for raw binary fetching.
 */
export function normalizeExternalAttachmentUrl(rawUrl: string): string {
  const trimmed = rawUrl.trim();
  const driveMatch = trimmed.match(
    /(?:drive\.google\.com\/(?:file\/d\/|open\?id=|uc\?(?:[^#]*&)?id=))([a-zA-Z0-9_\-]+)/
  );
  if (driveMatch?.[1]) {
    return `https://drive.google.com/uc?export=download&id=${driveMatch[1]}`;
  }
  return trimmed;
}

/**
 * Downloads an attachment URL into memory with an explicit timeout.
 */
export async function fetchAttachmentBuffer(
  url: string,
  timeoutMs = 20000
): Promise<{ buffer: Buffer; contentType?: string }> {
  const targetUrl = normalizeExternalAttachmentUrl(url);
  const response = await fetch(targetUrl, {
    signal: AbortSignal.timeout(timeoutMs),
  });
  if (!response.ok) {
    const errText = await response.text().catch(() => '');
    const snippet = errText ? `: ${errText.slice(0, 140).replace(/\s+/g, ' ')}` : '';
    throw new Error(`Failed to fetch attachment (HTTP ${response.status})${snippet}`);
  }
  const arrayBuffer = await response.arrayBuffer();
  const contentType = response.headers.get('content-type') || undefined;
  return {
    buffer: Buffer.from(arrayBuffer),
    contentType,
  };
}
