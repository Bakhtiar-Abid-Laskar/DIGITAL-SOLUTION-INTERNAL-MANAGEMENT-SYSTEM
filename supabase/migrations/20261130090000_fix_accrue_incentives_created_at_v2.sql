-- ============================================================================
-- Migration: 20261130090000_fix_accrue_incentives_created_at_v2.sql
-- Description: Definitive fix for ERROR 42703 "column created_at does not
--              exist" in public.accrue_incentives().
--
-- Root Cause:
--   Migration 20261101030000_atomic_complete_job_materials_and_rls_fix.sql
--   re-defined accrue_incentives() (line 218) with:
--     ORDER BY created_at ASC
--   public.job_technicians has no created_at column; the correct column is
--   assigned_at (added in baseline schema). This was partially fixed by
--   20261128122000, but that migration may not have propagated to all
--   database instances.
--
-- Fix:
--   Re-apply the corrected accrue_incentives() with ORDER BY assigned_at.
--   This is an idempotent CREATE OR REPLACE that overwrites whichever
--   broken version may be live.
-- ============================================================================

CREATE OR REPLACE FUNCTION public.accrue_incentives()
RETURNS trigger
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public, extensions, pg_temp
AS $$
DECLARE
  v_tech_count      int;
  v_total_incentive numeric := 0;
  v_split_amount    numeric := 0;
  v_remainder       numeric := 0;
  v_idx             int := 0;
  v_tech            RECORD;
BEGIN
  IF TG_TABLE_NAME = 'jobs' THEN
    IF NEW.status = 'Completed' AND (
      TG_OP = 'INSERT'
      OR COALESCE(OLD.status, '') != 'Completed'
      OR OLD.snap_technician_incentive IS DISTINCT FROM NEW.snap_technician_incentive
    ) THEN
      DELETE FROM public.staff_incentives WHERE job_id = NEW.id AND source_type = 'job';

      v_total_incentive := COALESCE(NEW.snap_technician_incentive, 0);

      IF v_total_incentive > 0 THEN
        SELECT count(*) INTO v_tech_count
        FROM public.job_technicians
        WHERE job_id = NEW.id AND removed_at IS NULL;

        IF v_tech_count > 0 THEN
          v_split_amount := floor((v_total_incentive / v_tech_count) * 100) / 100;
          v_remainder    := v_total_incentive - (v_split_amount * v_tech_count);

          FOR v_tech IN
            SELECT technician_id
            FROM public.job_technicians
            WHERE job_id = NEW.id AND removed_at IS NULL
            -- FIX: job_technicians has assigned_at, not created_at
            ORDER BY assigned_at ASC NULLS LAST, id ASC
          LOOP
            v_idx := v_idx + 1;
            INSERT INTO public.staff_incentives (user_id, source_type, job_id, amount, accrued_at)
            VALUES (
              v_tech.technician_id,
              'job',
              NEW.id,
              CASE WHEN v_idx = 1 THEN v_split_amount + v_remainder ELSE v_split_amount END,
              COALESCE(NEW.completed_at, now())
            );
          END LOOP;

        ELSIF NEW.technician_id IS NOT NULL THEN
          INSERT INTO public.staff_incentives (user_id, source_type, job_id, amount, accrued_at)
          VALUES (NEW.technician_id, 'job', NEW.id, v_total_incentive, COALESCE(NEW.completed_at, now()));
        END IF;
      END IF;

    ELSIF NEW.status != 'Completed' THEN
      DELETE FROM public.staff_incentives WHERE job_id = NEW.id AND source_type = 'job';
    END IF;

  ELSIF TG_TABLE_NAME = 'sales' THEN
    IF COALESCE(NEW.status, 'Paid') = 'Paid'
       AND (TG_OP = 'INSERT' OR COALESCE(OLD.status, '') != 'Paid') THEN
      DELETE FROM public.staff_incentives WHERE sale_id = NEW.id AND source_type = 'sale';
      IF COALESCE(NEW.snap_receptionist_incentive, 0) > 0 AND NEW.created_by IS NOT NULL THEN
        INSERT INTO public.staff_incentives (
          user_id, source_type, sale_id, amount, role_type, description, accrued_at
        ) VALUES (
          NEW.created_by,
          'sale',
          NEW.id,
          NEW.snap_receptionist_incentive,
          'receptionist',
          'Sale Incentive (' || COALESCE(NEW.sale_code, NEW.invoice_number, 'SALE') || ')',
          now()
        );
      END IF;
    ELSIF COALESCE(NEW.status, '') <> 'Paid' THEN
      DELETE FROM public.staff_incentives WHERE sale_id = NEW.id AND source_type = 'sale';
    END IF;
  END IF;

  RETURN NEW;
END;
$$;

NOTIFY pgrst, 'reload schema';
