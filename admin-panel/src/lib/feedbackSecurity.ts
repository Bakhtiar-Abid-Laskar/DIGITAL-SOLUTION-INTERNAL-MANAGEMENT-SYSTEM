import { createHash, timingSafeEqual } from 'node:crypto';

export const INVALID_FEEDBACK_LINK_MESSAGE = 'This link is no longer valid';
export const MAX_FEEDBACK_MESSAGE_LENGTH = 1000;
export const FEEDBACK_CSRF_HEADER_NAME = 'x-feedback-csrf';
export const FEEDBACK_CSRF_HEADER_VALUE = '1';

const TOKEN_FORMAT_REGEX = /^[A-Za-z0-9_-]{32,128}$/;
const UUID_REGEX = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
const ALLOWED_SUBMISSION_KEYS = new Set([
  'token',
  'experience_rating',
  'technician_ratings',
  'review_message',
  'website',
]);
const ALLOWED_TECH_RATING_KEYS = new Set(['technician_id', 'rating']);

export interface ValidatedTechRating {
  technician_id: string;
  rating: number;
}

export interface ValidatedFeedbackPayload {
  token: string;
  experience_rating: number;
  technician_ratings: ValidatedTechRating[];
  review_message: string | null;
}

export type FeedbackValidationResult =
  | { ok: true; data: ValidatedFeedbackPayload }
  | { ok: false; status: number; error: string; isHoneypot?: boolean; invalidToken?: boolean };

export function isPlainObject(value: unknown): value is Record<string, unknown> {
  if (typeof value !== 'object' || value === null || Array.isArray(value)) {
    return false;
  }
  const proto = Object.getPrototypeOf(value);
  return proto === Object.prototype || proto === null;
}

export function isValidFeedbackTokenFormat(token: unknown): token is string {
  return typeof token === 'string' && TOKEN_FORMAT_REGEX.test(token);
}

export function hashFeedbackToken(token: string): string {
  return createHash('sha256').update(token, 'utf8').digest('hex');
}

export function timingSafeHashEqual(hashA: string, hashB: string): boolean {
  if (typeof hashA !== 'string' || typeof hashB !== 'string') return false;
  const bufA = Buffer.from(hashA, 'utf8');
  const bufB = Buffer.from(hashB, 'utf8');
  if (bufA.length === 0 || bufA.length !== bufB.length) return false;
  return timingSafeEqual(bufA, bufB);
}

export function buildRateLimitBucketKey(prefix: 'ip' | 'tok', rawIdentifier: string): string {
  const salt = process.env.FEEDBACK_RATE_LIMIT_SALT || 'repairshop-feedback-rl-v1';
  const digest = createHash('sha256')
    .update(`${prefix}:${salt}:${rawIdentifier}`, 'utf8')
    .digest('hex')
    .slice(0, 32);
  return `${prefix}:${digest}`;
}

export function extractClientIp(headers: Pick<Headers, 'get'>): string {
  const forwarded = headers.get('x-forwarded-for');
  if (forwarded) {
    const first = forwarded.split(',')[0]?.trim();
    if (first) return first;
  }
  const realIp = headers.get('x-real-ip')?.trim();
  if (realIp) return realIp;
  return 'unknown';
}

export function sanitizeFeedbackMessage(
  raw: unknown
): { ok: true; value: string | null } | { ok: false; error: string } {
  if (raw === undefined || raw === null) {
    return { ok: true, value: null };
  }
  if (typeof raw !== 'string') {
    return { ok: false, error: 'Review message must be plain text.' };
  }

  // Strip C0/C1 control characters except tab and newline, normalize line breaks.
  const stripped = raw
    .replace(/\r\n?/g, '\n')
    .replace(/[\u0000-\u0008\u000B\u000C\u000E-\u001F\u007F-\u009F]/g, '')
    .trim();

  if (!stripped) {
    return { ok: true, value: null };
  }

  if (stripped.length > MAX_FEEDBACK_MESSAGE_LENGTH) {
    return {
      ok: false,
      error: `Review message must be ${MAX_FEEDBACK_MESSAGE_LENGTH} characters or fewer.`,
    };
  }

  return { ok: true, value: stripped };
}

export function isRatingInteger(value: unknown): value is number {
  return typeof value === 'number' && Number.isInteger(value) && value >= 1 && value <= 5;
}

export function validateFeedbackPayloadStructure(rawBody: unknown):
  | { ok: true; token: string; experience_rating: number; technician_ratings: ValidatedTechRating[]; review_message: string | null }
  | { ok: false; status: number; error: string; isHoneypot?: boolean; invalidToken?: boolean } {
  if (!isPlainObject(rawBody)) {
    return { ok: false, status: 400, error: 'Invalid request payload.' };
  }

  for (const key of Object.keys(rawBody)) {
    if (!ALLOWED_SUBMISSION_KEYS.has(key)) {
      return { ok: false, status: 400, error: 'Unexpected field in request payload.' };
    }
  }

  // Hidden honeypot field check (reject silently with neutral error if triggered by bots).
  if (rawBody.website !== undefined && rawBody.website !== null) {
    if (typeof rawBody.website !== 'string') {
      return { ok: false, status: 400, error: 'Invalid request payload.' };
    }
    if (rawBody.website.trim().length > 0) {
      return {
        ok: false,
        status: 404,
        error: INVALID_FEEDBACK_LINK_MESSAGE,
        isHoneypot: true,
      };
    }
  }

  if (!isValidFeedbackTokenFormat(rawBody.token)) {
    return {
      ok: false,
      status: 404,
      error: INVALID_FEEDBACK_LINK_MESSAGE,
      invalidToken: true,
    };
  }

  if (!isRatingInteger(rawBody.experience_rating)) {
    return {
      ok: false,
      status: 400,
      error: 'Please choose an overall experience rating between 1 and 5.',
    };
  }

  if (!Array.isArray(rawBody.technician_ratings)) {
    return {
      ok: false,
      status: 400,
      error: 'Invalid technician ratings payload.',
    };
  }

  const seenTechIds = new Set<string>();
  const validatedTechRatings: ValidatedTechRating[] = [];

  for (const item of rawBody.technician_ratings) {
    if (!isPlainObject(item)) {
      return { ok: false, status: 400, error: 'Invalid technician rating entry.' };
    }
    for (const itemKey of Object.keys(item)) {
      if (!ALLOWED_TECH_RATING_KEYS.has(itemKey)) {
        return { ok: false, status: 400, error: 'Unexpected field in technician rating.' };
      }
    }

    if (typeof item.technician_id !== 'string' || !UUID_REGEX.test(item.technician_id)) {
      return { ok: false, status: 400, error: 'Invalid technician identifier.' };
    }

    const normalizedTechId = item.technician_id.toLowerCase();
    if (seenTechIds.has(normalizedTechId)) {
      return { ok: false, status: 400, error: 'Duplicate technician rating submitted.' };
    }

    if (!isRatingInteger(item.rating)) {
      return {
        ok: false,
        status: 400,
        error: 'Each technician rating must be a whole number from 1 to 5.',
      };
    }

    seenTechIds.add(normalizedTechId);
    validatedTechRatings.push({
      technician_id: normalizedTechId,
      rating: item.rating,
    });
  }

  const msgResult = sanitizeFeedbackMessage(rawBody.review_message);
  if (!msgResult.ok) {
    return { ok: false, status: 400, error: msgResult.error };
  }

  return {
    ok: true,
    token: rawBody.token,
    experience_rating: rawBody.experience_rating,
    technician_ratings: validatedTechRatings,
    review_message: msgResult.value,
  };
}

export function verifyRatingsMatchSnapshot(
  submittedRatings: ValidatedTechRating[],
  snapshotTechIds: string[]
): { ok: true } | { ok: false; error: string } {
  const expectedSet = new Set(snapshotTechIds.map((id) => id.toLowerCase()));
  if (expectedSet.size === 0) {
    return submittedRatings.length === 0
      ? { ok: true }
      : { ok: false, error: 'Technician is not part of this feedback request.' };
  }
  if (submittedRatings.length !== expectedSet.size) {
    return { ok: false, error: 'Please rate every technician listed for this job.' };
  }

  for (const entry of submittedRatings) {
    if (!expectedSet.has(entry.technician_id.toLowerCase())) {
      return { ok: false, error: 'Technician is not part of this feedback request.' };
    }
  }

  return { ok: true };
}

export function validateSameOriginCsrf(params: {
  requestHost: string | null;
  originHeader: string | null;
  refererHeader: string | null;
  csrfHeader: string | null;
  configuredSiteUrl?: string | null;
}): { ok: true } | { ok: false; error: string } {
  if (params.csrfHeader !== FEEDBACK_CSRF_HEADER_VALUE) {
    return { ok: false, error: 'Invalid submission header.' };
  }

  const candidateSource = params.originHeader || params.refererHeader;
  if (!candidateSource) {
    return { ok: false, error: 'Missing request origin.' };
  }

  let candidateHost: string;
  try {
    candidateHost = new URL(candidateSource).host.toLowerCase();
  } catch {
    return { ok: false, error: 'Invalid request origin.' };
  }

  const allowedHosts = new Set<string>();
  if (params.requestHost) {
    allowedHosts.add(params.requestHost.trim().toLowerCase());
  }
  if (params.configuredSiteUrl) {
    try {
      allowedHosts.add(new URL(params.configuredSiteUrl).host.toLowerCase());
    } catch {
      // Ignore invalid configured URL
    }
  }

  if (!allowedHosts.has(candidateHost)) {
    return { ok: false, error: 'Cross-origin feedback submission is not allowed.' };
  }

  return { ok: true };
}
