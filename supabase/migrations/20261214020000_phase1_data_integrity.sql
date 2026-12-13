-- ============================================================================
-- Migration: 20261214020000_phase1_data_integrity.sql
-- Purpose: Phase 1 — Data Integrity, Security & Reconciliation
--
-- Covers:
--   1. Fold unapplied fixes/migrations (20261130100000..100800 except 100700 Vault):
--      - create_revised_invoice(): omit GENERATED column total_tax + products.hsn_sac/tax cols
--      - update_invoice(): products.hsn_sac/tax cols + block 'amended' & 'cancelled'
--      - get_customer_ledger(): customers.phone + exclude cancelled/amended/draft + no wallet
--      - get_technician_pending_salary(): staff_rates.halfday_deduction fix
--      - log_inventory_purchase(): drop 26-arg overload + role check on 24-arg
--      - REVOKE PUBLIC/anon EXECUTE on SECURITY DEFINER RPCs
--      - Drop permissive whatsapp_messages SELECT policy; harden avatars & customer_feedback RLS
--   2. Issue #13: Restore amount_paid/status/paid_at in create_invoice(), sync trigger on
--      invoice_payments -> invoices, get_pending_invoices() using invoice_payments sum,
--      and safe backfill of drifted invoices with WhatsApp notify triggers paused.
--   3. Issue #14: Fix trg_fn_salary_to_expenditure() partial conflict target
--      ON CONFLICT (source_type, source_id) WHERE source_id IS NOT NULL DO NOTHING
--      + idempotent backfill of any missing staff_salary payments rows.
--   4. Issue #10: Normalize unpaid status to 'unpaid' ('draft' reserved for unissued bills),
--      backfill issued 'draft'/'pending' invoices to 'unpaid', block record_installment_payment()
--      and update_invoice() on 'amended'/'cancelled', add transactional cancel_invoice() RPC.
--   5. Issue #2: Standardize receipt_code (RCPT/YYYY-YY/NNNN) on invoice_payments preserving
--      existing rows, remove wallet deduction from record_installment_payment(), return
--      post-payment balances + receipt_code, revoke deposit_to_wallet().
--   6. Issue #4: Functional index idx_customers_name_sort + search_customers_v2(..., p_sort).
--   7. RLS & trigger hardening: restrict direct client DELETE and financial writes on invoices;
--      keep invoice_payments append-only.
-- ============================================================================

-- ----------------------------------------------------------------------------
-- SECTION 1: Fix #14 — Salary -> Payments trigger & backfill
-- ----------------------------------------------------------------------------

CREATE OR REPLACE FUNCTION public.trg_fn_salary_to_expenditure()
RETURNS trigger
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public, extensions, pg_temp
AS $function$
BEGIN
  IF NEW.status = 'paid' AND OLD.status IS DISTINCT FROM 'paid' THEN
    IF coalesce(NEW.net_salary, 0) > 0 THEN
      INSERT INTO public.payments (
        type, amount, description, user_id, created_by, created_at, source_type, source_id
      ) VALUES (
        'staff_salary',
        NEW.net_salary,
        'Staff Salary - ' || to_char(NEW.month, 'Mon YYYY'),
        NEW.user_id,
        coalesce(auth.uid(), NEW.generated_by),
        now(),
        'salary',
        NEW.id
      ) ON CONFLICT (source_type, source_id) WHERE source_id IS NOT NULL DO NOTHING;
    END IF;
  END IF;
  RETURN NEW;
END;
$function$;

REVOKE ALL ON FUNCTION public.trg_fn_salary_to_expenditure() FROM PUBLIC, anon;

-- Idempotent backfill: any paid salary row with net_salary > 0 missing a staff_salary payment
INSERT INTO public.payments (
  type, amount, description, user_id, created_by, created_at, source_type, source_id
)
SELECT
  'staff_salary',
  s.net_salary,
  'Staff Salary - ' || to_char(s.month, 'Mon YYYY'),
  s.user_id,
  s.generated_by,
  coalesce(s.paid_at, s.created_at, now()),
  'salary',
  s.id
FROM public.salary s
WHERE lower(coalesce(s.status, '')) = 'paid'
  AND coalesce(s.net_salary, 0) > 0
  AND NOT EXISTS (
    SELECT 1
    FROM public.payments p
    WHERE p.source_type = 'salary'
      AND p.source_id = s.id
  )
ON CONFLICT (source_type, source_id) WHERE source_id IS NOT NULL DO NOTHING;


-- ----------------------------------------------------------------------------
-- SECTION 2: Fix #2 — Receipt code standardization on invoice_payments + wallet lock
-- ----------------------------------------------------------------------------

DO $$
DECLARE
  v_has_receipt_number boolean;
  v_has_receipt_code   boolean;
  v_max_seq            bigint;
BEGIN
  SELECT EXISTS (
    SELECT 1 FROM information_schema.columns
    WHERE table_schema = 'public' AND table_name = 'invoice_payments' AND column_name = 'receipt_number'
  ) INTO v_has_receipt_number;

  SELECT EXISTS (
    SELECT 1 FROM information_schema.columns
    WHERE table_schema = 'public' AND table_name = 'invoice_payments' AND column_name = 'receipt_code'
  ) INTO v_has_receipt_code;

  IF v_has_receipt_number AND NOT v_has_receipt_code THEN
    ALTER TABLE public.invoice_payments RENAME COLUMN receipt_number TO receipt_code;
  ELSIF NOT v_has_receipt_code THEN
    ALTER TABLE public.invoice_payments ADD COLUMN receipt_code text;
  ELSIF v_has_receipt_number AND v_has_receipt_code THEN
    UPDATE public.invoice_payments
    SET receipt_code = receipt_number
    WHERE receipt_code IS NULL AND receipt_number IS NOT NULL;
  END IF;

  -- Ensure sequence exists and is synced >= max existing suffix
  CREATE SEQUENCE IF NOT EXISTS public.receipt_code_seq START WITH 1 INCREMENT BY 1;

  SELECT COALESCE(MAX((regexp_match(receipt_code, '(\d+)$'))[1]::bigint), 0)
  INTO v_max_seq
  FROM public.invoice_payments
  WHERE receipt_code IS NOT NULL;

  IF v_max_seq > 0 THEN
    PERFORM setval('public.receipt_code_seq', GREATEST(v_max_seq, 1), true);
  END IF;
END $$;

DROP TRIGGER IF EXISTS trg_invoice_payments_set_receipt_number ON public.invoice_payments;
DROP TRIGGER IF EXISTS trg_invoice_payments_set_receipt_code ON public.invoice_payments;
DROP INDEX IF EXISTS public.idx_invoice_payments_receipt_number_unique;

CREATE UNIQUE INDEX IF NOT EXISTS idx_invoice_payments_receipt_code_unique
  ON public.invoice_payments (receipt_code)
  WHERE receipt_code IS NOT NULL;

CREATE OR REPLACE FUNCTION public.generate_receipt_code(p_ts timestamp with time zone DEFAULT now())
RETURNS text
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public, pg_temp
AS $function$
DECLARE
  v_ist       timestamp;
  v_month     int;
  v_year      int;
  v_fy_start  int;
  v_fy_label  text;
  v_next_val  bigint;
BEGIN
  v_ist := COALESCE(p_ts, now()) AT TIME ZONE 'Asia/Kolkata';
  v_month := EXTRACT(MONTH FROM v_ist)::int;
  v_year := EXTRACT(YEAR FROM v_ist)::int;

  IF v_month >= 4 THEN
    v_fy_start := v_year;
  ELSE
    v_fy_start := v_year - 1;
  END IF;

  v_fy_label := v_fy_start::text || '-' || right((v_fy_start + 1)::text, 2);
  v_next_val := nextval('public.receipt_code_seq');

  RETURN 'RCPT/' || v_fy_label || '/' || lpad(v_next_val::text, 4, '0');
END;
$function$;

REVOKE ALL ON FUNCTION public.generate_receipt_code(timestamp with time zone) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.generate_receipt_code(timestamp with time zone) TO authenticated, service_role;

CREATE OR REPLACE FUNCTION public.invoice_payments_set_receipt_code()
RETURNS trigger
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public, pg_temp
AS $function$
BEGIN
  IF NEW.receipt_code IS NULL OR btrim(NEW.receipt_code) = '' THEN
    NEW.receipt_code := public.generate_receipt_code(COALESCE(NEW.created_at, now()));
  END IF;
  RETURN NEW;
END;
$function$;

REVOKE ALL ON FUNCTION public.invoice_payments_set_receipt_code() FROM PUBLIC, anon;

CREATE TRIGGER trg_invoice_payments_set_receipt_code
  BEFORE INSERT ON public.invoice_payments
  FOR EACH ROW
  EXECUTE FUNCTION public.invoice_payments_set_receipt_code();

-- Populate any legacy row lacking a receipt_code cleanly (none expected after live inspection)
UPDATE public.invoice_payments
SET receipt_code = public.generate_receipt_code(COALESCE(created_at, now()))
WHERE receipt_code IS NULL OR btrim(receipt_code) = '';

-- Disable wallet deposits at the database layer without dropping customer_wallet_transactions
REVOKE ALL ON FUNCTION public.deposit_to_wallet(uuid, numeric, text, text) FROM PUBLIC, anon, authenticated;
REVOKE ALL ON FUNCTION public.get_customer_wallet_balance(uuid) FROM PUBLIC, anon;


-- ----------------------------------------------------------------------------
-- SECTION 3: Fix #13 & #10 — Payment sync trigger, create_invoice(), backfill, guards
-- ----------------------------------------------------------------------------

-- Keep invoices.amount_paid, status, and paid_at synchronized from invoice_payments
CREATE OR REPLACE FUNCTION public.sync_invoice_payment_totals()
RETURNS trigger
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public, extensions, pg_temp
AS $function$
DECLARE
  v_invoice_id  uuid;
  v_inv         public.invoices%ROWTYPE;
  v_paid_total  numeric;
  v_new_status  text;
BEGIN
  v_invoice_id := COALESCE(NEW.invoice_id, OLD.invoice_id);
  IF v_invoice_id IS NULL THEN
    RETURN COALESCE(NEW, OLD);
  END IF;

  SELECT * INTO v_inv
  FROM public.invoices
  WHERE id = v_invoice_id
  FOR UPDATE;

  IF NOT FOUND THEN
    RETURN COALESCE(NEW, OLD);
  END IF;

  SELECT round(COALESCE(SUM(amount), 0), 2)
  INTO v_paid_total
  FROM public.invoice_payments
  WHERE invoice_id = v_invoice_id;

  IF lower(coalesce(v_inv.status, '')) IN ('cancelled', 'amended') THEN
    v_new_status := lower(v_inv.status);
  ELSIF v_paid_total >= COALESCE(v_inv.grand_total, 0) AND COALESCE(v_inv.grand_total, 0) > 0 THEN
    v_new_status := 'paid';
  ELSIF v_paid_total > 0 THEN
    v_new_status := 'partial';
  ELSIF lower(coalesce(v_inv.status, '')) = 'draft' THEN
    v_new_status := 'draft';
  ELSE
    v_new_status := 'unpaid';
  END IF;

  PERFORM set_config('app.allow_invoice_status_mutation', 'true', true);

  UPDATE public.invoices
  SET amount_paid = v_paid_total,
      status      = v_new_status,
      paid_at     = CASE
                      WHEN v_new_status = 'paid' THEN COALESCE(v_inv.paid_at, now())
                      ELSE NULL
                    END
  WHERE id = v_invoice_id;

  RETURN COALESCE(NEW, OLD);
END;
$function$;

REVOKE ALL ON FUNCTION public.sync_invoice_payment_totals() FROM PUBLIC, anon;

DROP TRIGGER IF EXISTS trg_sync_invoice_payment_totals ON public.invoice_payments;
CREATE TRIGGER trg_sync_invoice_payment_totals
  AFTER INSERT OR UPDATE OR DELETE ON public.invoice_payments
  FOR EACH ROW
  EXECUTE FUNCTION public.sync_invoice_payment_totals();

-- Financial mutation guard & append-only payment trigger (enforced for client sessions)
CREATE OR REPLACE FUNCTION public.guard_invoice_financial_mutations()
RETURNS trigger
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public, pg_temp
AS $function$
BEGIN
  IF current_setting('role', true) = 'service_role'
     OR current_setting('app.allow_invoice_status_mutation', true) = 'true'
     OR public.is_admin() THEN
    RETURN NEW;
  END IF;

  IF NEW.status IS DISTINCT FROM OLD.status
     OR NEW.amount_paid IS DISTINCT FROM OLD.amount_paid
     OR NEW.grand_total IS DISTINCT FROM OLD.grand_total
     OR NEW.subtotal IS DISTINCT FROM OLD.subtotal
     OR NEW.total_cgst IS DISTINCT FROM OLD.total_cgst
     OR NEW.total_sgst IS DISTINCT FROM OLD.total_sgst
     OR NEW.total_igst IS DISTINCT FROM OLD.total_igst
     OR NEW.discount IS DISTINCT FROM OLD.discount
     OR NEW.round_off IS DISTINCT FROM OLD.round_off
     OR NEW.paid_at IS DISTINCT FROM OLD.paid_at THEN
    RAISE EXCEPTION 'FORBIDDEN: Direct writes to invoice status or financial columns are restricted; use the billing RPCs.';
  END IF;

  RETURN NEW;
END;
$function$;

REVOKE ALL ON FUNCTION public.guard_invoice_financial_mutations() FROM PUBLIC, anon;

DROP TRIGGER IF EXISTS trg_guard_invoice_financial_mutations ON public.invoices;
CREATE TRIGGER trg_guard_invoice_financial_mutations
  BEFORE UPDATE ON public.invoices
  FOR EACH ROW
  EXECUTE FUNCTION public.guard_invoice_financial_mutations();

CREATE OR REPLACE FUNCTION public.prevent_invoice_payment_mutation()
RETURNS trigger
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public, pg_temp
AS $function$
BEGIN
  IF current_setting('role', true) = 'service_role'
     OR current_setting('app.allow_invoice_payment_mutation', true) = 'true' THEN
    IF TG_OP = 'DELETE' THEN
      RETURN OLD;
    END IF;
    RETURN NEW;
  END IF;

  RAISE EXCEPTION 'invoice_payments is append-only; recorded payments cannot be modified or deleted.';
END;
$function$;

REVOKE ALL ON FUNCTION public.prevent_invoice_payment_mutation() FROM PUBLIC, anon;

DROP TRIGGER IF EXISTS trg_invoice_payments_append_only ON public.invoice_payments;
CREATE TRIGGER trg_invoice_payments_append_only
  BEFORE UPDATE OR DELETE ON public.invoice_payments
  FOR EACH ROW
  EXECUTE FUNCTION public.prevent_invoice_payment_mutation();

-- Backfill #10 (issued 'draft'/'pending' -> 'unpaid') & #13 (reconcile amount_paid/status)
-- Pause invoice-paid WhatsApp notification triggers during historical backfill in an exception-safe block
DO $$
BEGIN
  ALTER TABLE public.invoices DISABLE TRIGGER trigger_notify_invoice_paid_insert;
  ALTER TABLE public.invoices DISABLE TRIGGER trigger_notify_invoice_paid_update;

  PERFORM set_config('app.allow_invoice_status_mutation', 'true', true);

  -- Step A (#10): Issued bills stored as 'draft' or 'pending' (have items or payment rows) -> 'unpaid'
  UPDATE public.invoices i
  SET status = 'unpaid',
      paid_at = NULL
  WHERE lower(coalesce(i.status, '')) IN ('draft', 'pending')
    AND (
      EXISTS (SELECT 1 FROM public.invoice_items ii WHERE ii.invoice_id = i.id)
      OR EXISTS (SELECT 1 FROM public.invoice_payments ip WHERE ip.invoice_id = i.id)
    );

  -- Step B (#13): Reconcile cached amount_paid, status, and paid_at from invoice_payments truth
  WITH computed AS (
    SELECT
      inv.id,
      round(COALESCE(SUM(ip.amount), 0), 2) AS paid_total,
      MAX(ip.created_at) AS latest_paid_at
    FROM public.invoices inv
    LEFT JOIN public.invoice_payments ip ON ip.invoice_id = inv.id
    WHERE lower(coalesce(inv.status, '')) NOT IN ('cancelled', 'amended')
    GROUP BY inv.id
  )
  UPDATE public.invoices i
  SET amount_paid = c.paid_total,
      status = CASE
        WHEN c.paid_total >= COALESCE(i.grand_total, 0) AND COALESCE(i.grand_total, 0) > 0 THEN 'paid'
        WHEN c.paid_total > 0 THEN 'partial'
        WHEN lower(coalesce(i.status, '')) = 'draft' THEN 'draft'
        ELSE 'unpaid'
      END,
      paid_at = CASE
        WHEN c.paid_total >= COALESCE(i.grand_total, 0) AND COALESCE(i.grand_total, 0) > 0
          THEN COALESCE(i.paid_at, c.latest_paid_at, i.created_at, now())
        ELSE NULL
      END
  FROM computed c
  WHERE i.id = c.id
    AND (
      i.amount_paid IS DISTINCT FROM c.paid_total
      OR lower(coalesce(i.status, '')) IS DISTINCT FROM (
        CASE
          WHEN c.paid_total >= COALESCE(i.grand_total, 0) AND COALESCE(i.grand_total, 0) > 0 THEN 'paid'
          WHEN c.paid_total > 0 THEN 'partial'
          WHEN lower(coalesce(i.status, '')) = 'draft' THEN 'draft'
          ELSE 'unpaid'
        END
      )
    );

  ALTER TABLE public.invoices ENABLE TRIGGER trigger_notify_invoice_paid_insert;
  ALTER TABLE public.invoices ENABLE TRIGGER trigger_notify_invoice_paid_update;
EXCEPTION WHEN OTHERS THEN
  ALTER TABLE public.invoices ENABLE TRIGGER trigger_notify_invoice_paid_insert;
  ALTER TABLE public.invoices ENABLE TRIGGER trigger_notify_invoice_paid_update;
  RAISE;
END $$;


-- ----------------------------------------------------------------------------
-- SECTION 4: RPC Updates — create_invoice, update_invoice, create_revised_invoice,
--            record_installment_payment, cancel_invoice, get_pending_invoices,
--            get_customer_ledger
-- ----------------------------------------------------------------------------

-- 4.1 create_invoice(): persists amount_paid/status/paid_at, supports 'draft' (unissued), defaults unpaid to 'unpaid'
CREATE OR REPLACE FUNCTION public.create_invoice(
  p_customer_name    text,
  p_customer_id      uuid,
  p_customer_contact text DEFAULT NULL::text,
  p_customer_email   text DEFAULT NULL::text,
  p_customer_gstin   text DEFAULT NULL::text,
  p_customer_address text DEFAULT NULL::text,
  p_tax_regime       text DEFAULT 'intra_state'::text,
  p_items            jsonb DEFAULT '[]'::jsonb,
  p_discount         numeric DEFAULT 0,
  p_payment_method   text DEFAULT 'Cash'::text,
  p_status           text DEFAULT 'paid'::text,
  p_notes            text DEFAULT NULL::text,
  p_job_id           uuid DEFAULT NULL::uuid,
  p_amount_paid      numeric DEFAULT NULL::numeric
)
RETURNS jsonb
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public, extensions, pg_temp
AS $function$
DECLARE
  v_invoice_id      uuid;
  v_inv_id          uuid;
  v_current_stock   numeric;
  v_invoice_code    text;
  v_item            jsonb;
  v_product_id      uuid;
  v_item_name       text;
  v_quantity        numeric;
  v_selling_rate    numeric;
  v_selling_amount  numeric;
  v_serial_number   text;
  v_hsn_code        text;
  v_tax_percent     numeric;
  v_cgst_rate       numeric;
  v_sgst_rate       numeric;
  v_igst_rate       numeric;
  v_tax_mode        text;
  v_line_total      numeric;
  v_taxable         numeric;
  v_cgst_amt        numeric;
  v_sgst_amt        numeric;
  v_igst_amt        numeric;
  v_subtotal        numeric := 0;
  v_total_cgst      numeric := 0;
  v_total_sgst      numeric := 0;
  v_total_igst      numeric := 0;
  v_total_tax       numeric;
  v_grand_total     numeric;
  v_round_off       numeric;
  v_purchase_rate   numeric;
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

  SELECT EXISTS(SELECT 1 FROM public.customers WHERE id = p_customer_id)
    INTO v_customer_exists;
  IF NOT v_customer_exists THEN
    RAISE EXCEPTION 'Customer with id % does not exist.', p_customer_id;
  END IF;

  IF coalesce(p_discount, 0) < 0 THEN
    RAISE EXCEPTION 'INVALID_DISCOUNT: Discount cannot be negative (received %)', p_discount;
  END IF;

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

  v_norm_regime := CASE lower(COALESCE(p_tax_regime, 'intra_state'))
    WHEN 'inter_state' THEN 'inter_state'
    ELSE 'intra_state'
  END;

  PERFORM set_config('app.allow_invoice_status_mutation', 'true', true);

  v_invoice_code := public.generate_invoice_code();

  -- Insert initial invoice header in temporary status; notification trigger fires once after items & totals are finalized
  INSERT INTO public.invoices (
    invoice_code, customer_id, customer_name, customer_contact, customer_email,
    customer_gstin, customer_address, tax_regime,
    subtotal, total_cgst, total_sgst, total_igst,
    discount, round_off, grand_total, amount_paid,
    payment_method, status, notes, job_id, created_by, paid_at
  ) VALUES (
    v_invoice_code, p_customer_id, p_customer_name, p_customer_contact, p_customer_email,
    p_customer_gstin, p_customer_address, v_norm_regime,
    0, 0, 0, 0,
    COALESCE(p_discount, 0), 0, 0, 0,
    v_norm_payment,
    CASE WHEN v_req_status = 'draft' THEN 'draft' ELSE 'unpaid' END,
    p_notes, p_job_id, auth.uid(), NULL
  )
  RETURNING id INTO v_invoice_id;

  FOR v_item IN SELECT * FROM jsonb_array_elements(p_items) LOOP
    v_product_id     := nullif((v_item->>'product_id'), '')::uuid;
    v_item_name      := COALESCE(v_item->>'item_name', 'Item');
    v_quantity       := COALESCE((v_item->>'quantity')::numeric, 1);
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

      IF v_selling_rate IS NULL AND v_selling_amount IS NOT NULL THEN
        v_selling_rate := v_selling_amount / NULLIF(v_quantity, 0);
      ELSIF v_selling_rate IS NOT NULL AND v_selling_amount IS NULL THEN
        v_selling_amount := v_selling_rate * v_quantity;
      ELSIF v_selling_rate IS NULL AND v_selling_amount IS NULL THEN
        v_selling_rate := COALESCE(v_purchase_rate, 0);
        v_selling_amount := v_selling_rate * v_quantity;
      END IF;
    ELSE
      IF v_selling_rate IS NULL AND v_selling_amount IS NOT NULL THEN
        v_selling_rate := v_selling_amount / NULLIF(v_quantity, 0);
      ELSIF v_selling_rate IS NOT NULL AND v_selling_amount IS NULL THEN
        v_selling_amount := v_selling_rate * v_quantity;
      ELSIF v_selling_rate IS NULL AND v_selling_amount IS NULL THEN
        v_selling_rate := 0;
        v_selling_amount := 0;
      END IF;
    END IF;

    v_selling_amount := COALESCE(v_selling_amount, COALESCE(v_selling_rate, 0) * v_quantity);
    IF v_norm_regime = 'intra_state' THEN
      v_cgst_rate := round(v_tax_percent / 2.0, 2);
      v_sgst_rate := round(v_tax_percent / 2.0, 2);
      v_igst_rate := 0;
    ELSE
      v_cgst_rate := 0;
      v_sgst_rate := 0;
      v_igst_rate := v_tax_percent;
    END IF;

    IF v_tax_mode = 'inclusive' THEN
      v_line_total := v_selling_amount;
      v_taxable    := v_line_total / (1 + (v_tax_percent / 100.0));
      IF v_norm_regime = 'intra_state' THEN
        v_cgst_amt := (v_line_total - v_taxable) / 2.0;
        v_sgst_amt := v_cgst_amt;
        v_igst_amt := 0;
      ELSE
        v_cgst_amt := 0;
        v_sgst_amt := 0;
        v_igst_amt := v_line_total - v_taxable;
      END IF;
    ELSE
      v_taxable := v_selling_amount;
      IF v_norm_regime = 'intra_state' THEN
        v_cgst_amt := v_taxable * (v_cgst_rate / 100.0);
        v_sgst_amt := v_taxable * (v_sgst_rate / 100.0);
        v_igst_amt := 0;
      ELSE
        v_cgst_amt := 0;
        v_sgst_amt := 0;
        v_igst_amt := v_taxable * (v_igst_rate / 100.0);
      END IF;
      v_line_total := v_taxable + v_cgst_amt + v_sgst_amt + v_igst_amt;
    END IF;

    v_subtotal   := v_subtotal   + v_taxable;
    v_total_cgst := v_total_cgst + v_cgst_amt;
    v_total_sgst := v_total_sgst + v_sgst_amt;
    v_total_igst := v_total_igst + v_igst_amt;

    INSERT INTO public.invoice_items (
      invoice_id, product_id, item_name, quantity, selling_rate,
      serial_number, hsn_code, tax_mode, tax_percent,
      cgst_rate, sgst_rate, igst_rate,
      taxable_amount, cgst_amount, sgst_amount, igst_amount, total_amount
    ) VALUES (
      v_invoice_id, v_product_id, v_item_name, v_quantity, COALESCE(v_selling_rate, 0),
      v_serial_number, v_hsn_code, v_tax_mode, v_tax_percent,
      v_cgst_rate, v_sgst_rate, v_igst_rate,
      round(v_taxable, 2), round(v_cgst_amt, 2), round(v_sgst_amt, 2), round(v_igst_amt, 2),
      round(v_line_total, 2)
    );

    -- Deduct inventory only for issued bills ('draft' = unissued quote/draft: no stock deduction)
    IF v_req_status <> 'draft' AND v_product_id IS NOT NULL THEN
      SELECT id, quantity INTO v_inv_id, v_current_stock
      FROM public.inventory
      WHERE product_id = v_product_id
      FOR UPDATE;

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
          inventory_id, transaction_type, quantity,
          reference_note, created_by, serial_numbers
        ) VALUES (
          v_inv_id, 'OUT', v_quantity,
          'Sold via invoice ' || v_invoice_code, auth.uid(), v_serial_number
        );
      END IF;
    END IF;
  END LOOP;

  v_total_tax := v_total_cgst + v_total_sgst + v_total_igst;

  IF COALESCE(p_discount, 0) > (v_subtotal + v_total_tax) THEN
    RAISE EXCEPTION 'DISCOUNT_EXCEEDS_TOTAL: Discount (%) cannot exceed invoice subtotal + tax (%)',
      p_discount, round(v_subtotal + v_total_tax, 2);
  END IF;

  v_grand_total := round(v_subtotal + v_total_tax - COALESCE(p_discount, 0));
  v_round_off   := v_grand_total - (v_subtotal + v_total_tax - COALESCE(p_discount, 0));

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
  SET subtotal    = round(v_subtotal, 2),
      total_cgst  = round(v_total_cgst, 2),
      total_sgst  = round(v_total_sgst, 2),
      total_igst  = round(v_total_igst, 2),
      grand_total = v_grand_total,
      round_off   = round(v_round_off, 2),
      amount_paid = v_amount_paid,
      status      = v_final_status,
      paid_at     = v_paid_at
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
    'invoice_id',   v_invoice_id,
    'invoice_code', v_invoice_code,
    'subtotal',     round(v_subtotal, 2),
    'total_cgst',   round(v_total_cgst, 2),
    'total_sgst',   round(v_total_sgst, 2),
    'total_igst',   round(v_total_igst, 2),
    'grand_total',  v_grand_total,
    'amount_paid',  v_amount_paid,
    'round_off',    round(v_round_off, 2),
    'status',       v_final_status
  );
END;
$function$;

REVOKE ALL ON FUNCTION public.create_invoice(
  text, uuid, text, text, text, text, text, jsonb, numeric, text, text, text, uuid, numeric
) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.create_invoice(
  text, uuid, text, text, text, text, text, jsonb, numeric, text, text, text, uuid, numeric
) TO authenticated, service_role;


-- 4.2 update_invoice(): products.hsn_sac/tax cols + block 'amended'/'cancelled' + draft transition safety
CREATE OR REPLACE FUNCTION public.update_invoice(
  p_invoice_id       uuid,
  p_customer_name    text,
  p_customer_id      uuid,
  p_customer_contact text DEFAULT NULL::text,
  p_customer_email   text DEFAULT NULL::text,
  p_customer_gstin   text DEFAULT NULL::text,
  p_customer_address text DEFAULT NULL::text,
  p_tax_regime       text DEFAULT 'intra_state'::text,
  p_items            jsonb DEFAULT '[]'::jsonb,
  p_discount         numeric DEFAULT 0,
  p_payment_method   text DEFAULT 'Cash'::text,
  p_status           text DEFAULT NULL::text,
  p_notes            text DEFAULT NULL::text,
  p_amount_paid      numeric DEFAULT NULL::numeric
)
RETURNS jsonb
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public, extensions, pg_temp
AS $function$
DECLARE
  v_existing_status   text;
  v_existing_paid_at  timestamptz;
  v_existing_amount   numeric;
  v_invoice_code      text;
  v_current_stock     numeric;
  v_item              jsonb;
  v_product_id        uuid;
  v_item_name         text;
  v_quantity          numeric;
  v_selling_rate      numeric;
  v_selling_amount    numeric;
  v_serial_number     text;
  v_hsn_code          text;
  v_tax_percent       numeric;
  v_tax_mode          text;
  v_cgst_rate         numeric;
  v_sgst_rate         numeric;
  v_igst_rate         numeric;
  v_taxable           numeric;
  v_cgst_amt          numeric;
  v_sgst_amt          numeric;
  v_igst_amt          numeric;
  v_line_total        numeric;
  v_subtotal          numeric := 0;
  v_total_cgst        numeric := 0;
  v_total_sgst        numeric := 0;
  v_total_igst        numeric := 0;
  v_total_tax         numeric;
  v_grand_total       numeric;
  v_round_off         numeric;
  v_inv_id            uuid;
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
    FROM public.invoices
   WHERE id = p_invoice_id
   FOR UPDATE;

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
    SELECT EXISTS(SELECT 1 FROM public.customers WHERE id = p_customer_id)
      INTO v_customer_exists;
    IF NOT v_customer_exists THEN
      RAISE EXCEPTION 'Customer with id % does not exist.', p_customer_id;
    END IF;
  END IF;

  IF coalesce(p_discount, 0) < 0 THEN
    RAISE EXCEPTION 'INVALID_DISCOUNT: Discount cannot be negative (received %)', p_discount;
  END IF;

  PERFORM set_config('app.allow_invoice_status_mutation', 'true', true);
  PERFORM set_config('app.allow_invoice_item_mutation', 'true', true);

  -- Only reverse previous inventory deductions if the existing invoice was NOT an unissued draft
  IF lower(coalesce(v_existing_status, '')) <> 'draft' THEN
    FOR v_old_product_id, v_old_quantity IN
      SELECT product_id, quantity
        FROM public.invoice_items
       WHERE invoice_id = p_invoice_id
         AND product_id IS NOT NULL
    LOOP
      SELECT id INTO v_old_inv_id
        FROM public.inventory
       WHERE product_id = v_old_product_id
       FOR UPDATE;

      IF v_old_inv_id IS NOT NULL THEN
        UPDATE public.inventory
           SET quantity        = quantity + v_old_quantity,
               quantity_cached = quantity_cached + v_old_quantity,
               stock_quantity  = stock_quantity + v_old_quantity,
               last_updated    = now(),
               updated_at      = now()
         WHERE id = v_old_inv_id;

        INSERT INTO public.inventory_transactions (
          inventory_id, transaction_type, quantity,
          reference_note, created_by
        ) VALUES (
          v_old_inv_id, 'IN', v_old_quantity,
          'Invoice edit restock: ' || v_invoice_code, auth.uid()
        );
      END IF;
    END LOOP;
  END IF;

  DELETE FROM public.invoice_items WHERE invoice_id = p_invoice_id;

  v_norm_payment := CASE lower(COALESCE(p_payment_method, 'Cash'))
    WHEN 'cash'          THEN 'Cash'
    WHEN 'card'          THEN 'Card'
    WHEN 'upi'           THEN 'UPI'
    WHEN 'bank transfer' THEN 'Bank Transfer'
    ELSE p_payment_method
  END;

  v_norm_regime := CASE lower(COALESCE(p_tax_regime, 'intra_state'))
    WHEN 'inter_state' THEN 'inter_state'
    ELSE 'intra_state'
  END;

  -- Determine target status early so stock deduction honors 'draft' vs issued status
  SELECT COALESCE(SUM(amount), 0) INTO v_existing_amount
  FROM public.invoice_payments WHERE invoice_id = p_invoice_id;

  v_amount_paid := round(GREATEST(0, COALESCE(p_amount_paid, v_existing_amount, 0)), 2);

  v_norm_status := CASE
    WHEN lower(coalesce(p_status, '')) = 'draft' AND v_amount_paid = 0 THEN 'draft'
    WHEN lower(coalesce(p_status, '')) = 'pending' THEN 'unpaid'
    WHEN p_status IS NOT NULL THEN lower(p_status)
    WHEN v_amount_paid > 0 THEN 'partial'
    WHEN lower(coalesce(v_existing_status, '')) = 'draft' THEN 'draft'
    ELSE 'unpaid'
  END;

  FOR v_item IN SELECT * FROM jsonb_array_elements(p_items)
  LOOP
    v_product_id     := CASE WHEN (v_item->>'product_id') IS NOT NULL AND (v_item->>'product_id') <> ''
                             THEN (v_item->>'product_id')::uuid ELSE NULL END;
    v_item_name      := coalesce(trim(v_item->>'item_name'), 'Item');
    v_quantity       := coalesce((v_item->>'quantity')::numeric, 1);
    v_selling_rate   := coalesce((v_item->>'selling_rate')::numeric, (v_item->>'unit_price')::numeric, 0);
    v_selling_amount := v_quantity * v_selling_rate;
    v_serial_number  := NULLIF(trim(coalesce(v_item->>'serial_number', '')), '');
    v_hsn_code       := NULLIF(trim(coalesce(v_item->>'hsn_code', '')), '');
    v_tax_percent    := coalesce((v_item->>'tax_percent')::numeric, 18);
    v_tax_mode       := coalesce(v_item->>'tax_mode', 'exclusive');

    IF v_product_id IS NOT NULL THEN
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
      v_tax_percent := coalesce(v_tax_percent, 18);
    END IF;

    IF v_tax_mode = 'inclusive' THEN
      v_taxable := v_selling_amount / (1 + (v_tax_percent / 100.0));
    ELSE
      v_taxable := v_selling_amount;
    END IF;

    IF v_norm_regime = 'inter_state' THEN
      v_cgst_rate := 0;
      v_sgst_rate := 0;
      v_igst_rate := v_tax_percent;
      v_cgst_amt  := 0;
      v_sgst_amt  := 0;
      v_igst_amt  := round(v_taxable * (v_igst_rate / 100.0), 2);
    ELSE
      v_cgst_rate := round(v_tax_percent / 2.0, 2);
      v_sgst_rate := round(v_tax_percent / 2.0, 2);
      v_igst_rate := 0;
      v_cgst_amt  := round(v_taxable * (v_cgst_rate / 100.0), 2);
      v_sgst_amt  := round(v_taxable * (v_sgst_rate / 100.0), 2);
      v_igst_amt  := 0;
    END IF;

    v_line_total := v_taxable + v_cgst_amt + v_sgst_amt + v_igst_amt;
    v_subtotal   := v_subtotal + v_taxable;
    v_total_cgst := v_total_cgst + v_cgst_amt;
    v_total_sgst := v_total_sgst + v_sgst_amt;
    v_total_igst := v_total_igst + v_igst_amt;

    INSERT INTO public.invoice_items (
      invoice_id, product_id, item_name, quantity, selling_rate,
      serial_number, hsn_code, tax_mode, tax_percent,
      cgst_rate, sgst_rate, igst_rate,
      taxable_amount, cgst_amount, sgst_amount, igst_amount, total_amount
    ) VALUES (
      p_invoice_id, v_product_id, v_item_name, v_quantity, v_selling_rate,
      v_serial_number, v_hsn_code, v_tax_mode, v_tax_percent,
      v_cgst_rate, v_sgst_rate, v_igst_rate,
      round(v_taxable, 2), round(v_cgst_amt, 2), round(v_sgst_amt, 2), round(v_igst_amt, 2),
      round(v_line_total, 2)
    );

    IF v_norm_status <> 'draft' AND v_product_id IS NOT NULL THEN
      SELECT id, quantity INTO v_inv_id, v_current_stock
      FROM public.inventory
      WHERE product_id = v_product_id
      FOR UPDATE;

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
          inventory_id, transaction_type, quantity,
          reference_note, created_by, serial_numbers
        ) VALUES (
          v_inv_id, 'OUT', v_quantity,
          'Sold via invoice edit ' || v_invoice_code, auth.uid(), v_serial_number
        );
      END IF;
    END IF;
  END LOOP;

  v_total_tax := v_total_cgst + v_total_sgst + v_total_igst;

  IF COALESCE(p_discount, 0) > (v_subtotal + v_total_tax) THEN
    RAISE EXCEPTION 'DISCOUNT_EXCEEDS_TOTAL: Discount (%) cannot exceed invoice subtotal + tax (%)',
      p_discount, round(v_subtotal + v_total_tax, 2);
  END IF;

  v_grand_total := round(v_subtotal + v_total_tax - COALESCE(p_discount, 0));
  v_round_off   := v_grand_total - (v_subtotal + v_total_tax - COALESCE(p_discount, 0));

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
         subtotal         = round(v_subtotal, 2),
         total_cgst       = round(v_total_cgst, 2),
         total_sgst       = round(v_total_sgst, 2),
         total_igst       = round(v_total_igst, 2),
         discount         = COALESCE(p_discount, 0),
         round_off        = round(v_round_off, 2),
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
    'invoice_id',   p_invoice_id,
    'invoice_code', v_invoice_code,
    'grand_total',  v_grand_total,
    'amount_paid',  v_amount_paid,
    'status',       v_norm_status
  );
END;
$function$;

REVOKE ALL ON FUNCTION public.update_invoice(
  uuid, text, uuid, text, text, text, text, text, jsonb, numeric, text, text, text, numeric
) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.update_invoice(
  uuid, text, uuid, text, text, text, text, text, jsonb, numeric, text, text, text, numeric
) TO authenticated, service_role;


-- 4.3 create_revised_invoice(): omits GENERATED total_tax + products.hsn_sac/tax cols + 'unpaid' default
CREATE OR REPLACE FUNCTION public.create_revised_invoice(
  p_original_invoice_id uuid,
  p_items               jsonb    DEFAULT '[]'::jsonb,
  p_discount            numeric  DEFAULT 0,
  p_payment_method      text     DEFAULT 'Cash',
  p_notes               text     DEFAULT NULL
)
RETURNS jsonb
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public, extensions, pg_temp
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
  v_item              jsonb;
  v_product_id        uuid;
  v_item_name         text;
  v_quantity          numeric;
  v_selling_rate      numeric;
  v_selling_amount    numeric;
  v_serial_number     text;
  v_hsn_code          text;
  v_tax_percent       numeric;
  v_tax_mode          text;
  v_cgst_rate         numeric;
  v_sgst_rate         numeric;
  v_igst_rate         numeric;
  v_taxable           numeric;
  v_cgst_amt          numeric;
  v_sgst_amt          numeric;
  v_igst_amt          numeric;
  v_line_total        numeric;
  v_subtotal          numeric := 0;
  v_total_cgst        numeric := 0;
  v_total_sgst        numeric := 0;
  v_total_igst        numeric := 0;
  v_total_tax         numeric;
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

  SELECT * INTO v_orig
  FROM public.invoices
  WHERE id = p_original_invoice_id
  FOR UPDATE;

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

  SELECT count(*) INTO v_rev_count
  FROM public.invoices
  WHERE invoice_code LIKE v_base_code || '-R%';

  v_rev_code := v_base_code || '-R' || (v_rev_count + 1);

  -- Reverse original inventory deductions (restock)
  FOR v_old_product_id, v_old_quantity IN
    SELECT product_id, quantity
    FROM public.invoice_items
    WHERE invoice_id = p_original_invoice_id
      AND product_id IS NOT NULL
  LOOP
    SELECT id INTO v_old_inv_id
    FROM public.inventory
    WHERE product_id = v_old_product_id
    FOR UPDATE;

    IF v_old_inv_id IS NOT NULL THEN
      UPDATE public.inventory
      SET quantity        = quantity + v_old_quantity,
          quantity_cached = quantity_cached + v_old_quantity,
          stock_quantity  = stock_quantity + v_old_quantity,
          last_updated    = now(),
          updated_at      = now()
      WHERE id = v_old_inv_id;

      INSERT INTO public.inventory_transactions (
        inventory_id, transaction_type, quantity,
        reference_note, created_by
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

  v_norm_regime := CASE lower(COALESCE(v_orig.tax_regime, 'intra_state'))
    WHEN 'inter_state' THEN 'inter_state'
    ELSE 'intra_state'
  END;

  -- Insert revision header placeholder (total_tax is GENERATED ALWAYS; status starts as 'unpaid')
  INSERT INTO public.invoices (
    id, invoice_code, job_id, customer_name, customer_id, customer_contact,
    customer_email, customer_gstin, customer_address, tax_regime, subtotal,
    total_cgst, total_sgst, total_igst, discount, round_off,
    grand_total, amount_paid, payment_method, status, notes, created_by,
    parent_invoice_id, is_revision, revision_number, created_at, updated_at
  ) VALUES (
    v_new_invoice_id, v_rev_code, v_orig.job_id, v_orig.customer_name, v_orig.customer_id,
    v_orig.customer_contact, v_orig.customer_email, v_orig.customer_gstin, v_orig.customer_address,
    v_norm_regime, 0, 0, 0, 0, COALESCE(p_discount, 0), 0, 0, 0,
    v_norm_payment, 'unpaid',
    COALESCE(p_notes, '') || ' (Revision of ' || v_orig.invoice_code || ')',
    auth.uid(), v_orig.id, true, v_rev_count + 1, now(), now()
  );

  FOR v_item IN SELECT * FROM jsonb_array_elements(p_items)
  LOOP
    v_product_id     := CASE WHEN (v_item->>'product_id') IS NOT NULL AND (v_item->>'product_id') <> ''
                             THEN (v_item->>'product_id')::uuid ELSE NULL END;
    v_item_name      := coalesce(trim(v_item->>'item_name'), 'Item');
    v_quantity       := coalesce((v_item->>'quantity')::numeric, 1);
    v_selling_rate   := coalesce((v_item->>'selling_rate')::numeric, (v_item->>'unit_price')::numeric, 0);
    v_selling_amount := v_quantity * v_selling_rate;
    v_serial_number  := NULLIF(trim(coalesce(v_item->>'serial_number', '')), '');
    v_hsn_code       := NULLIF(trim(coalesce(v_item->>'hsn_code', '')), '');
    v_tax_percent    := coalesce((v_item->>'tax_percent')::numeric, 18);
    v_tax_mode       := coalesce(v_item->>'tax_mode', 'exclusive');

    IF v_product_id IS NOT NULL THEN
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
      v_tax_percent := coalesce(v_tax_percent, 18);
    END IF;

    IF v_tax_mode = 'inclusive' THEN
      v_taxable := v_selling_amount / (1 + (v_tax_percent / 100.0));
    ELSE
      v_taxable := v_selling_amount;
    END IF;

    IF v_norm_regime = 'inter_state' THEN
      v_cgst_rate := 0;
      v_sgst_rate := 0;
      v_igst_rate := v_tax_percent;
      v_cgst_amt  := 0;
      v_sgst_amt  := 0;
      v_igst_amt  := round(v_taxable * (v_igst_rate / 100.0), 2);
    ELSE
      v_cgst_rate := round(v_tax_percent / 2.0, 2);
      v_sgst_rate := round(v_tax_percent / 2.0, 2);
      v_igst_rate := 0;
      v_cgst_amt  := round(v_taxable * (v_cgst_rate / 100.0), 2);
      v_sgst_amt  := round(v_taxable * (v_sgst_rate / 100.0), 2);
      v_igst_amt  := 0;
    END IF;

    v_line_total := v_taxable + v_cgst_amt + v_sgst_amt + v_igst_amt;
    v_subtotal   := v_subtotal + v_taxable;
    v_total_cgst := v_total_cgst + v_cgst_amt;
    v_total_sgst := v_total_sgst + v_sgst_amt;
    v_total_igst := v_total_igst + v_igst_amt;

    INSERT INTO public.invoice_items (
      invoice_id, product_id, item_name, quantity, selling_rate,
      serial_number, hsn_code, tax_mode, tax_percent,
      cgst_rate, sgst_rate, igst_rate,
      taxable_amount, cgst_amount, sgst_amount, igst_amount, total_amount
    ) VALUES (
      v_new_invoice_id, v_product_id, v_item_name, v_quantity, v_selling_rate,
      v_serial_number, v_hsn_code, v_tax_mode, v_tax_percent,
      v_cgst_rate, v_sgst_rate, v_igst_rate,
      round(v_taxable, 2), round(v_cgst_amt, 2), round(v_sgst_amt, 2), round(v_igst_amt, 2),
      round(v_line_total, 2)
    );

    IF v_product_id IS NOT NULL THEN
      SELECT id, quantity INTO v_inv_id, v_current_stock
      FROM public.inventory
      WHERE product_id = v_product_id
      FOR UPDATE;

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
          inventory_id, transaction_type, quantity,
          reference_note, created_by, serial_numbers
        ) VALUES (
          v_inv_id, 'OUT', v_quantity,
          'Sold via invoice revision ' || v_rev_code, auth.uid(), v_serial_number
        );
      END IF;
    END IF;
  END LOOP;

  v_total_tax   := v_total_cgst + v_total_sgst + v_total_igst;
  v_grand_total := round(v_subtotal + v_total_tax - COALESCE(p_discount, 0));
  v_round_off   := v_grand_total - (v_subtotal + v_total_tax - COALESCE(p_discount, 0));

  -- Transfer verified payment rows from original amended invoice to the revision
  -- so sync triggers, pending balances, and ledger stay aligned while preserving receipt codes
  PERFORM set_config('app.allow_invoice_payment_mutation', 'true', true);

  UPDATE public.invoice_payments
  SET invoice_id = v_new_invoice_id
  WHERE invoice_id = p_original_invoice_id;

  SELECT round(COALESCE(SUM(amount), 0), 2)
  INTO v_carried_payment
  FROM public.invoice_payments
  WHERE invoice_id = v_new_invoice_id;

  v_carried_payment := GREATEST(v_carried_payment, COALESCE(v_orig.amount_paid, 0));

  IF v_carried_payment >= v_grand_total AND v_grand_total > 0 THEN
    v_new_status := 'paid';
  ELSIF v_carried_payment > 0 THEN
    v_new_status := 'partial';
  ELSE
    v_new_status := 'unpaid';
  END IF;

  -- Mark original invoice as amended first (and clear its carried payment cache)
  UPDATE public.invoices
  SET status      = 'amended',
      amount_paid = 0,
      paid_at     = NULL,
      notes       = COALESCE(notes, '') || E'\n[Amended]: Replaced by revision ' || v_rev_code || ' on ' || to_char(now() AT TIME ZONE 'Asia/Kolkata', 'YYYY-MM-DD HH24:MI:SS IST'),
      updated_at  = now()
  WHERE id = p_original_invoice_id;

  UPDATE public.invoices
  SET subtotal       = round(v_subtotal, 2),
      total_cgst     = round(v_total_cgst, 2),
      total_sgst     = round(v_total_sgst, 2),
      total_igst     = round(v_total_igst, 2),
      discount       = COALESCE(p_discount, 0),
      round_off      = round(v_round_off, 2),
      grand_total    = v_grand_total,
      amount_paid    = v_carried_payment,
      status         = v_new_status,
      paid_at        = CASE WHEN v_new_status = 'paid' THEN now() ELSE NULL END,
      updated_at     = now()
  WHERE id = v_new_invoice_id;

  RETURN jsonb_build_object(
    'success', true,
    'new_invoice_id', v_new_invoice_id,
    'new_invoice_code', v_rev_code,
    'original_invoice_code', v_orig.invoice_code,
    'grand_total', v_grand_total,
    'amount_paid', v_carried_payment,
    'status', v_new_status
  );
END;
$function$;

REVOKE ALL ON FUNCTION public.create_revised_invoice(uuid, jsonb, numeric, text, text) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.create_revised_invoice(uuid, jsonb, numeric, text, text) TO authenticated, service_role;


-- 4.4 record_installment_payment(): blocks cancelled/amended/draft, removes wallet handling, returns receipt_code & balances
CREATE OR REPLACE FUNCTION public.record_installment_payment(
  p_invoice_id          uuid,
  p_cash_amount         numeric,
  p_payment_method      text DEFAULT 'Cash'::text,
  p_reference_number    text DEFAULT NULL::text,
  p_notes               text DEFAULT NULL::text,
  p_apply_wallet_amount numeric DEFAULT 0
)
RETURNS jsonb
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public, extensions, pg_temp
AS $function$
DECLARE
  v_caller_role         text;
  v_caller_active       boolean;
  v_invoice             public.invoices%ROWTYPE;
  v_customer_id         uuid;
  v_grand_total         numeric;
  v_current_paid        numeric;
  v_balance_before      numeric;
  v_total_tendered      numeric;
  v_new_paid_total      numeric;
  v_new_status          text;
  v_norm_payment        text;
  v_cash_row_id         uuid;
  v_cash_receipt_code   text;
  v_cash_created_at     timestamptz;
  v_paid_at             timestamptz;
BEGIN
  IF auth.uid() IS NULL THEN
    RAISE EXCEPTION 'Unauthorized';
  END IF;

  SELECT role, is_active INTO v_caller_role, v_caller_active
    FROM public.users WHERE id = auth.uid();

  IF v_caller_active IS NOT TRUE THEN
    RAISE EXCEPTION 'Forbidden: inactive account';
  END IF;

  IF v_caller_role NOT IN ('admin', 'receptionist') THEN
    RAISE EXCEPTION 'Forbidden: only admin and receptionist can record payments';
  END IF;

  IF p_invoice_id IS NULL THEN
    RAISE EXCEPTION 'invoice_id is required';
  END IF;

  IF COALESCE(p_apply_wallet_amount, 0) > 0 OR lower(COALESCE(p_payment_method, '')) = 'wallet' THEN
    RAISE EXCEPTION 'Customer wallet is disabled. Please record Cash, Card, UPI, or Bank Transfer.';
  END IF;

  IF p_cash_amount IS NULL OR round(p_cash_amount, 2) <= 0 THEN
    RAISE EXCEPTION 'Payment amount must be greater than 0';
  END IF;

  SELECT * INTO v_invoice
    FROM public.invoices
    WHERE id = p_invoice_id
    FOR UPDATE;

  IF NOT FOUND THEN
    RAISE EXCEPTION 'Invoice % not found', p_invoice_id;
  END IF;

  IF lower(coalesce(v_invoice.status, '')) = 'cancelled' THEN
    RAISE EXCEPTION 'Cannot record payment on a cancelled invoice';
  END IF;

  IF lower(coalesce(v_invoice.status, '')) = 'amended' THEN
    RAISE EXCEPTION 'Cannot record payment on an amended invoice; record payments on the revised invoice instead.';
  END IF;

  IF lower(coalesce(v_invoice.status, '')) = 'draft' THEN
    RAISE EXCEPTION 'Cannot record payment on an unissued draft invoice; finalize/issue the invoice first.';
  END IF;

  v_customer_id := v_invoice.customer_id;
  v_grand_total := COALESCE(v_invoice.grand_total, 0);

  SELECT round(COALESCE(SUM(amount), 0), 2)
    INTO v_current_paid
    FROM public.invoice_payments
    WHERE invoice_id = p_invoice_id;

  v_balance_before := round(v_grand_total - v_current_paid, 2);

  IF v_balance_before <= 0 THEN
    RAISE EXCEPTION 'Invoice % is already fully paid (balance = 0)', v_invoice.invoice_code;
  END IF;

  v_total_tendered := round(p_cash_amount, 2);

  IF v_total_tendered > v_balance_before THEN
    RAISE EXCEPTION 'Total tendered (%) exceeds remaining balance (%) on invoice %',
      v_total_tendered, v_balance_before, v_invoice.invoice_code;
  END IF;

  v_norm_payment := CASE lower(COALESCE(p_payment_method, 'Cash'))
    WHEN 'cash'          THEN 'Cash'
    WHEN 'card'          THEN 'Card'
    WHEN 'upi'           THEN 'UPI'
    WHEN 'bank transfer' THEN 'Bank Transfer'
    ELSE p_payment_method
  END;

  PERFORM set_config('app.allow_invoice_status_mutation', 'true', true);

  INSERT INTO public.invoice_payments (
    invoice_id, customer_id, amount, payment_method, reference_number, recorded_by, notes
  ) VALUES (
    p_invoice_id,
    v_customer_id,
    v_total_tendered,
    v_norm_payment,
    NULLIF(trim(coalesce(p_reference_number, '')), ''),
    auth.uid(),
    NULLIF(trim(coalesce(p_notes, '')), '')
  )
  RETURNING id, receipt_code, created_at
    INTO v_cash_row_id, v_cash_receipt_code, v_cash_created_at;

  -- Re-read authoritative synchronized invoice state (updated by trg_sync_invoice_payment_totals)
  UPDATE public.invoices
    SET payment_method = v_norm_payment
    WHERE id = p_invoice_id;

  SELECT amount_paid, status, paid_at
    INTO v_new_paid_total, v_new_status, v_paid_at
    FROM public.invoices
    WHERE id = p_invoice_id;

  RETURN jsonb_build_object(
    'success',               true,
    'invoice_id',            p_invoice_id,
    'invoice_code',          v_invoice.invoice_code,
    'installment_id',        v_cash_row_id,
    'cash_installment_id',   v_cash_row_id,
    'receipt_code',          v_cash_receipt_code,
    'receipt_number',        v_cash_receipt_code,
    'grand_total',           v_grand_total,
    'amount_paid_before',    round(v_current_paid, 2),
    'amount_paid',           round(COALESCE(v_new_paid_total, 0), 2),
    'balance_due',           round(GREATEST(v_grand_total - COALESCE(v_new_paid_total, 0), 0), 2),
    'status',                v_new_status,
    'payment_method',        v_norm_payment,
    'paid_at',               v_paid_at,
    'created_at',            COALESCE(v_cash_created_at, now()),
    'cash_applied',          v_total_tendered
  );
END;
$function$;

REVOKE ALL ON FUNCTION public.record_installment_payment(uuid, numeric, text, text, text, numeric) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.record_installment_payment(uuid, numeric, text, text, text, numeric) TO authenticated, service_role;

REVOKE ALL ON FUNCTION public.record_payment(uuid, numeric, text, text) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.record_payment(uuid, numeric, text, text) TO authenticated, service_role;


-- 4.5 cancel_invoice(): transactional invoice cancellation with inventory restock & serial release
CREATE OR REPLACE FUNCTION public.cancel_invoice(
  p_invoice_id uuid,
  p_reason     text DEFAULT NULL
)
RETURNS jsonb
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public, extensions, pg_temp
AS $function$
DECLARE
  v_inv         public.invoices%ROWTYPE;
  v_paid_sum    numeric;
  v_item_prod   uuid;
  v_item_qty    numeric;
  v_inv_id      uuid;
  v_reason_text text := NULLIF(trim(coalesce(p_reason, '')), '');
  v_caller_role text;
BEGIN
  IF auth.uid() IS NULL AND current_setting('role', true) <> 'service_role' THEN
    RAISE EXCEPTION 'UNAUTHORIZED: Authentication required.';
  END IF;

  IF auth.uid() IS NOT NULL AND NOT (public.is_admin() OR public.is_receptionist()) THEN
    RAISE EXCEPTION 'UNAUTHORIZED: Only administrators and receptionists can cancel invoices.';
  END IF;

  IF auth.uid() IS NOT NULL THEN
    SELECT role INTO v_caller_role FROM public.users WHERE id = auth.uid();
  END IF;

  SELECT * INTO v_inv
  FROM public.invoices
  WHERE id = p_invoice_id
  FOR UPDATE;

  IF NOT FOUND THEN
    RAISE EXCEPTION 'Invoice % not found.', p_invoice_id;
  END IF;

  IF lower(coalesce(v_inv.status, '')) = 'cancelled' THEN
    RAISE EXCEPTION 'Invoice % is already cancelled.', v_inv.invoice_code;
  END IF;

  IF lower(coalesce(v_inv.status, '')) = 'amended' THEN
    RAISE EXCEPTION 'Invoice % is already amended and cannot be cancelled.', v_inv.invoice_code;
  END IF;

  SELECT round(COALESCE(SUM(amount), 0), 2)
  INTO v_paid_sum
  FROM public.invoice_payments
  WHERE invoice_id = p_invoice_id;

  IF v_paid_sum > 0 AND coalesce(v_caller_role, '') <> 'admin' AND current_setting('role', true) <> 'service_role' THEN
    RAISE EXCEPTION 'ONLY_ADMIN_CAN_CANCEL_PAID: Invoice % has Rs % recorded payments. Only an administrator can cancel a paid or partial invoice.', v_inv.invoice_code, v_paid_sum;
  END IF;

  -- Restore inventory stock if this was an issued invoice (unissued drafts never deducted stock)
  IF lower(coalesce(v_inv.status, '')) <> 'draft' THEN
    FOR v_item_prod, v_item_qty IN
      SELECT product_id, quantity
      FROM public.invoice_items
      WHERE invoice_id = p_invoice_id
        AND product_id IS NOT NULL
    LOOP
      SELECT id INTO v_inv_id
      FROM public.inventory
      WHERE product_id = v_item_prod
      FOR UPDATE;

      IF v_inv_id IS NOT NULL AND coalesce(v_item_qty, 0) > 0 THEN
        UPDATE public.inventory
        SET quantity        = COALESCE(quantity, 0) + v_item_qty,
            quantity_cached = COALESCE(quantity_cached, 0) + v_item_qty,
            stock_quantity  = COALESCE(stock_quantity, quantity_cached, quantity, 0) + v_item_qty,
            last_updated    = now(),
            updated_at      = now()
        WHERE id = v_inv_id;

        INSERT INTO public.inventory_transactions (
          inventory_id, transaction_type, quantity,
          reference_note, created_by
        ) VALUES (
          v_inv_id, 'IN', v_item_qty,
          'Invoice cancellation restock: ' || v_inv.invoice_code, auth.uid()
        );
      END IF;
    END LOOP;

    -- Release any serial units claimed on this invoice
    PERFORM public.release_invoice_serials(p_invoice_id, NULL);
  END IF;

  PERFORM set_config('app.allow_invoice_status_mutation', 'true', true);

  UPDATE public.invoices
  SET status     = 'cancelled',
      paid_at    = NULL,
      notes      = NULLIF(trim(
                     coalesce(notes, '') ||
                     E'\n[Cancelled on ' || to_char(now() AT TIME ZONE 'Asia/Kolkata', 'YYYY-MM-DD HH24:MI:SS IST') || ']' ||
                     CASE WHEN v_reason_text IS NOT NULL THEN ': ' || v_reason_text ELSE '' END
                   ), ''),
      updated_at = now()
  WHERE id = p_invoice_id;

  RETURN jsonb_build_object(
    'success',      true,
    'invoice_id',   p_invoice_id,
    'invoice_code', v_inv.invoice_code,
    'status',       'cancelled'
  );
END;
$function$;

REVOKE ALL ON FUNCTION public.cancel_invoice(uuid, text) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.cancel_invoice(uuid, text) TO authenticated, service_role;


-- 4.6 get_pending_invoices(): derives paid from invoice_payments truth, excludes cancelled/amended/draft
CREATE OR REPLACE FUNCTION public.get_pending_invoices(
  p_search text DEFAULT ''::text,
  p_limit  integer DEFAULT NULL::integer,
  p_offset integer DEFAULT 0
)
RETURNS TABLE(
  id                   uuid,
  invoice_code         text,
  customer_id          uuid,
  customer_name        text,
  customer_contact     text,
  status               text,
  grand_total          numeric,
  amount_paid          numeric,
  balance              numeric,
  created_at           timestamp with time zone,
  paid_at              timestamp with time zone,
  job_id               uuid,
  job_code             text,
  job_customer_name    text,
  job_customer_contact text
)
LANGUAGE plpgsql
STABLE
SECURITY DEFINER
SET search_path = public, pg_temp
AS $function$
DECLARE
  v_q           text := trim(coalesce(p_search, ''));
  v_esc         text := public.escape_like_pattern(v_q);
  v_clean       text := regexp_replace(v_q, '\D', '', 'g');
  v_clean_no_cc text := CASE WHEN v_clean LIKE '91%' AND length(v_clean) >= 6 THEN substring(v_clean FROM 3) ELSE '' END;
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
    COALESCE(pay.paid_total, 0::numeric) AS amount_paid,
    round(GREATEST(i.grand_total - COALESCE(pay.paid_total, 0::numeric), 0::numeric), 2) AS balance,
    i.created_at,
    i.paid_at,
    i.job_id,
    j.job_code,
    j.customer_name AS job_customer_name,
    j.customer_contact AS job_customer_contact
  FROM public.invoices i
  LEFT JOIN (
    SELECT ip.invoice_id, round(COALESCE(SUM(ip.amount), 0), 2) AS paid_total
    FROM public.invoice_payments ip
    GROUP BY ip.invoice_id
  ) pay ON pay.invoice_id = i.id
  LEFT JOIN public.jobs j ON j.id = i.job_id
  WHERE i.grand_total > 0
    AND lower(coalesce(i.status, '')) NOT IN ('cancelled', 'amended', 'draft')
    AND (i.grand_total - COALESCE(pay.paid_total, 0::numeric)) > 0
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
  ORDER BY (i.grand_total - COALESCE(pay.paid_total, 0::numeric)) DESC, i.created_at DESC
  LIMIT p_limit
  OFFSET p_offset;
END;
$function$;

REVOKE ALL ON FUNCTION public.get_pending_invoices(text, integer, integer) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.get_pending_invoices(text, integer, integer) TO authenticated, service_role;


-- 4.7 get_customer_ledger(): phone fix + excludes cancelled/amended/draft + excludes wallet + returns receipt_code
CREATE OR REPLACE FUNCTION public.get_customer_ledger(
  p_customer_id uuid,
  p_limit       integer DEFAULT 200,
  p_offset      integer DEFAULT 0
)
RETURNS jsonb
LANGUAGE plpgsql
STABLE
SECURITY DEFINER
SET search_path = public, pg_temp
AS $function$
DECLARE
  v_caller_role   text;
  v_caller_active boolean;
  v_rows          jsonb;
  v_total_charged numeric;
  v_total_paid    numeric;
  v_customer      record;
BEGIN
  IF auth.uid() IS NULL AND current_setting('role', true) <> 'service_role' THEN
    RAISE EXCEPTION 'Unauthorized';
  END IF;

  IF auth.uid() IS NOT NULL THEN
    SELECT role, is_active INTO v_caller_role, v_caller_active
      FROM public.users WHERE id = auth.uid();

    IF v_caller_active IS NOT TRUE THEN
      RAISE EXCEPTION 'Forbidden: inactive account';
    END IF;

    IF v_caller_role NOT IN ('admin', 'receptionist') THEN
      RAISE EXCEPTION 'Forbidden';
    END IF;
  END IF;

  IF p_customer_id IS NULL THEN
    RAISE EXCEPTION 'customer_id is required';
  END IF;

  SELECT name, phone INTO v_customer
    FROM public.customers WHERE id = p_customer_id;

  SELECT COALESCE(SUM(grand_total), 0) INTO v_total_charged
    FROM public.invoices
    WHERE customer_id = p_customer_id
      AND lower(coalesce(status, '')) NOT IN ('cancelled', 'amended', 'draft');

  SELECT COALESCE(SUM(ip.amount), 0) INTO v_total_paid
    FROM public.invoice_payments ip
    JOIN public.invoices inv ON inv.id = ip.invoice_id
    WHERE ip.customer_id = p_customer_id
      AND lower(coalesce(inv.status, '')) NOT IN ('cancelled', 'amended', 'draft');

  WITH ledger_rows AS (
    SELECT
      ip.id,
      ip.created_at,
      'payment'::text            AS event_type,
      ip.invoice_id,
      inv.invoice_code,
      ip.receipt_code,
      ip.amount,
      ip.payment_method,
      ip.reference_number,
      ip.notes,
      u.name                     AS recorded_by_name
    FROM public.invoice_payments ip
    JOIN public.invoices inv ON inv.id = ip.invoice_id
    LEFT JOIN public.users u ON u.id = ip.recorded_by
    WHERE ip.customer_id = p_customer_id
      AND lower(coalesce(inv.status, '')) NOT IN ('cancelled', 'amended', 'draft')
  ),
  ordered AS (
    SELECT *
    FROM ledger_rows
    ORDER BY created_at ASC, id ASC
    LIMIT p_limit OFFSET p_offset
  )
  SELECT jsonb_agg(
    jsonb_build_object(
      'id',               id,
      'created_at',       created_at,
      'event_type',       event_type,
      'wallet_event_type', NULL,
      'invoice_id',       invoice_id,
      'invoice_code',     invoice_code,
      'receipt_code',     receipt_code,
      'receipt_number',   receipt_code,
      'amount',           amount,
      'payment_method',   payment_method,
      'reference_number', reference_number,
      'notes',            notes,
      'recorded_by_name', recorded_by_name
    ) ORDER BY created_at ASC, id ASC
  )
  INTO v_rows
  FROM ordered;

  RETURN jsonb_build_object(
    'customer_id',       p_customer_id,
    'customer_name',     v_customer.name,
    'customer_contact',  v_customer.phone,
    'total_charged',     round(v_total_charged, 2),
    'total_paid',        round(v_total_paid, 2),
    'balance_due',       round(GREATEST(v_total_charged - v_total_paid, 0), 2),
    'wallet_balance',    0,
    'rows',              COALESCE(v_rows, '[]'::jsonb)
  );
END;
$function$;

REVOKE ALL ON FUNCTION public.get_customer_ledger(uuid, integer, integer) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.get_customer_ledger(uuid, integer, integer) TO authenticated, service_role;


-- ----------------------------------------------------------------------------
-- SECTION 5: Fix #4 — Alphabetical customer directory search + index
-- ----------------------------------------------------------------------------

CREATE INDEX IF NOT EXISTS idx_customers_name_sort
  ON public.customers (lower(trim(name)), created_at DESC, id);

DROP FUNCTION IF EXISTS public.search_customers_v2(text, integer, integer);
DROP FUNCTION IF EXISTS public.search_customers_v2(text, integer, integer, text);

CREATE OR REPLACE FUNCTION public.search_customers_v2(
  p_query  text DEFAULT ''::text,
  p_limit  integer DEFAULT 10,
  p_offset integer DEFAULT 0,
  p_sort   text DEFAULT 'name_asc'::text
)
RETURNS TABLE(
  id          uuid,
  name        text,
  phone       text,
  email       text,
  gstin       text,
  address     text,
  total_jobs  bigint,
  total_sales bigint,
  created_at  timestamp with time zone,
  updated_at  timestamp with time zone
)
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public, pg_temp
AS $function$
DECLARE
  v_raw           text := trim(coalesce(p_query, ''));
  v_esc           text := public.escape_like_pattern(v_raw);
  v_clean         text := regexp_replace(v_raw, '\D', '', 'g');
  v_clean_no_zero text := regexp_replace(v_clean, '^0+', '');
  v_clean_no_cc   text := CASE WHEN v_clean LIKE '91%' AND length(v_clean) >= 6 THEN substring(v_clean FROM 3) ELSE '' END;
  v_sort_mode     text := CASE lower(trim(coalesce(p_sort, 'name_asc'))) WHEN 'relevance' THEN 'relevance' ELSE 'name_asc' END;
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
    SELECT j.customer_id, count(j.id) AS cnt FROM public.jobs j GROUP BY j.customer_id
  ) j_cnt ON j_cnt.customer_id = c.id
  LEFT JOIN (
    SELECT i.customer_id, count(i.id) AS cnt
    FROM public.invoices i
    WHERE lower(coalesce(i.status, '')) NOT IN ('cancelled', 'amended', 'draft')
    GROUP BY i.customer_id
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
  ORDER BY
    CASE
      WHEN v_sort_mode = 'relevance' AND v_raw <> '' THEN
        CASE
          WHEN lower(trim(c.name)) = lower(v_raw) THEN 0
          WHEN lower(trim(c.name)) LIKE (lower(v_esc) || '%') ESCAPE '\' THEN 1
          ELSE 2
        END
      ELSE 0
    END ASC,
    lower(trim(c.name)) ASC,
    c.created_at DESC,
    c.id ASC
  LIMIT p_limit
  OFFSET p_offset;
END;
$function$;

REVOKE ALL ON FUNCTION public.search_customers_v2(text, integer, integer, text) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.search_customers_v2(text, integer, integer, text) TO authenticated, service_role;


-- ----------------------------------------------------------------------------
-- SECTION 6: Fold remaining unapplied fixes/migrations (100200, 100400, 100500, 100600, 100800)
-- ----------------------------------------------------------------------------

-- 6.1 get_technician_pending_salary (A3 — uses staff_rates.halfday_deduction)
CREATE OR REPLACE FUNCTION public.get_technician_pending_salary(
  p_user_id uuid DEFAULT NULL
)
RETURNS jsonb
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public, pg_temp
AS $function$
DECLARE
  v_target_id        uuid;
  v_caller_role      text;
  v_rates            public.staff_rates%ROWTYPE;
  v_base_monthly     numeric := 0;
  v_present_days     int := 0;
  v_halfday_days     int := 0;
  v_month_start      date;
  v_month_end        date;
  v_ot_hours         numeric := 0;
  v_ot_pay           numeric := 0;
  v_commissions      numeric := 0;
  v_advances         numeric := 0;
  v_halfday_ded      numeric := 0;
  v_estimated_net    numeric := 0;
BEGIN
  IF auth.uid() IS NULL THEN
    RAISE EXCEPTION 'Unauthorized';
  END IF;

  SELECT role INTO v_caller_role FROM public.users WHERE id = auth.uid();

  IF v_caller_role = 'technician' THEN
    v_target_id := auth.uid();
  ELSE
    v_target_id := COALESCE(p_user_id, auth.uid());
  END IF;

  v_month_start := date_trunc('month', now() AT TIME ZONE 'Asia/Kolkata')::date;
  v_month_end   := (date_trunc('month', now() AT TIME ZONE 'Asia/Kolkata') + interval '1 month - 1 day')::date;

  SELECT * INTO v_rates FROM public.staff_rates WHERE user_id = v_target_id;
  v_base_monthly := COALESCE(v_rates.monthly_salary, 0);

  SELECT
    COALESCE(COUNT(*) FILTER (WHERE status = 'Present'), 0),
    COALESCE(COUNT(*) FILTER (WHERE status = 'Halfday'), 0),
    COALESCE(SUM(ot_hours), 0)
  INTO v_present_days, v_halfday_days, v_ot_hours
  FROM public.attendance
  WHERE user_id = v_target_id
    AND date >= v_month_start AND date <= v_month_end;

  v_ot_pay := round(v_ot_hours * COALESCE(v_rates.ot_rate_per_hour, 0), 2);

  SELECT COALESCE(SUM(amount), 0)
  INTO v_commissions
  FROM public.staff_incentives
  WHERE user_id = v_target_id
    AND accrued_at >= (v_month_start::text || 'T00:00:00+05:30')::timestamptz
    AND accrued_at <= (v_month_end::text || 'T23:59:59+05:30')::timestamptz;

  SELECT COALESCE(SUM(amount), 0)
  INTO v_advances
  FROM public.payments
  WHERE user_id = v_target_id
    AND type = 'advance_salary'
    AND created_at >= (v_month_start::text || 'T00:00:00+05:30')::timestamptz
    AND created_at <= (v_month_end::text || 'T23:59:59+05:30')::timestamptz;

  v_halfday_ded := round(v_halfday_days * COALESCE(v_rates.halfday_deduction, (v_base_monthly / 60)), 2);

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
$function$;

REVOKE ALL ON FUNCTION public.get_technician_pending_salary(uuid) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.get_technician_pending_salary(uuid) TO authenticated, service_role;

-- 6.2 Drop superseded 26-arg overload of log_inventory_purchase & harden 24-arg overload
DROP FUNCTION IF EXISTS public.log_inventory_purchase(
  uuid, text, text, text, text, text, date, text, text,
  uuid, text, text, text, text, numeric, numeric, numeric, text,
  numeric, numeric, numeric, numeric, numeric, text, text, uuid
);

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
AS $function$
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
      v_trimmed_prod_name, 0, 0,
      coalesce(nullif(trim(p_unit), ''), 'Pcs'),
      coalesce(p_low_stock_threshold, 5),
      coalesce(p_minimum_stock_level, 0),
      v_pur_rate, v_sel_rate,
      nullif(trim(p_location), ''),
      v_product_id, now()
    ) RETURNING id INTO v_inventory_id;
  END IF;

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

  INSERT INTO public.inventory_transactions (
    inventory_id, transaction_type, quantity, reference_note, created_by, created_at
  ) VALUES (
    v_inventory_id, 'IN', v_qty,
    'Purchase Intake (' || v_purchase_code || ') from ' || v_supplier.name,
    v_caller_id, now()
  );

  INSERT INTO public.inventory_audit_log (
    inventory_id, changed_by, change_type, old_quantity, new_quantity, changed_at
  ) VALUES (
    v_inventory_id, v_caller_id, 'PURCHASE_INTAKE', v_old_inv_qty, v_new_inv_qty, now()
  );

  INSERT INTO public.purchase_audit_log (
    purchase_id, action, changed_by, details, created_at
  ) VALUES (
    v_purchase_id, 'CREATE_PURCHASE', v_caller_id,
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

  IF v_total_amount > 0 THEN
    INSERT INTO public.payments (
      type, amount, description, created_by, created_at, source_type, source_id
    ) VALUES (
      'materials_purchase', v_total_amount,
      'Purchase Intake: ' || v_purchase_code || ' - ' || v_trimmed_prod_name,
      v_caller_id, now(), 'purchase', v_purchase_id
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
$function$;

REVOKE ALL ON FUNCTION public.log_inventory_purchase(
  uuid, uuid, uuid, text, text, text, date, numeric, numeric, numeric, numeric,
  text, text, text, text, text, text, numeric, numeric, numeric, text, integer, integer, text
) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.log_inventory_purchase(
  uuid, uuid, uuid, text, text, text, date, numeric, numeric, numeric, numeric,
  text, text, text, text, text, text, numeric, numeric, numeric, text, integer, integer, text
) TO authenticated, service_role;

-- 6.3 Revoke anon/PUBLIC EXECUTE on remaining RPCs from fixes/20261130100400
REVOKE ALL ON FUNCTION public.create_invoice_v2(text, text, text, text, text, numeric, text, text, text, uuid, jsonb) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.create_invoice_v2(text, text, text, text, text, numeric, text, text, text, uuid, jsonb) TO authenticated, service_role;

REVOKE ALL ON FUNCTION public.find_or_create_device_type(text) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.find_or_create_device_type(text) TO authenticated, service_role;

REVOKE ALL ON FUNCTION public.get_unique_device_types() FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.get_unique_device_types() TO authenticated, service_role;

REVOKE ALL ON FUNCTION public.get_job_status_counts() FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.get_job_status_counts() TO authenticated, service_role;

REVOKE ALL ON FUNCTION public.get_job_status_counts(uuid) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.get_job_status_counts(uuid) TO authenticated, service_role;

REVOKE ALL ON FUNCTION public.count_customers_v2(text) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.count_customers_v2(text) TO authenticated, service_role;

-- 6.4 RLS fixes (100500, 100600, 100800)
DROP POLICY IF EXISTS "Staff can view whatsapp messages" ON public.whatsapp_messages;

DROP POLICY IF EXISTS "avatars_auth_insert" ON storage.objects;
CREATE POLICY "avatars_auth_insert" ON storage.objects
  FOR INSERT TO authenticated
  WITH CHECK (
    bucket_id = 'avatars'
    AND (
      name LIKE (auth.uid()::text || '_%')
      OR name LIKE (auth.uid()::text || '/%')
      OR (SELECT public.is_admin())
    )
  );

DROP POLICY IF EXISTS "avatars_auth_update" ON storage.objects;
CREATE POLICY "avatars_auth_update" ON storage.objects
  FOR UPDATE TO authenticated
  USING (
    bucket_id = 'avatars'
    AND (owner = auth.uid() OR (SELECT public.is_admin()))
  )
  WITH CHECK (
    bucket_id = 'avatars'
    AND (owner = auth.uid() OR (SELECT public.is_admin()))
  );

DROP POLICY IF EXISTS "avatars_auth_delete" ON storage.objects;
CREATE POLICY "avatars_auth_delete" ON storage.objects
  FOR DELETE TO authenticated
  USING (
    bucket_id = 'avatars'
    AND (owner = auth.uid() OR (SELECT public.is_admin()))
  );

DROP POLICY IF EXISTS "feedback_public_insert" ON public.customer_feedback;
DROP POLICY IF EXISTS "feedback_staff_insert" ON public.customer_feedback;
CREATE POLICY "feedback_staff_insert"
  ON public.customer_feedback FOR INSERT TO authenticated
  WITH CHECK ((SELECT public.is_admin()) OR (SELECT public.is_receptionist()));


-- ----------------------------------------------------------------------------
-- SECTION 7: RLS Hardening on public.invoices & public.invoice_payments
-- ----------------------------------------------------------------------------

ALTER TABLE public.invoices ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.invoice_payments ENABLE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS "invoices_admin_receptionist_all" ON public.invoices;
DROP POLICY IF EXISTS "invoices_staff_select" ON public.invoices;
DROP POLICY IF EXISTS "invoices_staff_insert" ON public.invoices;
DROP POLICY IF EXISTS "invoices_staff_update" ON public.invoices;
DROP POLICY IF EXISTS "invoices_admin_delete" ON public.invoices;

CREATE POLICY "invoices_staff_select" ON public.invoices
  FOR SELECT TO authenticated
  USING ((SELECT public.is_admin()) OR (SELECT public.is_receptionist()));

CREATE POLICY "invoices_staff_insert" ON public.invoices
  FOR INSERT TO authenticated
  WITH CHECK ((SELECT public.is_admin()) OR (SELECT public.is_receptionist()));

CREATE POLICY "invoices_staff_update" ON public.invoices
  FOR UPDATE TO authenticated
  USING ((SELECT public.is_admin()) OR (SELECT public.is_receptionist()))
  WITH CHECK ((SELECT public.is_admin()) OR (SELECT public.is_receptionist()));

CREATE POLICY "invoices_admin_delete" ON public.invoices
  FOR DELETE TO authenticated
  USING ((SELECT public.is_admin()));

DROP POLICY IF EXISTS "invoice_payments_admin_all" ON public.invoice_payments;
DROP POLICY IF EXISTS "invoice_payments_receptionist_select" ON public.invoice_payments;
DROP POLICY IF EXISTS "invoice_payments_receptionist_insert" ON public.invoice_payments;
DROP POLICY IF EXISTS "invoice_payments_staff_select" ON public.invoice_payments;
DROP POLICY IF EXISTS "invoice_payments_staff_insert" ON public.invoice_payments;

CREATE POLICY "invoice_payments_staff_select" ON public.invoice_payments
  FOR SELECT TO authenticated
  USING ((SELECT public.is_admin()) OR (SELECT public.is_receptionist()));

CREATE POLICY "invoice_payments_staff_insert" ON public.invoice_payments
  FOR INSERT TO authenticated
  WITH CHECK ((SELECT public.is_admin()) OR (SELECT public.is_receptionist()));

NOTIFY pgrst, 'reload schema';

-- ROLLBACK NOTES:
-- 1. Restore prior RPCs (create_invoice, update_invoice, create_revised_invoice, record_installment_payment,
--    get_customer_ledger, get_pending_invoices, search_customers_v2, trg_fn_salary_to_expenditure) from git history / earlier migrations.
-- 2. DROP TRIGGER IF EXISTS trg_sync_invoice_payment_totals ON public.invoice_payments;
--    DROP TRIGGER IF EXISTS trg_guard_invoice_financial_mutations ON public.invoices;
--    DROP TRIGGER IF EXISTS trg_invoice_payments_append_only ON public.invoice_payments;
--    DROP FUNCTION IF EXISTS public.cancel_invoice(uuid, text);
-- 3. Re-grant deposit_to_wallet if re-enabling customer wallet.
