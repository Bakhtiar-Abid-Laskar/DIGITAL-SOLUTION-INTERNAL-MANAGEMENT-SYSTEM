// @ts-ignore
import { serve } from "https://deno.land/std@0.168.0/http/server.ts"
// @ts-ignore
import { createClient } from 'https://esm.sh/@supabase/supabase-js@2.45.4'
import { sendPushNotification, authorizeEdgeRequest } from '../_shared/notifications.ts'
import { queueCustomerWhatsApp } from '../_shared/whatsappOutbox.ts'
import {
  buildPendingPaymentReminderPayload,
  buildWhatsAppMessage,
  WhatsAppEventType,
} from '../_shared/whatsappTemplates.ts'

declare const Deno: any;

function getFinancialYearIst(dateInput: Date | string): string {
  const d = typeof dateInput === 'string' ? new Date(dateInput) : dateInput;
  const validDate = d && !isNaN(d.getTime()) ? d : new Date();
  let year: number;
  let month: number;
  try {
    const parts = new Intl.DateTimeFormat('en-US', {
      timeZone: 'Asia/Kolkata',
      year: 'numeric',
      month: 'numeric',
    }).formatToParts(validDate);
    year = Number(parts.find((p) => p.type === 'year')?.value);
    month = Number(parts.find((p) => p.type === 'month')?.value);
    if (!year || !month) throw new Error('Date parts unavailable');
  } catch {
    year = validDate.getFullYear();
    month = validDate.getMonth() + 1;
  }
  if (month >= 4) return `${year}-${String(year + 1).slice(-2)}`;
  return `${year - 1}-${String(year).slice(-2)}`;
}

function formatInvoiceCodeForDisplay(storedCode: string, invoiceDate?: string): string {
  if (!storedCode) return storedCode;
  if (/^DS\/\d{4}-\d{2}\/\d{4,}(-R\d+)?$/i.test(storedCode)) return storedCode;
  const m = storedCode.match(/^INV-(\d{4})-(\d{4,})(-R\d+)?$/i);
  if (!m) return storedCode;
  const fy = getFinancialYearIst(invoiceDate || `${m[1]}-06-01T00:00:00Z`);
  return `DS/${fy}/${m[2]}${m[3] || ''}`;
}

const configuredOrigins = [
  ...(Deno.env.get('ADMIN_URL') || '').split(','),
  ...(Deno.env.get('SITE_URL') || '').split(','),
  'https://internalmanagement.digitalsolution.cc',
  'http://localhost:3000',
  'http://localhost:8081',
]
  .map((o: string) => o.trim())
  .filter(Boolean);

function buildCorsHeaders(req: Request): Record<string, string> {
  const origin = req.headers.get('origin') || '';
  const allowOrigin = configuredOrigins.includes(origin) ? origin : configuredOrigins[0];
  return {
    'Access-Control-Allow-Origin': allowOrigin,
    'Access-Control-Allow-Headers': 'authorization, x-client-info, apikey, content-type',
    'Access-Control-Allow-Methods': 'POST, OPTIONS',
    'Vary': 'Origin',
  };
}

serve(async (req: Request) => {
  const corsHeaders = buildCorsHeaders(req);
  const jsonResponse = (body: unknown, status = 200) =>
    new Response(JSON.stringify(body), {
      headers: { ...corsHeaders, 'Content-Type': 'application/json' },
      status,
    });

  if (req.method === 'OPTIONS') {
    return new Response('ok', { headers: corsHeaders });
  }

  try {
    const authResult = await authorizeEdgeRequest(req, ['admin', 'receptionist']);
    if (!authResult.isAuthorized) {
      return jsonResponse({ error: authResult.error || 'Unauthorized: Invalid credentials' }, authResult.status || 401);
    }

    const supabaseUrl = Deno.env.get('SUPABASE_URL')
    const supabaseKey = Deno.env.get('SUPABASE_SERVICE_ROLE_KEY')
    
    if (!supabaseUrl || !supabaseKey) {
      throw new Error('Missing SUPABASE_URL or SUPABASE_SERVICE_ROLE_KEY')
    }

    const supabase = createClient(supabaseUrl, supabaseKey)
    const payload = await req.json()
    console.log('[Finance Event] Received payload:', JSON.stringify(payload))

    // ── 1. SALARY SLIP GENERATED / FINALIZED ──────────────────────────────────
    if (payload.table === 'salary') {
      const record = payload.record;
      if (record && record.user_id && record.month) {
        const { data: user } = await supabase
          .from('users')
          .select('name, expo_push_token')
          .eq('id', record.user_id)
          .single();

        const monthStr = record.month.slice(0, 7);
        const netFormatted = record.net_salary !== undefined && record.net_salary !== null ? ` (Net: ₹${Number(record.net_salary).toFixed(2)})` : '';

        console.log(`[Finance Event] Sending salary notification to user ${record.user_id}`);
        await sendPushNotification(supabase, {
          userId: record.user_id,
          pushToken: user?.expo_push_token,
          title: 'Salary Slip Ready',
          body: `Your salary slip for ${monthStr} is ready to view${netFormatted}.`,
          data: { screen: 'Salary' },
        });

        return jsonResponse({ success: true, message: 'Salary notification sent' });
      }
    }

    // ── 2. ADVANCE SALARY PAYMENT RECORDED ────────────────────────────────────
    if (payload.table === 'payments') {
      const record = payload.record;
      if (payload.type === 'INSERT' && record.type === 'advance_salary' && record.user_id) {
        const { data: user } = await supabase
          .from('users')
          .select('name, expo_push_token')
          .eq('id', record.user_id)
          .single();

        const monthStr = record.month ? ` for ${record.month.slice(0, 7)}` : '';
        const amountStr = `₹${Number(record.amount || 0).toFixed(2)}`;

        console.log(`[Finance Event] Sending advance salary notification to user ${record.user_id}`);
        await sendPushNotification(supabase, {
          userId: record.user_id,
          pushToken: user?.expo_push_token,
          title: 'Advance Salary Recorded',
          body: `An advance salary payment of ${amountStr}${monthStr} has been credited to your account.`,
          data: { screen: 'Salary' },
        });

        return jsonResponse({ success: true, message: 'Advance payment notification sent' });
      }
    }

    // ── 3. EMPLOYEE BONUS AWARDED ─────────────────────────────────────────────
    if (payload.table === 'employee_bonus') {
      const record = payload.record;
      if (payload.type === 'INSERT' && record.user_id) {
        const { data: user } = await supabase
          .from('users')
          .select('name, expo_push_token')
          .eq('id', record.user_id)
          .single();

        const monthStr = record.month ? ` for ${record.month.slice(0, 7)}` : '';
        const amountStr = `₹${Number(record.amount || 0).toFixed(2)}`;
        const reasonStr = record.reason ? `: ${record.reason}` : '';

        console.log(`[Finance Event] Sending bonus notification to user ${record.user_id}`);
        await sendPushNotification(supabase, {
          userId: record.user_id,
          pushToken: user?.expo_push_token,
          title: 'Bonus Awarded',
          body: `A performance bonus of ${amountStr}${monthStr} has been awarded${reasonStr}.`,
          data: { screen: 'Salary' },
        });

        return jsonResponse({ success: true, message: 'Bonus notification sent' });
      }
    }

    // ── 4. COUNTER SALE RECORDED ──────────────────────────────────────────────
    if (payload.table === 'sales') {
      const record = payload.record;
      if (payload.type === 'INSERT') {
        const saleCode = record.sale_code || 'Sale';
        const amountStr = `₹${Number(record.grand_total || 0).toFixed(2)}`;
        const customerName = record.customer_name ? ` (${record.customer_name})` : '';

        // Notify all active admins
        const { data: admins } = await supabase
          .from('users')
          .select('id, expo_push_token')
          .eq('role', 'admin')
          .eq('is_active', true);

        if (admins && admins.length > 0) {
          console.log(`[Finance Event] Notifying ${admins.length} admins of sale ${saleCode}`);
          await Promise.all(admins.map(async (admin: any) => {
            await sendPushNotification(supabase, {
              userId: admin.id,
              pushToken: admin.expo_push_token,
              title: 'New Sale Recorded',
              body: `Sale ${saleCode}${customerName} completed for ${amountStr}.`,
              data: { screen: 'SalesList' },
            });
          }));
        }

        // Customer WhatsApp: Sale Receipt + Google Form Review Link
        if (record.customer_contact) {
          let reviewUrl: string | undefined;
          try {
            const { data: ws } = await supabase
              .from('whatsapp_settings')
              .select('google_review_url')
              .eq('is_active', true)
              .limit(1)
              .maybeSingle();

            if (ws?.google_review_url?.trim()) {
              reviewUrl = ws.google_review_url.trim();
            }
          } catch (_) {}

          const saleMsg = buildWhatsAppMessage(WhatsAppEventType.SALE_CREATED, {
            customerName: record.customer_name,
            saleCode,
            grandTotal: record.grand_total,
            paymentMode: record.payment_mode,
            reviewUrl,
          });

          await queueCustomerWhatsApp(supabase, {
            phone: record.customer_contact,
            customerName: record.customer_name,
            eventType: 'SALE_CREATED',
            messageText: saleMsg,
            saleId: record.id,
            dedupeKey: `sale_created:${record.id}`,
          });
        }

        return jsonResponse({ success: true, message: 'Sale notification processed' });
      }
    }

    // ── 4B. INVOICE MARKED AS PAID (Auto-queue PDF via Baileys outbox) ────────
    if (payload.table === 'invoices') {
      const record = payload.record;
      const oldRecord = payload.old_record;
      const newStatus = String(record?.status || '').toLowerCase();
      const oldStatus = String(oldRecord?.status || '').toLowerCase();

      if (record?.id && newStatus === 'paid' && (payload.type === 'INSERT' || oldStatus !== 'paid')) {
        const { data: inv } = await supabase
          .from('invoices')
          .select(
            'id, invoice_code, created_at, job_id, customer_name, customer_contact, subtotal, total_tax, round_off, grand_total, amount_paid, customer:customers(name, phone), job:jobs(job_code, customer_name, customer_contact)'
          )
          .eq('id', record.id)
          .maybeSingle();

        const resolvedName =
          inv?.customer_name || inv?.customer?.name || inv?.job?.customer_name || record.customer_name || 'Customer';
        const resolvedPhone =
          inv?.customer_contact || inv?.customer?.phone || inv?.job?.customer_contact || record.customer_contact;

        if (resolvedPhone) {
          const displayCode = formatInvoiceCodeForDisplay(
            inv?.invoice_code || record.invoice_code || '',
            inv?.created_at || record.created_at
          );
          const safeFilenameCode = String(displayCode || inv?.id || record.id).replace(/[/\\:*?"<>|]/g, '-');
          const grandTotal = Number(inv?.grand_total ?? record.grand_total ?? 0);
          const amountPaid = Number(inv?.amount_paid ?? record.amount_paid ?? grandTotal);
          const balanceDue = Math.max(0, grandTotal - amountPaid);

          const caption = buildWhatsAppMessage(WhatsAppEventType.INVOICE_READY, {
            customerName: resolvedName,
            invoiceCode: displayCode,
            jobCode: inv?.job?.job_code || undefined,
            invoiceDate: inv?.created_at || record.created_at,
            subtotal: inv?.subtotal ?? record.subtotal,
            taxAmount: inv?.total_tax ?? record.total_tax,
            roundOff: inv?.round_off ?? record.round_off,
            grandTotal,
            amountPaid,
            balanceDue,
          });

          await queueCustomerWhatsApp(supabase, {
            phone: resolvedPhone,
            customerName: resolvedName,
            eventType: 'INVOICE_PDF',
            messageText: caption,
            invoiceId: record.id,
            jobId: inv?.job_id || record.job_id || undefined,
            attachmentName: `${safeFilenameCode}.pdf`,
            attachmentMimetype: 'application/pdf',
            dedupeKey: `invoice_paid:${record.id}`,
          });
        }

        return jsonResponse({ success: true, message: 'Paid invoice PDF queued' });
      }
    }

    // ── 5. DIRECT ACTION: SEND INVOICE PDF TO CUSTOMER ───────────────────────
    if (payload.type === 'SEND_INVOICE_PDF' || payload.action === 'SEND_INVOICE_PDF') {
      const {
        phone,
        customerName,
        documentUrl,
        invoiceCode,
        jobCode,
        invoiceDate,
        subtotal,
        taxAmount,
        roundOff,
        grandTotal,
        amountPaid,
        balanceDue,
        invoiceId: rawInvoiceId,
        jobId,
        saleId,
      } = payload;

      if (!phone) {
        return jsonResponse({ error: 'Missing customer phone number' }, 400);
      }

      let resolvedInvoiceId: string | undefined = rawInvoiceId || undefined;
      if (!resolvedInvoiceId && jobId) {
        const { data: latestInv } = await supabase
          .from('invoices')
          .select('id')
          .eq('job_id', jobId)
          .not('status', 'in', '("cancelled","amended")')
          .order('created_at', { ascending: false })
          .limit(1)
          .maybeSingle();
        if (latestInv?.id) {
          resolvedInvoiceId = latestInv.id;
        }
      }

      const displayInvoiceCode = invoiceCode
        ? formatInvoiceCodeForDisplay(String(invoiceCode), invoiceDate)
        : invoiceCode;

      const caption = buildWhatsAppMessage(WhatsAppEventType.INVOICE_READY, {
        customerName,
        invoiceCode: displayInvoiceCode,
        jobCode,
        invoiceDate,
        subtotal,
        taxAmount,
        roundOff,
        grandTotal,
        amountPaid,
        balanceDue,
      });

      const safeFilenameCode = String(displayInvoiceCode || 'Invoice').replace(/[/\\:*?"<>|]/g, '-');
      const dedupeBucket = Math.floor(Date.now() / 60000);
      const result = await queueCustomerWhatsApp(supabase, {
        phone,
        customerName,
        eventType: 'INVOICE_PDF',
        messageText: caption,
        attachmentUrl: documentUrl || undefined,
        attachmentName: `${safeFilenameCode}.pdf`,
        attachmentMimetype: 'application/pdf',
        invoiceId: resolvedInvoiceId,
        jobId,
        saleId,
        dedupeKey: `invoice_pdf:${resolvedInvoiceId || jobId || saleId || safeFilenameCode}:${dedupeBucket}`,
      });

      return jsonResponse(result, result.success ? 200 : 500);
    }

    // ── 6. DIRECT ACTION: SEND PENDING PAYMENT REMINDER ───────────────────────
    if (payload.type === 'SEND_PENDING_REMINDER' || payload.action === 'SEND_PENDING_REMINDER') {
      const {
        phone,
        customerName,
        reference,
        balanceDue,
        totalAmount,
        dueDate,
        invoiceId: rawInvoiceId,
        jobId: rawJobId,
        saleId: rawSaleId,
      } = payload;

      let resolvedInvoiceId: string | undefined = rawInvoiceId || undefined;
      let resolvedJobId: string | undefined = undefined;
      let resolvedSaleId: string | undefined = undefined;
      let resolvedPhone = phone;
      let resolvedCustomerName = customerName;
      let resolvedReference = reference;
      let resolvedTotalAmount = totalAmount;
      let resolvedBalanceDue = balanceDue;

      const fetchInvoiceById = async (candidateId: string) => {
        const { data } = await supabase
          .from('invoices')
          .select('id, job_id, invoice_code, customer_name, customer_contact, grand_total, amount_paid, created_at')
          .eq('id', candidateId)
          .maybeSingle();
        return data;
      };

      if (resolvedInvoiceId) {
        const inv = await fetchInvoiceById(resolvedInvoiceId);
        if (inv) {
          resolvedInvoiceId = inv.id;
          resolvedJobId = inv.job_id || undefined;
          resolvedPhone = resolvedPhone || inv.customer_contact;
          resolvedCustomerName = resolvedCustomerName || inv.customer_name;
          if (!resolvedReference && inv.invoice_code) {
            resolvedReference = formatInvoiceCodeForDisplay(inv.invoice_code, inv.created_at);
          }
          if (resolvedTotalAmount === undefined || resolvedTotalAmount === null) {
            resolvedTotalAmount = Number(inv.grand_total) || 0;
          }
          if (resolvedBalanceDue === undefined || resolvedBalanceDue === null) {
            resolvedBalanceDue = Math.max(0, (Number(inv.grand_total) || 0) - (Number(inv.amount_paid) || 0));
          }
        } else {
          resolvedInvoiceId = undefined;
        }
      }

      if (!resolvedJobId && rawJobId) {
        const { data: jobRow } = await supabase
          .from('jobs')
          .select('id')
          .eq('id', rawJobId)
          .maybeSingle();
        if (jobRow?.id) {
          resolvedJobId = jobRow.id;
        } else if (!resolvedInvoiceId) {
          const invFallback = await fetchInvoiceById(rawJobId);
          if (invFallback) {
            resolvedInvoiceId = invFallback.id;
            resolvedJobId = invFallback.job_id || undefined;
          }
        }
      }

      if (rawSaleId) {
        const { data: saleRow } = await supabase
          .from('sales')
          .select('id')
          .eq('id', rawSaleId)
          .maybeSingle();
        if (saleRow?.id) {
          resolvedSaleId = saleRow.id;
        } else if (!resolvedInvoiceId) {
          const invFallback = await fetchInvoiceById(rawSaleId);
          if (invFallback) {
            resolvedInvoiceId = invFallback.id;
            resolvedJobId = invFallback.job_id || undefined;
          }
        }
      }

      if (!resolvedPhone) {
        return jsonResponse({ error: 'Missing customer phone number' }, 400);
      }

      const reminderMsg = buildWhatsAppMessage(
        WhatsAppEventType.PAYMENT_PENDING,
        buildPendingPaymentReminderPayload({
          customerName: resolvedCustomerName,
          reference: resolvedReference,
          totalAmount: resolvedTotalAmount,
          balanceDue: resolvedBalanceDue,
          dueDate,
        })
      );

      const isTest = String(resolvedReference || '').toLowerCase().includes('test');
      const dedupeBucket = Math.floor(Date.now() / 60000);
      const result = await queueCustomerWhatsApp(supabase, {
        phone: resolvedPhone,
        customerName: resolvedCustomerName,
        eventType: isTest ? 'TEST_MESSAGE' : 'PAYMENT_PENDING',
        messageText: reminderMsg,
        invoiceId: resolvedInvoiceId,
        jobId: resolvedJobId,
        saleId: resolvedSaleId,
        dedupeKey: isTest
          ? null
          : `payment_pending:${resolvedInvoiceId || resolvedJobId || resolvedSaleId || resolvedReference || resolvedPhone}:${dedupeBucket}`,
      });

      return jsonResponse(result, result.success ? 200 : 500);
    }

    return jsonResponse({ error: 'Payload ignored' }, 200);
  } catch (error: any) {
    console.error('[Finance Event Error]:', error);
    return jsonResponse({ error: error.message }, 500);
  }
});
