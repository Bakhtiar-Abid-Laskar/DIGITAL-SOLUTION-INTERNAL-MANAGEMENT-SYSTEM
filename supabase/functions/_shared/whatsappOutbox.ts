// whatsappOutbox.ts — Durable Outbox Enqueue Helper for RepairShop Edge Functions
// Replaces direct Meta Cloud API HTTP calls: Edge Functions insert a 'queued' row
// into public.whatsapp_messages and let the single-instance Baileys wa-gateway send it.

import { normalizePhoneForWhatsApp } from './whatsappTemplates.ts';

export type WhatsAppOutboxKind =
  | 'JOB_CREATED'
  | 'JOB_STATUS_CHANGED'
  | 'JOB_COMPLETED'
  | 'DEVICE_DELIVERED'
  | 'REVIEW_REQUEST'
  | 'SALE_CREATED'
  | 'INVOICE_PDF'
  | 'PAYMENT_PENDING'
  | 'ONSITE_COMPLETION_PIN'
  | 'FEEDBACK_COMPLETED'
  | 'FEEDBACK_NOT_REPAIRABLE'
  | 'FEEDBACK_REMINDER'
  | 'TEST_MESSAGE';

export interface QueueWhatsAppOptions {
  phone: string;
  customerName?: string;
  eventType: WhatsAppOutboxKind;
  messageText: string;
  attachmentUrl?: string;
  attachmentName?: string;
  attachmentMimetype?: string;
  jobId?: string;
  saleId?: string;
  invoiceId?: string;
  dedupeKey?: string | null;
}

const QUIET_HOURS_DEFERRED_KINDS = new Set<WhatsAppOutboxKind>([
  'PAYMENT_PENDING',
  'REVIEW_REQUEST',
  'FEEDBACK_REMINDER',
]);

/**
 * Computes scheduled_at in UTC respecting IST (UTC+05:30) quiet hours (22:00 - 07:00)
 * ONLY for non-urgent reminders (PAYMENT_PENDING, REVIEW_REQUEST).
 * Urgent operational messages send immediately at any hour.
 */
export function computeScheduledAt(eventType: WhatsAppOutboxKind, now = new Date()): string {
  if (!QUIET_HOURS_DEFERRED_KINDS.has(eventType)) {
    return now.toISOString();
  }

  const IST_OFFSET_MS = 330 * 60 * 1000;
  const istDate = new Date(now.getTime() + IST_OFFSET_MS);
  const istHour = istDate.getUTCHours();

  // Quiet hours: 22:00..23:59 or 00:00..06:59 IST
  if (istHour >= 22) {
    // Next day 07:00:00 IST
    const nextMorningIst = new Date(
      Date.UTC(istDate.getUTCFullYear(), istDate.getUTCMonth(), istDate.getUTCDate() + 1, 7, 0, 0, 0)
    );
    return new Date(nextMorningIst.getTime() - IST_OFFSET_MS).toISOString();
  }

  if (istHour < 7) {
    // Same day 07:00:00 IST
    const sameMorningIst = new Date(
      Date.UTC(istDate.getUTCFullYear(), istDate.getUTCMonth(), istDate.getUTCDate(), 7, 0, 0, 0)
    );
    return new Date(sameMorningIst.getTime() - IST_OFFSET_MS).toISOString();
  }

  return now.toISOString();
}

/**
 * Queues a customer-only WhatsApp message into public.whatsapp_messages.
 * Deduplicates repeated webhook invocations via unique dedupe_key.
 */
export async function queueCustomerWhatsApp(
  supabase: any,
  options: QueueWhatsAppOptions
): Promise<{ success: boolean; queued?: boolean; skipped?: boolean; outboxId?: string; error?: string }> {
  const {
    phone,
    customerName,
    eventType,
    messageText,
    attachmentUrl,
    attachmentName,
    attachmentMimetype,
    jobId,
    saleId,
    invoiceId,
    dedupeKey,
  } = options;

  // 1. Check Event Toggle in whatsapp_settings
  try {
    const { data: settings } = await supabase
      .from('whatsapp_settings')
      .select(
        'is_active, notify_job_created, notify_job_status_changed, notify_job_completed, notify_device_delivered, notify_review_link, notify_sale_created, notify_invoice_pdf, notify_payment_pending'
      )
      .eq('is_active', true)
      .limit(1)
      .maybeSingle();

    if (settings) {
      const toggleMap: Record<string, boolean | undefined> = {
        JOB_CREATED: settings.notify_job_created,
        JOB_STATUS_CHANGED: settings.notify_job_status_changed,
        JOB_COMPLETED: settings.notify_job_completed,
        DEVICE_DELIVERED: settings.notify_device_delivered,
        REVIEW_REQUEST: settings.notify_review_link,
        SALE_CREATED: settings.notify_sale_created,
        INVOICE_PDF: settings.notify_invoice_pdf,
        PAYMENT_PENDING: settings.notify_payment_pending,
      };

      if (toggleMap[eventType] === false) {
        return { success: true, skipped: true };
      }
    }
  } catch (err: any) {
    console.warn('[WhatsApp Outbox] Could not read whatsapp_settings toggles:', err?.message);
  }

  // 2. Validate & normalize customer phone number
  const cleanPhone = normalizePhoneForWhatsApp(phone);
  if (!cleanPhone) {
    const errMsg = 'Invalid customer phone format';
    await supabase.from('whatsapp_messages').insert({
      job_id: jobId || null,
      sale_id: saleId || null,
      invoice_id: invoiceId || null,
      to_number: String(phone || 'UNKNOWN').slice(0, 32),
      customer_name: customerName || null,
      event_type: eventType,
      kind: eventType,
      message_body: messageText,
      attachment_url: attachmentUrl || null,
      attachment_name: attachmentName || null,
      attachment_mimetype: attachmentMimetype || null,
      status: 'failed',
      last_error: errMsg,
      error_detail: errMsg,
      attempts: 1,
    });
    return { success: false, error: errMsg };
  }

  const scheduledAt = computeScheduledAt(eventType);

  const rowPayload: Record<string, any> = {
    job_id: jobId || null,
    sale_id: saleId || null,
    invoice_id: invoiceId || null,
    to_number: cleanPhone,
    customer_name: customerName || null,
    event_type: eventType,
    kind: eventType,
    message_body: messageText,
    document_url: attachmentUrl || null,
    attachment_url: attachmentUrl || null,
    attachment_name: attachmentName || null,
    attachment_mimetype: attachmentMimetype || null,
    status: 'queued',
    attempts: 0,
    scheduled_at: scheduledAt,
    updated_at: new Date().toISOString(),
  };

  if (dedupeKey) {
    rowPayload.dedupe_key = dedupeKey;
    const { data, error } = await supabase
      .from('whatsapp_messages')
      .upsert(rowPayload, { onConflict: 'dedupe_key', ignoreDuplicates: true })
      .select('id')
      .maybeSingle();

    if (error) {
      console.error('[WhatsApp Outbox] Enqueue error:', error.message);
      return { success: false, error: error.message };
    }
    return { success: true, queued: true, outboxId: data?.id };
  }

  const { data, error } = await supabase
    .from('whatsapp_messages')
    .insert(rowPayload)
    .select('id')
    .single();

  if (error) {
    console.error('[WhatsApp Outbox] Enqueue insert error:', error.message);
    return { success: false, error: error.message };
  }

  return { success: true, queued: true, outboxId: data?.id };
}
