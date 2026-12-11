import { NextRequest, NextResponse } from 'next/server';
import {
  INVALID_FEEDBACK_LINK_MESSAGE,
  buildRateLimitBucketKey,
  extractClientIp,
  hashFeedbackToken,
  isValidFeedbackTokenFormat,
  validateFeedbackPayloadStructure,
  validateSameOriginCsrf,
  verifyRatingsMatchSnapshot,
} from '@/lib/feedbackSecurity';
import {
  NO_STORE_HEADERS,
  ServerSupabaseClient,
  checkFeedbackRateLimit,
  formatNeutralInvalidPayload,
  getEdgeProxyConfig,
  getServerAdminHandle,
  resolveFeedbackRequestServer,
  resolveGoogleReviewLinkServer,
} from '@/lib/feedbackServer';
import { REDIRECT_IF_ALREADY_SUBMITTED, resolveMainSiteUrl } from '@/lib/feedbackConfig';

export const dynamic = 'force-dynamic';

function neutralGoneResponse() {
  return NextResponse.json(
    formatNeutralInvalidPayload(),
    {
      status: 410,
      headers: NO_STORE_HEADERS,
    },
  );
}

async function proxyPostToEdgeFunction(req: NextRequest, rawBody: unknown) {
  const edgeCfg = getEdgeProxyConfig();
  if (!edgeCfg) {
    return NextResponse.json(
      { error: 'Feedback service is temporarily unavailable.' },
      { status: 500, headers: NO_STORE_HEADERS },
    );
  }

  const clientIp = extractClientIp(req.headers);
  const edgeRes = await fetch(`${edgeCfg.supabaseUrl}/functions/v1/customer-feedback`, {
    method: 'POST',
    headers: {
      apikey: edgeCfg.anonKey,
      'Content-Type': 'application/json',
      ...(clientIp !== 'unknown' ? { 'x-forwarded-for': clientIp } : {}),
    },
    body: JSON.stringify(rawBody),
    cache: 'no-store',
  });

  const payload = await edgeRes.json().catch(() => formatNeutralInvalidPayload());
  return NextResponse.json(payload, {
    status: edgeRes.status === 404 ? 410 : edgeRes.status,
    headers: NO_STORE_HEADERS,
  });
}

async function dispatchLowRatingAdminAlert(params: {
  supabaseUrl: string;
  serviceRoleKey: string;
  supabase: ServerSupabaseClient;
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
      err instanceof Error ? err.message : 'Unknown error',
    );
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
        })),
      );
    }
  } catch {
    // Non-fatal alert error
  }
}

export async function GET(req: NextRequest) {
  const rawToken = req.nextUrl.searchParams.get('token');
  if (!isValidFeedbackTokenFormat(rawToken)) {
    return neutralGoneResponse();
  }

  const resolved = await resolveFeedbackRequestServer(rawToken, req.headers);

  if (resolved.state === 'invalid') {
    return neutralGoneResponse();
  }

  if (resolved.state === 'rate_limited') {
    return NextResponse.json(
      { error: resolved.message },
      { status: 429, headers: NO_STORE_HEADERS },
    );
  }

  if (resolved.state === 'error') {
    return NextResponse.json(
      { error: resolved.message },
      { status: 500, headers: NO_STORE_HEADERS },
    );
  }

  if (resolved.state === 'submitted') {
    if (REDIRECT_IF_ALREADY_SUBMITTED) {
      return neutralGoneResponse();
    }
    return NextResponse.json(
      {
        state: 'submitted',
        job_display_id: resolved.jobDisplayId,
        submitted_at: resolved.submittedAt,
        main_site_url: resolved.mainSiteUrl,
      },
      { status: 200, headers: NO_STORE_HEADERS },
    );
  }

  return NextResponse.json(
    {
      state: 'valid',
      ...resolved.context,
      main_site_url: resolved.mainSiteUrl,
    },
    { status: 200, headers: NO_STORE_HEADERS },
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
    console.warn('[api/feedback] CSRF check rejected');
    return NextResponse.json(
      { error: csrfCheck.error },
      { status: 403, headers: NO_STORE_HEADERS },
    );
  }

  let rawBody: unknown;
  try {
    rawBody = await req.json();
  } catch {
    return NextResponse.json(
      { error: 'Invalid request payload.' },
      { status: 400, headers: NO_STORE_HEADERS },
    );
  }

  const validated = validateFeedbackPayloadStructure(rawBody);
  if (!validated.ok) {
    if (validated.invalidToken || validated.isHoneypot) {
      return neutralGoneResponse();
    }
    return NextResponse.json(
      { error: validated.error },
      { status: validated.status, headers: NO_STORE_HEADERS },
    );
  }

  const admin = getServerAdminHandle();
  if (!admin) {
    return proxyPostToEdgeFunction(req, rawBody);
  }

  const clientIp = extractClientIp(req.headers);
  const ipBucket = buildRateLimitBucketKey('ip', `post:${clientIp}`);
  const tokenBucket = buildRateLimitBucketKey('tok', hashFeedbackToken(validated.token));

  const [ipAllowed, tokenAllowed] = await Promise.all([
    checkFeedbackRateLimit(admin.client, ipBucket, 10, 600),
    checkFeedbackRateLimit(admin.client, tokenBucket, 6, 600),
  ]);

  if (!ipAllowed || !tokenAllowed) {
    console.warn('[api/feedback] Submission rate limit exceeded', {
      ipBucketPrefix: ipBucket.slice(0, 11),
      tokenBucketPrefix: tokenBucket.slice(0, 11),
    });
    return NextResponse.json(
      { error: 'Too many submission attempts. Please try again later.' },
      { status: 429, headers: NO_STORE_HEADERS },
    );
  }

  const resolved = await resolveFeedbackRequestServer(validated.token, req.headers, {
    skipRateLimit: true,
  });

  if (resolved.state === 'submitted') {
    if (REDIRECT_IF_ALREADY_SUBMITTED) {
      return neutralGoneResponse();
    }
    return NextResponse.json(
      {
        error: 'Your feedback has already been received.',
        already_submitted: true,
        redirect_url: resolveMainSiteUrl(),
      },
      { status: 409, headers: NO_STORE_HEADERS },
    );
  }

  if (resolved.state !== 'valid' || !resolved.row) {
    return neutralGoneResponse();
  }

  const snapshot = Array.isArray(resolved.row.assigned_technician_snapshot)
    ? resolved.row.assigned_technician_snapshot
    : [];
  const snapshotIds = snapshot.map((t) => t.technician_id);

  const snapshotCheck = verifyRatingsMatchSnapshot(validated.technician_ratings, snapshotIds);
  if (!snapshotCheck.ok) {
    return NextResponse.json(
      { error: snapshotCheck.error },
      { status: 400, headers: NO_STORE_HEADERS },
    );
  }

  const { data: rawSubmitResult, error: submitErr } = await admin.client.rpc(
    'submit_feedback_request',
    {
      p_request_id: resolved.row.id,
      p_experience_rating: validated.experience_rating,
      p_review_message: validated.review_message,
      p_tech_ratings: validated.technician_ratings,
    },
  );

  const submitResult = rawSubmitResult as {
    success?: boolean;
    reason?: string;
    has_low_rating?: boolean;
  } | null;

  if (submitErr || !submitResult || !submitResult.success) {
    if (submitResult?.reason === 'already_submitted' && !REDIRECT_IF_ALREADY_SUBMITTED) {
      return NextResponse.json(
        {
          error: 'Your feedback has already been received.',
          already_submitted: true,
          redirect_url: resolveMainSiteUrl(),
        },
        { status: 409, headers: NO_STORE_HEADERS },
      );
    }
    return neutralGoneResponse();
  }

  const googleReviewLink = await resolveGoogleReviewLinkServer(admin.client);

  if (submitResult.has_low_rating) {
    const lowTechIds = new Set(
      validated.technician_ratings.filter((r) => r.rating <= 2).map((r) => r.technician_id),
    );
    const lowNames = snapshot
      .filter((t) => lowTechIds.has(t.technician_id.toLowerCase()))
      .map((t) => t.first_name);

    await dispatchLowRatingAdminAlert({
      supabaseUrl: admin.supabaseUrl,
      serviceRoleKey: admin.serviceRoleKey,
      supabase: admin.client,
      feedbackRequestId: resolved.row.id,
      jobId: resolved.row.job_id,
      jobDisplayId: resolved.context.job_display_id || 'Job',
      lowTechnicianNames: lowNames,
    });
  }

  return NextResponse.json(
    {
      submitted: true,
      google_review_link: googleReviewLink,
      message: INVALID_FEEDBACK_LINK_MESSAGE,
    },
    { status: 200, headers: NO_STORE_HEADERS },
  );
}
