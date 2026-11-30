-- ============================================================================
-- Migration: 20261130100100_fix_get_customer_ledger_phone.sql
-- Finding ID: A2 (AUD-DB-002)
-- What: Redefine public.get_customer_ledger() to select customers.phone
--       instead of nonexistent customers.contact.
-- Why:  public.customers has column `phone`, not `contact`. Selecting `contact`
--       fails at runtime with PostgreSQL ERROR 42703. The returned JSON key
--       `customer_contact` is preserved so clients do not break.
-- ============================================================================

CREATE OR REPLACE FUNCTION public.get_customer_ledger(
  p_customer_id uuid,
  p_limit       int  DEFAULT 200,
  p_offset      int  DEFAULT 0
)
RETURNS jsonb
LANGUAGE plpgsql
STABLE
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_caller_role   text;
  v_caller_active boolean;
  v_rows          jsonb;
  v_total_charged numeric;
  v_total_paid    numeric;
  v_wallet_balance numeric;
  v_customer      record;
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
    RAISE EXCEPTION 'Forbidden';
  END IF;

  IF p_customer_id IS NULL THEN
    RAISE EXCEPTION 'customer_id is required';
  END IF;

  -- Customer summary (customers table stores phone, not contact)
  SELECT name, phone INTO v_customer
    FROM public.customers WHERE id = p_customer_id;

  -- Total charged = SUM of all invoice grand_totals for this customer
  SELECT COALESCE(SUM(grand_total), 0) INTO v_total_charged
    FROM public.invoices
    WHERE customer_id = p_customer_id
      AND status <> 'cancelled';

  -- Total paid = SUM of all installment rows for this customer
  SELECT COALESCE(SUM(amount), 0) INTO v_total_paid
    FROM public.invoice_payments
    WHERE customer_id = p_customer_id;

  -- Wallet balance
  v_wallet_balance := public.get_customer_wallet_balance(p_customer_id);

  -- Build unified ledger rows (invoice payments + wallet events in chronological order)
  WITH ledger_rows AS (
    -- Invoice installment payments
    SELECT
      ip.id,
      ip.created_at,
      'payment'                    AS event_type,
      ip.invoice_id,
      inv.invoice_code,
      ip.amount,
      ip.payment_method,
      ip.reference_number,
      ip.notes,
      NULL::text                   AS wallet_event_type
    FROM public.invoice_payments ip
    JOIN public.invoices inv ON inv.id = ip.invoice_id
    WHERE ip.customer_id = p_customer_id

    UNION ALL

    -- Wallet events
    SELECT
      cwt.id,
      cwt.created_at,
      'wallet'                     AS event_type,
      cwt.applied_invoice_id       AS invoice_id,
      inv2.invoice_code,
      cwt.amount,
      NULL::text                   AS payment_method,
      NULL::text                   AS reference_number,
      cwt.notes,
      cwt.type                     AS wallet_event_type
    FROM public.customer_wallet_transactions cwt
    LEFT JOIN public.invoices inv2 ON inv2.id = cwt.applied_invoice_id
    WHERE cwt.customer_id = p_customer_id
  ),
  ordered AS (
    SELECT
      *,
      ROW_NUMBER() OVER (ORDER BY created_at ASC, event_type ASC) AS rn
    FROM ledger_rows
    ORDER BY created_at ASC
    LIMIT p_limit OFFSET p_offset
  )
  SELECT jsonb_agg(
    jsonb_build_object(
      'id',               id,
      'created_at',       created_at,
      'event_type',       event_type,
      'wallet_event_type', wallet_event_type,
      'invoice_id',       invoice_id,
      'invoice_code',     invoice_code,
      'amount',           amount,
      'payment_method',   payment_method,
      'reference_number', reference_number,
      'notes',            notes
    ) ORDER BY created_at ASC
  )
  INTO v_rows
  FROM ordered;

  RETURN jsonb_build_object(
    'customer_id',       p_customer_id,
    'customer_name',     v_customer.name,
    'customer_contact',  v_customer.phone,
    'total_charged',     v_total_charged,
    'total_paid',        v_total_paid,
    'balance_due',       round(v_total_charged - v_total_paid, 2),
    'wallet_balance',    v_wallet_balance,
    'rows',              COALESCE(v_rows, '[]'::jsonb)
  );
END;
$$;

REVOKE ALL ON FUNCTION public.get_customer_ledger(uuid, int, int) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.get_customer_ledger(uuid, int, int) TO authenticated;

COMMENT ON FUNCTION public.get_customer_ledger(uuid, int, int)
  IS 'Returns unified per-customer ledger: all invoice_payments and wallet transactions in chronological order with summary totals. Used by web ledger page and mobile ledger screen.';

NOTIFY pgrst, 'reload schema';

-- ROLLBACK:
-- Re-run FUNCTION 4 from 20260905170000_ledger_system_phase2_rpc.sql
