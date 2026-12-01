-- ============================================================================
-- Migration: 20261202010000_phase1_visit_type_lock_and_audit.sql
-- Phase 1: Visit type is locked for technicians; reception & admin can change
--          visit type at any non-Delivered status, with immutable audit logging.
-- ============================================================================

-- 1. Create additive job audit log table
CREATE TABLE IF NOT EXISTS public.job_audit_log (
  id         uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  job_id     uuid NOT NULL REFERENCES public.jobs(id) ON DELETE CASCADE,
  field_name text NOT NULL,
  old_value  text,
  new_value  text,
  changed_by uuid REFERENCES public.users(id) ON DELETE SET NULL,
  changed_at timestamptz NOT NULL DEFAULT now()
);

CREATE INDEX IF NOT EXISTS idx_job_audit_log_job_id ON public.job_audit_log(job_id);
CREATE INDEX IF NOT EXISTS idx_job_audit_log_changed_at ON public.job_audit_log(changed_at DESC);

ALTER TABLE public.job_audit_log ENABLE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS "job_audit_log_read_admin_receptionist" ON public.job_audit_log;
CREATE POLICY "job_audit_log_read_admin_receptionist"
  ON public.job_audit_log FOR SELECT TO authenticated
  USING ((SELECT public.is_admin()) OR (SELECT public.is_receptionist()));

-- No client INSERT/UPDATE/DELETE policies: audit entries are written exclusively
-- by the SECURITY DEFINER trigger below.

-- 2. Enforce server-side visit-type permissions on public.jobs UPDATE
CREATE OR REPLACE FUNCTION public.enforce_job_visit_type_update()
RETURNS trigger
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public, pg_temp
AS $$
BEGIN
  IF NEW.job_type IS DISTINCT FROM OLD.job_type THEN
    -- Allow service_role / SQL migrations; enforce role check for authenticated callers
    IF current_setting('role', true) <> 'service_role'
       AND auth.uid() IS NOT NULL
       AND NOT (public.is_admin() OR public.is_receptionist()) THEN
      RAISE EXCEPTION 'FORBIDDEN: Technicians cannot change visit type.'
        USING ERRCODE = '42501';
    END IF;

    -- Disallow visit-type changes once a job is Delivered
    IF OLD.status = 'Delivered' THEN
      RAISE EXCEPTION 'INVALID_STATE: Cannot change visit type after job is Delivered.'
        USING ERRCODE = '23514';
    END IF;

    -- Hook point for Phase 3: when switching Onsite -> Inhouse mid-job,
    -- pending unused customer completion PINs will be discarded here.
  END IF;

  RETURN NEW;
END;
$$;

DROP TRIGGER IF EXISTS trg_enforce_job_visit_type_update ON public.jobs;
CREATE TRIGGER trg_enforce_job_visit_type_update
  BEFORE UPDATE ON public.jobs
  FOR EACH ROW
  EXECUTE FUNCTION public.enforce_job_visit_type_update();

-- 3. Audit every committed visit-type change (who, old value, new value, time)
CREATE OR REPLACE FUNCTION public.audit_job_visit_type_change()
RETURNS trigger
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public, pg_temp
AS $$
BEGIN
  IF NEW.job_type IS DISTINCT FROM OLD.job_type THEN
    INSERT INTO public.job_audit_log (
      job_id,
      field_name,
      old_value,
      new_value,
      changed_by,
      changed_at
    ) VALUES (
      NEW.id,
      'job_type',
      OLD.job_type,
      NEW.job_type,
      auth.uid(),
      now()
    );
  END IF;

  RETURN NEW;
END;
$$;

DROP TRIGGER IF EXISTS trg_audit_job_visit_type_change ON public.jobs;
CREATE TRIGGER trg_audit_job_visit_type_change
  AFTER UPDATE ON public.jobs
  FOR EACH ROW
  EXECUTE FUNCTION public.audit_job_visit_type_change();

NOTIFY pgrst, 'reload schema';
