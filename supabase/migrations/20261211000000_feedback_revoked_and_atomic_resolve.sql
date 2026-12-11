-- ============================================================================
-- Migration: 20261211000000_feedback_revoked_and_atomic_resolve.sql
-- Description:
--   1. Adds 'revoked' status support to public.feedback_requests.status check constraint.
--   2. Backfills any null expires_at defensively using the 30-day contract.
--   3. Creates atomic server-side resolve_feedback_request_state(p_token_hash text)
--      (service_role only) that rejects revoked/expired/cancelled/deleted jobs.
--   4. Hardens submit_feedback_request(...) with FOR UPDATE row locking, cancelled-job
--      rejection, and explicit 'already_submitted' vs 'invalid_or_expired' responses.
--
-- Rollback note:
--   DROP FUNCTION IF EXISTS public.resolve_feedback_request_state(text);
--   Re-apply original CHECK constraint ('pending','submitted','expired') and
--   original submit_feedback_request from 20261202040000.
-- ============================================================================

-- 1. Ensure status constraint allows 'revoked'
ALTER TABLE public.feedback_requests
  DROP CONSTRAINT IF EXISTS feedback_requests_status_check;

ALTER TABLE public.feedback_requests
  ADD CONSTRAINT feedback_requests_status_check
  CHECK (status IN ('pending', 'submitted', 'expired', 'revoked'));

-- 2. Nullable-safe backfill for any legacy rows missing expires_at
UPDATE public.feedback_requests
SET expires_at = created_at + interval '30 days'
WHERE expires_at IS NULL;

-- 3. Revoke feedback requests automatically if a job is cancelled
CREATE OR REPLACE FUNCTION public.revoke_feedback_on_job_cancel()
RETURNS trigger
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public, pg_temp
AS $$
BEGIN
  IF NEW.status = 'Cancelled' AND (OLD.status IS DISTINCT FROM 'Cancelled') THEN
    UPDATE public.feedback_requests
    SET status = 'revoked'
    WHERE job_id = NEW.id
      AND status = 'pending';
  END IF;
  RETURN NEW;
END;
$$;

DROP TRIGGER IF EXISTS trg_revoke_feedback_on_job_cancel ON public.jobs;
CREATE TRIGGER trg_revoke_feedback_on_job_cancel
  AFTER UPDATE OF status ON public.jobs
  FOR EACH ROW
  EXECUTE FUNCTION public.revoke_feedback_on_job_cancel();

-- 4. Atomic server-side state resolver (service_role only)
CREATE OR REPLACE FUNCTION public.resolve_feedback_request_state(
  p_token_hash text
)
RETURNS jsonb
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public, pg_temp
AS $$
DECLARE
  v_req          public.feedback_requests%ROWTYPE;
  v_job          RECORD;
  v_first_name   text := NULL;
BEGIN
  IF p_token_hash IS NULL OR char_length(trim(p_token_hash)) <> 64 THEN
    RETURN jsonb_build_object('state', 'invalid');
  END IF;

  SELECT *
  INTO v_req
  FROM public.feedback_requests
  WHERE token_hash = p_token_hash
     OR reminder_token_hash = p_token_hash
  LIMIT 1;

  IF NOT FOUND THEN
    RETURN jsonb_build_object('state', 'invalid');
  END IF;

  SELECT id, job_code, customer_name, device_type_id, status, completed_at
  INTO v_job
  FROM public.jobs
  WHERE id = v_req.job_id;

  IF NOT FOUND OR v_job.status = 'Cancelled' THEN
    RETURN jsonb_build_object('state', 'invalid');
  END IF;

  IF v_req.status = 'submitted' THEN
    RETURN jsonb_build_object(
      'state', 'submitted',
      'request_id', v_req.id,
      'job_display_id', COALESCE(v_job.job_code, 'Service Job'),
      'submitted_at', v_req.submitted_at
    );
  END IF;

  IF v_req.status IN ('expired', 'revoked') OR v_req.expires_at <= now() THEN
    IF v_req.status = 'pending' AND v_req.expires_at <= now() THEN
      UPDATE public.feedback_requests
      SET status = 'expired'
      WHERE id = v_req.id AND status = 'pending';
    END IF;
    RETURN jsonb_build_object('state', 'invalid');
  END IF;

  IF v_req.status <> 'pending' THEN
    RETURN jsonb_build_object('state', 'invalid');
  END IF;

  IF v_job.customer_name IS NOT NULL AND trim(v_job.customer_name) <> '' THEN
    v_first_name := split_part(trim(v_job.customer_name), ' ', 1);
  END IF;

  RETURN jsonb_build_object(
    'state', 'valid',
    'request_id', v_req.id,
    'job_id', v_req.job_id,
    'job_display_id', COALESCE(v_job.job_code, 'Service Job'),
    'customer_first_name', v_first_name,
    'device_label', COALESCE(NULLIF(trim(v_job.device_type_id), ''), 'Device Repair'),
    'completed_at', COALESCE(v_job.completed_at, v_req.created_at),
    'template_type', v_req.template_type,
    'expires_at', v_req.expires_at,
    'assigned_technician_snapshot', v_req.assigned_technician_snapshot
  );
END;
$$;

REVOKE ALL ON FUNCTION public.resolve_feedback_request_state(text) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.resolve_feedback_request_state(text) TO service_role;

-- 5. Hardened atomic consume/submit RPC (FOR UPDATE row lock + job validity check)
CREATE OR REPLACE FUNCTION public.submit_feedback_request(
  p_request_id        uuid,
  p_experience_rating int,
  p_review_message    text,
  p_tech_ratings      jsonb
)
RETURNS jsonb
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public, pg_temp
AS $$
DECLARE
  v_req          public.feedback_requests%ROWTYPE;
  v_job_status   text;
  v_item         jsonb;
  v_tech_id      uuid;
  v_rating       int;
  v_snap_ids     uuid[];
  v_seen_ids     uuid[] := ARRAY[]::uuid[];
  v_inserted     int := 0;
  v_low_ratings  boolean := false;
BEGIN
  IF p_experience_rating IS NULL OR p_experience_rating < 1 OR p_experience_rating > 5 THEN
    RAISE EXCEPTION 'INVALID_RATING: Experience rating must be between 1 and 5.';
  END IF;

  IF p_tech_ratings IS NULL OR jsonb_typeof(p_tech_ratings) <> 'array' THEN
    RAISE EXCEPTION 'INVALID_PAYLOAD: Technician ratings must be an array.';
  END IF;

  -- Lock the feedback_requests row to guarantee serialized single-use execution
  SELECT fr.*
  INTO v_req
  FROM public.feedback_requests fr
  WHERE fr.id = p_request_id
  FOR UPDATE;

  IF NOT FOUND THEN
    RETURN jsonb_build_object('success', false, 'reason', 'invalid_or_expired');
  END IF;

  SELECT status INTO v_job_status FROM public.jobs WHERE id = v_req.job_id;
  IF NOT FOUND OR v_job_status = 'Cancelled' THEN
    RETURN jsonb_build_object('success', false, 'reason', 'invalid_or_expired');
  END IF;

  IF v_req.status = 'submitted' THEN
    RETURN jsonb_build_object('success', false, 'reason', 'already_submitted');
  END IF;

  IF v_req.status <> 'pending' OR v_req.expires_at <= now() THEN
    IF v_req.status = 'pending' AND v_req.expires_at <= now() THEN
      UPDATE public.feedback_requests SET status = 'expired' WHERE id = v_req.id;
    END IF;
    RETURN jsonb_build_object('success', false, 'reason', 'invalid_or_expired');
  END IF;

  SELECT coalesce(array_agg((elem->>'technician_id')::uuid), ARRAY[]::uuid[])
  INTO v_snap_ids
  FROM jsonb_array_elements(v_req.assigned_technician_snapshot) elem
  WHERE elem->>'technician_id' IS NOT NULL;

  IF COALESCE(array_length(v_snap_ids, 1), 0) > 0
     AND jsonb_array_length(p_tech_ratings) <> array_length(v_snap_ids, 1) THEN
    RAISE EXCEPTION 'INVALID_PAYLOAD: All assigned technicians must be rated.';
  END IF;

  IF COALESCE(array_length(v_snap_ids, 1), 0) = 0 AND jsonb_array_length(p_tech_ratings) > 0 THEN
    RAISE EXCEPTION 'INVALID_TECHNICIAN: No technicians assigned to this job.';
  END IF;

  FOR v_item IN SELECT * FROM jsonb_array_elements(p_tech_ratings)
  LOOP
    v_tech_id := (v_item->>'technician_id')::uuid;
    v_rating  := (v_item->>'rating')::int;

    IF v_rating IS NULL OR v_rating < 1 OR v_rating > 5 THEN
      RAISE EXCEPTION 'INVALID_RATING: Technician rating must be an integer between 1 and 5.';
    END IF;

    IF NOT (v_tech_id = ANY(v_snap_ids)) THEN
      RAISE EXCEPTION 'INVALID_TECHNICIAN: Technician does not belong to this job snapshot.';
    END IF;

    IF v_tech_id = ANY(v_seen_ids) THEN
      RAISE EXCEPTION 'DUPLICATE_TECHNICIAN: Duplicate rating for technician.';
    END IF;

    v_seen_ids := array_append(v_seen_ids, v_tech_id);

    INSERT INTO public.technician_reviews (
      feedback_request_id,
      job_id,
      technician_id,
      customer_id,
      technician_rating,
      review_source
    ) VALUES (
      v_req.id,
      v_req.job_id,
      v_tech_id,
      v_req.customer_id,
      v_rating,
      v_req.review_source
    )
    ON CONFLICT (feedback_request_id, technician_id) DO NOTHING;

    IF v_rating <= 2 THEN
      v_low_ratings := true;
    END IF;
    v_inserted := v_inserted + 1;
  END LOOP;

  UPDATE public.feedback_requests
  SET
    status            = 'submitted',
    submitted_at      = now(),
    experience_rating = p_experience_rating,
    review_message    = NULLIF(left(trim(coalesce(p_review_message, '')), 1000), '')
  WHERE id = v_req.id;

  RETURN jsonb_build_object(
    'success', true,
    'request_id', v_req.id,
    'job_id', v_req.job_id,
    'reviews_created', v_inserted,
    'has_low_rating', v_low_ratings
  );
END;
$$;

REVOKE ALL ON FUNCTION public.submit_feedback_request(uuid, int, text, jsonb) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.submit_feedback_request(uuid, int, text, jsonb) TO service_role;

NOTIFY pgrst, 'reload schema';
