import { createClient } from '@supabase/supabase-js';
import { NextRequest, NextResponse } from 'next/server';
import { SHOP_CONFIG } from '@repairshop/shared/shopConfig';
import { cleanWhatsAppUrl } from '@repairshop/shared/whatsappTemplates';
import {
  INVALID_FEEDBACK_LINK_MESSAGE,
  buildRateLimitBucketKey,
  extractClientIp,
  hashFeedbackToken,
  isValidFeedbackTokenFormat,
  timingSafeHashEqual,
  validateFeedbackPayloadStructure,
  validateSameOriginCsrf,
  verifyRatingsMatchSnapshot,
} from '@/lib/feedbackSecurity';

export const dynamic = 'force-dynamic';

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
  status: 'pending' | 'submitted' | 'expired';
  expires_at: string;
  assigned_technician_snapshot: SnapshotTechnician[] | null;
}

function makeAdminClient(supabaseUrl: string, serviceRoleKey: string) {
  return createClient(supabaseUrl, serviceRoleKey, {
    auth: { persistSession: false, autoRefreshToken: false },
  });
}

type ServerClient = ReturnType<typeof makeAdminClient>;

interface ServerSupabaseHandle {
  supabaseUrl: string;
  serviceRoleKey: string;
  client: ServerClient;
}

function getServerAdminClient(): ServerSupabaseHandle | null {
  const supabaseUrl = process.env.NEXT_PUBLIC_SUPABASE_URL?.trim() || '';
  const serviceRoleKey = process.env.SUPABASE_SERVICE_ROLE_KEY?.trim() || '';

  if (!supabaseUrl || !serviceRoleKey) {
    return null;
  }

  return {
    supabaseUrl,
    serviceRoleKey,
    client: makeAdminClient(supabaseUrl, serviceRoleKey),
  };
}

function getEdgeProxyConfig(): { supabaseUrl: string; anonKey: string } | null {
  const supabaseUrl = process.env.NEXT_PUBLIC_SUPABASE_URL?.trim().replace(/\/+$/, '') || '';
  const anonKey = process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY?.trim() || '';
  if (!supabaseUrl || !anonKey) return null;
  return { supabaseUrl, anonKey };
}

async function proxyToFeedbackEdgeFunction(
  req: NextRequest,
  options: { method: 'GET' | 'POST'; tokenQuery?: string; body?: unknown }
) {
  const edgeCfg = getEdgeProxyConfig();
  if (!edgeCfg) {
    return NextResponse.json(
      { error: 'Feedback service is temporarily unavailable.' },
      { status: 500, headers: { 'Cache-Control': 'no-store' } }
    );
  }

  const targetUrl =
    options.method === 'GET'
      ? `${edgeCfg.supabaseUrl}/functions/v1/customer-feedback?token=${encodeURIComponent(options.tokenQuery || '')}`
      : `${edgeCfg.supabaseUrl}/functions/v1/customer-feedback`;

  const clientIp = extractClientIp(req.headers);
  const edgeRes = await fetch(targetUrl, {
    method: options.method,
    headers: {
      apikey: edgeCfg.anonKey,
      'Content-Type': 'application/json',
      ...(clientIp !== 'unknown' ? { 'x-forwarded-for': clientIp } : {}),
    },
    ...(options.method === 'POST' ? { body: JSON.stringify(options.body) } : {}),
    cache: 'no-store',
  });

  const payload = await edgeRes.json().catch(() => ({
    error: edgeRes.ok ? undefined : INVALID_FEEDBACK_LINK_MESSAGE,
  }));

  return NextResponse.json(payload, {
    status: edgeRes.status,
    headers: {
      'Cache-Control': 'no-store, no-cache, must-revalidate',
      Pragma: 'no-cache',
    },
  });
}

function neutralInvalidResponse(status = 404) {
  return NextResponse.json(
    { error: INVALID_FEEDBACK_LINK_MESSAGE },
    {
      status,
      headers: {
        'Cache-Control': 'no-store, no-cache, must-revalidate',
        Pragma: 'no-cache',
      },
    }
  );
}

async function resolveGoogleReviewLink(supabase: ServerClient): Promise<string> {
  try {
    const { data } = await supabase
      .from('whatsapp_settings')
      .select('google_review_url')
      .limit(1)
      .maybeSingle();

    const row = data as { google_review_url?: string | null } | null;
    const dbUrl = cleanWhatsAppUrl(row?.google_review_url);
    if (dbUrl) return dbUrl;
  } catch {
    // Fall back to environment or config
  }

  const envUrl = cleanWhatsAppUrl(process.env.GOOGLE_REVIEW_URL);
  if (envUrl) return envUrl;

  return SHOP_CONFIG.defaultReviewUrl;
}

async function checkRateLimit(
  supabase: ServerClient,
  bucketKey: string,
  maxHits: number,
  windowSeconds: number
): Promise<boolean> {
  const { data, error } = await (supabase.rpc as unknown as (
    fn: string,
    args: Record<string, unknown>
  ) => Promise<{ data: unknown; error: { message: string } | null }>)(
    'check_feedback_rate_limit',
    {
      p_bucket_key: bucketKey,
      p_max_hits: maxHits,
      p_window_seconds: windowSeconds,
    }
  );

  if (error) {
    console.error('[api/feedback] Rate limit RPC error:', error.message);
    return false;
  }

  return Boolean(data);
}

async function findValidRequestByToken(
  supabase: ServerClient,
  rawToken: string
): Promise<{ row: FeedbackRequestRow; matched: true } | { matched: false }> {
  const tokenHash = hashFeedbackToken(rawToken);
  const { data, error } = await supabase
    .from('feedback_requests')
    .select(
      'id, job_id, token_hash, reminder_token_hash, template_type, status, expires_at, assigned_technician_snapshot'
    )
    .or(`token_hash.eq.${tokenHash},reminder_token_hash.eq.${tokenHash}`)
    .maybeSingle();

  if (error || !data) {
    return { matched: false };
  }

  const row = data as FeedbackRequestRow;
  const primaryMatch = timingSafeHashEqual(row.token_hash, tokenHash);
  const reminderMatch = row.reminder_token_hash
    ? timingSafeHashEqual(row.reminder_token_hash, tokenHash)
    : false;

  if (!primaryMatch && !reminderMatch) {
    return { matched: false };
  }

  if (row.status !== 'pending' || new Date(row.expires_at).getTime() <= Date.now()) {
    return { matched: false };
  }

  return { row, matched: true };
}

async function dispatchLowRatingAdminAlert(params: {
  supabaseUrl: string;
  serviceRoleKey: string;
  supabase: ServerClient;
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
  } catch (err: unknown) {
    console.error(
      '[api/feedback] Low-rating Edge dispatch error:',
      err instanceof Error ? err.message : 'Unknown error'
    );
  }

  // Fallback to direct in-app admin notification records if Edge Function is unreachable.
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

export async function GET(req: NextRequest) {
  const rawToken = req.nextUrl.searchParams.get('token');
  if (!isValidFeedbackTokenFormat(rawToken)) {
    return neutralInvalidResponse(404);
  }

  const admin = getServerAdminClient();
  if (!admin) {
    return proxyToFeedbackEdgeFunction(req, { method: 'GET', tokenQuery: rawToken });
  }

  const clientIp = extractClientIp(req.headers);
  const ipBucket = buildRateLimitBucketKey('ip', `get:${clientIp}`);
  const allowed = await checkRateLimit(admin.client, ipBucket, 30, 600);
  if (!allowed) {
    return NextResponse.json(
      { error: 'Too many requests. Please wait a few minutes and try again.' },
      { status: 429, headers: { 'Cache-Control': 'no-store' } }
    );
  }

  const found = await findValidRequestByToken(admin.client, rawToken);
  if (!found.matched) {
    return neutralInvalidResponse(404);
  }

  const { data: rawJobRow } = await admin.client
    .from('jobs')
    .select('job_code, device_type_id')
    .eq('id', found.row.job_id)
    .maybeSingle();

  const jobRow = rawJobRow as {
    job_code?: string | null;
    device_type_id?: string | null;
  } | null;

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
    typeof jobRow?.device_type_id === 'string' && jobRow.device_type_id.trim().length > 0
      ? jobRow.device_type_id.trim()
      : 'Device Repair';

  return NextResponse.json(
    {
      job_display_id: jobRow?.job_code || 'Service Job',
      device_label: deviceLabel || 'Device Repair',
      template_type: found.row.template_type,
      technicians: publicTechnicians,
    },
    {
      status: 200,
      headers: {
        'Cache-Control': 'no-store, no-cache, must-revalidate',
        Pragma: 'no-cache',
      },
    }
  );
}

export async function POST(req: NextRequest) {
  const csrfCheck = validateSameOriginCsrf({
    requestHost: req.headers.get('x-forwarded-host') || req.headers.get('host'),
    originHeader: req.headers.get('origin'),
    refererHeader: req.headers.get('referer'),
    csrfHeader: req.headers.get('x-feedback-csrf'),
    configuredSiteUrl: process.env.NEXT_PUBLIC_SITE_URL || null,
  });

  if (!csrfCheck.ok) {
    return NextResponse.json(
      { error: csrfCheck.error },
      { status: 403, headers: { 'Cache-Control': 'no-store' } }
    );
  }

  let rawBody: unknown;
  try {
    rawBody = await req.json();
  } catch {
    return NextResponse.json({ error: 'Invalid request payload.' }, { status: 400 });
  }

  const validated = validateFeedbackPayloadStructure(rawBody);
  if (!validated.ok) {
    return NextResponse.json(
      { error: validated.error },
      { status: validated.status, headers: { 'Cache-Control': 'no-store' } }
    );
  }

  const admin = getServerAdminClient();
  if (!admin) {
    return proxyToFeedbackEdgeFunction(req, { method: 'POST', body: rawBody });
  }

  const clientIp = extractClientIp(req.headers);
  const ipBucket = buildRateLimitBucketKey('ip', `post:${clientIp}`);
  const tokenBucket = buildRateLimitBucketKey('tok', hashFeedbackToken(validated.token));

  const [ipAllowed, tokenAllowed] = await Promise.all([
    checkRateLimit(admin.client, ipBucket, 10, 600),
    checkRateLimit(admin.client, tokenBucket, 6, 600),
  ]);

  if (!ipAllowed || !tokenAllowed) {
    return NextResponse.json(
      { error: 'Too many submission attempts. Please try again later.' },
      { status: 429, headers: { 'Cache-Control': 'no-store' } }
    );
  }

  const found = await findValidRequestByToken(admin.client, validated.token);
  if (!found.matched) {
    return neutralInvalidResponse(404);
  }

  const snapshot = Array.isArray(found.row.assigned_technician_snapshot)
    ? found.row.assigned_technician_snapshot
    : [];
  const snapshotIds = snapshot.map((t) => t.technician_id);

  const snapshotCheck = verifyRatingsMatchSnapshot(validated.technician_ratings, snapshotIds);
  if (!snapshotCheck.ok) {
    return NextResponse.json({ error: snapshotCheck.error }, { status: 400 });
  }

  const { data: rawSubmitResult, error: submitErr } = await admin.client.rpc(
    'submit_feedback_request',
    {
      p_request_id: found.row.id,
      p_experience_rating: validated.experience_rating,
      p_review_message: validated.review_message,
      p_tech_ratings: validated.technician_ratings,
    }
  );

  const submitResult = rawSubmitResult as {
    success?: boolean;
    has_low_rating?: boolean;
  } | null;

  if (submitErr || !submitResult || !submitResult.success) {
    return neutralInvalidResponse(404);
  }

  const [googleReviewLink, jobResult] = await Promise.all([
    resolveGoogleReviewLink(admin.client),
    admin.client.from('jobs').select('job_code').eq('id', found.row.job_id).maybeSingle(),
  ]);

  const jobDisplayRow = jobResult.data as { job_code?: string | null } | null;

  if (submitResult.has_low_rating) {
    const lowTechIds = new Set(
      validated.technician_ratings.filter((r) => r.rating <= 2).map((r) => r.technician_id)
    );
    const lowNames = snapshot
      .filter((t) => lowTechIds.has(t.technician_id.toLowerCase()))
      .map((t) => t.first_name);

    await dispatchLowRatingAdminAlert({
      supabaseUrl: admin.supabaseUrl,
      serviceRoleKey: admin.serviceRoleKey,
      supabase: admin.client,
      feedbackRequestId: found.row.id,
      jobId: found.row.job_id,
      jobDisplayId: jobDisplayRow?.job_code || 'Job',
      lowTechnicianNames: lowNames,
    });
  }

  return NextResponse.json(
    {
      submitted: true,
      google_review_link: googleReviewLink,
    },
    {
      status: 200,
      headers: {
        'Cache-Control': 'no-store, no-cache, must-revalidate',
        Pragma: 'no-cache',
      },
    }
  );
}
