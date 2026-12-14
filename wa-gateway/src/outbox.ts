import type { SupabaseClient } from '@supabase/supabase-js';
import { proto, type WAMessageUpdate } from '@whiskeysockets/baileys';
import dayjs from 'dayjs';
import utc from 'dayjs/plugin/utc.js';
import timezone from 'dayjs/plugin/timezone.js';
import { downloadPrivateInvoicePdf, generateAndStoreInvoicePdf } from './pdf.js';
import { parseSupabaseStorageObjectUrl } from './helpers.js';
import { logEvent } from './logger.js';
import type { AttachmentInput, WhatsAppService } from './session.js';

dayjs.extend(utc);
dayjs.extend(timezone);

const IST_TZ = 'Asia/Kolkata';
const IDLE_POLL_MS = 2500;
const QUIET_HOUR_KINDS = new Set(['PAYMENT_PENDING', 'REVIEW_REQUEST', 'FEEDBACK_REMINDER']);
const MAX_DAILY_SENDS = Math.max(1, Number(process.env.WA_MAX_DAILY_SENDS || 500));

export interface OutboxRow {
  id: string;
  to_number: string;
  message_body: string | null;
  kind: string | null;
  event_type: string | null;
  invoice_id: string | null;
  job_id: string | null;
  sale_id: string | null;
  storage_bucket: string | null;
  storage_path: string | null;
  attachment_url: string | null;
  attachment_name: string | null;
  attachment_mimetype: string | null;
  document_url: string | null;
  attempts: number;
  max_attempts: number;
  status: string;
}

export interface OutboxWorkerDeps {
  supabase: SupabaseClient;
  supabaseUrl: string;
  serviceRoleKey: string;
  whatsappService: WhatsAppService;
  tenantId: string;
}

/**
 * Computes whether current IST time is inside quiet hours (22:00 - 07:00 IST),
 * and if so returns the next 07:00:00 IST instant in UTC ISO format.
 */
export function getNextAllowedQuietHoursIso(kind: string | null | undefined, nowMs = Date.now()): string | null {
  if (!kind || !QUIET_HOUR_KINDS.has(kind)) {
    return null;
  }

  const nowIst = dayjs(nowMs).tz(IST_TZ);
  const hour = nowIst.hour();

  if (hour >= 22) {
    return nowIst.add(1, 'day').hour(7).minute(0).second(0).millisecond(0).toISOString();
  }
  if (hour < 7) {
    return nowIst.hour(7).minute(0).second(0).millisecond(0).toISOString();
  }
  return null;
}

function randomPacingDelayMs(): number {
  return 3000 + Math.floor(Math.random() * 5001);
}

function computeRetryDelayMs(attempts: number): number {
  const exp = Math.max(0, attempts - 1);
  return Math.min(30 * 60_000, 30_000 * Math.pow(2, exp));
}

export class OutboxWorker {
  private timer: NodeJS.Timeout | null = null;
  private running = false;
  private polling = false;

  constructor(private readonly deps: OutboxWorkerDeps) {}

  start(): void {
    if (this.running) return;
    this.running = true;
    void this.recoverStaleRows().finally(() => {
      this.scheduleNext(500);
    });
  }

  stop(): void {
    this.running = false;
    if (this.timer) {
      clearTimeout(this.timer);
      this.timer = null;
    }
  }

  /**
   * Stops scheduling new polls and waits for any in-flight dispatch to finish.
   */
  async drainAndStop(maxWaitMs = 15_000): Promise<void> {
    this.stop();
    const deadline = Date.now() + maxWaitMs;
    while (this.polling && Date.now() < deadline) {
      await new Promise((resolve) => setTimeout(resolve, 100));
    }
  }

  /**
   * Triggers an immediate poll (e.g., right after WhatsApp reconnects).
   */
  triggerPoll(): void {
    if (!this.running || this.polling) return;
    this.scheduleNext(200);
  }

  private scheduleNext(delayMs: number): void {
    if (!this.running) return;
    if (this.timer) {
      clearTimeout(this.timer);
    }
    this.timer = setTimeout(() => {
      void this.tick();
    }, delayMs);
  }

  private async recoverStaleRows(): Promise<void> {
    try {
      await this.deps.supabase.rpc('recover_stale_whatsapp_sending');
    } catch (err) {
      console.error('[wa-gateway] Outbox stale recovery error:', (err as Error).message);
    }
  }

  private async tick(): Promise<void> {
    if (!this.running || this.polling) return;

    if (!this.deps.whatsappService.isConnected(this.deps.tenantId)) {
      this.scheduleNext(IDLE_POLL_MS);
      return;
    }

    this.polling = true;
    let nextDelay = IDLE_POLL_MS;

    try {
      // Daily burst cap safety check (IST day window) to prevent spam/account bans
      const startOfDayIso = dayjs().tz(IST_TZ).startOf('day').toISOString();
      const { count: sentTodayCount } = await this.deps.supabase
        .from('whatsapp_messages')
        .select('id', { count: 'exact', head: true })
        .in('status', ['sent', 'delivered', 'read'])
        .gte('sent_at', startOfDayIso);

      if (typeof sentTodayCount === 'number' && sentTodayCount >= MAX_DAILY_SENDS) {
        nextDelay = 60_000;
        return;
      }

      const { data, error } = await this.deps.supabase.rpc('claim_whatsapp_outbox', { p_limit: 1 });
      if (error) {
        console.error('[wa-gateway] Outbox claim RPC error:', error.message);
        return;
      }

      const rows = Array.isArray(data) ? (data as OutboxRow[]) : [];
      if (rows.length === 0) {
        return;
      }

      const row = rows[0];
      const msgKind = row.kind || row.event_type;

      // Double-check quiet hours for non-urgent reminders before dispatching
      const deferredUntil = getNextAllowedQuietHoursIso(msgKind);
      if (deferredUntil) {
        await this.deps.supabase
          .from('whatsapp_messages')
          .update({
            status: 'queued',
            attempts: Math.max(0, row.attempts - 1),
            scheduled_at: deferredUntil,
            updated_at: new Date().toISOString(),
          })
          .eq('id', row.id);
        nextDelay = 500;
        return;
      }

      await this.dispatchRow(row);
      // Enforce mandatory 3-8s random pacing delay between every outbound message
      nextDelay = randomPacingDelayMs();
    } catch (err) {
      console.error('[wa-gateway] Outbox tick error:', (err as Error).message);
    } finally {
      this.polling = false;
      this.scheduleNext(nextDelay);
    }
  }

  private async dispatchRow(row: OutboxRow): Promise<void> {
    const nowIso = new Date().toISOString();
    const msgKind = row.kind || row.event_type;
    const attachmentUrl = row.attachment_url || row.document_url;
    let attachments: AttachmentInput[] | undefined;

    try {
      const parsedStorage = attachmentUrl ? parseSupabaseStorageObjectUrl(attachmentUrl) : null;
      const storageBucket = row.storage_bucket || parsedStorage?.bucket || null;
      const storagePath = row.storage_path || parsedStorage?.path || null;

      if (storageBucket && storagePath) {
        try {
          const downloaded = await downloadPrivateInvoicePdf(
            this.deps.supabase,
            storageBucket,
            storagePath
          );
          const fileName = row.attachment_name || 'Invoice.pdf';
          attachments = [
            {
              buffer: downloaded.pdfBuffer,
              name: fileName,
              mimetype: row.attachment_mimetype || 'application/pdf',
            },
          ];
          const updatePatch: Record<string, string> = {
            storage_bucket: storageBucket,
            storage_path: storagePath,
            updated_at: new Date().toISOString(),
          };
          if (downloaded.signedUrl) {
            updatePatch.attachment_url = downloaded.signedUrl;
          }
          await this.deps.supabase
            .from('whatsapp_messages')
            .update(updatePatch)
            .eq('id', row.id);
        } catch (downloadErr) {
          if (msgKind !== 'INVOICE_PDF') {
            throw downloadErr;
          }
          // Self-heal missing/unreadable cached invoice PDFs by regenerating and re-uploading
          const rendered = await generateAndStoreInvoicePdf(
            this.deps.supabase,
            this.deps.supabaseUrl,
            this.deps.serviceRoleKey,
            row
          );
          attachments = [
            {
              buffer: rendered.pdfBuffer,
              name: rendered.fileName,
              mimetype: 'application/pdf',
            },
          ];
          await this.deps.supabase
            .from('whatsapp_messages')
            .update({
              storage_bucket: rendered.storageBucket,
              storage_path: rendered.storagePath,
              attachment_url: rendered.signedUrl,
              attachment_name: rendered.fileName,
              attachment_mimetype: 'application/pdf',
              updated_at: new Date().toISOString(),
            })
            .eq('id', row.id);
        }
      } else if (msgKind === 'INVOICE_PDF') {
        const rendered = await generateAndStoreInvoicePdf(
          this.deps.supabase,
          this.deps.supabaseUrl,
          this.deps.serviceRoleKey,
          row
        );
        attachments = [
          {
            buffer: rendered.pdfBuffer,
            name: rendered.fileName,
            mimetype: 'application/pdf',
          },
        ];
        await this.deps.supabase
          .from('whatsapp_messages')
          .update({
            storage_bucket: rendered.storageBucket,
            storage_path: rendered.storagePath,
            attachment_url: rendered.signedUrl,
            attachment_name: rendered.fileName,
            attachment_mimetype: 'application/pdf',
            updated_at: new Date().toISOString(),
          })
          .eq('id', row.id);
      } else if (attachmentUrl) {
        attachments = [
          {
            url: attachmentUrl,
            name: row.attachment_name || 'document.pdf',
            mimetype: row.attachment_mimetype || undefined,
          },
        ];
      }
    } catch (pdfErr) {
      const errText = `PDF generation/fetch failed: ${(pdfErr as Error).message}`;
      const isExhausted = row.attempts >= (row.max_attempts || 5);
      await this.deps.supabase
        .from('whatsapp_messages')
        .update({
          status: isExhausted ? 'failed' : 'queued',
          ...(isExhausted
            ? {}
            : { scheduled_at: new Date(Date.now() + computeRetryDelayMs(row.attempts)).toISOString() }),
          last_error: errText,
          error_detail: errText,
          updated_at: nowIso,
        })
        .eq('id', row.id);
      return;
    }

    if (!this.deps.whatsappService.isConnected(this.deps.tenantId)) {
      await this.deps.supabase
        .from('whatsapp_messages')
        .update({
          status: 'queued',
          attempts: Math.max(0, row.attempts - 1),
          scheduled_at: new Date(Date.now() + 10_000).toISOString(),
          last_error: 'Deferred: WhatsApp disconnected before send',
          updated_at: new Date().toISOString(),
        })
        .eq('id', row.id);
      return;
    }

    const result = await this.deps.whatsappService.sendMessage(this.deps.tenantId, {
      phone: row.to_number,
      message: row.message_body || '',
      attachments,
    });

    const sentIso = new Date().toISOString();

    if (result.success) {
      await this.deps.supabase
        .from('whatsapp_messages')
        .update({
          status: 'sent',
          wa_message_id: result.messageId || null,
          sent_at: sentIso,
          last_error: null,
          error_detail: null,
          updated_at: sentIso,
        })
        .eq('id', row.id);
      return;
    }

    if (result.notConnected || result.rateLimited) {
      const deferMs = result.rateLimited
        ? 15_000 + Math.floor(Math.random() * 10_000)
        : 10_000;
      await this.deps.supabase
        .from('whatsapp_messages')
        .update({
          status: 'queued',
          attempts: Math.max(0, row.attempts - 1),
          scheduled_at: new Date(Date.now() + deferMs).toISOString(),
          last_error: result.error || 'Deferred before send',
          updated_at: sentIso,
        })
        .eq('id', row.id);
      return;
    }

    const errText = result.error || 'Unknown delivery failure';
    const isExhausted = row.attempts >= (row.max_attempts || 5);
    logEvent('warn', {
      event: 'outbox_send_failed',
      tenantId: this.deps.tenantId,
      outboxId: row.id,
      attempts: row.attempts,
      maxAttempts: row.max_attempts || 5,
      permanentFailure: Boolean(result.permanentFailure),
      error: errText,
    });

    if (result.permanentFailure || isExhausted) {
      await this.deps.supabase
        .from('whatsapp_messages')
        .update({
          status: 'failed',
          last_error: errText,
          error_detail: errText,
          updated_at: sentIso,
        })
        .eq('id', row.id);
      return;
    }

    const retryAt = new Date(Date.now() + computeRetryDelayMs(row.attempts)).toISOString();
    await this.deps.supabase
      .from('whatsapp_messages')
      .update({
        status: 'queued',
        scheduled_at: retryAt,
        last_error: errText,
        error_detail: errText,
        updated_at: sentIso,
      })
      .eq('id', row.id);
  }

  /**
   * Processes Baileys receipt updates (sent / delivered / read / failed) into public.whatsapp_messages.
   */
  async handleMessagesUpdate(updates: WAMessageUpdate[]): Promise<void> {
    if (!Array.isArray(updates) || updates.length === 0) return;

    for (const item of updates) {
      const msgId = item.key?.id;
      const waStatus = item.update?.status;
      if (!msgId || waStatus === undefined || waStatus === null) continue;

      const nowIso = new Date().toISOString();
      let patch: Record<string, unknown> | null = null;
      let allowedPreviousStatuses: string[] = [];

      if (waStatus === proto.WebMessageInfo.Status.SERVER_ACK) {
        patch = { status: 'sent', sent_at: nowIso, updated_at: nowIso };
        allowedPreviousStatuses = ['sending', 'queued', 'pending'];
      } else if (waStatus === proto.WebMessageInfo.Status.DELIVERY_ACK) {
        patch = { status: 'delivered', delivered_at: nowIso, updated_at: nowIso };
        allowedPreviousStatuses = ['sending', 'queued', 'pending', 'sent'];
      } else if (
        waStatus === proto.WebMessageInfo.Status.READ ||
        waStatus === proto.WebMessageInfo.Status.PLAYED
      ) {
        patch = { status: 'read', read_at: nowIso, updated_at: nowIso };
        allowedPreviousStatuses = ['sending', 'queued', 'pending', 'sent', 'delivered'];
      } else if (waStatus === proto.WebMessageInfo.Status.ERROR) {
        patch = { status: 'failed', last_error: 'WhatsApp server error receipt', updated_at: nowIso };
        allowedPreviousStatuses = ['sending', 'sent'];
      }

      if (!patch) continue;

      const { error } = await this.deps.supabase
        .from('whatsapp_messages')
        .update(patch)
        .eq('wa_message_id', msgId)
        .in('status', allowedPreviousStatuses);

      if (error) {
        console.error('[wa-gateway] Failed updating message status:', error.message);
      }
    }
  }
}
