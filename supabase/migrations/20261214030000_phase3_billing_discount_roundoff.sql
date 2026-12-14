-- =============================================================================
-- Phase 3 (#9): Pre-GST Proportional Discount & Paise-Only Nearest-Rupee Round-Off
-- =============================================================================
-- Adds discount_type ('flat' | 'percent') and discount_value on public.invoices,
-- introduces a shared internal calculator _compute_invoice_totals(), and updates
-- preview_invoice, create_invoice, update_invoice, and create_revised_invoice.
--
-- Rollback notes:
--   Restore previous 3-arg/14-arg/5-arg function definitions if rolling back,
--   and DROP FUNCTION public._compute_invoice_totals(jsonb, text, numeric, text, numeric);
--   ALTER TABLE public.invoices DROP COLUMN IF EXISTS discount_type, DROP COLUMN IF EXISTS discount_value;

BEGIN;

-- 1. Columns on public.invoices (idempotent)
ALTER TABLE public.invoices
  ADD COLUMN IF NOT EXISTS discount_type text NOT NULL DEFAULT 'flat';

ALTER TABLE public.invoices
  ADD COLUMN IF NOT EXISTS discount_value numeric NOT NULL DEFAULT 0;

DO $$
BEGIN
  IF NOT EXISTS (
    SELECT 1 FROM pg_constraint
    WHERE conrelid = 'public.invoices'::regclass
      AND conname = 'invoices_discount_type_check'
  ) THEN
    ALTER TABLE public.invoices
      ADD CONSTRAINT invoices_discount_type_check
      CHECK (discount_type IN ('flat', 'percent'));
  END IF;

  IF NOT EXISTS (
    SELECT 1 FROM pg_constraint
    WHERE conrelid = 'public.invoices'::regclass
      AND conname = 'invoices_discount_value_nonneg_check'
  ) THEN
    ALTER TABLE public.invoices
      ADD CONSTRAINT invoices_discount_value_nonneg_check
      CHECK (discount_value >= 0);
  END IF;
END;
$$;

-- Backfill discount_value for existing rows with flat discounts where discount_value is 0
UPDATE public.invoices
SET discount_value = COALESCE(discount, 0),
    discount_type  = 'flat'
WHERE COALESCE(discount, 0) > 0
  AND COALESCE(discount_value, 0) = 0;

-- 2. Single source of truth calculator (pre-GST proportional discount + penny reconciliation + nearest Re 1 round-off)
DROP FUNCTION IF EXISTS public._compute_invoice_totals(jsonb, text, numeric, text, numeric);

CREATE FUNCTION public._compute_invoice_totals(
  p_items          jsonb   DEFAULT '[]'::jsonb,
  p_tax_regime     text    DEFAULT 'intra_state'::text,
  p_discount       numeric DEFAULT 0,
  p_discount_type  text    DEFAULT 'flat'::text,
  p_discount_value numeric DEFAULT NULL::numeric
)
RETURNS jsonb
LANGUAGE plpgsql
STABLE
SECURITY DEFINER
SET search_path TO 'public', 'extensions', 'pg_temp'
AS $function$
DECLARE
  v_norm_regime    text;
  v_disc_type      text;
  v_disc_val       numeric;
  v_item           jsonb;
  v_idx            int := 0;
  v_product_id     uuid;
  v_item_name      text;
  v_quantity       numeric;
  v_selling_rate   numeric;
  v_selling_amount numeric;
  v_serial_number  text;
  v_hsn_code       text;
  v_tax_percent    numeric;
  v_tax_mode       text;
  v_purchase_rate  numeric;
  v_gross_taxable  numeric;
  v_subtotal       numeric := 0;
  v_bill_discount  numeric := 0;

  v_lines          jsonb := '[]'::jsonb;
  v_line           jsonb;
  v_line_count     int := 0;
  v_last_elig_idx  int := -1;
  v_alloc_sum      numeric := 0;
  v_line_disc      numeric;
  v_net_taxable    numeric;
  v_cgst_rate      numeric;
  v_sgst_rate      numeric;
  v_igst_rate      numeric;
  v_line_tax       numeric;
  v_cgst_amt       numeric;
  v_sgst_amt       numeric;
  v_igst_amt       numeric;
  v_line_total     numeric;

  v_total_cgst     numeric := 0;
  v_total_sgst     numeric := 0;
  v_total_igst     numeric := 0;
  v_total_tax      numeric := 0;
  v_exact_total    numeric := 0;
  v_grand_total    numeric := 0;
  v_round_off      numeric := 0;
  v_final_items    jsonb := '[]'::jsonb;
  v_remain_disc    numeric;
BEGIN
  v_norm_regime := CASE lower(COALESCE(p_tax_regime, 'intra_state'))
    WHEN 'inter_state' THEN 'inter_state'
    ELSE 'intra_state'
  END;

  v_disc_type := CASE lower(COALESCE(p_discount_type, 'flat'))
    WHEN 'percent' THEN 'percent'
    ELSE 'flat'
  END;

  v_disc_val := COALESCE(p_discount_value, p_discount, 0);
  IF v_disc_val < 0 THEN
    RAISE EXCEPTION 'INVALID_DISCOUNT: Discount cannot be negative (received %)', v_disc_val;
  END IF;
  IF v_disc_type = 'percent' AND v_disc_val > 100 THEN
    RAISE EXCEPTION 'INVALID_DISCOUNT: Percentage discount cannot exceed 100%% (received %)', v_disc_val;
  END IF;

  -- Pass 1: Normalize lines and compute pre-discount taxable subtotal
  FOR v_item IN SELECT * FROM jsonb_array_elements(COALESCE(p_items, '[]'::jsonb)) LOOP
    v_product_id     := nullif((v_item->>'product_id'), '')::uuid;
    v_item_name      := COALESCE(NULLIF(trim(coalesce(v_item->>'item_name', '')), ''), 'Item');
    v_quantity       := COALESCE(nullif((v_item->>'quantity'), '')::numeric, 1);
    v_selling_rate   := nullif((v_item->>'selling_rate'), '')::numeric;
    v_selling_amount := nullif((v_item->>'selling_amount'), '')::numeric;
    v_serial_number  := nullif(trim(coalesce(v_item->>'serial_number', '')), '');
    v_hsn_code       := nullif(trim(coalesce(v_item->>'hsn_code', '')), '');
    v_tax_percent    := COALESCE(nullif((v_item->>'tax_percent'), '')::numeric, 18);
    v_tax_mode       := COALESCE(nullif(v_item->>'tax_mode', ''), 'exclusive');

    IF v_product_id IS NOT NULL THEN
      SELECT i.purchase_rate INTO v_purchase_rate
      FROM public.inventory i WHERE i.product_id = v_product_id LIMIT 1;

      SELECT
        COALESCE(NULLIF(trim(p.hsn_sac), ''), v_hsn_code),
        CASE
          WHEN (v_item->>'tax_percent') IS NOT NULL AND (v_item->>'tax_percent') <> '' THEN v_tax_percent
          WHEN v_norm_regime = 'inter_state' THEN COALESCE(p.igst_rate, v_tax_percent, 18)
          WHEN p.cgst_rate IS NOT NULL OR p.sgst_rate IS NOT NULL THEN COALESCE(p.cgst_rate, 0) + COALESCE(p.sgst_rate, 0)
          ELSE COALESCE(v_tax_percent, 18)
        END
      INTO v_hsn_code, v_tax_percent
      FROM public.products p
      WHERE p.id = v_product_id;

      IF v_selling_rate IS NULL AND v_selling_amount IS NOT NULL AND v_quantity > 0 THEN
        v_selling_rate := v_selling_amount / v_quantity;
      ELSIF v_selling_rate IS NOT NULL AND v_selling_amount IS NULL THEN
        v_selling_amount := v_selling_rate * v_quantity;
      ELSIF v_selling_rate IS NULL AND v_selling_amount IS NULL THEN
        v_selling_rate   := COALESCE(v_purchase_rate, 0);
        v_selling_amount := v_selling_rate * v_quantity;
      END IF;
    ELSE
      IF v_selling_rate IS NULL AND v_selling_amount IS NOT NULL AND v_quantity > 0 THEN
        v_selling_rate := v_selling_amount / v_quantity;
      ELSIF v_selling_rate IS NOT NULL AND v_selling_amount IS NULL THEN
        v_selling_amount := v_selling_rate * v_quantity;
      ELSIF v_selling_rate IS NULL AND v_selling_amount IS NULL THEN
        v_selling_rate   := 0;
        v_selling_amount := 0;
      END IF;
    END IF;

    v_selling_rate   := COALESCE(v_selling_rate, 0);
    v_selling_amount := COALESCE(v_selling_amount, 0);

    IF v_tax_mode = 'inclusive' THEN
      v_gross_taxable := round(v_selling_amount / (1.0 + (v_tax_percent / 100.0)), 2);
    ELSE
      v_gross_taxable := round(v_selling_amount, 2);
    END IF;

    v_subtotal := round(v_subtotal + v_gross_taxable, 2);

    IF v_gross_taxable > 0 THEN
      v_last_elig_idx := v_line_count;
    END IF;

    v_lines := v_lines || jsonb_build_array(jsonb_build_object(
      'idx',           v_line_count,
      'product_id',    v_product_id,
      'item_name',     v_item_name,
      'quantity',      v_quantity,
      'selling_rate',  v_selling_rate,
      'serial_number', v_serial_number,
      'hsn_code',      v_hsn_code,
      'tax_mode',      v_tax_mode,
      'tax_percent',   v_tax_percent,
      'gross_taxable', v_gross_taxable
    ));
    v_line_count := v_line_count + 1;
  END LOOP;

  -- Compute total pre-GST discount in rupees
  IF v_subtotal <= 0 OR v_disc_val = 0 THEN
    v_bill_discount := 0;
  ELSIF v_disc_type = 'percent' THEN
    v_bill_discount := round(v_subtotal * (v_disc_val / 100.0), 2);
  ELSE
    v_bill_discount := round(v_disc_val, 2);
  END IF;

  IF v_bill_discount > v_subtotal THEN
    RAISE EXCEPTION 'DISCOUNT_EXCEEDS_SUBTOTAL: Discount (%) cannot exceed pre-tax subtotal (%)',
      v_bill_discount, v_subtotal;
  END IF;

  -- Pass 2: Proportionally allocate pre-GST discount across lines + penny reconciliation + compute GST on net taxable
  FOR v_idx IN 0 .. (v_line_count - 1) LOOP
    v_line          := v_lines->v_idx;
    v_gross_taxable := (v_line->>'gross_taxable')::numeric;
    v_tax_percent   := (v_line->>'tax_percent')::numeric;

    IF v_bill_discount = 0 OR v_subtotal <= 0 OR v_gross_taxable <= 0 THEN
      v_line_disc := 0;
    ELSIF v_idx = v_last_elig_idx THEN
      v_remain_disc := round(v_bill_discount - v_alloc_sum, 2);
      v_line_disc   := GREATEST(0, LEAST(v_gross_taxable, v_remain_disc));
    ELSE
      v_line_disc := round(v_bill_discount * (v_gross_taxable / v_subtotal), 2);
      v_line_disc := GREATEST(0, LEAST(v_gross_taxable, v_line_disc));
      v_alloc_sum := round(v_alloc_sum + v_line_disc, 2);
    END IF;

    v_net_taxable := round(GREATEST(0, v_gross_taxable - v_line_disc), 2);

    IF v_norm_regime = 'intra_state' THEN
      v_cgst_rate := round(v_tax_percent / 2.0, 2);
      v_sgst_rate := round(v_tax_percent / 2.0, 2);
      v_igst_rate := 0;
      v_line_tax  := round(v_net_taxable * (v_tax_percent / 100.0), 2);
      v_cgst_amt  := round(v_line_tax / 2.0, 2);
      v_sgst_amt  := round(v_line_tax - v_cgst_amt, 2);
      v_igst_amt  := 0;
    ELSE
      v_cgst_rate := 0;
      v_sgst_rate := 0;
      v_igst_rate := v_tax_percent;
      v_line_tax  := round(v_net_taxable * (v_igst_rate / 100.0), 2);
      v_cgst_amt  := 0;
      v_sgst_amt  := 0;
      v_igst_amt  := v_line_tax;
    END IF;

    v_line_total := round(v_net_taxable + v_cgst_amt + v_sgst_amt + v_igst_amt, 2);
    v_total_cgst := round(v_total_cgst + v_cgst_amt, 2);
    v_total_sgst := round(v_total_sgst + v_sgst_amt, 2);
    v_total_igst := round(v_total_igst + v_igst_amt, 2);

    v_final_items := v_final_items || jsonb_build_array(
      v_line || jsonb_build_object(
        'discount_amount', v_line_disc,
        'taxable_amount',  v_net_taxable,
        'cgst_rate',       v_cgst_rate,
        'sgst_rate',       v_sgst_rate,
        'igst_rate',       v_igst_rate,
        'cgst_amount',     v_cgst_amt,
        'sgst_amount',     v_sgst_amt,
        'igst_amount',     v_igst_amt,
        'total_amount',    v_line_total
      )
    );
  END LOOP;

  v_total_tax   := round(v_total_cgst + v_total_sgst + v_total_igst, 2);
  v_exact_total := round(GREATEST(0, v_subtotal - v_bill_discount + v_total_tax), 2);
  v_grand_total := round(v_exact_total, 0);
  v_round_off   := round(v_grand_total - v_exact_total, 2);

  RETURN jsonb_build_object(
    'tax_regime',     v_norm_regime,
    'discount_type',  v_disc_type,
    'discount_value', round(v_disc_val, 2),
    'discount',       v_bill_discount,
    'subtotal',       v_subtotal,
    'total_cgst',     v_total_cgst,
    'total_sgst',     v_total_sgst,
    'total_igst',     v_total_igst,
    'total_tax',      v_total_tax,
    'exact_total',    v_exact_total,
    'round_off',      v_round_off,
    'grand_total',    v_grand_total,
    'items',          v_final_items
  );
END;
$function$;

REVOKE ALL ON FUNCTION public._compute_invoice_totals(jsonb, text, numeric, text, numeric) FROM PUBLIC, anon, authenticated;

-- 3. preview_invoice
DROP FUNCTION IF EXISTS public.preview_invoice(jsonb, text, numeric);
DROP FUNCTION IF EXISTS public.preview_invoice(jsonb, text, numeric, text, numeric);

CREATE FUNCTION public.preview_invoice(
  p_items          jsonb   DEFAULT '[]'::jsonb,
  p_tax_regime     text    DEFAULT 'intra_state'::text,
  p_discount       numeric DEFAULT 0,
  p_discount_type  text    DEFAULT 'flat'::text,
  p_discount_value numeric DEFAULT NULL::numeric
)
RETURNS jsonb
LANGUAGE plpgsql
STABLE
SECURITY DEFINER
SET search_path TO 'public', 'extensions', 'pg_temp'
AS $function$
DECLARE
  v_calc jsonb;
BEGIN
  IF auth.uid() IS NULL AND current_setting('role', true) <> 'service_role' THEN
    RAISE EXCEPTION 'UNAUTHORIZED: Authentication required.';
  END IF;
  IF auth.uid() IS NOT NULL AND NOT (public.is_admin() OR public.is_receptionist()) THEN
    RAISE EXCEPTION 'UNAUTHORIZED: Only administrators and receptionists can preview invoices.';
  END IF;

  v_calc := public._compute_invoice_totals(p_items, p_tax_regime, p_discount, p_discount_type, p_discount_value);

  RETURN jsonb_build_object(
    'subtotal',       (v_calc->>'subtotal')::numeric,
    'discount_type',  v_calc->>'discount_type',
    'discount_value', (v_calc->>'discount_value')::numeric,
    'discount',       (v_calc->>'discount')::numeric,
    'total_cgst',     (v_calc->>'total_cgst')::numeric,
    'total_sgst',     (v_calc->>'total_sgst')::numeric,
    'total_igst',     (v_calc->>'total_igst')::numeric,
    'total_tax',      (v_calc->>'total_tax')::numeric,
    'round_off',      (v_calc->>'round_off')::numeric,
    'grand_total',    (v_calc->>'grand_total')::numeric
  );
END;
$function$;

REVOKE ALL ON FUNCTION public.preview_invoice(jsonb, text, numeric, text, numeric) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.preview_invoice(jsonb, text, numeric, text, numeric) TO authenticated, service_role;

-- 4. create_invoice
DROP FUNCTION IF EXISTS public.create_invoice(text, uuid, text, text, text, text, text, jsonb, numeric, text, text, text, uuid, numeric);
DROP FUNCTION IF EXISTS public.create_invoice(text, uuid, text, text, text, text, text, jsonb, numeric, text, text, text, uuid, numeric, text, numeric);

CREATE FUNCTION public.create_invoice(
  p_customer_name    text,
  p_customer_id      uuid,
  p_customer_contact text    DEFAULT NULL::text,
  p_customer_email   text    DEFAULT NULL::text,
  p_customer_gstin   text    DEFAULT NULL::text,
  p_customer_address text    DEFAULT NULL::text,
  p_tax_regime       text    DEFAULT 'intra_state'::text,
  p_items            jsonb   DEFAULT '[]'::jsonb,
  p_discount         numeric DEFAULT 0,
  p_payment_method   text    DEFAULT 'Cash'::text,
  p_status           text    DEFAULT 'paid'::text,
  p_notes            text    DEFAULT NULL::text,
  p_job_id           uuid    DEFAULT NULL::uuid,
  p_amount_paid      numeric DEFAULT NULL::numeric,
  p_discount_type    text    DEFAULT 'flat'::text,
  p_discount_value   numeric DEFAULT NULL::numeric
)
RETURNS jsonb
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path TO 'public', 'extensions', 'pg_temp'
AS $function$
DECLARE
  v_invoice_id      uuid;
  v_inv_id          uuid;
  v_current_stock   numeric;
  v_invoice_code    text;
  v_calc            jsonb;
  v_item            jsonb;
  v_product_id      uuid;
  v_item_name       text;
  v_quantity        numeric;
  v_serial_number   text;
  v_subtotal        numeric;
  v_total_cgst      numeric;
  v_total_sgst      numeric;
  v_total_igst      numeric;
  v_discount        numeric;
  v_discount_type   text;
  v_discount_value  numeric;
  v_grand_total     numeric;
  v_round_off       numeric;
  v_req_status      text;
  v_final_status    text;
  v_norm_payment    text;
  v_norm_regime     text;
  v_amount_paid     numeric;
  v_paid_at         timestamptz;
  v_customer_exists boolean;
BEGIN
  IF auth.uid() IS NULL AND current_setting('role', true) <> 'service_role' THEN
    RAISE EXCEPTION 'UNAUTHORIZED: Authentication required.';
  END IF;

  IF auth.uid() IS NOT NULL AND NOT (public.is_admin() OR public.is_receptionist()) THEN
    RAISE EXCEPTION 'UNAUTHORIZED: Only administrators and receptionists can create invoices.';
  END IF;

  IF p_customer_id IS NULL THEN
    RAISE EXCEPTION 'customer_id is required for all new invoices. Resolve or create the customer record first.';
  END IF;

  SELECT EXISTS(SELECT 1 FROM public.customers WHERE id = p_customer_id) INTO v_customer_exists;
  IF NOT v_customer_exists THEN
    RAISE EXCEPTION 'Customer with id % does not exist.', p_customer_id;
  END IF;

  v_calc           := public._compute_invoice_totals(p_items, p_tax_regime, p_discount, p_discount_type, p_discount_value);
  v_subtotal       := (v_calc->>'subtotal')::numeric;
  v_total_cgst     := (v_calc->>'total_cgst')::numeric;
  v_total_sgst     := (v_calc->>'total_sgst')::numeric;
  v_total_igst     := (v_calc->>'total_igst')::numeric;
  v_discount       := (v_calc->>'discount')::numeric;
  v_discount_type  := v_calc->>'discount_type';
  v_discount_value := (v_calc->>'discount_value')::numeric;
  v_round_off      := (v_calc->>'round_off')::numeric;
  v_grand_total    := (v_calc->>'grand_total')::numeric;
  v_norm_regime    := v_calc->>'tax_regime';

  v_req_status := CASE lower(COALESCE(p_status, 'unpaid'))
    WHEN 'paid'      THEN 'paid'
    WHEN 'draft'     THEN 'draft'
    WHEN 'partial'   THEN 'partial'
    WHEN 'unpaid'    THEN 'unpaid'
    WHEN 'pending'   THEN 'unpaid'
    WHEN 'cancelled' THEN 'cancelled'
    ELSE 'unpaid'
  END;

  v_norm_payment := CASE lower(COALESCE(p_payment_method, 'Cash'))
    WHEN 'cash'          THEN 'Cash'
    WHEN 'card'          THEN 'Card'
    WHEN 'upi'           THEN 'UPI'
    WHEN 'bank transfer' THEN 'Bank Transfer'
    ELSE p_payment_method
  END;

  PERFORM set_config('app.allow_invoice_status_mutation', 'true', true);
  v_invoice_code := public.generate_invoice_code();

  INSERT INTO public.invoices (
    invoice_code, customer_id, customer_name, customer_contact, customer_email,
    customer_gstin, customer_address, tax_regime,
    subtotal, total_cgst, total_sgst, total_igst,
    discount, discount_type, discount_value, round_off, grand_total, amount_paid,
    payment_method, status, notes, job_id, created_by, paid_at
  ) VALUES (
    v_invoice_code, p_customer_id, p_customer_name, p_customer_contact, p_customer_email,
    p_customer_gstin, p_customer_address, v_norm_regime,
    0, 0, 0, 0,
    v_discount, v_discount_type, v_discount_value, 0, 0, 0,
    v_norm_payment,
    CASE WHEN v_req_status = 'draft' THEN 'draft' ELSE 'unpaid' END,
    p_notes, p_job_id, auth.uid(), NULL
  )
  RETURNING id INTO v_invoice_id;

  FOR v_item IN SELECT * FROM jsonb_array_elements(v_calc->'items') LOOP
    v_product_id    := nullif((v_item->>'product_id'), '')::uuid;
    v_item_name     := v_item->>'item_name';
    v_quantity      := (v_item->>'quantity')::numeric;
    v_serial_number := nullif((v_item->>'serial_number'), '');

    INSERT INTO public.invoice_items (
      invoice_id, product_id, item_name, quantity, selling_rate,
      serial_number, hsn_code, tax_mode, tax_percent,
      cgst_rate, sgst_rate, igst_rate,
      discount_amount, taxable_amount, cgst_amount, sgst_amount, igst_amount, total_amount
    ) VALUES (
      v_invoice_id, v_product_id, v_item_name, v_quantity, COALESCE((v_item->>'selling_rate')::numeric, 0),
      v_serial_number, nullif(v_item->>'hsn_code', ''), v_item->>'tax_mode', (v_item->>'tax_percent')::numeric,
      (v_item->>'cgst_rate')::numeric, (v_item->>'sgst_rate')::numeric, (v_item->>'igst_rate')::numeric,
      (v_item->>'discount_amount')::numeric, (v_item->>'taxable_amount')::numeric,
      (v_item->>'cgst_amount')::numeric, (v_item->>'sgst_amount')::numeric, (v_item->>'igst_amount')::numeric,
      (v_item->>'total_amount')::numeric
    );

    IF v_req_status <> 'draft' AND v_product_id IS NOT NULL THEN
      SELECT id, quantity INTO v_inv_id, v_current_stock
      FROM public.inventory WHERE product_id = v_product_id FOR UPDATE;

      IF v_inv_id IS NOT NULL THEN
        IF COALESCE(v_current_stock, 0) < v_quantity THEN
          RAISE EXCEPTION 'INSUFFICIENT_STOCK: Product "%" has only % units available in stock (requested %)',
            v_item_name, COALESCE(v_current_stock, 0), v_quantity;
        END IF;

        UPDATE public.inventory
        SET quantity        = quantity - v_quantity,
            quantity_cached = quantity_cached - v_quantity,
            stock_quantity  = stock_quantity - v_quantity,
            last_updated    = now(),
            updated_at      = now()
        WHERE id = v_inv_id;

        INSERT INTO public.inventory_transactions (
          inventory_id, transaction_type, quantity, reference_note, created_by, serial_numbers
        ) VALUES (
          v_inv_id, 'OUT', v_quantity, 'Sold via invoice ' || v_invoice_code, auth.uid(), v_serial_number
        );
      END IF;
    END IF;
  END LOOP;

  v_amount_paid := round(GREATEST(0, COALESCE(
    p_amount_paid,
    CASE WHEN v_req_status = 'paid' THEN v_grand_total ELSE 0 END
  )), 2);

  IF v_req_status = 'draft' AND v_amount_paid = 0 THEN
    v_final_status := 'draft';
  ELSIF v_amount_paid >= v_grand_total AND v_grand_total > 0 THEN
    v_final_status := 'paid';
  ELSIF v_amount_paid > 0 THEN
    v_final_status := 'partial';
  ELSIF v_req_status = 'cancelled' THEN
    v_final_status := 'cancelled';
  ELSE
    v_final_status := 'unpaid';
  END IF;

  v_paid_at := CASE WHEN v_final_status = 'paid' THEN now() ELSE NULL END;

  UPDATE public.invoices
  SET subtotal       = v_subtotal,
      total_cgst     = v_total_cgst,
      total_sgst     = v_total_sgst,
      total_igst     = v_total_igst,
      discount       = v_discount,
      discount_type  = v_discount_type,
      discount_value = v_discount_value,
      round_off      = v_round_off,
      grand_total    = v_grand_total,
      amount_paid    = v_amount_paid,
      status         = v_final_status,
      paid_at        = v_paid_at
  WHERE id = v_invoice_id;

  IF v_amount_paid > 0 AND v_final_status <> 'draft' THEN
    INSERT INTO public.invoice_payments (
      invoice_id, customer_id, amount, payment_method, recorded_by, notes
    ) VALUES (
      v_invoice_id, p_customer_id, v_amount_paid, v_norm_payment, auth.uid(),
      'Initial payment upon invoice creation'
    );
  END IF;

  RETURN jsonb_build_object(
    'invoice_id',     v_invoice_id,
    'invoice_code',   v_invoice_code,
    'subtotal',       v_subtotal,
    'discount_type',  v_discount_type,
    'discount_value', v_discount_value,
    'discount',       v_discount,
    'total_cgst',     v_total_cgst,
    'total_sgst',     v_total_sgst,
    'total_igst',     v_total_igst,
    'grand_total',    v_grand_total,
    'amount_paid',    v_amount_paid,
    'round_off',      v_round_off,
    'status',         v_final_status
  );
END;
$function$;

REVOKE ALL ON FUNCTION public.create_invoice(text, uuid, text, text, text, text, text, jsonb, numeric, text, text, text, uuid, numeric, text, numeric) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.create_invoice(text, uuid, text, text, text, text, text, jsonb, numeric, text, text, text, uuid, numeric, text, numeric) TO authenticated, service_role;

-- 5. update_invoice
DROP FUNCTION IF EXISTS public.update_invoice(uuid, text, uuid, text, text, text, text, text, jsonb, numeric, text, text, text, numeric);
DROP FUNCTION IF EXISTS public.update_invoice(uuid, text, uuid, text, text, text, text, text, jsonb, numeric, text, text, text, numeric, text, numeric);

CREATE FUNCTION public.update_invoice(
  p_invoice_id       uuid,
  p_customer_name    text,
  p_customer_id      uuid,
  p_customer_contact text    DEFAULT NULL::text,
  p_customer_email   text    DEFAULT NULL::text,
  p_customer_gstin   text    DEFAULT NULL::text,
  p_customer_address text    DEFAULT NULL::text,
  p_tax_regime       text    DEFAULT 'intra_state'::text,
  p_items            jsonb   DEFAULT '[]'::jsonb,
  p_discount         numeric DEFAULT 0,
  p_payment_method   text    DEFAULT 'Cash'::text,
  p_status           text    DEFAULT NULL::text,
  p_notes            text    DEFAULT NULL::text,
  p_amount_paid      numeric DEFAULT NULL::numeric,
  p_discount_type    text    DEFAULT 'flat'::text,
  p_discount_value   numeric DEFAULT NULL::numeric
)
RETURNS jsonb
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path TO 'public', 'extensions', 'pg_temp'
AS $function$
DECLARE
  v_existing_status   text;
  v_existing_paid_at  timestamptz;
  v_existing_amount   numeric;
  v_invoice_code      text;
  v_calc              jsonb;
  v_item              jsonb;
  v_product_id        uuid;
  v_item_name         text;
  v_quantity          numeric;
  v_serial_number     text;
  v_subtotal          numeric;
  v_total_cgst        numeric;
  v_total_sgst        numeric;
  v_total_igst        numeric;
  v_discount          numeric;
  v_discount_type     text;
  v_discount_value    numeric;
  v_grand_total       numeric;
  v_round_off         numeric;
  v_inv_id            uuid;
  v_current_stock     numeric;
  v_old_product_id    uuid;
  v_old_quantity      numeric;
  v_old_inv_id        uuid;
  v_norm_status       text;
  v_norm_payment      text;
  v_norm_regime       text;
  v_amount_paid       numeric;
  v_customer_exists   boolean;
BEGIN
  IF auth.uid() IS NULL AND current_setting('role', true) <> 'service_role' THEN
    RAISE EXCEPTION 'UNAUTHORIZED: Authentication required.';
  END IF;

  IF auth.uid() IS NOT NULL AND NOT (public.is_admin() OR public.is_receptionist()) THEN
    RAISE EXCEPTION 'UNAUTHORIZED: Only administrators and receptionists can update invoices.';
  END IF;

  SELECT status, paid_at, amount_paid, invoice_code
    INTO v_existing_status, v_existing_paid_at, v_existing_amount, v_invoice_code
    FROM public.invoices WHERE id = p_invoice_id FOR UPDATE;

  IF NOT FOUND THEN
    RAISE EXCEPTION 'Invoice % not found.', p_invoice_id;
  END IF;

  IF lower(coalesce(v_existing_status, '')) = 'cancelled' THEN
    RAISE EXCEPTION 'Invoice % is cancelled and cannot be edited.', v_invoice_code;
  END IF;
  IF lower(coalesce(v_existing_status, '')) = 'amended' THEN
    RAISE EXCEPTION 'AMENDED_INVOICE_LOCKED: Invoice % has been amended by a revision and cannot be edited.', v_invoice_code;
  END IF;
  IF lower(coalesce(v_existing_status, '')) = 'paid' THEN
    RAISE EXCEPTION 'PAID_INVOICE_LOCKED: Invoice % is already PAID and finalized. Use Create Revision to amend it.', v_invoice_code;
  END IF;

  IF p_customer_id IS NOT NULL THEN
    SELECT EXISTS(SELECT 1 FROM public.customers WHERE id = p_customer_id) INTO v_customer_exists;
    IF NOT v_customer_exists THEN
      RAISE EXCEPTION 'Customer with id % does not exist.', p_customer_id;
    END IF;
  END IF;

  PERFORM set_config('app.allow_invoice_status_mutation', 'true', true);

  v_calc           := public._compute_invoice_totals(p_items, p_tax_regime, p_discount, p_discount_type, p_discount_value);
  v_subtotal       := (v_calc->>'subtotal')::numeric;
  v_total_cgst     := (v_calc->>'total_cgst')::numeric;
  v_total_sgst     := (v_calc->>'total_sgst')::numeric;
  v_total_igst     := (v_calc->>'total_igst')::numeric;
  v_discount       := (v_calc->>'discount')::numeric;
  v_discount_type  := v_calc->>'discount_type';
  v_discount_value := (v_calc->>'discount_value')::numeric;
  v_round_off      := (v_calc->>'round_off')::numeric;
  v_grand_total    := (v_calc->>'grand_total')::numeric;
  v_norm_regime    := v_calc->>'tax_regime';

  v_norm_status := CASE lower(COALESCE(p_status, v_existing_status, 'unpaid'))
    WHEN 'paid'      THEN 'paid'
    WHEN 'draft'     THEN 'draft'
    WHEN 'partial'   THEN 'partial'
    WHEN 'unpaid'    THEN 'unpaid'
    WHEN 'pending'   THEN 'unpaid'
    ELSE 'unpaid'
  END;

  v_norm_payment := CASE lower(COALESCE(p_payment_method, 'Cash'))
    WHEN 'cash'          THEN 'Cash'
    WHEN 'card'          THEN 'Card'
    WHEN 'upi'           THEN 'UPI'
    WHEN 'bank transfer' THEN 'Bank Transfer'
    ELSE p_payment_method
  END;

  SELECT COALESCE(SUM(amount), 0) INTO v_amount_paid
  FROM public.invoice_payments WHERE invoice_id = p_invoice_id;
  v_amount_paid := round(GREATEST(COALESCE(p_amount_paid, v_amount_paid, v_existing_amount, 0), 0), 2);

  IF lower(coalesce(v_existing_status, '')) <> 'draft' THEN
    FOR v_old_product_id, v_old_quantity IN
      SELECT product_id, quantity FROM public.invoice_items
      WHERE invoice_id = p_invoice_id AND product_id IS NOT NULL
    LOOP
      SELECT id INTO v_old_inv_id FROM public.inventory WHERE product_id = v_old_product_id FOR UPDATE;
      IF v_old_inv_id IS NOT NULL THEN
        UPDATE public.inventory
        SET quantity        = quantity + v_old_quantity,
            quantity_cached = quantity_cached + v_old_quantity,
            stock_quantity  = stock_quantity + v_old_quantity,
            last_updated    = now(),
            updated_at      = now()
        WHERE id = v_old_inv_id;

        INSERT INTO public.inventory_transactions (
          inventory_id, transaction_type, quantity, reference_note, created_by
        ) VALUES (
          v_old_inv_id, 'IN', v_old_quantity, 'Invoice edit restock: ' || v_invoice_code, auth.uid()
        );
      END IF;
    END LOOP;
  END IF;

  DELETE FROM public.invoice_items WHERE invoice_id = p_invoice_id;

  FOR v_item IN SELECT * FROM jsonb_array_elements(v_calc->'items') LOOP
    v_product_id    := nullif((v_item->>'product_id'), '')::uuid;
    v_item_name     := v_item->>'item_name';
    v_quantity      := (v_item->>'quantity')::numeric;
    v_serial_number := nullif((v_item->>'serial_number'), '');

    INSERT INTO public.invoice_items (
      invoice_id, product_id, item_name, quantity, selling_rate,
      serial_number, hsn_code, tax_mode, tax_percent,
      cgst_rate, sgst_rate, igst_rate,
      discount_amount, taxable_amount, cgst_amount, sgst_amount, igst_amount, total_amount
    ) VALUES (
      p_invoice_id, v_product_id, v_item_name, v_quantity, COALESCE((v_item->>'selling_rate')::numeric, 0),
      v_serial_number, nullif(v_item->>'hsn_code', ''), v_item->>'tax_mode', (v_item->>'tax_percent')::numeric,
      (v_item->>'cgst_rate')::numeric, (v_item->>'sgst_rate')::numeric, (v_item->>'igst_rate')::numeric,
      (v_item->>'discount_amount')::numeric, (v_item->>'taxable_amount')::numeric,
      (v_item->>'cgst_amount')::numeric, (v_item->>'sgst_amount')::numeric, (v_item->>'igst_amount')::numeric,
      (v_item->>'total_amount')::numeric
    );

    IF v_norm_status <> 'draft' AND v_product_id IS NOT NULL THEN
      SELECT id, quantity INTO v_inv_id, v_current_stock
      FROM public.inventory WHERE product_id = v_product_id FOR UPDATE;

      IF v_inv_id IS NOT NULL THEN
        IF COALESCE(v_current_stock, 0) < v_quantity THEN
          RAISE EXCEPTION 'INSUFFICIENT_STOCK: Product "%" has only % units available in stock (requested %)',
            v_item_name, COALESCE(v_current_stock, 0), v_quantity;
        END IF;

        UPDATE public.inventory
        SET quantity        = quantity - v_quantity,
            quantity_cached = quantity_cached - v_quantity,
            stock_quantity  = stock_quantity - v_quantity,
            last_updated    = now(),
            updated_at      = now()
        WHERE id = v_inv_id;

        INSERT INTO public.inventory_transactions (
          inventory_id, transaction_type, quantity, reference_note, created_by, serial_numbers
        ) VALUES (
          v_inv_id, 'OUT', v_quantity, 'Sold via invoice edit ' || v_invoice_code, auth.uid(), v_serial_number
        );
      END IF;
    END IF;
  END LOOP;

  IF v_norm_status <> 'draft' THEN
    IF v_amount_paid >= v_grand_total AND v_grand_total > 0 THEN
      v_norm_status := 'paid';
    ELSIF v_amount_paid > 0 THEN
      v_norm_status := 'partial';
    ELSE
      v_norm_status := 'unpaid';
    END IF;
  END IF;

  UPDATE public.invoices
     SET customer_name    = COALESCE(p_customer_name, customer_name),
         customer_id      = COALESCE(p_customer_id, customer_id),
         customer_contact = COALESCE(p_customer_contact, customer_contact),
         customer_email   = COALESCE(p_customer_email, customer_email),
         customer_gstin   = COALESCE(p_customer_gstin, customer_gstin),
         customer_address = COALESCE(p_customer_address, customer_address),
         tax_regime       = v_norm_regime,
         subtotal         = v_subtotal,
         total_cgst       = v_total_cgst,
         total_sgst       = v_total_sgst,
         total_igst       = v_total_igst,
         discount         = v_discount,
         discount_type    = v_discount_type,
         discount_value   = v_discount_value,
         round_off        = v_round_off,
         grand_total      = v_grand_total,
         amount_paid      = v_amount_paid,
         payment_method   = v_norm_payment,
         status           = v_norm_status,
         notes            = COALESCE(p_notes, notes),
         paid_at          = CASE
                              WHEN v_norm_status = 'paid' THEN COALESCE(v_existing_paid_at, now())
                              ELSE NULL
                            END,
         updated_at       = now()
   WHERE id = p_invoice_id;

  RETURN jsonb_build_object(
    'invoice_id',     p_invoice_id,
    'invoice_code',   v_invoice_code,
    'discount_type',  v_discount_type,
    'discount_value', v_discount_value,
    'discount',       v_discount,
    'round_off',      v_round_off,
    'grand_total',    v_grand_total,
    'amount_paid',    v_amount_paid,
    'status',         v_norm_status
  );
END;
$function$;

REVOKE ALL ON FUNCTION public.update_invoice(uuid, text, uuid, text, text, text, text, text, jsonb, numeric, text, text, text, numeric, text, numeric) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.update_invoice(uuid, text, uuid, text, text, text, text, text, jsonb, numeric, text, text, text, numeric, text, numeric) TO authenticated, service_role;

-- 6. create_revised_invoice
DROP FUNCTION IF EXISTS public.create_revised_invoice(uuid, jsonb, numeric, text, text);
DROP FUNCTION IF EXISTS public.create_revised_invoice(uuid, jsonb, numeric, text, text, text, numeric);

CREATE FUNCTION public.create_revised_invoice(
  p_original_invoice_id uuid,
  p_items               jsonb   DEFAULT '[]'::jsonb,
  p_discount            numeric DEFAULT 0,
  p_payment_method      text    DEFAULT 'Cash'::text,
  p_notes               text    DEFAULT NULL::text,
  p_discount_type       text    DEFAULT 'flat'::text,
  p_discount_value      numeric DEFAULT NULL::numeric
)
RETURNS jsonb
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path TO 'public', 'extensions', 'pg_temp'
AS $function$
DECLARE
  v_orig              record;
  v_base_code         text;
  v_rev_count         int;
  v_rev_code          text;
  v_new_invoice_id    uuid := gen_random_uuid();
  v_old_product_id    uuid;
  v_old_quantity      numeric;
  v_old_inv_id        uuid;
  v_calc              jsonb;
  v_item              jsonb;
  v_product_id        uuid;
  v_item_name         text;
  v_quantity          numeric;
  v_serial_number     text;
  v_subtotal          numeric;
  v_total_cgst        numeric;
  v_total_sgst        numeric;
  v_total_igst        numeric;
  v_discount          numeric;
  v_discount_type     text;
  v_discount_value    numeric;
  v_grand_total       numeric;
  v_round_off         numeric;
  v_inv_id            uuid;
  v_current_stock     numeric;
  v_carried_payment   numeric;
  v_new_status        text;
  v_norm_payment      text;
  v_norm_regime       text;
BEGIN
  IF auth.uid() IS NULL AND current_setting('role', true) <> 'service_role' THEN
    RAISE EXCEPTION 'UNAUTHORIZED: Authentication required.';
  END IF;

  IF auth.uid() IS NOT NULL AND NOT (public.is_admin() OR public.is_receptionist()) THEN
    RAISE EXCEPTION 'UNAUTHORIZED: Only administrators and receptionists can issue revised invoices.';
  END IF;

  SELECT * INTO v_orig FROM public.invoices WHERE id = p_original_invoice_id FOR UPDATE;
  IF NOT FOUND THEN
    RAISE EXCEPTION 'Original invoice % not found.', p_original_invoice_id;
  END IF;
  IF lower(v_orig.status) = 'amended' THEN
    RAISE EXCEPTION 'Invoice % has already been amended by another revision.', v_orig.invoice_code;
  END IF;
  IF lower(v_orig.status) = 'cancelled' THEN
    RAISE EXCEPTION 'Invoice % is cancelled and cannot be revised.', v_orig.invoice_code;
  END IF;
  IF lower(v_orig.status) <> 'paid' THEN
    RAISE EXCEPTION 'Only paid/finalized invoices require revision. Unpaid invoices can be updated directly.';
  END IF;

  PERFORM set_config('app.allow_invoice_status_mutation', 'true', true);

  v_base_code := regexp_replace(v_orig.invoice_code, '-R[0-9]+$', '', 'i');
  SELECT count(*) INTO v_rev_count FROM public.invoices WHERE invoice_code LIKE v_base_code || '-R%';
  v_rev_code := v_base_code || '-R' || (v_rev_count + 1);

  v_calc           := public._compute_invoice_totals(p_items, COALESCE(v_orig.tax_regime, 'intra_state'), p_discount, p_discount_type, p_discount_value);
  v_subtotal       := (v_calc->>'subtotal')::numeric;
  v_total_cgst     := (v_calc->>'total_cgst')::numeric;
  v_total_sgst     := (v_calc->>'total_sgst')::numeric;
  v_total_igst     := (v_calc->>'total_igst')::numeric;
  v_discount       := (v_calc->>'discount')::numeric;
  v_discount_type  := v_calc->>'discount_type';
  v_discount_value := (v_calc->>'discount_value')::numeric;
  v_round_off      := (v_calc->>'round_off')::numeric;
  v_grand_total    := (v_calc->>'grand_total')::numeric;
  v_norm_regime    := v_calc->>'tax_regime';

  FOR v_old_product_id, v_old_quantity IN
    SELECT product_id, quantity FROM public.invoice_items
    WHERE invoice_id = p_original_invoice_id AND product_id IS NOT NULL
  LOOP
    SELECT id INTO v_old_inv_id FROM public.inventory WHERE product_id = v_old_product_id FOR UPDATE;
    IF v_old_inv_id IS NOT NULL THEN
      UPDATE public.inventory
      SET quantity        = quantity + v_old_quantity,
          quantity_cached = quantity_cached + v_old_quantity,
          stock_quantity  = stock_quantity + v_old_quantity,
          last_updated    = now(),
          updated_at      = now()
      WHERE id = v_old_inv_id;

      INSERT INTO public.inventory_transactions (
        inventory_id, transaction_type, quantity, reference_note, created_by
      ) VALUES (
        v_old_inv_id, 'IN', v_old_quantity,
        'Revision reversal restock: ' || v_orig.invoice_code || ' -> ' || v_rev_code, auth.uid()
      );
    END IF;
  END LOOP;

  v_norm_payment := CASE lower(COALESCE(p_payment_method, v_orig.payment_method, 'Cash'))
    WHEN 'cash'          THEN 'Cash'
    WHEN 'card'          THEN 'Card'
    WHEN 'upi'           THEN 'UPI'
    WHEN 'bank transfer' THEN 'Bank Transfer'
    ELSE COALESCE(p_payment_method, 'Cash')
  END;

  INSERT INTO public.invoices (
    id, invoice_code, job_id, customer_name, customer_id, customer_contact,
    customer_email, customer_gstin, customer_address, tax_regime,
    subtotal, total_cgst, total_sgst, total_igst,
    discount, discount_type, discount_value, round_off, grand_total, amount_paid,
    payment_method, status, notes, parent_invoice_id, is_revision, revision_number,
    created_by, paid_at
  ) VALUES (
    v_new_invoice_id, v_rev_code, v_orig.job_id, v_orig.customer_name, v_orig.customer_id, v_orig.customer_contact,
    v_orig.customer_email, v_orig.customer_gstin, v_orig.customer_address, v_norm_regime,
    0, 0, 0, 0,
    v_discount, v_discount_type, v_discount_value, 0, 0, 0,
    v_norm_payment, 'unpaid',
    COALESCE(p_notes, 'Revised invoice for ' || v_orig.invoice_code),
    p_original_invoice_id, true, v_rev_count + 1, auth.uid(), NULL
  );

  FOR v_item IN SELECT * FROM jsonb_array_elements(v_calc->'items') LOOP
    v_product_id    := nullif((v_item->>'product_id'), '')::uuid;
    v_item_name     := v_item->>'item_name';
    v_quantity      := (v_item->>'quantity')::numeric;
    v_serial_number := nullif((v_item->>'serial_number'), '');

    INSERT INTO public.invoice_items (
      invoice_id, product_id, item_name, quantity, selling_rate,
      serial_number, hsn_code, tax_mode, tax_percent,
      cgst_rate, sgst_rate, igst_rate,
      discount_amount, taxable_amount, cgst_amount, sgst_amount, igst_amount, total_amount
    ) VALUES (
      v_new_invoice_id, v_product_id, v_item_name, v_quantity, COALESCE((v_item->>'selling_rate')::numeric, 0),
      v_serial_number, nullif(v_item->>'hsn_code', ''), v_item->>'tax_mode', (v_item->>'tax_percent')::numeric,
      (v_item->>'cgst_rate')::numeric, (v_item->>'sgst_rate')::numeric, (v_item->>'igst_rate')::numeric,
      (v_item->>'discount_amount')::numeric, (v_item->>'taxable_amount')::numeric,
      (v_item->>'cgst_amount')::numeric, (v_item->>'sgst_amount')::numeric, (v_item->>'igst_amount')::numeric,
      (v_item->>'total_amount')::numeric
    );

    IF v_product_id IS NOT NULL THEN
      SELECT id, quantity INTO v_inv_id, v_current_stock
      FROM public.inventory WHERE product_id = v_product_id FOR UPDATE;

      IF v_inv_id IS NOT NULL THEN
        IF COALESCE(v_current_stock, 0) < v_quantity THEN
          RAISE EXCEPTION 'INSUFFICIENT_STOCK: Product "%" has only % units available in stock (requested %)',
            v_item_name, COALESCE(v_current_stock, 0), v_quantity;
        END IF;

        UPDATE public.inventory
        SET quantity        = quantity - v_quantity,
            quantity_cached = quantity_cached - v_quantity,
            stock_quantity  = stock_quantity - v_quantity,
            last_updated    = now(),
            updated_at      = now()
        WHERE id = v_inv_id;

        INSERT INTO public.inventory_transactions (
          inventory_id, transaction_type, quantity, reference_note, created_by, serial_numbers
        ) VALUES (
          v_inv_id, 'OUT', v_quantity, 'Sold via invoice revision ' || v_rev_code, auth.uid(), v_serial_number
        );
      END IF;
    END IF;
  END LOOP;

  PERFORM set_config('app.allow_invoice_payment_mutation', 'true', true);

  UPDATE public.invoice_payments
  SET invoice_id = v_new_invoice_id
  WHERE invoice_id = p_original_invoice_id;

  SELECT round(COALESCE(SUM(amount), 0), 2) INTO v_carried_payment
  FROM public.invoice_payments WHERE invoice_id = v_new_invoice_id;

  v_carried_payment := GREATEST(v_carried_payment, COALESCE(v_orig.amount_paid, 0));

  IF v_carried_payment >= v_grand_total AND v_grand_total > 0 THEN
    v_new_status := 'paid';
  ELSIF v_carried_payment > 0 THEN
    v_new_status := 'partial';
  ELSE
    v_new_status := 'unpaid';
  END IF;

  UPDATE public.invoices
  SET status      = 'amended',
      amount_paid = 0,
      paid_at     = NULL,
      notes       = COALESCE(notes, '') || E'\n[Amended]: Replaced by revision ' || v_rev_code || ' on ' || to_char(now() AT TIME ZONE 'Asia/Kolkata', 'YYYY-MM-DD HH24:MI:SS IST'),
      updated_at  = now()
  WHERE id = p_original_invoice_id;

  UPDATE public.invoices
  SET subtotal       = v_subtotal,
      total_cgst     = v_total_cgst,
      total_sgst     = v_total_sgst,
      total_igst     = v_total_igst,
      discount       = v_discount,
      discount_type  = v_discount_type,
      discount_value = v_discount_value,
      round_off      = v_round_off,
      grand_total    = v_grand_total,
      amount_paid    = v_carried_payment,
      status         = v_new_status,
      paid_at        = CASE WHEN v_new_status = 'paid' THEN now() ELSE NULL END,
      updated_at     = now()
  WHERE id = v_new_invoice_id;

  RETURN jsonb_build_object(
    'success',               true,
    'new_invoice_id',        v_new_invoice_id,
    'new_invoice_code',      v_rev_code,
    'original_invoice_code', v_orig.invoice_code,
    'discount_type',         v_discount_type,
    'discount_value',        v_discount_value,
    'discount',              v_discount,
    'round_off',             v_round_off,
    'grand_total',           v_grand_total,
    'amount_paid',           v_carried_payment,
    'status',                v_new_status
  );
END;
$function$;

REVOKE ALL ON FUNCTION public.create_revised_invoice(uuid, jsonb, numeric, text, text, text, numeric) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.create_revised_invoice(uuid, jsonb, numeric, text, text, text, numeric) TO authenticated, service_role;

NOTIFY pgrst, 'reload schema';

COMMIT;
