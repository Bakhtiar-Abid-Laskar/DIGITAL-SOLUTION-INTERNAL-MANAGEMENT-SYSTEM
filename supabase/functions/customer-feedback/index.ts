// @ts-ignore
import { serve } from "https://deno.land/std@0.168.0/http/server.ts";
// @ts-ignore
import { createClient } from 'https://esm.sh/@supabase/supabase-js@2.45.4';
import { cleanWhatsAppUrl } from '../_shared/whatsappTemplates.ts';
import { MAIN_SITE_URL, SHOP_CONFIG } from '../_shared/shopConfig.ts';

declare const Deno: any;

const INVALID_FEEDBACK_LINK_MESSAGE = 'This link is no longer valid';
const MAX_FEEDBACK_MESSAGE_LENGTH = 1000;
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

const CORS_HEADERS = {
  'Access-Control-Allow-Origin': '*',
  'Access-Control-Allow-Headers': 'authorization, x-client-info, apikey, content-type, x-feedback-csrf',
  'Access-Control-Allow-Methods': 'GET, POST, OPTIONS',
  'Cache-Control': 'no-store, no-cache, must-revalidate',
  'Pragma': 'no-cache',
};

interface SnapshotTechnician {
  technician_id: string;
  first_name: string;
  full_name?: string;
}

interface FeedbackRequestRow {
  id: string;
  job_id: string;
  token_hash: string;
  reminder_token_hash: string | null;
  template_type: 'completed' | 'not_repairable';
  status: 'pending' | 'submitted' | 'expired' | 'revoked';
  expires_at: string;
  submitted_at: string | null;
  created_at: string;
  assigned_technician_snapshot: SnapshotTechnician[] | null;
}

type EdgeTokenLookupResult =
  | { state: 'valid'; row: FeedbackRequestRow; jobRow: { id: string; job_code?: string | null; customer_name?: string | null; device_type_id?: string | null; completed_at?: string | null } }
  | { state: 'submitted'; jobDisplayId: string; submittedAt: string | null }
  | { state: 'invalid' };

function jsonResponse(body: unknown, status = 200) {
  return new Response(JSON.stringify(body), {
    status,
    headers: {
      ...CORS_HEADERS,
      'Content-Type': 'application/json',
    },
  });
}

async function sha256Hex(input: string): Promise<string> {
  const digest = await crypto.subtle.digest('SHA-256', new TextEncoder().encode(input));
  return Array.from(new Uint8Array(digest))
    .map((b) => b.toString(16).padStart(2, '0'))
    .join('');
}

function timingSafeEqualStr(a: string, b: string): boolean {
  if (!a || !b || a.length !== b.length) return false;
  let diff = 0;
  for (let i = 0; i < a.length; i++) {
    diff |= a.charCodeAt(i) ^ b.charCodeAt(i);
  }
  return diff === 0;
}

function extractClientIp(req: Request): string {
  const forwarded = req.headers.get('x-forwarded-for');
  if (forwarded) {
    const first = forwarded.split(',')[0]?.trim();
    if (first) return first;
  }
  const realIp = req.headers.get('x-real-ip')?.trim();
  if (realIp) return realIp;
  return 'unknown';
}

async function buildRateLimitBucketKey(prefix: 'ip' | 'tok', rawIdentifier: string): Promise<string> {
  const salt = Deno.env.get('FEEDBACK_RATE_LIMIT_SALT') || 'repairshop-feedback-rl-v1';
  const digest = (await sha256Hex(`${prefix}:${salt}:${rawIdentifier}`)).slice(0, 32);
  return `${prefix}:${digest}`;
}

async function checkRateLimit(
  supabase: any,
  bucketKey: string,
  maxHits: number,
  windowSeconds: number
): Promise<boolean> {
  const { data, error } = await supabase.rpc('check_feedback_rate_limit', {
    p_bucket_key: bucketKey,
    p_max_hits: maxHits,
    p_window_seconds: windowSeconds,
  });
  if (error) {
    console.error('[customer-feedback] Rate limit RPC error:', error.message);
    return false;
  }
  return Boolean(data);
}

function isPlainObject(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null && !Array.isArray(value);
}

function isRatingInteger(value: unknown): value is number {
  return typeof value === 'number' && Number.isInteger(value) && value >= 1 && value <= 5;
}

function sanitizeFeedbackMessage(
  raw: unknown
): { ok: true; value: string | null } | { ok: false; error: string } {
  if (raw === undefined || raw === null) {
    return { ok: true, value: null };
  }
  if (typeof raw !== 'string') {
    return { ok: false, error: 'Review message must be plain text.' };
  }
  const stripped = raw
    .replace(/\r\n?/g, '\n')
    .replace(/[\u0000-\u0008\u000B\u000C\u000E-\u001F\u007F-\u009F]/g, '')
    .trim();

  if (!stripped) return { ok: true, value: null };
  if (stripped.length > MAX_FEEDBACK_MESSAGE_LENGTH) {
    return {
      ok: false,
      error: `Review message must be ${MAX_FEEDBACK_MESSAGE_LENGTH} characters or fewer.`,
    };
  }
  return { ok: true, value: stripped };
}

function validateSubmissionPayload(rawBody: unknown):
  | {
      ok: true;
      token: string;
      experience_rating: number;
      technician_ratings: Array<{ technician_id: string; rating: number }>;
      review_message: string | null;
    }
  | { ok: false; status: number; error: string } {
  if (!isPlainObject(rawBody)) {
    return { ok: false, status: 400, error: 'Invalid request payload.' };
  }
  for (const key of Object.keys(rawBody)) {
    if (!ALLOWED_SUBMISSION_KEYS.has(key)) {
      return { ok: false, status: 400, error: 'Unexpected field in request payload.' };
    }
  }
  if (rawBody.website !== undefined && rawBody.website !== null) {
    if (typeof rawBody.website !== 'string') {
      return { ok: false, status: 400, error: 'Invalid request payload.' };
    }
    if (rawBody.website.trim().length > 0) {
      return { ok: false, status: 404, error: INVALID_FEEDBACK_LINK_MESSAGE };
    }
  }
  if (typeof rawBody.token !== 'string' || !TOKEN_FORMAT_REGEX.test(rawBody.token)) {
    return { ok: false, status: 404, error: INVALID_FEEDBACK_LINK_MESSAGE };
  }
  if (!isRatingInteger(rawBody.experience_rating)) {
    return {
      ok: false,
      status: 400,
      error: 'Please choose an overall experience rating between 1 and 5.',
    };
  }
  if (!Array.isArray(rawBody.technician_ratings)) {
    return { ok: false, status: 400, error: 'Invalid technician ratings payload.' };
  }

  const seen = new Set<string>();
  const cleanedTechRatings: Array<{ technician_id: string; rating: number }> = [];
  for (const item of rawBody.technician_ratings) {
    if (!isPlainObject(item)) {
      return { ok: false, status: 400, error: 'Invalid technician rating entry.' };
    }
    for (const key of Object.keys(item)) {
      if (!ALLOWED_TECH_RATING_KEYS.has(key)) {
        return { ok: false, status: 400, error: 'Unexpected field in technician rating.' };
      }
    }
    if (typeof item.technician_id !== 'string' || !UUID_REGEX.test(item.technician_id)) {
      return { ok: false, status: 400, error: 'Invalid technician identifier.' };
    }
    const normalizedTechId = item.technician_id.toLowerCase();
    if (seen.has(normalizedTechId)) {
      return { ok: false, status: 400, error: 'Duplicate rating for the same technician.' };
    }
    if (!isRatingInteger(item.rating)) {
      return {
        ok: false,
        status: 400,
        error: 'Each technician rating must be an integer between 1 and 5.',
      };
    }
    seen.add(normalizedTechId);
    cleanedTechRatings.push({ technician_id: normalizedTechId, rating: item.rating });
  }

  const msgCheck = sanitizeFeedbackMessage(rawBody.review_message);
  if (!msgCheck.ok) {
    return { ok: false, status: 400, error: msgCheck.error };
  }

  return {
    ok: true,
    token: rawBody.token,
    experience_rating: rawBody.experience_rating,
    technician_ratings: cleanedTechRatings,
    review_message: msgCheck.value,
  };
}

async function findRequestStateByToken(
  supabase: any,
  rawToken: string
): Promise<EdgeTokenLookupResult> {
  const tokenHash = await sha256Hex(rawToken);
  const { data, error } = await supabase
    .from('feedback_requests')
    .select(
      'id, job_id, token_hash, reminder_token_hash, template_type, status, expires_at, submitted_at, created_at, assigned_technician_snapshot'
    )
    .or(`token_hash.eq.${tokenHash},reminder_token_hash.eq.${tokenHash}`)
    .maybeSingle();

  if (error || !data) {
    return { state: 'invalid' };
  }

  const row = data as FeedbackRequestRow;
  const primaryMatch = timingSafeEqualStr(row.token_hash, tokenHash);
  const reminderMatch = row.reminder_token_hash
    ? timingSafeEqualStr(row.reminder_token_hash, tokenHash)
    : false;

  if (!primaryMatch && !reminderMatch) {
    return { state: 'invalid' };
  }

  const { data: jobRow } = await supabase
    .from('jobs')
    .select('id, job_code, customer_name, device_type_id, status, completed_at')
    .eq('id', row.job_id)
    .maybeSingle();

  if (!jobRow || !jobRow.id || jobRow.status === 'Cancelled') {
    return { state: 'invalid' };
  }

  if (row.status === 'submitted') {
    return {
      state: 'submitted',
      jobDisplayId: jobRow.job_code || 'Service Job',
      submittedAt: row.submitted_at,
    };
  }

  if (
    row.status === 'expired' ||
    row.status === 'revoked' ||
    row.status !== 'pending' ||
    new Date(row.expires_at).getTime() <= Date.now()
  ) {
    if (row.status === 'pending') {
      await supabase
        .from('feedback_requests')
        .update({ status: 'expired' })
        .eq('id', row.id)
        .eq('status', 'pending');
    }
    return { state: 'invalid' };
  }

  return { state: 'valid', row, jobRow };
}

async function resolveGoogleReviewLink(supabase: any): Promise<string> {
  try {
    const { data } = await supabase
      .from('whatsapp_settings')
      .select('google_review_url')
      .limit(1)
      .maybeSingle();
    const dbUrl = cleanWhatsAppUrl(data?.google_review_url);
    if (dbUrl) return dbUrl;
  } catch {
    // fallback below
  }
  const envUrl = cleanWhatsAppUrl(Deno.env.get('GOOGLE_REVIEW_URL'));
  if (envUrl) return envUrl;
  return SHOP_CONFIG.defaultReviewUrl;
}

async function dispatchLowRatingAdminAlert(params: {
  supabaseUrl: string;
  serviceRoleKey: string;
  supabase: any;
  feedbackRequestId: string;
  jobId: string;
  jobDisplayId: string;
  lowTechnicianNames: string[];
}): Promise<void> {
  const { supabaseUrl, serviceRoleKey, supabase, feedbackRequestId, jobId, jobDisplayId, lowTechnicianNames } =
    params;
  const techText =
    lowTechnicianNames.length > 0 ? lowTechnicianNames.join(', ') : 'Assigned Technician';
  const title = 'Low Technician Rating Alert';
  const body = `Job #${jobDisplayId} received a 1 or 2 star rating for ${techText}. Review in Reports.`;

  try {
    const res = await fetch(`${supabaseUrl}/functions/v1/send-notification`, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        Authorization: `Bearer ${serviceRoleKey}`,
      },
      body: JSON.stringify({
        roles: ['admin'],
        title,
        body,
        jobId,
        channel: 'push',
        idempotency_key: `low-feedback:${feedbackRequestId}`,
        data: {
          type: 'low_feedback_rating',
          jobId,
          jobDisplayId,
          feedbackRequestId,
        },
      }),
    });
    if (res.ok) return;
  } catch (err: any) {
    console.error('[customer-feedback] Low-rating Edge dispatch error:', err?.message || err);
  }

  try {
    const { data: admins } = await supabase
      .from('users')
      .select('id')
      .eq('role', 'admin')
      .eq('is_active', true);

    if (Array.isArray(admins) && admins.length > 0) {
      const now = new Date().toISOString();
      await supabase.from('notifications').insert(
        admins.map((admin: { id: string }) => ({
          recipient_user_id: admin.id,
          title,
          message: body,
          job_id: jobId,
          channel: 'in_app',
          sent_at: now,
          status: 'sent',
        }))
      );
    }
  } catch {
    // Non-fatal alert error
  }
}

serve(async (req: Request) => {
  if (req.method === 'OPTIONS') {
    return new Response('ok', { headers: CORS_HEADERS });
  }

  const supabaseUrl = Deno.env.get('SUPABASE_URL')?.trim() || '';
  const serviceRoleKey = Deno.env.get('SUPABASE_SERVICE_ROLE_KEY')?.trim() || '';
  if (!supabaseUrl || !serviceRoleKey) {
    return jsonResponse({ error: 'Feedback service is temporarily unavailable.' }, 500);
  }

  const supabase = createClient(supabaseUrl, serviceRoleKey, {
    auth: { persistSession: false, autoRefreshToken: false },
  });

  const clientIp = extractClientIp(req);

  if (req.method === 'GET') {
    const ipBucket = await buildRateLimitBucketKey('ip', `get:${clientIp}`);
    const allowed = await checkRateLimit(supabase, ipBucket, 30, 600);
    if (!allowed) {
      return jsonResponse(
        { error: 'Too many requests. Please wait a few minutes and try again.' },
        429
      );
    }

    const url = new URL(req.url);
    const rawToken = url.searchParams.get('token') || '';
    if (!TOKEN_FORMAT_REGEX.test(rawToken)) {
      return jsonResponse({ error: INVALID_FEEDBACK_LINK_MESSAGE, redirect_url: MAIN_SITE_URL }, 410);
    }

    const found = await findRequestStateByToken(supabase, rawToken);
    if (found.state === 'invalid') {
      return jsonResponse({ error: INVALID_FEEDBACK_LINK_MESSAGE, redirect_url: MAIN_SITE_URL }, 410);
    }

    if (found.state === 'submitted') {
      return jsonResponse(
        {
          state: 'submitted',
          job_display_id: found.jobDisplayId,
          submitted_at: found.submittedAt,
          main_site_url: MAIN_SITE_URL,
        },
        200
      );
    }

    const snapshot = Array.isArray(found.row.assigned_technician_snapshot)
      ? found.row.assigned_technician_snapshot
      : [];

    const publicTechnicians = snapshot
      .filter((t) => t && typeof t.technician_id === 'string')
      .map((t) => ({
        technician_id: t.technician_id,
        first_name: t.first_name || 'Technician',
      }));

    const deviceLabel =
      typeof found.jobRow?.device_type_id === 'string' && found.jobRow.device_type_id.trim().length > 0
        ? found.jobRow.device_type_id.trim()
        : 'Device Repair';

    const rawCustomerName = typeof found.jobRow?.customer_name === 'string' ? found.jobRow.customer_name.trim() : '';
    const customerFirstName = rawCustomerName ? rawCustomerName.split(/\s+/)[0] || null : null;

    return jsonResponse(
      {
        state: 'valid',
        job_display_id: found.jobRow?.job_code || 'Service Job',
        customer_first_name: customerFirstName,
        device_label: deviceLabel,
        completed_at: found.jobRow?.completed_at || found.row.created_at || null,
        template_type: found.row.template_type,
        expires_at: found.row.expires_at,
        technicians: publicTechnicians,
        main_site_url: MAIN_SITE_URL,
      },
      200
    );
  }

  if (req.method === 'POST') {
    const rawBody = await req.json().catch(() => null);
    const validated = validateSubmissionPayload(rawBody);
    if (!validated.ok) {
      return jsonResponse({ error: validated.error }, validated.status);
    }

    const tokenDigest = await sha256Hex(validated.token);
    const [ipBucket, tokenBucket] = await Promise.all([
      buildRateLimitBucketKey('ip', `post:${clientIp}`),
      buildRateLimitBucketKey('tok', tokenDigest),
    ]);
    const [ipAllowed, tokenAllowed] = await Promise.all([
      checkRateLimit(supabase, ipBucket, 10, 600),
      checkRateLimit(supabase, tokenBucket, 6, 600),
    ]);

    if (!ipAllowed || !tokenAllowed) {
      return jsonResponse(
        { error: 'Too many submission attempts. Please try again later.' },
        429
      );
    }

    const found = await findRequestStateByToken(supabase, validated.token);
    if (found.state === 'submitted') {
      return jsonResponse(
        {
          error: 'Your feedback has already been received.',
          already_submitted: true,
          redirect_url: MAIN_SITE_URL,
        },
        409
      );
    }
    if (found.state !== 'valid') {
      return jsonResponse({ error: INVALID_FEEDBACK_LINK_MESSAGE, redirect_url: MAIN_SITE_URL }, 410);
    }

    const snapshot = Array.isArray(found.row.assigned_technician_snapshot)
      ? found.row.assigned_technician_snapshot
      : [];
    const expectedIds = new Set(snapshot.map((t) => t.technician_id.toLowerCase()));
    const submittedIds = new Set(validated.technician_ratings.map((t) => t.technician_id.toLowerCase()));

    if (expectedIds.size > 0 && validated.technician_ratings.length === 0) {
      return jsonResponse({ error: 'Please rate all assigned technicians.' }, 400);
    }
    if (expectedIds.size !== submittedIds.size) {
      return jsonResponse({ error: 'Please rate all assigned technicians.' }, 400);
    }
    for (const id of expectedIds) {
      if (!submittedIds.has(id)) {
        return jsonResponse({ error: 'Invalid technician rating assignment.' }, 400);
      }
    }

    const { data: submitResult, error: submitErr } = await supabase.rpc('submit_feedback_request', {
      p_request_id: found.row.id,
      p_experience_rating: validated.experience_rating,
      p_review_message: validated.review_message,
      p_tech_ratings: validated.technician_ratings,
    });

    if (submitErr || !submitResult || !submitResult.success) {
      if (submitResult?.reason === 'already_submitted') {
        return jsonResponse(
          {
            error: 'Your feedback has already been received.',
            already_submitted: true,
            redirect_url: MAIN_SITE_URL,
          },
          409
        );
      }
      return jsonResponse({ error: INVALID_FEEDBACK_LINK_MESSAGE, redirect_url: MAIN_SITE_URL }, 410);
    }

    const googleReviewLink = await resolveGoogleReviewLink(supabase);

    if (submitResult.has_low_rating) {
      const lowTechIds = new Set(
        validated.technician_ratings.filter((r) => r.rating <= 2).map((r) => r.technician_id)
      );
      const lowNames = snapshot
        .filter((t) => lowTechIds.has(t.technician_id.toLowerCase()))
        .map((t) => t.first_name);

      await dispatchLowRatingAdminAlert({
        supabaseUrl,
        serviceRoleKey,
        supabase,
        feedbackRequestId: found.row.id,
        jobId: found.row.job_id,
        jobDisplayId: found.jobRow?.job_code || 'Job',
        lowTechnicianNames: lowNames,
      });
    }

    return jsonResponse(
      {
        submitted: true,
        google_review_link: googleReviewLink,
      },
      200
    );
  }

  return jsonResponse({ error: 'Method not allowed' }, 405);
});
