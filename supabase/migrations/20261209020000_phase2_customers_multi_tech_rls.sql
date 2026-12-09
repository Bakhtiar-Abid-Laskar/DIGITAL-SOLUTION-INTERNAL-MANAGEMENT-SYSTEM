-- ============================================================================
-- Migration: 20261209020000_phase2_customers_multi_tech_rls.sql
-- Phase 2: Allow primary and co-assigned technicians to read linked customer
--          records ONLY for jobs assigned to them, and prevent technicians from
--          enumerating all customers via customer search RPCs.
--
-- Rollback notes:
--   - Restore customers_technician_assigned_select from 20260820200000_customers_module.sql
--   - Restore search_customers from 20260820200000_customers_module.sql
--   - Restore search_customers_v2 & count_customers_v2 from 20260905151500_fix_search_customers_v2.sql
-- ============================================================================

-- 1. Update customers SELECT RLS policy for technicians to support multi-technician assignments
DROP POLICY IF EXISTS "customers_technician_assigned_select" ON public.customers;
CREATE POLICY "customers_technician_assigned_select"
  ON public.customers FOR SELECT TO authenticated
  USING (
    (SELECT public.is_technician())
    AND EXISTS (
      SELECT 1
      FROM public.jobs j
      WHERE j.customer_id = customers.id
        AND public.is_technician_assigned_to_job(j.id, (SELECT auth.uid()))
    )
  );

-- 2. Restrict SECURITY DEFINER customer directory search RPCs to Admin & Receptionist only
CREATE OR REPLACE FUNCTION public.search_customers(
  p_query TEXT DEFAULT '',
  p_limit INT DEFAULT 10
)
RETURNS TABLE (
  id UUID,
  name TEXT,
  phone TEXT,
  email TEXT,
  gstin TEXT,
  address TEXT,
  total_jobs BIGINT,
  total_sales BIGINT,
  created_at TIMESTAMPTZ,
  updated_at TIMESTAMPTZ
)
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public, pg_temp
AS $$
DECLARE
  v_clean TEXT := regexp_replace(coalesce(p_query, ''), '\D', '', 'g');
  v_q TEXT := trim(coalesce(p_query, ''));
BEGIN
  IF current_setting('role', true) <> 'service_role'
     AND (auth.uid() IS NULL OR NOT (public.is_admin() OR public.is_receptionist())) THEN
    RAISE EXCEPTION 'FORBIDDEN: Only admins and receptionists can search customers.'
      USING ERRCODE = '42501';
  END IF;

  RETURN QUERY
  SELECT
    c.id,
    c.name,
    c.phone,
    c.email,
    c.gstin,
    c.address,
    COALESCE(j_cnt.cnt, 0)::BIGINT AS total_jobs,
    COALESCE(s_cnt.cnt, 0)::BIGINT AS total_sales,
    c.created_at,
    c.updated_at
  FROM public.customers c
  LEFT JOIN (
    SELECT customer_id, count(*)::BIGINT AS cnt
    FROM public.jobs
    WHERE customer_id IS NOT NULL
    GROUP BY customer_id
  ) j_cnt ON j_cnt.customer_id = c.id
  LEFT JOIN (
    SELECT customer_id, count(*)::BIGINT AS cnt
    FROM public.sales
    WHERE customer_id IS NOT NULL
    GROUP BY customer_id
  ) s_cnt ON s_cnt.customer_id = c.id
  WHERE
    v_q = ''
    OR c.name ILIKE ('%' || v_q || '%')
    OR (length(v_clean) >= 3 AND c.phone_clean LIKE ('%' || v_clean || '%'))
    OR (c.email ILIKE ('%' || v_q || '%'))
    OR (c.gstin ILIKE ('%' || v_q || '%'))
    OR (c.address ILIKE ('%' || v_q || '%'))
  ORDER BY
    CASE
      WHEN c.name ILIKE (v_q || '%') THEN 1
      WHEN length(v_clean) >= 3 AND c.phone_clean LIKE (v_clean || '%') THEN 2
      WHEN c.name ILIKE ('%' || v_q || '%') THEN 3
      ELSE 4
    END,
    c.updated_at DESC
  LIMIT p_limit;
END;
$$;

CREATE OR REPLACE FUNCTION public.search_customers_v2(
  p_query TEXT DEFAULT '',
  p_limit INT DEFAULT 10,
  p_offset INT DEFAULT 0
)
RETURNS TABLE (
  id UUID,
  name TEXT,
  phone TEXT,
  email TEXT,
  gstin TEXT,
  address TEXT,
  total_jobs BIGINT,
  total_sales BIGINT,
  created_at TIMESTAMPTZ,
  updated_at TIMESTAMPTZ
)
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public, pg_temp
AS $$
DECLARE
  v_raw TEXT := trim(coalesce(p_query, ''));
  v_clean TEXT := regexp_replace(v_raw, '\D', '', 'g');
  v_clean_no_zero TEXT := regexp_replace(v_clean, '^0+', '');
  v_q TEXT := v_raw;
BEGIN
  IF current_setting('role', true) <> 'service_role'
     AND (auth.uid() IS NULL OR NOT (public.is_admin() OR public.is_receptionist())) THEN
    RAISE EXCEPTION 'FORBIDDEN: Only admins and receptionists can search customers.'
      USING ERRCODE = '42501';
  END IF;

  RETURN QUERY
  SELECT
    c.id,
    c.name,
    c.phone,
    c.email,
    c.gstin,
    c.address,
    COALESCE(j_cnt.cnt, 0)::BIGINT AS total_jobs,
    COALESCE(s_cnt.cnt, 0)::BIGINT AS total_sales,
    c.created_at,
    c.updated_at
  FROM public.customers c
  LEFT JOIN (
    SELECT customer_id, count(public.jobs.id) AS cnt FROM public.jobs GROUP BY customer_id
  ) j_cnt ON j_cnt.customer_id = c.id
  LEFT JOIN (
    SELECT customer_id, count(public.invoices.id) AS cnt FROM public.invoices GROUP BY customer_id
  ) s_cnt ON s_cnt.customer_id = c.id
  WHERE v_q = ''
     OR (
       c.name ILIKE ('%' || v_q || '%')
       OR (v_clean <> '' AND (
            regexp_replace(coalesce(c.phone, ''), '\D', '', 'g') LIKE ('%' || v_clean || '%')
            OR (v_clean_no_zero <> '' AND regexp_replace(coalesce(c.phone, ''), '\D', '', 'g') LIKE ('%' || v_clean_no_zero || '%'))
            OR c.phone ILIKE ('%' || v_q || '%')
       ))
       OR c.email ILIKE ('%' || v_q || '%')
       OR c.gstin ILIKE ('%' || v_q || '%')
       OR c.address ILIKE ('%' || v_q || '%')
     )
  ORDER BY c.created_at DESC
  LIMIT p_limit
  OFFSET p_offset;
END;
$$;

CREATE OR REPLACE FUNCTION public.count_customers_v2(
  p_query TEXT DEFAULT ''
)
RETURNS BIGINT
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public, pg_temp
AS $$
DECLARE
  v_raw TEXT := trim(coalesce(p_query, ''));
  v_clean TEXT := regexp_replace(v_raw, '\D', '', 'g');
  v_clean_no_zero TEXT := regexp_replace(v_clean, '^0+', '');
  v_q TEXT := v_raw;
  v_count BIGINT;
BEGIN
  IF current_setting('role', true) <> 'service_role'
     AND (auth.uid() IS NULL OR NOT (public.is_admin() OR public.is_receptionist())) THEN
    RAISE EXCEPTION 'FORBIDDEN: Only admins and receptionists can count customers.'
      USING ERRCODE = '42501';
  END IF;

  SELECT count(*)
  INTO v_count
  FROM public.customers c
  WHERE v_q = ''
     OR (
       c.name ILIKE ('%' || v_q || '%')
       OR (v_clean <> '' AND (
            regexp_replace(coalesce(c.phone, ''), '\D', '', 'g') LIKE ('%' || v_clean || '%')
            OR (v_clean_no_zero <> '' AND regexp_replace(coalesce(c.phone, ''), '\D', '', 'g') LIKE ('%' || v_clean_no_zero || '%'))
            OR c.phone ILIKE ('%' || v_q || '%')
       ))
       OR c.email ILIKE ('%' || v_q || '%')
       OR c.gstin ILIKE ('%' || v_q || '%')
       OR c.address ILIKE ('%' || v_q || '%')
     );
  RETURN v_count;
END;
$$;

REVOKE EXECUTE ON FUNCTION public.search_customers(TEXT, INT) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.search_customers(TEXT, INT) TO authenticated;

REVOKE EXECUTE ON FUNCTION public.search_customers_v2(TEXT, INT, INT) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.search_customers_v2(TEXT, INT, INT) TO authenticated;

REVOKE EXECUTE ON FUNCTION public.count_customers_v2(TEXT) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.count_customers_v2(TEXT) TO authenticated;

NOTIFY pgrst, 'reload schema';
