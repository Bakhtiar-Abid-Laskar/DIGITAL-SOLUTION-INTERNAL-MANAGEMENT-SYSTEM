-- ============================================================================
-- Migration: 20261130100200_fix_get_technician_pending_salary_halfday.sql
-- Finding ID: A3 (AUD-DB-003)
-- What: Redefine public.get_technician_pending_salary() to use
--       staff_rates.halfday_deduction instead of nonexistent halfday_deduction_rate.
-- Why:  public.staff_rates defines `halfday_deduction`, not `halfday_deduction_rate`.
--       Referencing v_rates.halfday_deduction_rate raises PostgreSQL ERROR 42703.
-- ============================================================================

CREATE OR REPLACE FUNCTION public.get_technician_pending_salary(
  p_user_id uuid DEFAULT NULL
)
RETURNS jsonb
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public, pg_temp
AS $$
DECLARE
  v_target_id        uuid;
  v_caller_role      text;
  v_rates            public.staff_rates%ROWTYPE;
  v_base_monthly     numeric := 0;
  v_working_days     int := 26;
  v_present_days     int := 0;
  v_halfday_days     int := 0;
  v_month_start      date;
  v_month_end        date;
  v_ot_hours         numeric := 0;
  v_ot_pay           numeric := 0;
  v_commissions      numeric := 0;
  v_advances         numeric := 0;
  v_absences         int := 0;
  v_absence_ded      numeric := 0;
  v_halfday_ded      numeric := 0;
  v_estimated_net    numeric := 0;
BEGIN
  IF auth.uid() IS NULL THEN
    RAISE EXCEPTION 'Unauthorized';
  END IF;

  SELECT role INTO v_caller_role FROM public.users WHERE id = auth.uid();

  -- Technician can only request their own pending salary
  IF v_caller_role = 'technician' THEN
    v_target_id := auth.uid();
  ELSE
    v_target_id := COALESCE(p_user_id, auth.uid());
  END IF;

  v_month_start := date_trunc('month', now() AT TIME ZONE 'Asia/Kolkata')::date;
  v_month_end   := (date_trunc('month', now() AT TIME ZONE 'Asia/Kolkata') + interval '1 month - 1 day')::date;

  SELECT * INTO v_rates FROM public.staff_rates WHERE user_id = v_target_id;
  v_base_monthly := COALESCE(v_rates.monthly_salary, 0);

  -- Count approved attendance for current month
  SELECT
    COALESCE(COUNT(*) FILTER (WHERE status = 'Present'), 0),
    COALESCE(COUNT(*) FILTER (WHERE status = 'Halfday'), 0),
    COALESCE(SUM(ot_hours), 0)
  INTO v_present_days, v_halfday_days, v_ot_hours
  FROM public.attendance
  WHERE user_id = v_target_id
    AND date >= v_month_start AND date <= v_month_end;

  v_ot_pay := round(v_ot_hours * COALESCE(v_rates.ot_rate_per_hour, 0), 2);

  -- Sum commissions earned on jobs where customer completion ID has been verified
  SELECT COALESCE(SUM(amount), 0)
  INTO v_commissions
  FROM public.staff_incentives
  WHERE user_id = v_target_id
    AND accrued_at >= (v_month_start::text || 'T00:00:00+05:30')::timestamptz
    AND accrued_at <= (v_month_end::text || 'T23:59:59+05:30')::timestamptz;

  -- Advances taken
  SELECT COALESCE(SUM(amount), 0)
  INTO v_advances
  FROM public.payments
  WHERE user_id = v_target_id
    AND type = 'advance_salary'
    AND created_at >= (v_month_start::text || 'T00:00:00+05:30')::timestamptz
    AND created_at <= (v_month_end::text || 'T23:59:59+05:30')::timestamptz;

  v_halfday_ded := round(v_halfday_days * COALESCE(v_rates.halfday_deduction, (v_base_monthly / 60)), 2);

  -- Combined pending estimate
  v_estimated_net := GREATEST(0, round(
    v_base_monthly + v_ot_pay + v_commissions - v_halfday_ded - v_advances, 2
  ));

  RETURN jsonb_build_object(
    'user_id', v_target_id,
    'month', to_char(v_month_start, 'YYYY-MM'),
    'estimated_net_salary', v_estimated_net,
    'present_days', v_present_days,
    'halfday_days', v_halfday_days,
    'overtime_hours', v_ot_hours,
    'advance_taken', v_advances
  );
END;
$$;

REVOKE ALL ON FUNCTION public.get_technician_pending_salary(uuid) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.get_technician_pending_salary(uuid) TO authenticated;

NOTIFY pgrst, 'reload schema';

-- ROLLBACK:
-- Re-run section 8 from 20261101010000_service_job_management_spec_fixes.sql
