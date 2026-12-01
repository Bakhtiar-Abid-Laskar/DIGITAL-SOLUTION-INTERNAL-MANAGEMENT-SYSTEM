-- ============================================================================
-- Migration: 20261201100000_whatsapp_outbox_queue.sql
-- Phase 2: Reliable Outbox Pattern for Baileys WhatsApp Gateway
-- What:
--   1. Extends public.whatsapp_messages with outbox queue, scheduling, retry,
--      attachment, dedupe_key, and Baileys wa_message_id tracking columns.
--   2. Creates service_role-only RPCs:
--      - public.claim_whatsapp_outbox(integer) using FOR UPDATE SKIP LOCKED
--      - public.recover_stale_whatsapp_sending() for crash recovery on boot
--   3. Creates admin-only RPC:
--      - public.retry_failed_whatsapp_messages(uuid[]) for Admin UI retry
-- ============================================================================

-- 1. Extend public.whatsapp_messages with outbox columns (idempotent)
ALTER TABLE public.whatsapp_messages
  ADD COLUMN IF NOT EXISTS attempts            integer     NOT NULL DEFAULT 0,
  ADD COLUMN IF NOT EXISTS max_attempts        integer     NOT NULL DEFAULT 5,
  ADD COLUMN IF NOT EXISTS last_error          text,
  ADD COLUMN IF NOT EXISTS scheduled_at        timestamptz NOT NULL DEFAULT now(),
  ADD COLUMN IF NOT EXISTS wa_message_id       text,
  ADD COLUMN IF NOT EXISTS kind                text,
  ADD COLUMN IF NOT EXISTS attachment_url      text,
  ADD COLUMN IF NOT EXISTS attachment_name     text,
  ADD COLUMN IF NOT EXISTS attachment_mimetype text,
  ADD COLUMN IF NOT EXISTS dedupe_key          text,
  ADD COLUMN IF NOT EXISTS updated_at          timestamptz NOT NULL DEFAULT now();

-- Ensure status allows outbox lifecycle states alongside legacy 'pending'
ALTER TABLE public.whatsapp_messages
  DROP CONSTRAINT IF EXISTS whatsapp_messages_status_check;

ALTER TABLE public.whatsapp_messages
  ADD CONSTRAINT whatsapp_messages_status_check
  CHECK (status IN ('pending', 'queued', 'sending', 'sent', 'delivered', 'read', 'failed'));

-- Full UNIQUE constraint on dedupe_key (allows multiple NULLs for legacy/test rows)
DO $$
BEGIN
  ALTER TABLE public.whatsapp_messages
    ADD CONSTRAINT whatsapp_messages_dedupe_key_key UNIQUE (dedupe_key);
EXCEPTION
  WHEN duplicate_object OR duplicate_table THEN NULL;
END $$;

CREATE INDEX IF NOT EXISTS idx_whatsapp_messages_wa_message_id
  ON public.whatsapp_messages (wa_message_id)
  WHERE wa_message_id IS NOT NULL;

CREATE INDEX IF NOT EXISTS idx_whatsapp_messages_outbox_poll
  ON public.whatsapp_messages (scheduled_at ASC, created_at ASC)
  WHERE status = 'queued';

-- 2. Claim queued outbox messages safely across restarts (service_role only)
CREATE OR REPLACE FUNCTION public.claim_whatsapp_outbox(p_limit integer DEFAULT 1)
RETURNS SETOF public.whatsapp_messages
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public, pg_temp
AS $$
BEGIN
  IF current_setting('role', true) <> 'service_role' THEN
    RAISE EXCEPTION 'FORBIDDEN: Only service_role may claim WhatsApp outbox rows.';
  END IF;

  RETURN QUERY
  WITH next_rows AS (
    SELECT m.id
    FROM public.whatsapp_messages m
    WHERE m.status = 'queued'
      AND m.scheduled_at <= now()
      AND m.attempts < m.max_attempts
    ORDER BY m.scheduled_at ASC, m.created_at ASC
    LIMIT GREATEST(1, LEAST(COALESCE(p_limit, 1), 10))
    FOR UPDATE SKIP LOCKED
  )
  UPDATE public.whatsapp_messages wm
  SET status     = 'sending',
      attempts   = wm.attempts + 1,
      updated_at = now()
  FROM next_rows nr
  WHERE wm.id = nr.id
  RETURNING wm.*;
END;
$$;

REVOKE ALL ON FUNCTION public.claim_whatsapp_outbox(integer) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.claim_whatsapp_outbox(integer) TO service_role;

-- 3. Recover rows left in 'sending' if the gateway restarted mid-dispatch (service_role only)
CREATE OR REPLACE FUNCTION public.recover_stale_whatsapp_sending()
RETURNS integer
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public, pg_temp
AS $$
DECLARE
  v_count integer := 0;
  v_failed integer := 0;
BEGIN
  IF current_setting('role', true) <> 'service_role' THEN
    RAISE EXCEPTION 'FORBIDDEN: Only service_role may recover outbox rows.';
  END IF;

  UPDATE public.whatsapp_messages
  SET status     = 'queued',
      last_error = COALESCE(last_error, 'Recovered after gateway restart'),
      updated_at = now()
  WHERE status = 'sending'
    AND updated_at < (now() - interval '2 minutes')
    AND attempts < max_attempts;
  GET DIAGNOSTICS v_count = ROW_COUNT;

  UPDATE public.whatsapp_messages
  SET status     = 'failed',
      last_error = COALESCE(last_error, 'Exceeded max attempts after gateway restart'),
      updated_at = now()
  WHERE status = 'sending'
    AND updated_at < (now() - interval '2 minutes')
    AND attempts >= max_attempts;
  GET DIAGNOSTICS v_failed = ROW_COUNT;

  RETURN v_count + v_failed;
END;
$$;

REVOKE ALL ON FUNCTION public.recover_stale_whatsapp_sending() FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.recover_stale_whatsapp_sending() TO service_role;

-- 4. Admin-only helper to retry failed outbox messages from /settings/whatsapp
CREATE OR REPLACE FUNCTION public.retry_failed_whatsapp_messages(p_ids uuid[] DEFAULT NULL)
RETURNS integer
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public, pg_temp
AS $$
DECLARE
  v_updated integer := 0;
BEGIN
  IF auth.uid() IS NULL AND current_setting('role', true) <> 'service_role' THEN
    RAISE EXCEPTION 'UNAUTHORIZED: Authentication required.';
  END IF;

  IF auth.uid() IS NOT NULL AND NOT public.is_admin() THEN
    RAISE EXCEPTION 'FORBIDDEN: Only administrators can retry failed WhatsApp messages.';
  END IF;

  UPDATE public.whatsapp_messages
  SET status       = 'queued',
      attempts     = 0,
      last_error   = NULL,
      scheduled_at = now(),
      updated_at   = now()
  WHERE status = 'failed'
    AND (p_ids IS NULL OR id = ANY(p_ids));

  GET DIAGNOSTICS v_updated = ROW_COUNT;
  RETURN v_updated;
END;
$$;

REVOKE ALL ON FUNCTION public.retry_failed_whatsapp_messages(uuid[]) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.retry_failed_whatsapp_messages(uuid[]) TO authenticated, service_role;

NOTIFY pgrst, 'reload schema';

-- ROLLBACK:
-- DROP FUNCTION IF EXISTS public.retry_failed_whatsapp_messages(uuid[]);
-- DROP FUNCTION IF EXISTS public.recover_stale_whatsapp_sending();
-- DROP FUNCTION IF EXISTS public.claim_whatsapp_outbox(integer);
-- ALTER TABLE public.whatsapp_messages DROP CONSTRAINT IF EXISTS whatsapp_messages_dedupe_key_key;
-- ALTER TABLE public.whatsapp_messages DROP CONSTRAINT IF EXISTS whatsapp_messages_status_check;
