-- ============================================================================
-- Migration: 20261202030000_phase4_not_repairable_and_delivered_guards.sql
-- Phase 4: Add 'Not Repairable' status, restrict 'Delivered' to admin/reception
--          server-side, and refine active Urgent counts.
-- ============================================================================

-- 1. Safely replace public.jobs status CHECK constraint to include 'Not Repairable'
DO $$
DECLARE
  v_conname text;
BEGIN
  FOR v_conname IN
    SELECT conname
    FROM pg_constraint
    WHERE conrelid = 'public.jobs'::regclass
      AND contype = 'c'
      AND pg_get_constraintdef(oid) ILIKE '%status%'
  LOOP
    EXECUTE format('ALTER TABLE public.jobs DROP CONSTRAINT IF EXISTS %I', v_conname);
  END LOOP;
END
$$;

ALTER TABLE public.jobs
  ADD CONSTRAINT jobs_status_check
  CHECK (
    status IN (
      'Received',
      'In Progress',
      'Waiting for Materials',
      'Delay for Customer Response',
      'Other',
      'Completed',
      'Not Repairable',
      'Delivered',
      'Cancelled'
    )
  );

-- 2. Add 'Not Repairable' to ui_job_statuses lookup table
INSERT INTO public.ui_job_statuses (id, code, label, sort_order)
VALUES ('Not Repairable', 'not_repairable', 'Not Repairable', 7)
ON CONFLICT (id) DO NOTHING;

-- 3. Restrict 'Delivered' transitions strictly to Admin / Receptionist
CREATE OR REPLACE FUNCTION public.enforce_job_status_permissions()
RETURNS trigger
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public, pg_temp
AS $$
BEGIN
  IF NEW.status IS DISTINCT FROM OLD.status THEN
    IF NEW.status = 'Delivered' THEN
      IF current_setting('role', true) <> 'service_role'
         AND auth.uid() IS NOT NULL
         AND NOT (public.is_admin() OR public.is_receptionist()) THEN
        RAISE EXCEPTION 'FORBIDDEN: Only receptionists and admins can mark a job as Delivered.'
          USING ERRCODE = '42501';
      END IF;
    END IF;
  END IF;

  RETURN NEW;
END;
$$;

DROP TRIGGER IF EXISTS trg_enforce_job_status_permissions ON public.jobs;
CREATE TRIGGER trg_enforce_job_status_permissions
  BEFORE UPDATE ON public.jobs
  FOR EACH ROW
  EXECUTE FUNCTION public.enforce_job_status_permissions();

-- 4. Update enforce_onsite_job_workflow() so Onsite jobs leaving Received for 'Not Repairable'
--    still require arrival selfie, while allowing 'Not Repairable' without repair completion PIN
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

    IF COALESCE(OLD.status, 'Received') = 'Received'
       AND NEW.status IN ('In Progress', 'Waiting for Materials', 'Delay for Customer Response', 'Other', 'Not Repairable', 'Completed')
       AND NEW.status IS DISTINCT FROM OLD.status
       AND NOT v_has_arrival THEN
      RAISE EXCEPTION 'ONSITE_ARRIVAL_REQUIRED: Capture arrival selfie before starting work on an Onsite job.'
        USING ERRCODE = '23514';
    END IF;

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

-- 5. Exclude terminal statuses (Completed, Not Repairable, Delivered, Cancelled) from active Urgent alert counts
CREATE OR REPLACE FUNCTION public.get_job_status_counts(p_technician_id uuid DEFAULT NULL)
RETURNS jsonb
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_total bigint;
  v_urgent bigint;
  v_counts jsonb;
BEGIN
  IF p_technician_id IS NOT NULL THEN
    SELECT count(*)
    INTO v_total
    FROM public.jobs j
    JOIN public.job_technicians jt ON jt.job_id = j.id
    WHERE jt.technician_id = p_technician_id AND jt.removed_at IS NULL;

    SELECT count(*)
    INTO v_urgent
    FROM public.jobs j
    JOIN public.job_technicians jt ON jt.job_id = j.id
    WHERE jt.technician_id = p_technician_id
      AND jt.removed_at IS NULL
      AND j.priority = 'Urgent'
      AND j.status NOT IN ('Completed', 'Not Repairable', 'Delivered', 'Cancelled');

    SELECT coalesce(jsonb_object_agg(s.status, s.count), '{}'::jsonb)
    INTO v_counts
    FROM (
      SELECT j.status, count(*) AS count
      FROM public.jobs j
      JOIN public.job_technicians jt ON jt.job_id = j.id
      WHERE jt.technician_id = p_technician_id AND jt.removed_at IS NULL
      GROUP BY j.status
    ) s;
  ELSE
    SELECT count(*)
    INTO v_total
    FROM public.jobs;

    SELECT count(*)
    INTO v_urgent
    FROM public.jobs
    WHERE priority = 'Urgent'
      AND status NOT IN ('Completed', 'Not Repairable', 'Delivered', 'Cancelled');

    SELECT coalesce(jsonb_object_agg(status, count), '{}'::jsonb)
    INTO v_counts
    FROM (
      SELECT status, count(*) AS count
      FROM public.jobs
      GROUP BY status
    ) s;
  END IF;

  RETURN jsonb_build_object(
    'total', v_total,
    'urgent', v_urgent,
    'counts', v_counts
  );
END;
$$;

NOTIFY pgrst, 'reload schema';
