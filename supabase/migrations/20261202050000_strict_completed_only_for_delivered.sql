-- ============================================================================
-- Migration: 20261202050000_strict_completed_only_for_delivered.sql
-- Purpose: Strictly enforce at the database trigger level that only jobs whose
--          current status is 'Completed' can be transitioned to 'Delivered'.
-- ============================================================================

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

      IF COALESCE(OLD.status, '') <> 'Completed' THEN
        RAISE EXCEPTION 'INVALID_DELIVERED_TRANSITION: Only jobs with status Completed can be marked as Delivered.'
          USING ERRCODE = '23514';
      END IF;
    END IF;
  END IF;

  RETURN NEW;
END;
$$;
