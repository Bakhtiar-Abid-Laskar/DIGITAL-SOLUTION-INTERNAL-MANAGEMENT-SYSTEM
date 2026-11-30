-- ============================================================================
-- Migration: 20261130100400_lock_down_security_definer_rpcs.sql
-- Finding ID: B1 (AUD-SEC-001, AUD-SEC-002, AUD-SEC-003)
-- What:
--   1. Revoke EXECUTE from PUBLIC and anon, and enforce auth.uid() + active
--      role checks inside:
--      - public.get_pending_invoices(text, int, int)       [admin, receptionist]
--      - public.log_inventory_purchase(...) (24-arg)       [admin, receptionist]
--      - public.search_customers_v2(text, int, int)        [admin, receptionist]
--      - public.count_customers_v2(text)                   [admin, receptionist]
--      - public.create_invoice_v2(...)                     [admin, receptionist]
--      - public.find_or_create_device_type(text)           [admin, receptionist]
--      - public.get_unique_device_types()                  [is_staff]
--      - public.get_job_status_counts(uuid)                [is_staff; tech scoped to self]
--   2. Drop the superseded 26-arg overload of log_inventory_purchase from
--      20260821300000 which still accepted spoofable p_user_id and anon EXECUTE.
--   (Note: public.find_or_create_supplier was already locked down in
--    20261026050000_full_audit_remediation.sql and is left unchanged.)
-- ============================================================================

-- 1. Drop superseded 26-arg overload of log_inventory_purchase
DROP FUNCTION IF EXISTS public.log_inventory_purchase(
  uuid, text, text, text, text, text, date, text, text,
  uuid, text, text, text, text, numeric, numeric, numeric, text,
  numeric, numeric, numeric, numeric, numeric, text, text, uuid
);

-- 2. get_pending_invoices (admin, receptionist)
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
SET search_path = public
AS $$
DECLARE
  v_q TEXT := trim(coalesce(p_search, ''));
  v_clean TEXT := regexp_replace(v_q, '\D', '', 'g');
BEGIN
  IF auth.uid() IS NULL AND current_setting('role', true) <> 'service_role' THEN
    RAISE EXCEPTION 'UNAUTHORIZED: Authentication required.';
  END IF;

  IF auth.uid() IS NOT NULL AND NOT (public.is_admin() OR public.is_receptionist()) THEN
    RAISE EXCEPTION 'FORBIDDEN: Only administrators and receptionists can view pending invoices.';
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
    AND i.status != 'cancelled'
    AND (i.grand_total - i.amount_paid) > 0
    AND (
      v_q = ''
      OR i.invoice_code ILIKE ('%' || v_q || '%')
      OR i.customer_name ILIKE ('%' || v_q || '%')
      OR (v_clean <> '' AND regexp_replace(coalesce(i.customer_contact, ''), '\D', '', 'g') LIKE ('%' || v_clean || '%'))
      OR (j.job_code IS NOT NULL AND j.job_code ILIKE ('%' || v_q || '%'))
      OR (j.customer_name IS NOT NULL AND j.customer_name ILIKE ('%' || v_q || '%'))
    )
  ORDER BY (i.grand_total - i.amount_paid) DESC, i.created_at DESC
  LIMIT p_limit
  OFFSET p_offset;
END;
$$;

REVOKE ALL ON FUNCTION public.get_pending_invoices(TEXT, INT, INT) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.get_pending_invoices(TEXT, INT, INT) TO authenticated, service_role;

-- 3. log_inventory_purchase (24-arg, admin, receptionist)
CREATE OR REPLACE FUNCTION public.log_inventory_purchase(
  p_supplier_id uuid,
  p_product_id uuid,
  p_inventory_id uuid,
  p_product_name text,
  p_supplier_name text,
  p_supplier_phone text,
  p_purchase_date date,
  p_quantity numeric,
  p_purchase_rate numeric,
  p_selling_rate numeric,
  p_tax_amount numeric,
  p_supplier_invoice_id text,
  p_invoice_image_url text,
  p_notes text,
  p_sku text,
  p_unit text,
  p_hsn_sac text,
  p_cgst_rate numeric,
  p_sgst_rate numeric,
  p_igst_rate numeric,
  p_tax_mode text,
  p_low_stock_threshold integer,
  p_minimum_stock_level integer,
  p_location text
)
RETURNS jsonb
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public, pg_temp
AS $$
DECLARE
  v_caller_id uuid;
  v_supplier record;
  v_product_id uuid := p_product_id;
  v_inventory_id uuid := p_inventory_id;
  v_purchase_id uuid;
  v_purchase_code text;
  v_qty numeric := coalesce(p_quantity, 0);
  v_pur_rate numeric := coalesce(p_purchase_rate, 0);
  v_sel_rate numeric := coalesce(p_selling_rate, 0);
  v_subtotal numeric;
  v_tax_amount numeric := coalesce(p_tax_amount, 0);
  v_total_amount numeric;
  v_trimmed_prod_name text;
  v_old_inv_qty numeric;
  v_new_inv_qty numeric;
BEGIN
  IF auth.uid() IS NULL AND current_setting('role', true) <> 'service_role' THEN
    RAISE EXCEPTION 'UNAUTHORIZED: User must be logged in to log a purchase.';
  END IF;

  IF auth.uid() IS NOT NULL AND NOT (public.is_admin() OR public.is_receptionist()) THEN
    RAISE EXCEPTION 'FORBIDDEN: Only administrators and receptionists can log purchases.';
  END IF;

  v_caller_id := auth.uid();

  IF v_qty <= 0 THEN
    RAISE EXCEPTION 'INVALID_QUANTITY: Purchase quantity must be greater than zero.';
  END IF;

  v_subtotal := v_qty * v_pur_rate;
  v_total_amount := v_subtotal + v_tax_amount;

  -- 1. Handle Supplier
  IF p_supplier_id IS NOT NULL THEN
    SELECT id, name INTO v_supplier FROM public.suppliers WHERE id = p_supplier_id;
    IF NOT FOUND THEN
      RAISE EXCEPTION 'SUPPLIER_NOT_FOUND: Supplier ID does not exist.';
    END IF;
  ELSIF trim(coalesce(p_supplier_name, '')) <> '' THEN
    SELECT id, name INTO v_supplier FROM public.suppliers
    WHERE lower(trim(name)) = lower(trim(p_supplier_name)) LIMIT 1;

    IF NOT FOUND THEN
      INSERT INTO public.suppliers (name, phone, created_by, created_at, updated_at)
      VALUES (trim(p_supplier_name), nullif(trim(p_supplier_phone), ''), v_caller_id, now(), now())
      RETURNING id, name INTO v_supplier;
    END IF;
  ELSE
    RAISE EXCEPTION 'MISSING_SUPPLIER: Either supplier_id or supplier_name is required.';
  END IF;

  -- 2. Handle Product & Inventory Sync
  v_trimmed_prod_name := trim(coalesce(p_product_name, 'Unknown Product'));
  IF v_product_id IS NULL THEN
    INSERT INTO public.products (
      name, sku, unit, hsn_sac, cgst_rate, sgst_rate, igst_rate, tax_mode, is_active, created_by
    ) VALUES (
      v_trimmed_prod_name,
      nullif(trim(p_sku), ''),
      coalesce(nullif(trim(p_unit), ''), 'Pcs'),
      nullif(trim(p_hsn_sac), ''),
      coalesce(p_cgst_rate, 9),
      coalesce(p_sgst_rate, 9),
      coalesce(p_igst_rate, 18),
      coalesce(p_tax_mode, 'exclusive'),
      true,
      v_caller_id
    ) RETURNING id INTO v_product_id;
  ELSE
    UPDATE public.products
    SET
      sku = coalesce(nullif(trim(p_sku), ''), sku),
      unit = coalesce(nullif(trim(p_unit), ''), unit),
      hsn_sac = coalesce(nullif(trim(p_hsn_sac), ''), hsn_sac),
      cgst_rate = coalesce(p_cgst_rate, cgst_rate),
      sgst_rate = coalesce(p_sgst_rate, sgst_rate),
      igst_rate = coalesce(p_igst_rate, igst_rate),
      tax_mode = coalesce(p_tax_mode, tax_mode),
      updated_at = now()
    WHERE id = v_product_id;
  END IF;

  IF v_inventory_id IS NULL THEN
    INSERT INTO public.inventory (
      item_name, quantity, quantity_cached, unit, low_stock_threshold, minimum_stock_level, purchase_rate, selling_rate, location, product_id, last_updated
    ) VALUES (
      v_trimmed_prod_name,
      0,
      0,
      coalesce(nullif(trim(p_unit), ''), 'Pcs'),
      coalesce(p_low_stock_threshold, 5),
      coalesce(p_minimum_stock_level, 0),
      v_pur_rate,
      v_sel_rate,
      nullif(trim(p_location), ''),
      v_product_id,
      now()
    ) RETURNING id INTO v_inventory_id;
  END IF;

  -- 3. Create Purchase Record
  v_purchase_code := public.generate_purchase_code();

  INSERT INTO public.purchases (
    purchase_code, supplier_id, product_id, inventory_id, purchase_date,
    supplier_invoice_number, invoice_image_url, quantity, purchase_rate,
    selling_rate, subtotal, tax_amount, total_amount, notes, logged_by, created_at
  ) VALUES (
    v_purchase_code, v_supplier.id, v_product_id, v_inventory_id,
    coalesce(p_purchase_date, current_date),
    nullif(trim(p_supplier_invoice_id), ''),
    nullif(trim(p_invoice_image_url), ''),
    v_qty, v_pur_rate, v_sel_rate, v_subtotal, v_tax_amount, v_total_amount,
    nullif(trim(p_notes), ''), v_caller_id, now()
  ) RETURNING id INTO v_purchase_id;

  -- 4. Atomically increment inventory stock
  SELECT coalesce(quantity, 0) INTO v_old_inv_qty FROM public.inventory WHERE id = v_inventory_id FOR UPDATE;

  UPDATE public.inventory
  SET
    quantity = coalesce(quantity, 0) + v_qty,
    quantity_cached = coalesce(quantity_cached, 0) + v_qty,
    purchase_rate = v_pur_rate,
    selling_rate = CASE WHEN v_sel_rate > 0 THEN v_sel_rate ELSE selling_rate END,
    location = coalesce(nullif(trim(p_location), ''), location),
    last_updated = now()
  WHERE id = v_inventory_id
  RETURNING quantity INTO v_new_inv_qty;

  -- 5. Record in Inventory Transactions Ledger
  INSERT INTO public.inventory_transactions (
    inventory_id, transaction_type, quantity, reference_note, created_by, created_at
  ) VALUES (
    v_inventory_id, 'IN', v_qty,
    'Purchase Intake (' || v_purchase_code || ') from ' || v_supplier.name,
    v_caller_id, now()
  );

  -- 6. Audit Logging
  INSERT INTO public.inventory_audit_log (
    inventory_id, changed_by, change_type, old_quantity, new_quantity, changed_at
  ) VALUES (
    v_inventory_id, v_caller_id, 'PURCHASE_INTAKE', v_old_inv_qty, v_new_inv_qty, now()
  );

  INSERT INTO public.purchase_audit_log (
    purchase_id, action, changed_by, details, created_at
  ) VALUES (
    v_purchase_id,
    'CREATE_PURCHASE',
    v_caller_id,
    jsonb_build_object(
      'purchase_code', v_purchase_code,
      'supplier_name', v_supplier.name,
      'product_name', v_trimmed_prod_name,
      'quantity', v_qty,
      'purchase_rate', v_pur_rate,
      'total_amount', v_total_amount,
      'old_inventory_qty', v_old_inv_qty,
      'new_inventory_qty', v_new_inv_qty
    ),
    now()
  );

  -- 7. Record Expenditure automatically
  IF v_total_amount > 0 THEN
    INSERT INTO public.payments (
      type, amount, description, created_by, created_at, source_type, source_id
    ) VALUES (
      'materials_purchase',
      v_total_amount,
      'Purchase Intake: ' || v_purchase_code || ' - ' || v_trimmed_prod_name,
      v_caller_id,
      now(),
      'purchase',
      v_purchase_id
    );
  END IF;

  RETURN jsonb_build_object(
    'success', true,
    'purchase_id', v_purchase_id,
    'inventory_id', v_inventory_id,
    'product_id', v_product_id,
    'purchase_code', v_purchase_code,
    'supplier_id', v_supplier.id,
    'supplier_name', v_supplier.name
  );
END;
$$;

REVOKE ALL ON FUNCTION public.log_inventory_purchase(
  uuid, uuid, uuid, text, text, text, date, numeric, numeric, numeric, numeric,
  text, text, text, text, text, text, numeric, numeric, numeric, text, integer, integer, text
) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.log_inventory_purchase(
  uuid, uuid, uuid, text, text, text, date, numeric, numeric, numeric, numeric,
  text, text, text, text, text, text, numeric, numeric, numeric, text, integer, integer, text
) TO authenticated, service_role;

-- 4. search_customers_v2 & count_customers_v2 (admin, receptionist)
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
SET search_path = public
AS $$
DECLARE
  v_raw TEXT := trim(coalesce(p_query, ''));
  v_clean TEXT := regexp_replace(v_raw, '\D', '', 'g');
  v_clean_no_zero TEXT := regexp_replace(v_clean, '^0+', '');
  v_q TEXT := v_raw;
BEGIN
  IF auth.uid() IS NULL AND current_setting('role', true) <> 'service_role' THEN
    RAISE EXCEPTION 'UNAUTHORIZED: Authentication required.';
  END IF;

  IF auth.uid() IS NOT NULL AND NOT (public.is_admin() OR public.is_receptionist()) THEN
    RAISE EXCEPTION 'FORBIDDEN: Only administrators and receptionists can search customers.';
  END IF;

  RETURN QUERY
  SELECT
    c.id, c.name, c.phone, c.email, c.gstin, c.address,
    COALESCE(j_cnt.cnt, 0)::BIGINT AS total_jobs,
    COALESCE(s_cnt.cnt, 0)::BIGINT AS total_sales,
    c.created_at, c.updated_at
  FROM public.customers c
  LEFT JOIN (
    SELECT customer_id, count(public.jobs.id) as cnt FROM public.jobs GROUP BY customer_id
  ) j_cnt ON j_cnt.customer_id = c.id
  LEFT JOIN (
    SELECT customer_id, count(public.invoices.id) as cnt FROM public.invoices GROUP BY customer_id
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

REVOKE ALL ON FUNCTION public.search_customers_v2(TEXT, INT, INT) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.search_customers_v2(TEXT, INT, INT) TO authenticated, service_role;

CREATE OR REPLACE FUNCTION public.count_customers_v2(
  p_query TEXT DEFAULT ''
)
RETURNS BIGINT
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_raw TEXT := trim(coalesce(p_query, ''));
  v_clean TEXT := regexp_replace(v_raw, '\D', '', 'g');
  v_clean_no_zero TEXT := regexp_replace(v_clean, '^0+', '');
  v_q TEXT := v_raw;
  v_count BIGINT;
BEGIN
  IF auth.uid() IS NULL AND current_setting('role', true) <> 'service_role' THEN
    RAISE EXCEPTION 'UNAUTHORIZED: Authentication required.';
  END IF;

  IF auth.uid() IS NOT NULL AND NOT (public.is_admin() OR public.is_receptionist()) THEN
    RAISE EXCEPTION 'FORBIDDEN: Only administrators and receptionists can count customers.';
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

REVOKE ALL ON FUNCTION public.count_customers_v2(TEXT) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.count_customers_v2(TEXT) TO authenticated, service_role;

-- 5. create_invoice_v2 (admin, receptionist)
CREATE OR REPLACE FUNCTION public.create_invoice_v2(
  p_customer_name    text,
  p_customer_contact text,
  p_customer_email   text,
  p_customer_gstin   text,
  p_tax_regime       text,
  p_discount         numeric,
  p_payment_method   text,
  p_status           text,
  p_notes            text,
  p_job_id           uuid,
  p_items            jsonb
)
RETURNS jsonb
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public, extensions, pg_temp
AS $$
DECLARE
  v_invoice_id     uuid;
  v_invoice_code   text;
  v_subtotal       numeric := 0;
  v_total_cgst     numeric := 0;
  v_total_sgst     numeric := 0;
  v_total_igst     numeric := 0;
  v_grand_total    numeric := 0;
  v_round_off      numeric := 0;
  v_raw_total      numeric := 0;
  v_item           jsonb;
  v_product_id     uuid;
  v_item_name      text;
  v_quantity       numeric;
  v_selling_rate   numeric;
  v_selling_amount numeric;
  v_serial_number  text;
  v_hsn_code       text;
  v_tax_percent    numeric;
  v_tax_mode       text;
  v_taxable_amount numeric;
  v_cgst_amount    numeric;
  v_sgst_amount    numeric;
  v_igst_amount    numeric;
  v_purchase_rate  numeric;
  v_norm_status    text;
  v_norm_payment   text;
  v_norm_regime    text;
  v_amount_paid    numeric;
  v_inv_id         uuid;
BEGIN
  IF auth.uid() IS NULL AND current_setting('role', true) <> 'service_role' THEN
    RAISE EXCEPTION 'UNAUTHORIZED: Authentication required.';
  END IF;

  IF auth.uid() IS NOT NULL AND NOT (public.is_admin() OR public.is_receptionist()) THEN
    RAISE EXCEPTION 'FORBIDDEN: Only administrators and receptionists can create invoices.';
  END IF;

  v_norm_status := CASE lower(COALESCE(p_status, 'paid'))
    WHEN 'paid'      THEN 'paid'
    WHEN 'draft'     THEN 'draft'
    WHEN 'partial'   THEN 'partial'
    WHEN 'unpaid'    THEN 'unpaid'
    WHEN 'pending'   THEN 'pending'
    WHEN 'cancelled' THEN 'cancelled'
    ELSE 'paid'
  END;

  v_norm_payment := CASE lower(COALESCE(p_payment_method, 'Cash'))
    WHEN 'cash'          THEN 'Cash'
    WHEN 'card'          THEN 'Card'
    WHEN 'upi'           THEN 'UPI'
    WHEN 'bank transfer' THEN 'Bank Transfer'
    ELSE p_payment_method
  END;

  v_norm_regime := CASE lower(COALESCE(p_tax_regime, 'intra_state'))
    WHEN 'intra_state' THEN 'intra_state'
    WHEN 'inter_state' THEN 'inter_state'
    ELSE 'intra_state'
  END;

  v_invoice_code := public.generate_invoice_code();

  INSERT INTO public.invoices (
    invoice_code, customer_name, customer_contact, customer_email,
    customer_gstin, tax_regime, subtotal, total_cgst, total_sgst, total_igst,
    discount, round_off, grand_total, payment_method, status, notes, job_id,
    created_by, paid_at
  ) VALUES (
    v_invoice_code, p_customer_name, p_customer_contact, p_customer_email,
    p_customer_gstin, v_norm_regime,
    0, 0, 0, 0,
    COALESCE(p_discount, 0), 0, 0,
    v_norm_payment, v_norm_status, p_notes, p_job_id, auth.uid(),
    CASE WHEN v_norm_status = 'paid' THEN now() ELSE NULL END
  )
  RETURNING id INTO v_invoice_id;

  FOR v_item IN SELECT * FROM jsonb_array_elements(p_items) LOOP
    v_product_id     := nullif((v_item->>'product_id'), '')::uuid;
    v_item_name      := COALESCE(v_item->>'item_name', 'Item');
    v_quantity       := COALESCE((v_item->>'quantity')::numeric, 1);
    v_selling_rate   := nullif((v_item->>'selling_rate'), '')::numeric;
    v_selling_amount := nullif((v_item->>'selling_amount'), '')::numeric;
    v_serial_number  := nullif((v_item->>'serial_number'), '');
    v_hsn_code       := nullif((v_item->>'hsn_code'), '');
    v_tax_percent    := COALESCE(nullif((v_item->>'tax_percent'), '')::numeric, 18);
    v_tax_mode       := COALESCE(nullif(v_item->>'tax_mode', ''), 'exclusive');

    IF v_product_id IS NOT NULL THEN
      SELECT i.purchase_rate INTO v_purchase_rate
      FROM public.inventory i WHERE i.product_id = v_product_id LIMIT 1;

      IF v_selling_rate IS NULL AND v_selling_amount IS NOT NULL THEN
        v_selling_rate := v_selling_amount / v_quantity;
      ELSIF v_selling_rate IS NOT NULL AND v_selling_amount IS NULL THEN
        v_selling_amount := v_selling_rate * v_quantity;
      ELSIF v_selling_rate IS NULL AND v_selling_amount IS NULL THEN
        v_selling_rate := COALESCE(v_purchase_rate, 0);
        v_selling_amount := v_selling_rate * v_quantity;
      END IF;
    ELSE
      IF v_selling_rate IS NULL AND v_selling_amount IS NOT NULL THEN
        v_selling_rate := v_selling_amount / v_quantity;
      ELSIF v_selling_rate IS NOT NULL AND v_selling_amount IS NULL THEN
        v_selling_amount := v_selling_rate * v_quantity;
      ELSIF v_selling_rate IS NULL AND v_selling_amount IS NULL THEN
        v_selling_rate := 0;
        v_selling_amount := 0;
      END IF;
    END IF;

    IF v_tax_mode = 'inclusive' THEN
      v_taxable_amount := v_selling_amount / (1 + (v_tax_percent / 100));
      IF v_norm_regime = 'intra_state' THEN
        v_cgst_amount := (v_selling_amount - v_taxable_amount) / 2;
        v_sgst_amount := v_cgst_amount;
        v_igst_amount := 0;
      ELSE
        v_cgst_amount := 0;
        v_sgst_amount := 0;
        v_igst_amount := v_selling_amount - v_taxable_amount;
      END IF;
    ELSE
      v_taxable_amount := v_selling_amount;
      IF v_norm_regime = 'intra_state' THEN
        v_cgst_amount := v_taxable_amount * (v_tax_percent / 200);
        v_sgst_amount := v_cgst_amount;
        v_igst_amount := 0;
      ELSE
        v_cgst_amount := 0;
        v_sgst_amount := 0;
        v_igst_amount := v_taxable_amount * (v_tax_percent / 100);
      END IF;
    END IF;

    v_subtotal   := v_subtotal + v_taxable_amount;
    v_total_cgst := v_total_cgst + v_cgst_amount;
    v_total_sgst := v_total_sgst + v_sgst_amount;
    v_total_igst := v_total_igst + v_igst_amount;

    INSERT INTO public.invoice_items (
      invoice_id, product_id, item_name, quantity, selling_rate,
      serial_number, hsn_code, tax_mode, tax_percent,
      cgst_rate, sgst_rate, igst_rate,
      taxable_amount, cgst_amount, sgst_amount, igst_amount, total_amount
    ) VALUES (
      v_invoice_id, v_product_id, v_item_name, v_quantity, v_selling_rate,
      v_serial_number, v_hsn_code, v_tax_mode, v_tax_percent,
      CASE WHEN v_norm_regime = 'intra_state' THEN v_tax_percent / 2 ELSE 0 END,
      CASE WHEN v_norm_regime = 'intra_state' THEN v_tax_percent / 2 ELSE 0 END,
      CASE WHEN v_norm_regime = 'inter_state' THEN v_tax_percent     ELSE 0 END,
      round(v_taxable_amount, 2),
      round(v_cgst_amount, 2),
      round(v_sgst_amount, 2),
      round(v_igst_amount, 2),
      round(v_taxable_amount + v_cgst_amount + v_sgst_amount + v_igst_amount, 2)
    );

    IF v_product_id IS NOT NULL THEN
      UPDATE public.inventory
      SET quantity        = GREATEST(0, COALESCE(quantity, 0) - v_quantity),
          quantity_cached = GREATEST(0, COALESCE(quantity_cached, 0) - v_quantity),
          stock_quantity  = GREATEST(0, COALESCE(stock_quantity, quantity_cached, quantity, 0) - v_quantity),
          last_updated    = now(),
          updated_at      = now()
      WHERE product_id = v_product_id
      RETURNING id INTO v_inv_id;

      IF v_inv_id IS NOT NULL THEN
        INSERT INTO public.inventory_transactions (
          inventory_id, transaction_type, quantity,
          reference_note, created_by, serial_numbers
        ) VALUES (
          v_inv_id, 'OUT', v_quantity,
          'Sold via invoice ' || v_invoice_code, auth.uid(), v_serial_number
        );
      END IF;
    END IF;
  END LOOP;

  v_raw_total   := v_subtotal + v_total_cgst + v_total_sgst + v_total_igst - COALESCE(p_discount, 0);
  v_grand_total := round(v_raw_total);
  v_round_off   := v_grand_total - v_raw_total;

  v_amount_paid := CASE
    WHEN v_norm_status = 'paid' THEN v_grand_total
    ELSE 0
  END;

  UPDATE public.invoices
  SET subtotal    = round(v_subtotal, 2),
      total_cgst  = round(v_total_cgst, 2),
      total_sgst  = round(v_total_sgst, 2),
      total_igst  = round(v_total_igst, 2),
      grand_total = v_grand_total,
      round_off   = round(v_round_off, 2),
      amount_paid = v_amount_paid
  WHERE id = v_invoice_id;

  RETURN jsonb_build_object(
    'invoice_id',   v_invoice_id,
    'invoice_code', v_invoice_code,
    'grand_total',  v_grand_total,
    'amount_paid',  v_amount_paid,
    'status',       v_norm_status
  );
END;
$$;

REVOKE ALL ON FUNCTION public.create_invoice_v2(text, text, text, text, text, numeric, text, text, text, uuid, jsonb) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.create_invoice_v2(text, text, text, text, text, numeric, text, text, text, uuid, jsonb) TO authenticated, service_role;

-- 6. find_or_create_device_type (admin, receptionist)
CREATE OR REPLACE FUNCTION public.find_or_create_device_type(
  p_name text
)
RETURNS text
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_trimmed text;
  v_matched_id text;
  v_code text;
  v_label text;
BEGIN
  IF auth.uid() IS NULL AND current_setting('role', true) <> 'service_role' THEN
    RAISE EXCEPTION 'UNAUTHORIZED: Authentication required.';
  END IF;

  IF auth.uid() IS NOT NULL AND NOT (public.is_admin() OR public.is_receptionist()) THEN
    RAISE EXCEPTION 'FORBIDDEN: Only administrators and receptionists can create device types.';
  END IF;

  v_trimmed := trim(coalesce(p_name, ''));
  IF v_trimmed = '' THEN
    RETURN 'Other';
  END IF;

  SELECT id INTO v_matched_id
  FROM public.ui_device_types
  WHERE lower(trim(label)) = lower(v_trimmed)
     OR lower(trim(id)) = lower(v_trimmed)
  ORDER BY created_at asc
  LIMIT 1;

  IF v_matched_id IS NOT NULL THEN
    RETURN v_matched_id;
  END IF;

  v_label := initcap(v_trimmed);
  v_code := lower(regexp_replace(v_trimmed, '\s+', '_', 'g'));

  INSERT INTO public.ui_device_types (id, code, label, sort_order, is_active)
  VALUES (v_label, v_code, v_label, 50, true)
  ON CONFLICT (id) DO UPDATE
  SET is_active = true
  RETURNING id INTO v_matched_id;

  RETURN coalesce(v_matched_id, v_label);
END;
$$;

REVOKE ALL ON FUNCTION public.find_or_create_device_type(text) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.find_or_create_device_type(text) TO authenticated, service_role;

-- 7. get_unique_device_types (is_staff: admin, receptionist, technician)
CREATE OR REPLACE FUNCTION public.get_unique_device_types()
RETURNS TABLE (device_type text)
LANGUAGE plpgsql
STABLE
SECURITY DEFINER
SET search_path = public
AS $$
BEGIN
  IF auth.uid() IS NULL AND current_setting('role', true) <> 'service_role' THEN
    RAISE EXCEPTION 'UNAUTHORIZED: Authentication required.';
  END IF;

  IF auth.uid() IS NOT NULL AND NOT public.is_staff() THEN
    RAISE EXCEPTION 'FORBIDDEN: Active staff membership required.';
  END IF;

  RETURN QUERY
  SELECT DISTINCT label AS device_type
  FROM public.ui_device_types
  WHERE is_active = true
  ORDER BY device_type ASC;
END;
$$;

REVOKE ALL ON FUNCTION public.get_unique_device_types() FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.get_unique_device_types() TO authenticated, service_role;

-- 8. get_job_status_counts (is_staff; technicians strictly scoped to own auth.uid())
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
  v_effective_tech_id uuid;
BEGIN
  IF auth.uid() IS NULL AND current_setting('role', true) <> 'service_role' THEN
    RAISE EXCEPTION 'UNAUTHORIZED: Authentication required.';
  END IF;

  IF auth.uid() IS NOT NULL AND NOT public.is_staff() THEN
    RAISE EXCEPTION 'FORBIDDEN: Active staff membership required.';
  END IF;

  IF auth.uid() IS NOT NULL AND NOT (public.is_admin() OR public.is_receptionist()) THEN
    -- Technicians may only query their own assigned job counts
    IF p_technician_id IS NOT NULL AND p_technician_id <> auth.uid() THEN
      RAISE EXCEPTION 'FORBIDDEN: Technicians can only view their own job counts.';
    END IF;
    v_effective_tech_id := auth.uid();
  ELSE
    v_effective_tech_id := p_technician_id;
  END IF;

  IF v_effective_tech_id IS NOT NULL THEN
    SELECT count(*)
    INTO v_total
    FROM public.jobs j
    JOIN public.job_technicians jt ON jt.job_id = j.id
    WHERE jt.technician_id = v_effective_tech_id AND jt.removed_at IS NULL;

    SELECT count(*)
    INTO v_urgent
    FROM public.jobs j
    JOIN public.job_technicians jt ON jt.job_id = j.id
    WHERE jt.technician_id = v_effective_tech_id
      AND jt.removed_at IS NULL
      AND j.priority = 'Urgent'
      AND j.status != 'Completed';

    SELECT coalesce(jsonb_object_agg(s.status, s.count), '{}'::jsonb)
    INTO v_counts
    FROM (
      SELECT j.status, count(*) AS count
      FROM public.jobs j
      JOIN public.job_technicians jt ON jt.job_id = j.id
      WHERE jt.technician_id = v_effective_tech_id AND jt.removed_at IS NULL
      GROUP BY j.status
    ) s;
  ELSE
    SELECT count(*)
    INTO v_total
    FROM public.jobs;

    SELECT count(*)
    INTO v_urgent
    FROM public.jobs
    WHERE priority = 'Urgent' AND status != 'Completed';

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

REVOKE ALL ON FUNCTION public.get_job_status_counts(uuid) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.get_job_status_counts(uuid) TO authenticated, service_role;

NOTIFY pgrst, 'reload schema';

-- ROLLBACK:
-- Re-run prior definitions and grants from:
--   20260906165500_performance_phase2_pending_invoices_rpc.sql
--   20260822120005_expenditure_links.sql
--   20260905151500_fix_search_customers_v2.sql
--   20260904120000_fix_inventory_stock_quantity_and_invoice_rpcs.sql
--   20260821100000_device_type_resolution.sql
--   20260906163500_performance_phase1_indexes.sql
