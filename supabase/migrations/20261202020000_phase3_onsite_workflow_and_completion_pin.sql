-- ============================================================================
-- Migration: 20261202020000_phase3_onsite_workflow_and_completion_pin.sql
-- Phase 3: Onsite workflow enforcement, job selfie/PIN columns,
--          and server-only hashed 6-digit completion PIN storage.
-- ============================================================================

-- 1. Save arrival selfie, completion selfie, and PIN verification/override times on public.jobs
ALTER TABLE public.jobs
  ADD COLUMN IF NOT EXISTS onsite_arrival_selfie_id     text,
  ADD COLUMN IF NOT EXISTS onsite_arrival_selfie_url    text,
  ADD COLUMN IF NOT EXISTS onsite_arrival_at            timestamptz,
  ADD COLUMN IF NOT EXISTS onsite_completion_selfie_id  text,
  ADD COLUMN IF NOT EXISTS onsite_completion_selfie_url text,
  ADD COLUMN IF NOT EXISTS onsite_completion_at         timestamptz,
  ADD COLUMN IF NOT EXISTS onsite_pin_verified_at       timestamptz,
  ADD COLUMN IF NOT EXISTS onsite_pin_override_by       uuid REFERENCES public.users(id) ON DELETE SET NULL,
  ADD COLUMN IF NOT EXISTS onsite_pin_override_at       timestamptz,
  ADD COLUMN IF NOT EXISTS onsite_pin_override_reason   text;

-- Backfill existing onsite_visits metadata onto public.jobs so in-flight jobs retain captured selfies
UPDATE public.jobs j
SET
  onsite_arrival_selfie_id     = COALESCE(j.onsite_arrival_selfie_id, ov.arrival_selfie_drive_file_id),
  onsite_arrival_selfie_url    = COALESCE(j.onsite_arrival_selfie_url, ov.arrival_photo_drive_link),
  onsite_arrival_at            = COALESCE(j.onsite_arrival_at, ov.arrival_time),
  onsite_completion_selfie_id  = COALESCE(j.onsite_completion_selfie_id, ov.departure_selfie_drive_file_id),
  onsite_completion_selfie_url = COALESCE(j.onsite_completion_selfie_url, ov.departure_photo_drive_link),
  onsite_completion_at         = COALESCE(j.onsite_completion_at, ov.departure_time)
FROM (
  SELECT DISTINCT ON (job_id)
    job_id,
    arrival_selfie_drive_file_id,
    arrival_photo_drive_link,
    arrival_time,
    departure_selfie_drive_file_id,
    departure_photo_drive_link,
    departure_time
  FROM public.onsite_visits
  ORDER BY job_id, arrival_time DESC NULLS LAST
) ov
WHERE j.id = ov.job_id;

-- 2. Server-only table for hashed customer 6-digit completion PINs (never readable by clients/technicians)
CREATE TABLE IF NOT EXISTS public.job_completion_pins (
  id            uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  job_id        uuid NOT NULL REFERENCES public.jobs(id) ON DELETE CASCADE,
  pin_hash      text NOT NULL,
  expires_at    timestamptz NOT NULL,
  attempts      int NOT NULL DEFAULT 0,
  max_attempts  int NOT NULL DEFAULT 5,
  locked_until  timestamptz,
  status        text NOT NULL DEFAULT 'pending'
                  CHECK (status IN ('pending', 'verified', 'invalidated', 'overridden', 'expired')),
  requested_by  uuid REFERENCES public.users(id) ON DELETE SET NULL,
  verified_by   uuid REFERENCES public.users(id) ON DELETE SET NULL,
  verified_at   timestamptz,
  created_at    timestamptz NOT NULL DEFAULT now()
);

CREATE INDEX IF NOT EXISTS idx_job_completion_pins_job_created
  ON public.job_completion_pins(job_id, created_at DESC);

CREATE UNIQUE INDEX IF NOT EXISTS idx_job_completion_pins_one_pending
  ON public.job_completion_pins(job_id) WHERE status = 'pending';

ALTER TABLE public.job_completion_pins ENABLE ROW LEVEL SECURITY;
-- Intentionally NO authenticated/anon policies: accessed strictly by Edge Functions (service_role) & SECURITY DEFINER triggers.

-- 3. Update record_onsite_arrival_checkin to sync arrival selfie fields onto public.jobs
CREATE OR REPLACE FUNCTION public.record_onsite_arrival_checkin(
  p_job_id        uuid,
  p_technician_id uuid,
  p_drive_file_id text,
  p_drive_link    text,
  p_gps_lat       numeric,
  p_gps_lng       numeric
)
RETURNS jsonb
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public, pg_temp
AS $$
DECLARE
  v_job           public.jobs%ROWTYPE;
  v_existing_id   uuid;
  v_visit_id      uuid;
  v_now           timestamptz := now();
BEGIN
  IF auth.uid() IS NULL THEN
    RAISE EXCEPTION 'Unauthorized';
  END IF;

  SELECT * INTO v_job FROM public.jobs WHERE id = p_job_id FOR UPDATE;
  IF NOT FOUND THEN
    RAISE EXCEPTION 'Job not found';
  END IF;

  IF NOT (public.is_admin() OR public.is_receptionist()) THEN
    IF auth.uid() <> p_technician_id OR (
      v_job.technician_id <> auth.uid() AND NOT EXISTS (
        SELECT 1 FROM public.job_technicians jt
        WHERE jt.job_id = p_job_id AND jt.technician_id = auth.uid() AND jt.removed_at IS NULL
      )
    ) THEN
      RAISE EXCEPTION 'FORBIDDEN: You are not assigned to this job.';
    END IF;
  END IF;

  IF COALESCE(trim(p_drive_file_id), '') = '' THEN
    RAISE EXCEPTION 'Arrival selfie is required.';
  END IF;

  SELECT id INTO v_existing_id
  FROM public.onsite_visits
  WHERE job_id = p_job_id AND technician_id = p_technician_id
  ORDER BY arrival_time DESC NULLS LAST
  LIMIT 1;

  IF v_existing_id IS NOT NULL THEN
    UPDATE public.onsite_visits
    SET
      arrival_time                 = COALESCE(arrival_time, v_now),
      arrival_gps_lat              = p_gps_lat,
      arrival_gps_lng              = p_gps_lng,
      arrival_selfie_drive_file_id = p_drive_file_id,
      arrival_photo_drive_link     = p_drive_link
    WHERE id = v_existing_id
    RETURNING id INTO v_visit_id;
  ELSE
    INSERT INTO public.onsite_visits (
      job_id, technician_id, arrival_time, arrival_gps_lat, arrival_gps_lng,
      arrival_selfie_drive_file_id, arrival_photo_drive_link
    ) VALUES (
      p_job_id, p_technician_id, v_now, p_gps_lat, p_gps_lng,
      p_drive_file_id, p_drive_link
    )
    RETURNING id INTO v_visit_id;
  END IF;

  UPDATE public.jobs
  SET
    onsite_arrival_selfie_id  = COALESCE(onsite_arrival_selfie_id, p_drive_file_id),
    onsite_arrival_selfie_url = COALESCE(onsite_arrival_selfie_url, p_drive_link),
    onsite_arrival_at         = COALESCE(onsite_arrival_at, v_now),
    status = CASE WHEN status = 'Received' THEN 'In Progress' ELSE status END
  WHERE id = p_job_id;

  RETURN jsonb_build_object('success', true, 'visit_id', v_visit_id, 'arrival_at', v_now);
END;
$$;

GRANT EXECUTE ON FUNCTION public.record_onsite_arrival_checkin(uuid, uuid, text, text, numeric, numeric) TO authenticated;

-- 4. Atomic RPC for onsite completion (departure) selfie synced onto onsite_visits + jobs
CREATE OR REPLACE FUNCTION public.record_onsite_completion_selfie(
  p_job_id        uuid,
  p_technician_id uuid,
  p_drive_file_id text,
  p_drive_link    text,
  p_gps_lat       numeric,
  p_gps_lng       numeric
)
RETURNS jsonb
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public, pg_temp
AS $$
DECLARE
  v_job         public.jobs%ROWTYPE;
  v_visit_id    uuid;
  v_now         timestamptz := now();
  v_has_arrival boolean := false;
BEGIN
  IF auth.uid() IS NULL THEN
    RAISE EXCEPTION 'Unauthorized';
  END IF;

  SELECT * INTO v_job FROM public.jobs WHERE id = p_job_id FOR UPDATE;
  IF NOT FOUND THEN
    RAISE EXCEPTION 'Job not found';
  END IF;

  IF NOT (public.is_admin() OR public.is_receptionist()) THEN
    IF auth.uid() <> p_technician_id OR (
      v_job.technician_id <> auth.uid() AND NOT EXISTS (
        SELECT 1 FROM public.job_technicians jt
        WHERE jt.job_id = p_job_id AND jt.technician_id = auth.uid() AND jt.removed_at IS NULL
      )
    ) THEN
      RAISE EXCEPTION 'FORBIDDEN: You are not assigned to this job.';
    END IF;
  END IF;

  IF COALESCE(trim(p_drive_file_id), '') = '' THEN
    RAISE EXCEPTION 'Completion selfie is required.';
  END IF;

  v_has_arrival := (
    v_job.onsite_arrival_at IS NOT NULL OR
    v_job.onsite_arrival_selfie_id IS NOT NULL OR
    EXISTS (
      SELECT 1 FROM public.onsite_visits ov
      WHERE ov.job_id = p_job_id AND (ov.arrival_selfie_drive_file_id IS NOT NULL OR ov.arrival_time IS NOT NULL)
    )
  );

  IF NOT v_has_arrival THEN
    RAISE EXCEPTION 'ONSITE_ARRIVAL_REQUIRED: Take arrival selfie before capturing completion selfie.';
  END IF;

  SELECT id INTO v_visit_id
  FROM public.onsite_visits
  WHERE job_id = p_job_id AND technician_id = p_technician_id
  ORDER BY arrival_time DESC NULLS LAST
  LIMIT 1;

  IF v_visit_id IS NOT NULL THEN
    UPDATE public.onsite_visits
    SET
      departure_time                 = COALESCE(departure_time, v_now),
      departure_gps_lat              = p_gps_lat,
      departure_gps_lng              = p_gps_lng,
      departure_selfie_drive_file_id = p_drive_file_id,
      departure_photo_drive_link     = p_drive_link
    WHERE id = v_visit_id;
  ELSE
    INSERT INTO public.onsite_visits (
      job_id, technician_id, departure_time, departure_gps_lat, departure_gps_lng,
      departure_selfie_drive_file_id, departure_photo_drive_link
    ) VALUES (
      p_job_id, p_technician_id, v_now, p_gps_lat, p_gps_lng,
      p_drive_file_id, p_drive_link
    )
    RETURNING id INTO v_visit_id;
  END IF;

  UPDATE public.jobs
  SET
    onsite_completion_selfie_id  = p_drive_file_id,
    onsite_completion_selfie_url = p_drive_link,
    onsite_completion_at         = COALESCE(onsite_completion_at, v_now)
  WHERE id = p_job_id;

  RETURN jsonb_build_object('success', true, 'visit_id', v_visit_id, 'completion_at', v_now);
END;
$$;

GRANT EXECUTE ON FUNCTION public.record_onsite_completion_selfie(uuid, uuid, text, text, numeric, numeric) TO authenticated;

-- 5. Complete Phase 1 mid-job switch hook: discard any pending unused PIN when Onsite -> Inhouse
CREATE OR REPLACE FUNCTION public.enforce_job_visit_type_update()
RETURNS trigger
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public, pg_temp
AS $$
BEGIN
  IF NEW.job_type IS DISTINCT FROM OLD.job_type THEN
    IF current_setting('role', true) <> 'service_role'
       AND auth.uid() IS NOT NULL
       AND NOT (public.is_admin() OR public.is_receptionist()) THEN
      RAISE EXCEPTION 'FORBIDDEN: Technicians cannot change visit type.'
        USING ERRCODE = '42501';
    END IF;

    IF OLD.status = 'Delivered' THEN
      RAISE EXCEPTION 'INVALID_STATE: Cannot change visit type after job is Delivered.'
        USING ERRCODE = '23514';
    END IF;

    IF OLD.job_type = 'Onsite' AND NEW.job_type = 'Inhouse' THEN
      UPDATE public.job_completion_pins
      SET status = 'invalidated'
      WHERE job_id = NEW.id AND status = 'pending';
    END IF;
  END IF;

  RETURN NEW;
END;
$$;

-- 6. Server-side enforcement of mandatory Onsite step ordering & completion PIN gate
CREATE OR REPLACE FUNCTION public.enforce_onsite_job_workflow()
RETURNS trigger
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public, pg_temp
AS $$
DECLARE
  v_has_arrival    boolean := false;
  v_has_completion boolean := false;
BEGIN
  -- Protect PIN verification and Admin override fields from direct client spoofing
  IF current_setting('role', true) <> 'service_role' AND auth.uid() IS NOT NULL THEN
    IF NEW.onsite_pin_verified_at IS DISTINCT FROM OLD.onsite_pin_verified_at
       OR NEW.onsite_pin_override_by IS DISTINCT FROM OLD.onsite_pin_override_by
       OR NEW.onsite_pin_override_at IS DISTINCT FROM OLD.onsite_pin_override_at
       OR NEW.onsite_pin_override_reason IS DISTINCT FROM OLD.onsite_pin_override_reason THEN
      RAISE EXCEPTION 'FORBIDDEN: Completion PIN verification and overrides must be performed via the server endpoint.'
        USING ERRCODE = '42501';
    END IF;
  END IF;

  IF NEW.job_type = 'Onsite' THEN
    v_has_arrival := (
      NEW.onsite_arrival_at IS NOT NULL OR
      NEW.onsite_arrival_selfie_id IS NOT NULL OR
      EXISTS (
        SELECT 1 FROM public.onsite_visits ov
        WHERE ov.job_id = NEW.id AND (ov.arrival_selfie_drive_file_id IS NOT NULL OR ov.arrival_time IS NOT NULL)
      )
    );

    -- Enforce Arrival Selfie before starting work from Received
    IF COALESCE(OLD.status, 'Received') = 'Received'
       AND NEW.status IN ('In Progress', 'Waiting for Materials', 'Delay for Customer Response', 'Other', 'Completed')
       AND NEW.status IS DISTINCT FROM OLD.status
       AND NOT v_has_arrival THEN
      RAISE EXCEPTION 'ONSITE_ARRIVAL_REQUIRED: Capture arrival selfie before starting work on an Onsite job.'
        USING ERRCODE = '23514';
    END IF;

    -- Enforce Arrival Selfie -> Completion Selfie -> Customer PIN (or Admin Override) before Completed
    IF NEW.status = 'Completed' AND COALESCE(OLD.status, '') <> 'Completed' THEN
      IF NOT v_has_arrival THEN
        RAISE EXCEPTION 'ONSITE_ARRIVAL_REQUIRED: Arrival selfie is required before completing an Onsite job.'
          USING ERRCODE = '23514';
      END IF;

      v_has_completion := (
        NEW.onsite_completion_at IS NOT NULL OR
        NEW.onsite_completion_selfie_id IS NOT NULL OR
        EXISTS (
          SELECT 1 FROM public.onsite_visits ov
          WHERE ov.job_id = NEW.id AND (ov.departure_selfie_drive_file_id IS NOT NULL OR ov.departure_time IS NOT NULL)
        )
      );

      IF NOT v_has_completion THEN
        RAISE EXCEPTION 'ONSITE_COMPLETION_SELFIE_REQUIRED: Capture completion selfie before completing this Onsite job.'
          USING ERRCODE = '23514';
      END IF;

      IF NEW.onsite_pin_verified_at IS NULL AND NEW.onsite_pin_override_at IS NULL THEN
        RAISE EXCEPTION 'ONSITE_PIN_REQUIRED: Verify the customer 6-digit completion PIN (or use Admin Override) before completing this Onsite job.'
          USING ERRCODE = '23514';
      END IF;
    END IF;
  END IF;

  RETURN NEW;
END;
$$;

DROP TRIGGER IF EXISTS trg_enforce_onsite_job_workflow ON public.jobs;
CREATE TRIGGER trg_enforce_onsite_job_workflow
  BEFORE UPDATE ON public.jobs
  FOR EACH ROW
  EXECUTE FUNCTION public.enforce_onsite_job_workflow();

NOTIFY pgrst, 'reload schema';
