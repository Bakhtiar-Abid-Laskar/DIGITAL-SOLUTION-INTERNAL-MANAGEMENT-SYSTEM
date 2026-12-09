// @ts-ignore
import { serve } from "https://deno.land/std@0.168.0/http/server.ts";
// @ts-ignore
import { createClient } from 'https://esm.sh/@supabase/supabase-js@2.45.4';
import { authorizeEdgeRequest } from '../_shared/notifications.ts';
import { queueCustomerWhatsApp } from '../_shared/whatsappOutbox.ts';
import {
  buildWhatsAppMessage,
  normalizePhoneForWhatsApp,
  WhatsAppEventType,
} from '../_shared/whatsappTemplates.ts';

declare const Deno: any;

const PIN_EXPIRY_MINUTES = 30;
const RESEND_COOLDOWN_SECONDS = 60;
const MAX_ATTEMPTS = 5;
const LOCKOUT_MINUTES = 10;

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

function toHex(bytes: Uint8Array): string {
  return Array.from(bytes)
    .map((b) => b.toString(16).padStart(2, '0'))
    .join('');
}

function generateCsprngSixDigitPin(): string {
  const limit = Math.floor(0x100000000 / 1_000_000) * 1_000_000;
  const buf = new Uint32Array(1);
  while (true) {
    crypto.getRandomValues(buf);
    if (buf[0] < limit) {
      return String(buf[0] % 1_000_000).padStart(6, '0');
    }
  }
}

async function sha256Hex(input: string): Promise<string> {
  const data = new TextEncoder().encode(input);
  const digest = await crypto.subtle.digest('SHA-256', data);
  return toHex(new Uint8Array(digest));
}

async function hashPin(pin: string): Promise<string> {
  const saltBytes = new Uint8Array(16);
  crypto.getRandomValues(saltBytes);
  const saltHex = toHex(saltBytes);
  const digestHex = await sha256Hex(`${saltHex}:${pin}`);
  return `${saltHex}:${digestHex}`;
}

function timingSafeEqualStr(a: string, b: string): boolean {
  if (a.length !== b.length) return false;
  let diff = 0;
  for (let i = 0; i < a.length; i++) {
    diff |= a.charCodeAt(i) ^ b.charCodeAt(i);
  }
  return diff === 0;
}

async function verifyPinHash(pin: string, stored: string): Promise<boolean> {
  const parts = stored.split(':');
  if (parts.length !== 2) return false;
  const [saltHex, expectedDigest] = parts;
  if (!saltHex || !expectedDigest) return false;
  const actualDigest = await sha256Hex(`${saltHex}:${pin}`);
  return timingSafeEqualStr(actualDigest, expectedDigest);
}

function maskPhone(phone: string): string {
  const digits = phone.replace(/\D/g, '');
  if (digits.length <= 4) return '****';
  return `******${digits.slice(-4)}`;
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
    const authResult = await authorizeEdgeRequest(req, ['admin', 'receptionist', 'technician']);
    if (!authResult.isAuthorized || !authResult.user) {
      return jsonResponse(
        { error: authResult.error || 'Unauthorized' },
        authResult.status || 401
      );
    }

    const caller = authResult.user;
    const supabaseUrl = Deno.env.get('SUPABASE_URL');
    const serviceRoleKey = Deno.env.get('SUPABASE_SERVICE_ROLE_KEY');
    if (!supabaseUrl || !serviceRoleKey) {
      return jsonResponse({ error: 'Server configuration error' }, 500);
    }

    const supabase = createClient(supabaseUrl, serviceRoleKey);
    const body = await req.json().catch(() => ({}));
    const action = String(body.action || '').trim();
    const jobId = String(body.jobId || '').trim();

    if (!jobId) {
      return jsonResponse({ error: 'Missing jobId' }, 400);
    }

    const { data: job, error: jobErr } = await supabase
      .from('jobs')
      .select(
        'id, job_code, customer_name, customer_contact, device_type_id, job_type, status, technician_id, onsite_arrival_at, onsite_arrival_selfie_id, onsite_completion_at, onsite_completion_selfie_id, onsite_pin_verified_at, onsite_pin_override_at, onsite_pin_override_reason'
      )
      .eq('id', jobId)
      .maybeSingle();

    if (jobErr || !job) {
      return jsonResponse({ error: 'Job not found' }, 404);
    }

    // Verify assignment when caller is technician
    if (caller.role === 'technician') {
      const isPrimary = job.technician_id === caller.id;
      let isCoAssigned = false;
      if (!isPrimary) {
        const { data: jt } = await supabase
          .from('job_technicians')
          .select('id')
          .eq('job_id', jobId)
          .eq('technician_id', caller.id)
          .is('removed_at', null)
          .maybeSingle();
        isCoAssigned = !!jt;
      }
      if (!isPrimary && !isCoAssigned) {
        return jsonResponse({ error: 'FORBIDDEN: This job is not assigned to you.' }, 403);
      }
    }

    const { data: visitRows } = await supabase
      .from('onsite_visits')
      .select('id, arrival_time, arrival_selfie_drive_file_id, departure_time, departure_selfie_drive_file_id')
      .eq('job_id', jobId)
      .order('arrival_time', { ascending: false });

    const visits = visitRows || [];
    const hasArrival = Boolean(
      job.onsite_arrival_at ||
        job.onsite_arrival_selfie_id ||
        visits.some((v: any) => v.arrival_selfie_drive_file_id || v.arrival_time)
    );
    const hasCompletionSelfie = Boolean(
      job.onsite_completion_at ||
        job.onsite_completion_selfie_id ||
        visits.some((v: any) => v.departure_selfie_drive_file_id || v.departure_time)
    );

    const { data: latestPins } = await supabase
      .from('job_completion_pins')
      .select('id, expires_at, attempts, max_attempts, locked_until, status, created_at')
      .eq('job_id', jobId)
      .order('created_at', { ascending: false })
      .limit(5);

    const latestPin = (latestPins || [])[0] || null;
    const pendingPin = (latestPins || []).find((p: any) => p.status === 'pending') || null;
    const nowMs = Date.now();

    if (action === 'status') {
      const cooldownRemainingSeconds = latestPin
        ? Math.max(
            0,
            RESEND_COOLDOWN_SECONDS -
              Math.floor((nowMs - new Date(latestPin.created_at).getTime()) / 1000)
          )
        : 0;
      const activeLockUntil =
        latestPin?.locked_until && new Date(latestPin.locked_until).getTime() > nowMs
          ? latestPin.locked_until
          : null;

      return jsonResponse({
        success: true,
        jobType: job.job_type,
        hasArrival,
        hasCompletionSelfie,
        verifiedAt: job.onsite_pin_verified_at,
        overrideAt: job.onsite_pin_override_at,
        overrideReason: job.onsite_pin_override_reason,
        lockedUntil: activeLockUntil,
        cooldownRemainingSeconds,
        pendingPin:
          pendingPin && new Date(pendingPin.expires_at).getTime() > nowMs
            ? {
                expiresAt: pendingPin.expires_at,
                attemptsRemaining: Math.max(0, pendingPin.max_attempts - pendingPin.attempts),
              }
            : null,
      });
    }

    if (action === 'generate_and_send' || action === 'resend') {
      if (job.job_type !== 'Onsite') {
        return jsonResponse({ error: 'Completion PIN applies only to Onsite jobs.' }, 400);
      }
      const normalizedStatus = String(job.status || '').trim().toLowerCase().replace(/_/g, ' ');
      if (
        caller.role === 'technician' &&
        (normalizedStatus === 'completed' ||
          normalizedStatus === 'not repairable' ||
          normalizedStatus === 'delivered')
      ) {
        return jsonResponse(
          {
            error: `JOB_LOCKED: Technicians cannot send completion PINs once a job is ${job.status}.`,
          },
          403
        );
      }
      if (job.status === 'Delivered') {
        return jsonResponse({ error: 'Job is already Delivered.' }, 400);
      }
      if (job.onsite_pin_verified_at || job.onsite_pin_override_at) {
        return jsonResponse({
          success: true,
          alreadyVerified: true,
          verifiedAt: job.onsite_pin_verified_at || job.onsite_pin_override_at,
        });
      }
      if (!hasArrival) {
        return jsonResponse(
          { error: 'ONSITE_ARRIVAL_REQUIRED: Arrival selfie must be captured first.' },
          400
        );
      }
      if (!hasCompletionSelfie) {
        return jsonResponse(
          { error: 'ONSITE_COMPLETION_SELFIE_REQUIRED: Completion selfie must be captured before sending PIN.' },
          400
        );
      }

      if (latestPin?.locked_until && new Date(latestPin.locked_until).getTime() > nowMs) {
        const waitMin = Math.ceil((new Date(latestPin.locked_until).getTime() - nowMs) / 60000);
        return jsonResponse(
          {
            error: `PIN verification is locked after too many failed attempts. Wait ${waitMin} minute(s) or contact Admin to override.`,
            lockedUntil: latestPin.locked_until,
          },
          429
        );
      }

      if (latestPin) {
        const elapsedSec = Math.floor((nowMs - new Date(latestPin.created_at).getTime()) / 1000);
        if (elapsedSec < RESEND_COOLDOWN_SECONDS) {
          const retryAfter = RESEND_COOLDOWN_SECONDS - elapsedSec;
          return jsonResponse(
            {
              error: `Please wait ${retryAfter}s before requesting a new PIN.`,
              cooldownRemainingSeconds: retryAfter,
            },
            429
          );
        }
      }

      const normalizedPhone = normalizePhoneForWhatsApp(job.customer_contact);
      if (!normalizedPhone) {
        return jsonResponse(
          { error: 'Customer does not have a valid phone number for WhatsApp delivery.' },
          400
        );
      }

      const pin = generateCsprngSixDigitPin();
      const pinHash = await hashPin(pin);
      const expiresAt = new Date(nowMs + PIN_EXPIRY_MINUTES * 60 * 1000).toISOString();

      // Invalidate any prior pending PIN before issuing the new one
      await supabase
        .from('job_completion_pins')
        .update({ status: 'invalidated' })
        .eq('job_id', jobId)
        .eq('status', 'pending');

      const { data: insertedPin, error: insertErr } = await supabase
        .from('job_completion_pins')
        .insert({
          job_id: jobId,
          pin_hash: pinHash,
          expires_at: expiresAt,
          attempts: 0,
          max_attempts: MAX_ATTEMPTS,
          status: 'pending',
          requested_by: caller.id,
        })
        .select('id')
        .single();

      if (insertErr || !insertedPin) {
        throw new Error(insertErr?.message || 'Failed to create completion PIN');
      }

      const messageText = buildWhatsAppMessage(WhatsAppEventType.ONSITE_COMPLETION_PIN, {
        customerName: job.customer_name,
        jobCode: job.job_code,
        device: job.device_type_id,
        pin,
        expiresInMinutes: PIN_EXPIRY_MINUTES,
      });

      const queueResult = await queueCustomerWhatsApp(supabase, {
        phone: job.customer_contact,
        customerName: job.customer_name,
        eventType: 'ONSITE_COMPLETION_PIN',
        messageText,
        jobId,
        dedupeKey: `onsite_pin:${insertedPin.id}`,
      });

      if (!queueResult.success) {
        await supabase
          .from('job_completion_pins')
          .update({ status: 'invalidated' })
          .eq('id', insertedPin.id);
        return jsonResponse(
          { error: queueResult.error || 'Failed to queue WhatsApp completion PIN.' },
          500
        );
      }

      await supabase.from('job_audit_log').insert({
        job_id: jobId,
        field_name: 'onsite_pin_sent',
        old_value: latestPin ? latestPin.status : null,
        new_value: `sent_to_${maskPhone(job.customer_contact)}`,
        changed_by: caller.id,
      });

      return jsonResponse({
        success: true,
        expiresAt,
        cooldownSeconds: RESEND_COOLDOWN_SECONDS,
        maskedPhone: maskPhone(job.customer_contact),
      });
    }

    if (action === 'verify') {
      const normalizedStatus = String(job.status || '').trim().toLowerCase().replace(/_/g, ' ');
      if (
        caller.role === 'technician' &&
        (normalizedStatus === 'completed' ||
          normalizedStatus === 'not repairable' ||
          normalizedStatus === 'delivered')
      ) {
        return jsonResponse(
          {
            error: `JOB_LOCKED: Technicians cannot verify completion PINs once a job is ${job.status}.`,
          },
          403
        );
      }

      const submittedPin = String(body.pin || '').trim();
      if (!/^\d{6}$/.test(submittedPin)) {
        return jsonResponse({ error: 'Enter the 6-digit completion PIN from the customer.' }, 400);
      }

      if (job.onsite_pin_verified_at || job.onsite_pin_override_at) {
        return jsonResponse({
          success: true,
          alreadyVerified: true,
          verifiedAt: job.onsite_pin_verified_at || job.onsite_pin_override_at,
        });
      }

      if (latestPin?.locked_until && new Date(latestPin.locked_until).getTime() > nowMs) {
        const waitMin = Math.ceil((new Date(latestPin.locked_until).getTime() - nowMs) / 60000);
        return jsonResponse(
          {
            error: `Too many failed attempts. Locked for ${waitMin} minute(s). Resend a new PIN after cooldown or contact Admin.`,
            lockedUntil: latestPin.locked_until,
          },
          429
        );
      }

      if (!pendingPin) {
        return jsonResponse(
          { error: 'No active PIN found. Tap Send Completion PIN to send one to the customer.' },
          400
        );
      }

      if (new Date(pendingPin.expires_at).getTime() <= nowMs) {
        await supabase
          .from('job_completion_pins')
          .update({ status: 'expired' })
          .eq('id', pendingPin.id);
        return jsonResponse(
          { error: 'Completion PIN expired. Tap Resend PIN to send a fresh code.' },
          400
        );
      }

      const { data: secretRow } = await supabase
        .from('job_completion_pins')
        .select('id, pin_hash, attempts, max_attempts')
        .eq('id', pendingPin.id)
        .single();

      if (!secretRow) {
        return jsonResponse({ error: 'PIN record not found.' }, 404);
      }

      const isMatch = await verifyPinHash(submittedPin, secretRow.pin_hash);
      if (!isMatch) {
        const nextAttempts = secretRow.attempts + 1;
        const maxAtt = secretRow.max_attempts || MAX_ATTEMPTS;
        const exhausted = nextAttempts >= maxAtt;
        const lockedUntil = exhausted
          ? new Date(nowMs + LOCKOUT_MINUTES * 60 * 1000).toISOString()
          : null;

        await supabase
          .from('job_completion_pins')
          .update({
            attempts: nextAttempts,
            ...(exhausted ? { status: 'invalidated', locked_until: lockedUntil } : {}),
          })
          .eq('id', secretRow.id);

        if (exhausted) {
          return jsonResponse(
            {
              error: `Incorrect PIN. Maximum ${maxAtt} attempts reached — locked for ${LOCKOUT_MINUTES} minutes.`,
              attemptsRemaining: 0,
              lockedUntil,
            },
            429
          );
        }

        return jsonResponse(
          {
            error: `Incorrect PIN. ${maxAtt - nextAttempts} attempt(s) remaining.`,
            attemptsRemaining: maxAtt - nextAttempts,
          },
          400
        );
      }

      const verifiedAt = new Date().toISOString();
      await supabase
        .from('job_completion_pins')
        .update({
          status: 'verified',
          verified_by: caller.id,
          verified_at: verifiedAt,
        })
        .eq('id', secretRow.id);

      const { error: jobUpdateErr } = await supabase
        .from('jobs')
        .update({ onsite_pin_verified_at: verifiedAt })
        .eq('id', jobId);

      if (jobUpdateErr) {
        throw new Error(jobUpdateErr.message);
      }

      await supabase.from('job_audit_log').insert({
        job_id: jobId,
        field_name: 'onsite_pin_verified',
        old_value: 'pending',
        new_value: 'verified',
        changed_by: caller.id,
        changed_at: verifiedAt,
      });

      return jsonResponse({ success: true, verifiedAt });
    }

    if (action === 'admin_override') {
      if (caller.role !== 'admin') {
        return jsonResponse({ error: 'FORBIDDEN: Only administrators can override the completion PIN.' }, 403);
      }

      const reason = String(body.reason || '').trim();
      if (reason.length < 5) {
        return jsonResponse(
          { error: 'Please provide an override reason (minimum 5 characters).' },
          400
        );
      }

      if (!hasArrival || !hasCompletionSelfie) {
        return jsonResponse(
          { error: 'Arrival and completion selfies must be recorded before overriding PIN.' },
          400
        );
      }

      const overrideAt = new Date().toISOString();
      await supabase
        .from('job_completion_pins')
        .update({ status: 'overridden' })
        .eq('job_id', jobId)
        .eq('status', 'pending');

      const { error: jobUpdateErr } = await supabase
        .from('jobs')
        .update({
          onsite_pin_override_by: caller.id,
          onsite_pin_override_at: overrideAt,
          onsite_pin_override_reason: reason,
        })
        .eq('id', jobId);

      if (jobUpdateErr) {
        throw new Error(jobUpdateErr.message);
      }

      await supabase.from('job_audit_log').insert({
        job_id: jobId,
        field_name: 'onsite_pin_override',
        old_value: 'pending',
        new_value: reason,
        changed_by: caller.id,
        changed_at: overrideAt,
      });

      return jsonResponse({ success: true, overrideAt });
    }

    return jsonResponse({ error: 'Unknown action' }, 400);
  } catch (error: any) {
    console.error('[onsite-completion-pin error]:', error);
    return jsonResponse({ error: error.message || 'Internal error' }, 500);
  }
});
