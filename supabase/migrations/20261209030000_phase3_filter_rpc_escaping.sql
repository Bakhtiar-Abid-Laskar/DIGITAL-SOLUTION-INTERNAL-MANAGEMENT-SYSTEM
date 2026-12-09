-- ============================================================================
-- Migration: 20261209030000_phase3_filter_rpc_escaping.sql
-- Phase 3: Escape SQL LIKE wildcards (\, %, _) in customer, pending invoice,
--          and purchase history search RPCs so literal %, _, and \ queries
--          cannot bypass filters or match unintended records.
--
-- Rollback notes:
--   - Restore search_customers, search_customers_v2, count_customers_v2 from 20261209020000_phase2_customers_multi_tech_rls.sql
--   - Restore get_pending_invoices from 20260906165500_performance_phase2_pending_invoices_rpc.sql
--   - Restore get_purchase_history from 20261202060000_inventory_sync_single_source_of_truth.sql
-- ============================================================================

CREATE OR REPLACE FUNCTION public.escape_like_pattern(p_input TEXT)
RETURNS TEXT
LANGUAGE sql
IMMUTABLE
SET search_path = public, pg_temp
AS $$
  SELECT replace(replace(replace(coalesce(p_input, ''), '\', '\\'), '%', '\%'), '_', '\_');
$$;

-- 1. search_customers with escaped ILIKE + role check preserved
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
  v_raw TEXT := trim(coalesce(p_query, ''));
  v_esc TEXT := public.escape_like_pattern(v_raw);
  v_clean TEXT := regexp_replace(v_raw, '\D', '', 'g');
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
    v_raw = ''
    OR c.name ILIKE ('%' || v_esc || '%') ESCAPE '\'
    OR (length(v_clean) >= 3 AND c.phone_clean LIKE ('%' || v_clean || '%'))
    OR c.email ILIKE ('%' || v_esc || '%') ESCAPE '\'
    OR c.gstin ILIKE ('%' || v_esc || '%') ESCAPE '\'
    OR c.address ILIKE ('%' || v_esc || '%') ESCAPE '\'
  ORDER BY
    CASE
      WHEN c.name ILIKE (v_esc || '%') ESCAPE '\' THEN 1
      WHEN length(v_clean) >= 3 AND c.phone_clean LIKE (v_clean || '%') THEN 2
      WHEN c.name ILIKE ('%' || v_esc || '%') ESCAPE '\' THEN 3
      ELSE 4
    END,
    c.updated_at DESC
  LIMIT p_limit;
END;
$$;

-- 2. search_customers_v2 with escaped ILIKE + role check preserved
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
  v_esc TEXT := public.escape_like_pattern(v_raw);
  v_clean TEXT := regexp_replace(v_raw, '\D', '', 'g');
  v_clean_no_zero TEXT := regexp_replace(v_clean, '^0+', '');
  v_clean_no_cc TEXT := CASE WHEN v_clean LIKE '91%' AND length(v_clean) >= 6 THEN substring(v_clean FROM 3) ELSE '' END;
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
  WHERE v_raw = ''
     OR (
       c.name ILIKE ('%' || v_esc || '%') ESCAPE '\'
       OR (v_clean <> '' AND (
            regexp_replace(coalesce(c.phone, ''), '\D', '', 'g') LIKE ('%' || v_clean || '%')
            OR (v_clean_no_zero <> '' AND regexp_replace(coalesce(c.phone, ''), '\D', '', 'g') LIKE ('%' || v_clean_no_zero || '%'))
            OR (v_clean_no_cc <> '' AND regexp_replace(coalesce(c.phone, ''), '\D', '', 'g') LIKE ('%' || v_clean_no_cc || '%'))
            OR c.phone ILIKE ('%' || v_esc || '%') ESCAPE '\'
       ))
       OR c.email ILIKE ('%' || v_esc || '%') ESCAPE '\'
       OR c.gstin ILIKE ('%' || v_esc || '%') ESCAPE '\'
       OR c.address ILIKE ('%' || v_esc || '%') ESCAPE '\'
     )
  ORDER BY c.created_at DESC
  LIMIT p_limit
  OFFSET p_offset;
END;
$$;

-- 3. count_customers_v2 with escaped ILIKE + role check preserved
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
  v_esc TEXT := public.escape_like_pattern(v_raw);
  v_clean TEXT := regexp_replace(v_raw, '\D', '', 'g');
  v_clean_no_zero TEXT := regexp_replace(v_clean, '^0+', '');
  v_clean_no_cc TEXT := CASE WHEN v_clean LIKE '91%' AND length(v_clean) >= 6 THEN substring(v_clean FROM 3) ELSE '' END;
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
  WHERE v_raw = ''
     OR (
       c.name ILIKE ('%' || v_esc || '%') ESCAPE '\'
       OR (v_clean <> '' AND (
            regexp_replace(coalesce(c.phone, ''), '\D', '', 'g') LIKE ('%' || v_clean || '%')
            OR (v_clean_no_zero <> '' AND regexp_replace(coalesce(c.phone, ''), '\D', '', 'g') LIKE ('%' || v_clean_no_zero || '%'))
            OR (v_clean_no_cc <> '' AND regexp_replace(coalesce(c.phone, ''), '\D', '', 'g') LIKE ('%' || v_clean_no_cc || '%'))
            OR c.phone ILIKE ('%' || v_esc || '%') ESCAPE '\'
       ))
       OR c.email ILIKE ('%' || v_esc || '%') ESCAPE '\'
       OR c.gstin ILIKE ('%' || v_esc || '%') ESCAPE '\'
       OR c.address ILIKE ('%' || v_esc || '%') ESCAPE '\'
     );
  RETURN v_count;
END;
$$;

-- 4. get_pending_invoices with escaped ILIKE + role guard
CREATE OR REPLACE FUNCTION public.get_pending_invoices(
  p_search TEXT DEFAULT '',
  p_limit INT DEFAULT NULL,
  p_offset INT DEFAULT 0
)
RETURNS TABLE (
  id UUID,
  invoice_code TEXT,
  customer_id UUID,
  customer_name TEXT,
  customer_contact TEXT,
  status TEXT,
  grand_total NUMERIC,
  amount_paid NUMERIC,
  balance NUMERIC,
  created_at TIMESTAMPTZ,
  paid_at TIMESTAMPTZ,
  job_id UUID,
  job_code TEXT,
  job_customer_name TEXT,
  job_customer_contact TEXT
)
LANGUAGE plpgsql
STABLE
SECURITY DEFINER
SET search_path = public, pg_temp
AS $$
DECLARE
  v_q TEXT := trim(coalesce(p_search, ''));
  v_esc TEXT := public.escape_like_pattern(v_q);
  v_clean TEXT := regexp_replace(v_q, '\D', '', 'g');
  v_clean_no_cc TEXT := CASE WHEN v_clean LIKE '91%' AND length(v_clean) >= 6 THEN substring(v_clean FROM 3) ELSE '' END;
BEGIN
  IF current_setting('role', true) <> 'service_role'
     AND (auth.uid() IS NULL OR NOT (public.is_admin() OR public.is_receptionist())) THEN
    RAISE EXCEPTION 'FORBIDDEN: Only admins and receptionists can view pending invoices.'
      USING ERRCODE = '42501';
  END IF;

  RETURN QUERY
  SELECT
    i.id,
    i.invoice_code,
    i.customer_id,
    i.customer_name,
    i.customer_contact,
    i.status,
    i.grand_total,
    i.amount_paid,
    (i.grand_total - i.amount_paid) AS balance,
    i.created_at,
    i.paid_at,
    i.job_id,
    j.job_code,
    j.customer_name AS job_customer_name,
    j.customer_contact AS job_customer_contact
  FROM public.invoices i
  LEFT JOIN public.jobs j ON j.id = i.job_id
  WHERE i.grand_total > 0
    AND lower(coalesce(i.status, '')) NOT IN ('cancelled', 'amended')
    AND (i.grand_total - i.amount_paid) > 0
    AND (
      v_q = ''
      OR i.invoice_code ILIKE ('%' || v_esc || '%') ESCAPE '\'
      OR i.customer_name ILIKE ('%' || v_esc || '%') ESCAPE '\'
      OR (
        v_clean <> ''
        AND (
          regexp_replace(coalesce(i.customer_contact, ''), '\D', '', 'g') LIKE ('%' || v_clean || '%')
          OR (v_clean_no_cc <> '' AND regexp_replace(coalesce(i.customer_contact, ''), '\D', '', 'g') LIKE ('%' || v_clean_no_cc || '%'))
        )
      )
      OR (j.job_code IS NOT NULL AND j.job_code ILIKE ('%' || v_esc || '%') ESCAPE '\')
      OR (j.customer_name IS NOT NULL AND j.customer_name ILIKE ('%' || v_esc || '%') ESCAPE '\')
    )
  ORDER BY (i.grand_total - i.amount_paid) DESC, i.created_at DESC
  LIMIT p_limit
  OFFSET p_offset;
END;
$$;

REVOKE EXECUTE ON FUNCTION public.get_pending_invoices(TEXT, INT, INT) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.get_pending_invoices(TEXT, INT, INT) TO authenticated;

-- 5. get_purchase_history with escaped ILIKE + role check preserved
CREATE OR REPLACE FUNCTION public.get_purchase_history(
  p_supplier_id UUID DEFAULT NULL,
  p_product_id  UUID DEFAULT NULL,
  p_start_date  DATE DEFAULT NULL,
  p_end_date    DATE DEFAULT NULL,
  p_search      TEXT DEFAULT NULL,
  p_limit       INT DEFAULT 20,
  p_offset      INT DEFAULT 0
)
RETURNS TABLE (
  purchase_id             UUID,
  purchase_code           TEXT,
  purchase_date           DATE,
  supplier_invoice_number TEXT,
  invoice_image_url       TEXT,
  quantity                NUMERIC,
  purchase_rate           NUMERIC,
  selling_rate            NUMERIC,
  subtotal                NUMERIC,
  tax_amount              NUMERIC,
  total_amount            NUMERIC,
  notes                   TEXT,
  created_at              TIMESTAMPTZ,
  supplier_id             UUID,
  supplier_name           TEXT,
  supplier_phone          TEXT,
  supplier_gstin          TEXT,
  supplier_address        TEXT,
  product_id              UUID,
  product_name            TEXT,
  product_sku             TEXT,
  product_unit            TEXT,
  logged_by_id            UUID,
  logged_by_name          TEXT
)
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public, extensions, pg_temp
AS $$
DECLARE
  v_search TEXT := trim(coalesce(p_search, ''));
  v_esc    TEXT := public.escape_like_pattern(v_search);
BEGIN
  IF auth.uid() IS NULL AND current_setting('role', true) <> 'service_role' THEN
    RAISE EXCEPTION 'UNAUTHORIZED: Authentication required.';
  END IF;

  IF auth.uid() IS NOT NULL AND NOT (public.is_admin() OR public.is_receptionist()) THEN
    RAISE EXCEPTION 'UNAUTHORIZED: Only administrators and receptionists can view purchase history.';
  END IF;

  RETURN QUERY
    SELECT
      pu.id AS purchase_id,
      pu.purchase_code,
      pu.purchase_date,
      pu.supplier_invoice_number,
      pu.invoice_image_url,
      coalesce(pu.quantity, pi_agg.total_qty, 0) AS quantity,
      CASE
        WHEN coalesce(pi_agg.line_count, 0) > 0
          THEN coalesce(nullif(pu.purchase_rate, 0), pi_agg.weighted_purchase_rate, 0)
        ELSE coalesce(pu.purchase_rate, 0)
      END AS purchase_rate,
      CASE
        WHEN coalesce(pi_agg.line_count, 0) > 0
          THEN coalesce(nullif(pu.selling_rate, 0), pi_agg.weighted_selling_rate, 0)
        ELSE coalesce(pu.selling_rate, 0)
      END AS selling_rate,
      pu.subtotal,
      pu.tax_amount,
      pu.total_amount,
      pu.notes,
      pu.created_at,
      s.id AS supplier_id,
      coalesce(s.name, 'Unknown Supplier') AS supplier_name,
      s.phone AS supplier_phone,
      s.gstin AS supplier_gstin,
      s.address AS supplier_address,
      coalesce(pu.product_id, pi_agg.single_product_id) AS product_id,
      coalesce(pr.name, pi_agg.product_names, 'Multi-Item Order') AS product_name,
      coalesce(pr.sku, pi_agg.single_sku) AS product_sku,
      coalesce(nullif(trim(pr.unit), ''), nullif(trim(pi_agg.single_unit), ''), 'Pcs') AS product_unit,
      u.id AS logged_by_id,
      coalesce(u.name, 'Staff') AS logged_by_name
    FROM public.purchases pu
    LEFT JOIN public.suppliers s ON s.id = pu.supplier_id
    LEFT JOIN public.products pr ON pr.id = pu.product_id
    LEFT JOIN public.users u ON u.id = pu.logged_by
    LEFT JOIN LATERAL (
      SELECT
        count(*) AS line_count,
        sum(pi.quantity) AS total_qty,
        round(sum(pi.quantity * pi.purchase_rate) / nullif(sum(pi.quantity), 0), 2) AS weighted_purchase_rate,
        round(sum(pi.quantity * coalesce(pi.selling_rate, 0)) / nullif(sum(pi.quantity), 0), 2) AS weighted_selling_rate,
        CASE WHEN count(*) = 1 THEN (array_agg(pi.product_id))[1] ELSE NULL END AS single_product_id,
        CASE WHEN count(*) = 1 THEN (array_agg(p2.sku))[1] ELSE NULL END AS single_sku,
        CASE WHEN count(*) = 1 THEN (array_agg(p2.unit))[1] ELSE NULL END AS single_unit,
        (
          SELECT string_agg(sub_p.name, ', ')
          FROM (
            SELECT p3.name
            FROM public.purchase_items pi_n
            JOIN public.products p3 ON p3.id = pi_n.product_id
            WHERE pi_n.purchase_id = pu.id
            ORDER BY pi_n.created_at ASC
            LIMIT 3
          ) sub_p
        ) AS product_names
      FROM public.purchase_items pi
      JOIN public.products p2 ON p2.id = pi.product_id
      WHERE pi.purchase_id = pu.id
    ) pi_agg ON true
    WHERE (p_supplier_id IS NULL OR pu.supplier_id = p_supplier_id)
      AND (
        p_product_id IS NULL
        OR pu.product_id = p_product_id
        OR EXISTS (
          SELECT 1 FROM public.purchase_items pi3
          WHERE pi3.purchase_id = pu.id AND pi3.product_id = p_product_id
        )
      )
      AND (p_start_date IS NULL OR pu.purchase_date >= p_start_date)
      AND (p_end_date IS NULL OR pu.purchase_date <= p_end_date)
      AND (
        v_search = ''
        OR pu.purchase_code ILIKE ('%' || v_esc || '%') ESCAPE '\'
        OR pu.supplier_invoice_number ILIKE ('%' || v_esc || '%') ESCAPE '\'
        OR s.name ILIKE ('%' || v_esc || '%') ESCAPE '\'
        OR pr.name ILIKE ('%' || v_esc || '%') ESCAPE '\'
        OR pr.sku ILIKE ('%' || v_esc || '%') ESCAPE '\'
        OR EXISTS (
          SELECT 1 FROM public.purchase_items pi4
          JOIN public.products p4 ON p4.id = pi4.product_id
          WHERE pi4.purchase_id = pu.id
            AND (
              p4.name ILIKE ('%' || v_esc || '%') ESCAPE '\'
              OR coalesce(p4.sku, '') ILIKE ('%' || v_esc || '%') ESCAPE '\'
            )
        )
      )
    ORDER BY pu.purchase_date DESC, pu.created_at DESC
    LIMIT p_limit
    OFFSET p_offset;
END;
$$;

REVOKE EXECUTE ON FUNCTION public.get_purchase_history(UUID, UUID, DATE, DATE, TEXT, INT, INT) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.get_purchase_history(UUID, UUID, DATE, DATE, TEXT, INT, INT) TO authenticated;

NOTIFY pgrst, 'reload schema';
