import { queueCustomerWhatsApp } from './whatsappOutbox.ts';
import {
  buildWhatsAppMessage,
  WhatsAppEventType,
} from './whatsappTemplates.ts';
import {
  FEEDBACK_LINK_VALIDITY_DAYS,
  SHOP_CONFIG,
} from './shopConfig.ts';

declare const Deno: any;

export interface TechnicianSnapshot {
  technician_id: string;
  first_name: string;
  full_name: string;
}

function bytesToBase64Url(bytes: Uint8Array): string {
  let binary = '';
  for (let i = 0; i < bytes.length; i++) {
    binary += String.fromCharCode(bytes[i]);
  }
  return btoa(binary).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');
}

async function sha256Hex(input: string): Promise<string> {
  const digest = await crypto.subtle.digest('SHA-256', new TextEncoder().encode(input));
  return Array.from(new Uint8Array(digest))
    .map((b) => b.toString(16).padStart(2, '0'))
    .join('');
}

export async function generateFeedbackToken(): Promise<{ token: string; tokenHash: string }> {
  const bytes = new Uint8Array(32);
  crypto.getRandomValues(bytes);
  const token = bytesToBase64Url(bytes);
  const tokenHash = await sha256Hex(token);
  return { token, tokenHash };
}

export function resolveFeedbackBaseUrl(): string {
  const raw =
    Deno.env.get('PUBLIC_FEEDBACK_BASE_URL') ||
    Deno.env.get('SITE_URL') ||
    Deno.env.get('ADMIN_URL') ||
    'https://internalmanagement.digitalsolution.cc';
  const first = raw.split(',')[0].trim().replace(/\/+$/, '');
  return first || 'https://internalmanagement.digitalsolution.cc';
}

export async function resolveGoogleReviewUrl(supabase: any): Promise<string> {
  const envUrl = (Deno.env.get('GOOGLE_REVIEW_URL') || '').trim();
  try {
    const { data } = await supabase
      .from('whatsapp_settings')
      .select('google_review_url')
      .eq('is_active', true)
      .limit(1)
      .maybeSingle();
    if (data?.google_review_url?.trim()) {
      return data.google_review_url.trim();
    }
  } catch {
    // non-fatal fallback
  }
  return envUrl || SHOP_CONFIG.defaultReviewUrl;
}

async function snapshotAssignedTechnicians(
  supabase: any,
  job: { id: string; technician_id?: string | null }
): Promise<TechnicianSnapshot[]> {
  const ids = new Set<string>();
  if (job.technician_id) ids.add(job.technician_id);

  const { data: jtRows } = await supabase
    .from('job_technicians')
    .select('technician_id')
    .eq('job_id', job.id)
    .is('removed_at', null);

  for (const row of jtRows || []) {
    if (row?.technician_id) ids.add(row.technician_id);
  }

  if (ids.size === 0) return [];

  const { data: users } = await supabase
    .from('users')
    .select('id, name')
    .in('id', Array.from(ids));

  return (users || []).map((u: any) => {
    const fullName = String(u.name || 'Technician').trim();
    const firstName = fullName.split(/\s+/)[0] || 'Technician';
    return {
      technician_id: u.id,
      first_name: firstName,
      full_name: fullName,
    };
  });
}

/**
 * Idempotently creates at most ONE feedback request for a Completed or Not Repairable job,
 * snapshots assigned technicians, and sends the WhatsApp request via queueCustomerWhatsApp.
 */
export async function createAndQueueFeedbackRequest(
  supabase: any,
  job: {
    id: string;
    job_code: string;
    status: string;
    customer_id?: string | null;
    customer_name?: string | null;
    customer_contact?: string | null;
    technician_id?: string | null;
  }
): Promise<{ created: boolean; skippedReason?: string; tokenHashPrefix?: string }> {
  if (job.status !== 'Completed' && job.status !== 'Not Repairable') {
    return { created: false, skippedReason: 'status_not_eligible' };
  }
  if (!job.customer_contact) {
    return { created: false, skippedReason: 'missing_customer_contact' };
  }

  const { data: existing } = await supabase
    .from('feedback_requests')
    .select('id')
    .eq('job_id', job.id)
    .maybeSingle();

  if (existing?.id) {
    return { created: false, skippedReason: 'already_exists' };
  }

  const templateType = job.status === 'Not Repairable' ? 'not_repairable' : 'completed';
  const { token, tokenHash } = await generateFeedbackToken();
  const snapshot = await snapshotAssignedTechnicians(supabase, job);
  const expiresAt = new Date(
    Date.now() + FEEDBACK_LINK_VALIDITY_DAYS * 24 * 60 * 60 * 1000
  ).toISOString();

  const { data: inserted, error: insertErr } = await supabase
    .from('feedback_requests')
    .insert({
      job_id: job.id,
      customer_id: job.customer_id || null,
      token_hash: tokenHash,
      template_type: templateType,
      status: 'pending',
      assigned_technician_snapshot: snapshot,
      expires_at: expiresAt,
      review_source: 'whatsapp_feedback',
    })
    .select('id')
    .single();

  if (insertErr) {
    // Unique violation (23505) guarantees idempotency under concurrent updates
    if (insertErr.code === '23505') {
      return { created: false, skippedReason: 'duplicate_race' };
    }
    throw new Error(insertErr.message);
  }

  const feedbackLink = `${resolveFeedbackBaseUrl()}/feedback/${token}`;
  const googleReviewLink = await resolveGoogleReviewUrl(supabase);
  const eventType =
    templateType === 'not_repairable'
      ? WhatsAppEventType.FEEDBACK_NOT_REPAIRABLE
      : WhatsAppEventType.FEEDBACK_COMPLETED;

  const messageText = buildWhatsAppMessage(eventType, {
    customerName: job.customer_name,
    jobCode: job.job_code,
    feedbackLink,
    googleReviewLink,
  });

  const queueRes = await queueCustomerWhatsApp(supabase, {
    phone: job.customer_contact,
    customerName: job.customer_name || undefined,
    eventType: templateType === 'not_repairable' ? 'FEEDBACK_NOT_REPAIRABLE' : 'FEEDBACK_COMPLETED',
    messageText,
    jobId: job.id,
    dedupeKey: `feedback_req:${job.id}`,
  });

  if (queueRes.success) {
    await supabase
      .from('feedback_requests')
      .update({ sent_at: new Date().toISOString() })
      .eq('id', inserted.id);
  }

  console.log(`[Feedback] Created request prefix=${tokenHash.slice(0, 8)} queued=${queueRes.queued ?? false}`);
  return { created: true, tokenHashPrefix: tokenHash.slice(0, 8) };
}

/**
 * Sends at most ONE gentle reminder 24 to 48 hours after initial send
 * if feedback is still pending and not expired.
 */
export async function sendDueFeedbackReminders(supabase: any): Promise<{ processed: number; sent: number }> {
  const nowMs = Date.now();
  const minSentAt = new Date(nowMs - 48 * 60 * 60 * 1000).toISOString();
  const maxSentAt = new Date(nowMs - 24 * 60 * 60 * 1000).toISOString();
  const nowIso = new Date(nowMs).toISOString();

  const { data: candidates, error } = await supabase
    .from('feedback_requests')
    .select('id, job_id, template_type, jobs!inner(id, job_code, customer_name, customer_contact)')
    .eq('status', 'pending')
    .is('reminder_sent_at', null)
    .gte('sent_at', minSentAt)
    .lte('sent_at', maxSentAt)
    .gt('expires_at', nowIso)
    .limit(50);

  if (error) throw new Error(error.message);
  if (!candidates || candidates.length === 0) {
    return { processed: 0, sent: 0 };
  }

  const googleReviewLink = await resolveGoogleReviewUrl(supabase);
  const baseUrl = resolveFeedbackBaseUrl();
  let sentCount = 0;

  for (const row of candidates) {
    const job = (row as any).jobs;
    if (!job?.customer_contact) continue;

    const { token, tokenHash } = await generateFeedbackToken();
    const { data: claimed } = await supabase
      .from('feedback_requests')
      .update({
        reminder_sent_at: new Date().toISOString(),
        reminder_token_hash: tokenHash,
      })
      .eq('id', row.id)
      .eq('status', 'pending')
      .is('reminder_sent_at', null)
      .select('id')
      .maybeSingle();

    if (!claimed) continue;

    const eventType =
      row.template_type === 'not_repairable'
        ? WhatsAppEventType.FEEDBACK_NOT_REPAIRABLE
        : WhatsAppEventType.FEEDBACK_COMPLETED;

    const messageText = buildWhatsAppMessage(eventType, {
      customerName: job.customer_name,
      jobCode: job.job_code,
      feedbackLink: `${baseUrl}/feedback/${token}`,
      googleReviewLink,
      isReminder: true,
    });

    const queueRes = await queueCustomerWhatsApp(supabase, {
      phone: job.customer_contact,
      customerName: job.customer_name || undefined,
      eventType: 'FEEDBACK_REMINDER',
      messageText,
      jobId: job.id,
      dedupeKey: `feedback_rem:${row.id}`,
    });

    if (queueRes.success) {
      sentCount++;
    }
  }

  return { processed: candidates.length, sent: sentCount };
}
