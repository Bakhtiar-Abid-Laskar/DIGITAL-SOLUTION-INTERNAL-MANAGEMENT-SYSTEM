import 'server-only';
import { createClient } from '@supabase/supabase-js';
import { SHOP_CONFIG } from '@repairshop/shared/shopConfig';
import { cleanWhatsAppUrl } from '@repairshop/shared/whatsappTemplates';
import {
  INVALID_FEEDBACK_LINK_MESSAGE,
  buildRateLimitBucketKey,
  extractClientIp,
  hashFeedbackToken,
  isValidFeedbackTokenFormat,
  timingSafeHashEqual,
} from '@/lib/feedbackSecurity';
import { REDIRECT_IF_ALREADY_SUBMITTED, resolveMainSiteUrl } from '@/lib/feedbackConfig';

export interface PublicTechnician {
  technician_id: string;
  first_name: string;
}

export interface FeedbackContextPayload {
  job_display_id: string;
  customer_first_name: string | null;
  device_label: string;
  completed_at: string | null;
  template_type: 'completed' | 'not_repairable';
  expires_at: string;
  technicians: PublicTechnician[];
}

export interface SnapshotTechnician {
  technician_id: string;
  first_name: string;
  full_name?: string;
}

export interface FeedbackRequestRow {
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

export type FeedbackResolutionResult =
  | { state: 'valid'; row?: FeedbackRequestRow; context: FeedbackContextPayload; mainSiteUrl: string }
  | { state: 'submitted'; jobDisplayId: string; submittedAt: string | null; mainSiteUrl: string }
  | { state: 'invalid'; mainSiteUrl: string }
  | { state: 'rate_limited'; message: string; mainSiteUrl: string }
  | { state: 'error'; message: string; mainSiteUrl: string };

export const NO_STORE_HEADERS = {
  'Cache-Control': 'no-store, no-cache, must-revalidate',
  Pragma: 'no-cache',
} as const;

export function makeServerAdminClient(supabaseUrl: string, serviceRoleKey: string) {
  return createClient(supabaseUrl, serviceRoleKey, {
    auth: { persistSession: false, autoRefreshToken: false },
  });
}

export type ServerSupabaseClient = ReturnType<typeof makeServerAdminClient>;

export function getServerAdminHandle(): {
  supabaseUrl: string;
  serviceRoleKey: string;
  client: ServerSupabaseClient;
} | null {
  const supabaseUrl = process.env.NEXT_PUBLIC_SUPABASE_URL?.trim() || '';
  const serviceRoleKey = process.env.SUPABASE_SERVICE_ROLE_KEY?.trim() || '';
  if (!supabaseUrl || !serviceRoleKey) return null;
  return {
    supabaseUrl,
    serviceRoleKey,
    client: makeServerAdminClient(supabaseUrl, serviceRoleKey),
  };
}

export function getEdgeProxyConfig(): { supabaseUrl: string; anonKey: string } | null {
  const supabaseUrl = process.env.NEXT_PUBLIC_SUPABASE_URL?.trim().replace(/\/+$/, '') || '';
  const anonKey = process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY?.trim() || '';
  if (!supabaseUrl || !anonKey) return null;
  return { supabaseUrl, anonKey };
}

export async function checkFeedbackRateLimit(
  supabase: ServerSupabaseClient,
  bucketKey: string,
  maxHits: number,
  windowSeconds: number,
): Promise<boolean> {
  const { data, error } = await (supabase.rpc as unknown as (
    fn: string,
    args: Record<string, unknown>,
  ) => Promise<{ data: unknown; error: { message: string } | null }>)(
    'check_feedback_rate_limit',
    {
      p_bucket_key: bucketKey,
      p_max_hits: maxHits,
      p_window_seconds: windowSeconds,
    },
  );

  if (error) {
    console.error('[feedbackServer] Rate limit RPC error:', error.message);
    return false;
  }

  return Boolean(data);
}

export async function resolveGoogleReviewLinkServer(supabase: ServerSupabaseClient): Promise<string> {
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

function extractCustomerFirstName(fullName: string | null | undefined): string | null {
  if (!fullName || typeof fullName !== 'string') return null;
  const trimmed = fullName.trim();
  if (!trimmed) return null;
  return trimmed.split(/\s+/)[0] || null;
}

/**
 * Resolves a feedback token on the server before any page HTML is rendered.
 * Invalid, malformed, expired, revoked, or cancelled-job tokens all return `state: 'invalid'`
 * so callers redirect identically without leaking token existence.
 */
export async function resolveFeedbackRequestServer(
  rawToken: string | null | undefined,
  reqHeaders: Pick<Headers, 'get'>,
  options?: { skipRateLimit?: boolean },
): Promise<FeedbackResolutionResult> {
  const mainSiteUrl = resolveMainSiteUrl();

  if (!isValidFeedbackTokenFormat(rawToken)) {
    return { state: 'invalid', mainSiteUrl };
  }

  const clientIp = extractClientIp(reqHeaders);
  const admin = getServerAdminHandle();

  // Edge fallback when Next.js server does not have SUPABASE_SERVICE_ROLE_KEY configured
  if (!admin) {
    const edgeCfg = getEdgeProxyConfig();
    if (!edgeCfg) {
      return {
        state: 'error',
        message: 'Feedback service is temporarily unavailable.',
        mainSiteUrl,
      };
    }

    try {
      const res = await fetch(
        `${edgeCfg.supabaseUrl}/functions/v1/customer-feedback?token=${encodeURIComponent(rawToken)}`,
        {
          method: 'GET',
          headers: {
            apikey: edgeCfg.anonKey,
            ...(clientIp !== 'unknown' ? { 'x-forwarded-for': clientIp } : {}),
          },
          cache: 'no-store',
        },
      );

      const data = (await res.json().catch(() => null)) as Record<string, unknown> | null;
      if (res.status === 429) {
        return {
          state: 'rate_limited',
          message:
            typeof data?.error === 'string'
              ? data.error
              : 'Too many requests. Please wait a few minutes and try again.',
          mainSiteUrl,
        };
      }

      if (res.status === 404 || res.status === 410 || !res.ok || !data) {
        return { state: 'invalid', mainSiteUrl };
      }

      if (data.state === 'submitted') {
        if (REDIRECT_IF_ALREADY_SUBMITTED) {
          return { state: 'invalid', mainSiteUrl };
        }
        return {
          state: 'submitted',
          jobDisplayId: String(data.job_display_id || 'Service Job'),
          submittedAt: typeof data.submitted_at === 'string' ? data.submitted_at : null,
          mainSiteUrl,
        };
      }

      return {
        state: 'valid',
        context: {
          job_display_id: String(data.job_display_id || 'Service Job'),
          customer_first_name:
            typeof data.customer_first_name === 'string' ? data.customer_first_name : null,
          device_label: String(data.device_label || 'Device Repair'),
          completed_at: typeof data.completed_at === 'string' ? data.completed_at : null,
          template_type: data.template_type === 'not_repairable' ? 'not_repairable' : 'completed',
          expires_at: typeof data.expires_at === 'string' ? data.expires_at : '',
          technicians: Array.isArray(data.technicians)
            ? (data.technicians as PublicTechnician[])
            : [],
        },
        mainSiteUrl,
      };
    } catch {
      return {
        state: 'error',
        message: 'Unable to reach the feedback service. Please try again.',
        mainSiteUrl,
      };
    }
  }

  if (!options?.skipRateLimit) {
    const ipBucket = buildRateLimitBucketKey('ip', `get:${clientIp}`);
    const allowed = await checkFeedbackRateLimit(admin.client, ipBucket, 30, 600);
    if (!allowed) {
      console.warn('[feedbackServer] Rate limit exceeded', { bucketPrefix: ipBucket.slice(0, 11) });
      return {
        state: 'rate_limited',
        message: 'Too many requests. Please wait a few minutes and try again.',
        mainSiteUrl,
      };
    }
  }

  const tokenHash = hashFeedbackToken(rawToken);
  const { data: reqData, error: reqErr } = await admin.client
    .from('feedback_requests')
    .select(
      'id, job_id, token_hash, reminder_token_hash, template_type, status, expires_at, submitted_at, created_at, assigned_technician_snapshot',
    )
    .or(`token_hash.eq.${tokenHash},reminder_token_hash.eq.${tokenHash}`)
    .maybeSingle();

  if (reqErr || !reqData) {
    return { state: 'invalid', mainSiteUrl };
  }

  const row = reqData as FeedbackRequestRow;
  const primaryMatch = timingSafeHashEqual(row.token_hash, tokenHash);
  const reminderMatch = row.reminder_token_hash
    ? timingSafeHashEqual(row.reminder_token_hash, tokenHash)
    : false;

  if (!primaryMatch && !reminderMatch) {
    return { state: 'invalid', mainSiteUrl };
  }

  const { data: rawJobRow } = await admin.client
    .from('jobs')
    .select('id, job_code, customer_name, device_type_id, status, completed_at')
    .eq('id', row.job_id)
    .maybeSingle();

  const jobRow = rawJobRow as {
    id?: string;
    job_code?: string | null;
    customer_name?: string | null;
    device_type_id?: string | null;
    status?: string | null;
    completed_at?: string | null;
  } | null;

  // Missing, deleted, or cancelled jobs behave identically to invalid/expired links
  if (!jobRow || !jobRow.id || jobRow.status === 'Cancelled') {
    return { state: 'invalid', mainSiteUrl };
  }

  if (row.status === 'submitted') {
    if (REDIRECT_IF_ALREADY_SUBMITTED) {
      return { state: 'invalid', mainSiteUrl };
    }
    return {
      state: 'submitted',
      jobDisplayId: jobRow.job_code || 'Service Job',
      submittedAt: row.submitted_at,
      mainSiteUrl,
    };
  }

  const isExpired =
    row.status === 'expired' ||
    row.status === 'revoked' ||
    row.status !== 'pending' ||
    new Date(row.expires_at).getTime() <= Date.now();

  if (isExpired) {
    if (row.status === 'pending') {
      await admin.client
        .from('feedback_requests')
        .update({ status: 'expired' })
        .eq('id', row.id)
        .eq('status', 'pending');
    }
    return { state: 'invalid', mainSiteUrl };
  }

  const snapshot = Array.isArray(row.assigned_technician_snapshot)
    ? row.assigned_technician_snapshot
    : [];

  const publicTechnicians: PublicTechnician[] = snapshot
    .filter((t) => t && typeof t.technician_id === 'string')
    .map((t) => ({
      technician_id: t.technician_id,
      first_name: t.first_name || 'Technician',
    }));

  const deviceLabel =
    typeof jobRow.device_type_id === 'string' && jobRow.device_type_id.trim().length > 0
      ? jobRow.device_type_id.trim()
      : 'Device Repair';

  return {
    state: 'valid',
    row,
    context: {
      job_display_id: jobRow.job_code || 'Service Job',
      customer_first_name: extractCustomerFirstName(jobRow.customer_name),
      device_label: deviceLabel,
      completed_at: jobRow.completed_at || row.created_at || null,
      template_type: row.template_type,
      expires_at: row.expires_at,
      technicians: publicTechnicians,
    },
    mainSiteUrl,
  };
}

export function formatNeutralInvalidPayload() {
  return {
    error: INVALID_FEEDBACK_LINK_MESSAGE,
    redirect_url: resolveMainSiteUrl(),
  };
}
