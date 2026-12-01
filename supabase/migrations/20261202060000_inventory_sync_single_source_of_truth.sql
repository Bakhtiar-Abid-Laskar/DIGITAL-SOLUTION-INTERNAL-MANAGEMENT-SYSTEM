-- ============================================================================
-- Migration: 20261202060000_inventory_sync_single_source_of_truth.sql
-- Purpose:
--   1. Remove QA test product ('QA Test Thermal Interface Pad'), QA supplier
--      ('QA Test Hardware Supplier'), and QA PO ('PO-2026-0022') cleanly.
--   2. Synchronize inventory.item_name / unit with products.name / unit.
--   3. Create canonical view public.inventory_stock_view (security_invoker)
--      and RPC public.get_inventory_summary(p_search) as single source of truth
--      across Web Admin and Mobile App.
--   4. Fix public.get_purchase_history() and public.log_multi_item_purchase()
--      so unit purchase_rate / product_unit / sku never default to 0 / NULL
--      for multi-item POs, and backfill existing 1-line PO headers.
--   5. Enable Supabase Realtime on public.products and public.purchases.
-- ============================================================================

BEGIN;

-- ── 1. Cleanly remove QA test records (verified 0 downstream references) ─────
ALTER TABLE public.inventory_transactions DISABLE TRIGGER trg_prevent_ledger_delete;

DO $$
DECLARE
  v_prod_id  UUID;
  v_inv_id   UUID;
  v_supp_id  UUID;
  v_purch_id UUID;
BEGIN
  SELECT id INTO v_prod_id
  FROM public.products
  WHERE id = '5ed7541b-e799-418b-a26d-0b8900c7e81f'
     OR lower(trim(name)) = 'qa test thermal interface pad'
  LIMIT 1;

  SELECT id INTO v_inv_id
  FROM public.inventory
  WHERE id = '85779f0c-c5bd-42a4-9725-894ef98837ba'
     OR (v_prod_id IS NOT NULL AND product_id = v_prod_id)
  LIMIT 1;

  SELECT id INTO v_supp_id
  FROM public.suppliers
  WHERE id = '9707abf4-5f8c-430f-ab8c-bac3a452a864'
     OR lower(trim(name)) = 'qa test hardware supplier'
  LIMIT 1;

  SELECT id INTO v_purch_id
  FROM public.purchases
  WHERE id = '82335da4-de19-4281-a5bd-8f355769c67c'
     OR purchase_code = 'PO-2026-0022'
  LIMIT 1;

  -- Abort rather than breaking referential integrity if any downstream operational links exist
  IF v_prod_id IS NOT NULL AND (
    EXISTS (SELECT 1 FROM public.invoice_items WHERE product_id = v_prod_id)
    OR EXISTS (SELECT 1 FROM public.job_materials WHERE product_id = v_prod_id)
    OR EXISTS (SELECT 1 FROM public.material_allotments WHERE product_id = v_prod_id)
  ) THEN
    RAISE EXCEPTION 'Cannot hard-delete QA product %: referenced by operational invoice/job records.', v_prod_id;
  END IF;

  IF v_inv_id IS NOT NULL THEN
    DELETE FROM public.inventory_transactions WHERE inventory_id = v_inv_id;
    DELETE FROM public.inventory_audit_log WHERE inventory_id = v_inv_id;
    DELETE FROM public.inventory_unit_serials WHERE inventory_id = v_inv_id;
  END IF;

  IF v_prod_id IS NOT NULL THEN
    DELETE FROM public.inventory_unit_serials WHERE product_id = v_prod_id;
  END IF;

  IF v_purch_id IS NOT NULL THEN
    DELETE FROM public.inventory_unit_serials WHERE purchase_id = v_purch_id;
    DELETE FROM public.purchase_audit_log WHERE purchase_id = v_purch_id;
    DELETE FROM public.purchase_items WHERE purchase_id = v_purch_id;
  END IF;

  IF v_prod_id IS NOT NULL THEN
    DELETE FROM public.purchase_items WHERE product_id = v_prod_id;
  END IF;

  IF v_purch_id IS NOT NULL OR v_supp_id IS NOT NULL THEN
    DELETE FROM public.purchases
    WHERE (v_purch_id IS NOT NULL AND id = v_purch_id)
       OR (v_supp_id IS NOT NULL AND supplier_id = v_supp_id);
  END IF;

  IF v_supp_id IS NOT NULL THEN
    DELETE FROM public.supplier_audit_log WHERE supplier_id = v_supp_id;
    DELETE FROM public.suppliers WHERE id = v_supp_id;
  END IF;

  IF v_inv_id IS NOT NULL OR v_prod_id IS NOT NULL THEN
    DELETE FROM public.inventory
    WHERE (v_inv_id IS NOT NULL AND id = v_inv_id)
       OR (v_prod_id IS NOT NULL AND product_id = v_prod_id);
  END IF;

  IF v_prod_id IS NOT NULL THEN
    DELETE FROM public.products WHERE id = v_prod_id;
  END IF;
END $$;

ALTER TABLE public.inventory_transactions ENABLE TRIGGER trg_prevent_ledger_delete;

-- ── 2. Keep inventory.item_name & unit synced with products.name & unit ──────
UPDATE public.inventory i
SET
  item_name = p.name,
  unit = coalesce(nullif(trim(p.unit), ''), i.unit, 'Pcs')
FROM public.products p
WHERE p.id = i.product_id
  AND (
    i.item_name IS DISTINCT FROM p.name
    OR i.unit IS DISTINCT FROM coalesce(nullif(trim(p.unit), ''), i.unit, 'Pcs')
  );

CREATE OR REPLACE FUNCTION public.sync_inventory_product_metadata()
RETURNS trigger
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public, extensions, pg_temp
AS $$
BEGIN
  IF NEW.name IS DISTINCT FROM OLD.name OR NEW.unit IS DISTINCT FROM OLD.unit THEN
    UPDATE public.inventory
    SET
      item_name = NEW.name,
      unit = coalesce(nullif(trim(NEW.unit), ''), unit, 'Pcs')
    WHERE product_id = NEW.id;
  END IF;
  RETURN NEW;
END;
$$;

DROP TRIGGER IF EXISTS trg_sync_inventory_product_metadata ON public.products;
CREATE TRIGGER trg_sync_inventory_product_metadata
  AFTER UPDATE OF name, unit ON public.products
  FOR EACH ROW
  EXECUTE FUNCTION public.sync_inventory_product_metadata();

-- ── 3. Canonical single-source-of-truth view: public.inventory_stock_view ────
CREATE OR REPLACE VIEW public.inventory_stock_view
WITH (security_invoker = true)
AS
SELECT
  i.id,
  i.product_id,
  p.name,
  p.name AS item_name,
  p.sku,
  p.hsn_sac,
  coalesce(nullif(trim(p.unit), ''), nullif(trim(i.unit), ''), 'Pcs') AS unit,
  coalesce(p.tax_mode, 'exclusive') AS tax_mode,
  coalesce(p.cgst_rate, 9) AS cgst_rate,
  coalesce(p.sgst_rate, 9) AS sgst_rate,
  coalesce(p.igst_rate, 18) AS igst_rate,
  p.is_active,
  coalesce(i.stock_quantity, i.quantity_cached, i.quantity, 0) AS quantity,
  coalesce(i.stock_quantity, i.quantity_cached, i.quantity, 0) AS quantity_cached,
  coalesce(i.stock_quantity, i.quantity_cached, i.quantity, 0) AS stock_quantity,
  coalesce(i.purchase_rate, 0) AS purchase_rate,
  coalesce(i.selling_rate, 0) AS selling_rate,
  coalesce(i.low_stock_threshold, 5) AS low_stock_threshold,
  coalesce(i.minimum_stock_level, 0) AS minimum_stock_level,
  i.location,
  i.last_updated,
  (coalesce(i.stock_quantity, i.quantity_cached, i.quantity, 0) <= 0) AS is_out_of_stock,
  (
    coalesce(i.stock_quantity, i.quantity_cached, i.quantity, 0) > 0
    AND coalesce(i.stock_quantity, i.quantity_cached, i.quantity, 0) <= coalesce(i.low_stock_threshold, 5)
  ) AS is_low_stock,
  (
    coalesce(i.stock_quantity, i.quantity_cached, i.quantity, 0) <= coalesce(i.low_stock_threshold, 5)
  ) AS needs_reorder,
  CASE
    WHEN coalesce(i.stock_quantity, i.quantity_cached, i.quantity, 0) <= 0 THEN 'out_of_stock'
    WHEN coalesce(i.stock_quantity, i.quantity_cached, i.quantity, 0) <= coalesce(i.low_stock_threshold, 5) THEN 'low_stock'
    ELSE 'in_stock'
  END AS stock_status
FROM public.inventory i
INNER JOIN public.products p ON p.id = i.product_id
WHERE p.is_active = true;

REVOKE ALL ON public.inventory_stock_view FROM PUBLIC, anon;
GRANT SELECT ON public.inventory_stock_view TO authenticated;

-- ── 4. Canonical summary RPC: public.get_inventory_summary ───────────────────
CREATE OR REPLACE FUNCTION public.get_inventory_summary(
  p_search text DEFAULT NULL
)
RETURNS TABLE (
  total_count bigint,
  in_stock_count bigint,
  low_stock_count bigint,
  out_of_stock_count bigint,
  attention_count bigint
)
LANGUAGE sql
STABLE
SECURITY INVOKER
SET search_path = public, extensions, pg_temp
AS $$
  WITH filtered AS (
    SELECT is_out_of_stock, is_low_stock, needs_reorder
    FROM public.inventory_stock_view v
    WHERE nullif(trim(coalesce(p_search, '')), '') IS NULL
       OR v.name ILIKE ('%' || trim(p_search) || '%')
       OR coalesce(v.sku, '') ILIKE ('%' || trim(p_search) || '%')
  )
  SELECT
    count(*)::bigint AS total_count,
    count(*) FILTER (WHERE NOT is_out_of_stock AND NOT is_low_stock)::bigint AS in_stock_count,
    count(*) FILTER (WHERE is_low_stock)::bigint AS low_stock_count,
    count(*) FILTER (WHERE is_out_of_stock)::bigint AS out_of_stock_count,
    count(*) FILTER (WHERE needs_reorder)::bigint AS attention_count
  FROM filtered;
$$;

REVOKE EXECUTE ON FUNCTION public.get_inventory_summary(text) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.get_inventory_summary(text) TO authenticated;

-- ── 5. Backfill 1-item PO headers & fix get_purchase_history / log_multi_item ─
WITH single_line_pos AS (
  SELECT
    pi.purchase_id,
    (array_agg(pi.product_id))[1] AS product_id,
    (array_agg(pi.inventory_id))[1] AS inventory_id,
    (array_agg(pi.quantity))[1] AS quantity,
    (array_agg(pi.purchase_rate))[1] AS purchase_rate,
    (array_agg(pi.selling_rate))[1] AS selling_rate
  FROM public.purchase_items pi
  GROUP BY pi.purchase_id
  HAVING count(*) = 1
)
UPDATE public.purchases pu
SET
  product_id = coalesce(pu.product_id, sl.product_id),
  inventory_id = coalesce(pu.inventory_id, sl.inventory_id),
  quantity = coalesce(pu.quantity, sl.quantity),
  purchase_rate = CASE WHEN coalesce(pu.purchase_rate, 0) = 0 THEN sl.purchase_rate ELSE pu.purchase_rate END,
  selling_rate = CASE WHEN coalesce(pu.selling_rate, 0) = 0 THEN sl.selling_rate ELSE pu.selling_rate END
FROM single_line_pos sl
WHERE pu.id = sl.purchase_id
  AND (
    pu.product_id IS NULL
    OR pu.quantity IS NULL
    OR coalesce(pu.purchase_rate, 0) = 0
  );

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
        OR pu.purchase_code ILIKE ('%' || v_search || '%')
        OR pu.supplier_invoice_number ILIKE ('%' || v_search || '%')
        OR s.name ILIKE ('%' || v_search || '%')
        OR pr.name ILIKE ('%' || v_search || '%')
        OR pr.sku ILIKE ('%' || v_search || '%')
        OR EXISTS (
          SELECT 1 FROM public.purchase_items pi4
          JOIN public.products p4 ON p4.id = pi4.product_id
          WHERE pi4.purchase_id = pu.id
            AND (
              p4.name ILIKE ('%' || v_search || '%')
              OR coalesce(p4.sku, '') ILIKE ('%' || v_search || '%')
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

CREATE OR REPLACE FUNCTION public.log_multi_item_purchase(
  p_supplier_id            UUID DEFAULT NULL,
  p_supplier_name          TEXT DEFAULT NULL,
  p_supplier_phone         TEXT DEFAULT NULL,
  p_supplier_email         TEXT DEFAULT NULL,
  p_supplier_gstin         TEXT DEFAULT NULL,
  p_supplier_address       TEXT DEFAULT NULL,
  p_purchase_date          DATE DEFAULT CURRENT_DATE,
  p_supplier_invoice_id    TEXT DEFAULT NULL,
  p_invoice_image_url      TEXT DEFAULT NULL,
  p_notes                  TEXT DEFAULT NULL,
  p_items                  JSONB DEFAULT '[]'::jsonb,
  p_user_id                UUID DEFAULT NULL
)
RETURNS JSONB
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public, extensions, pg_temp
AS $$
DECLARE
  v_supplier          public.suppliers%ROWTYPE;
  v_purchase_id       UUID;
  v_purchase_code     TEXT;
  v_caller_id         UUID;
  v_item              JSONB;
  v_product_id        UUID;
  v_inventory_id      UUID;
  v_item_id           UUID;
  v_item_name         TEXT;
  v_tax_percent       NUMERIC;
  v_tax_mode          TEXT;
  v_qty               NUMERIC;
  v_purchase_rate     NUMERIC;
  v_selling_rate      NUMERIC;
  v_line_subtotal     NUMERIC;
  v_line_tax          NUMERIC;
  v_line_total        NUMERIC;
  v_is_tracked        BOOLEAN;
  v_serials           JSONB;
  v_serial_text       TEXT;
  v_serial_clean      TEXT;
  v_serials_list      TEXT[];
  v_overall_subtotal  NUMERIC := 0;
  v_overall_tax       NUMERIC := 0;
  v_overall_total     NUMERIC := 0;
  v_existing_id       UUID;
  v_old_qty           NUMERIC;
  v_new_qty           NUMERIC;
  v_first_product_id  UUID := NULL;
  v_first_inv_id      UUID := NULL;
  v_first_qty         NUMERIC := NULL;
  v_first_pur_rate    NUMERIC := 0;
  v_first_sel_rate    NUMERIC := 0;
  v_items_count       INT;
BEGIN
  IF auth.uid() IS NULL AND current_setting('role', true) <> 'service_role' THEN
    RAISE EXCEPTION 'UNAUTHORIZED: Authentication required.';
  END IF;

  IF auth.uid() IS NOT NULL AND NOT (public.is_admin() OR public.is_receptionist()) THEN
    RAISE EXCEPTION 'UNAUTHORIZED: Only administrators and receptionists can record purchases.';
  END IF;

  IF auth.uid() IS NOT NULL THEN
    v_caller_id := auth.uid();
  ELSE
    v_caller_id := coalesce(p_user_id, '00000000-0000-0000-0000-000000000000'::uuid);
  END IF;

  v_items_count := jsonb_array_length(p_items);
  IF v_items_count = 0 THEN
    RAISE EXCEPTION 'Purchase order must contain at least one product item.';
  END IF;

  v_supplier := public.find_or_create_supplier(
    p_supplier_id => p_supplier_id,
    p_name        => p_supplier_name,
    p_phone       => p_supplier_phone,
    p_email       => p_supplier_email,
    p_gstin       => p_supplier_gstin,
    p_address     => p_supplier_address,
    p_user_id     => v_caller_id
  );

  v_purchase_code := public.generate_purchase_code();

  INSERT INTO public.purchases (
    purchase_code, supplier_id, purchase_date, supplier_invoice_number,
    invoice_image_url, notes, logged_by, created_at, status
  ) VALUES (
    v_purchase_code, v_supplier.id, coalesce(p_purchase_date, current_date),
    nullif(trim(p_supplier_invoice_id), ''), nullif(trim(p_invoice_image_url), ''),
    nullif(trim(p_notes), ''), v_caller_id, now(), 'received'
  )
  RETURNING id INTO v_purchase_id;

  FOR v_item IN SELECT * FROM jsonb_array_elements(p_items)
  LOOP
    v_item_name     := trim(coalesce(v_item->>'product_name', ''));
    v_product_id    := nullif((v_item->>'product_id'), '')::UUID;
    v_qty           := coalesce((v_item->>'quantity')::numeric, 1);
    v_purchase_rate := coalesce((v_item->>'purchase_rate')::numeric, 0);
    v_selling_rate  := coalesce((v_item->>'selling_rate')::numeric, 0);
    v_tax_percent   := coalesce((v_item->>'tax_percent')::numeric, 18);
    v_tax_mode      := coalesce(nullif(v_item->>'tax_mode', ''), 'exclusive');
    v_is_tracked    := coalesce((v_item->>'is_serial_tracked')::boolean, true);
    v_serials       := coalesce(v_item->'serials', v_item->'serial_numbers', '[]'::jsonb);

    IF v_qty <= 0 THEN
      RAISE EXCEPTION 'Item "%": quantity must be greater than zero.', v_item_name;
    END IF;

    IF v_is_tracked AND jsonb_array_length(v_serials) <> v_qty::int THEN
      RAISE EXCEPTION 'Item "%": requires exactly % serial numbers (provided %).',
        v_item_name, v_qty::int, jsonb_array_length(v_serials);
    END IF;

    IF v_product_id IS NOT NULL THEN
      SELECT id INTO v_inventory_id FROM public.inventory WHERE product_id = v_product_id LIMIT 1;
    ELSE
      SELECT id INTO v_product_id FROM public.products WHERE lower(trim(name)) = lower(v_item_name) LIMIT 1;
      IF v_product_id IS NOT NULL THEN
        SELECT id INTO v_inventory_id FROM public.inventory WHERE product_id = v_product_id LIMIT 1;
      END IF;
    END IF;

    IF v_product_id IS NULL THEN
      INSERT INTO public.products (name, sku, unit, hsn_sac, tax_mode, is_active, created_by)
      VALUES (
        v_item_name, nullif(trim(v_item->>'sku'), ''), coalesce(nullif(trim(v_item->>'unit'), ''), 'Pcs'),
        nullif(trim(v_item->>'hsn_sac'), ''), v_tax_mode, true, v_caller_id
      )
      RETURNING id INTO v_product_id;
    ELSE
      -- Re-activate product if new stock is explicitly purchased under an archived product record
      UPDATE public.products
      SET is_active = true, updated_at = now()
      WHERE id = v_product_id AND is_active IS DISTINCT FROM true;
    END IF;

    IF v_inventory_id IS NULL THEN
      INSERT INTO public.inventory (
        item_name, quantity, quantity_cached, stock_quantity, unit,
        purchase_rate, selling_rate, product_id, last_updated
      ) VALUES (
        v_item_name, 0, 0, 0, coalesce(nullif(trim(v_item->>'unit'), ''), 'Pcs'),
        v_purchase_rate, v_selling_rate, v_product_id, now()
      )
      RETURNING id INTO v_inventory_id;
    END IF;

    IF v_tax_mode = 'inclusive' THEN
      v_line_total    := round(v_qty * v_purchase_rate, 2);
      v_line_subtotal := round(v_line_total / (1.0 + (v_tax_percent / 100.0)), 2);
      v_line_tax      := v_line_total - v_line_subtotal;
    ELSE
      v_line_subtotal := round(v_qty * v_purchase_rate, 2);
      v_line_tax      := round(v_line_subtotal * (v_tax_percent / 100.0), 2);
      v_line_total    := v_line_subtotal + v_line_tax;
    END IF;

    v_overall_subtotal := v_overall_subtotal + v_line_subtotal;
    v_overall_tax      := v_overall_tax + v_line_tax;
    v_overall_total    := v_overall_total + v_line_total;

    IF v_first_product_id IS NULL THEN
      v_first_product_id := v_product_id;
      v_first_inv_id     := v_inventory_id;
      v_first_qty        := v_qty;
      v_first_pur_rate   := v_purchase_rate;
      v_first_sel_rate   := v_selling_rate;
    END IF;

    INSERT INTO public.purchase_items (
      purchase_id, product_id, inventory_id, quantity, purchase_rate, selling_rate,
      tax_percent, tax_mode, subtotal, tax_amount, total_amount, is_serial_tracked
    ) VALUES (
      v_purchase_id, v_product_id, v_inventory_id, v_qty, v_purchase_rate, v_selling_rate,
      v_tax_percent, v_tax_mode, v_line_subtotal, v_line_tax, v_line_total, v_is_tracked
    )
    RETURNING id INTO v_item_id;

    v_serials_list := ARRAY[]::TEXT[];
    IF v_is_tracked THEN
      FOR v_serial_text IN SELECT jsonb_array_elements_text(v_serials)
      LOOP
        v_serial_text  := trim(v_serial_text);
        v_serial_clean := lower(v_serial_text);

        IF v_serial_clean = ANY(SELECT lower(trim(x)) FROM unnest(v_serials_list) AS x) THEN
          RAISE EXCEPTION 'DUPLICATE_SERIAL: Serial "%" was entered twice in this purchase for "%".',
            v_serial_text, v_item_name;
        END IF;

        SELECT id INTO v_existing_id
        FROM public.inventory_unit_serials
        WHERE product_id = v_product_id AND serial_number_clean = v_serial_clean
        LIMIT 1;

        IF v_existing_id IS NOT NULL THEN
          RAISE EXCEPTION 'DUPLICATE_SERIAL: Serial "%" already exists in inventory for product "%".',
            v_serial_text, v_item_name;
        END IF;

        INSERT INTO public.inventory_unit_serials (
          serial_number, product_id, inventory_id, purchase_id, purchase_item_id,
          unit_cost, status, created_by
        ) VALUES (
          v_serial_text, v_product_id, v_inventory_id, v_purchase_id, v_item_id,
          v_purchase_rate, 'available', v_caller_id
        );

        v_serials_list := array_append(v_serials_list, v_serial_text);
      END LOOP;
    END IF;

    SELECT coalesce(quantity, 0) INTO v_old_qty
    FROM public.inventory WHERE id = v_inventory_id FOR UPDATE;

    UPDATE public.inventory
    SET
      quantity        = coalesce(quantity, 0) + v_qty,
      quantity_cached = coalesce(quantity_cached, 0) + v_qty,
      stock_quantity  = coalesce(stock_quantity, 0) + v_qty,
      purchase_rate   = v_purchase_rate,
      selling_rate    = CASE WHEN v_selling_rate > 0 THEN v_selling_rate ELSE selling_rate END,
      last_updated    = now()
    WHERE id = v_inventory_id
    RETURNING quantity INTO v_new_qty;

    INSERT INTO public.inventory_transactions (
      inventory_id, transaction_type, quantity, reference_note, created_by, serial_numbers
    ) VALUES (
      v_inventory_id, 'IN', v_qty,
      'Purchase Intake (' || v_purchase_code || ') - ' || v_item_name || ' from ' || v_supplier.name,
      v_caller_id,
      CASE WHEN array_length(v_serials_list, 1) > 0 THEN array_to_string(v_serials_list, ', ') ELSE NULL END
    );

    INSERT INTO public.inventory_audit_log (
      inventory_id, changed_by, change_type, old_quantity, new_quantity, changed_at
    ) VALUES (
      v_inventory_id, v_caller_id, 'PURCHASE_INTAKE', v_old_qty, v_new_qty, now()
    );
  END LOOP;

  UPDATE public.purchases
  SET
    product_id    = CASE WHEN v_items_count = 1 THEN v_first_product_id ELSE NULL END,
    inventory_id  = CASE WHEN v_items_count = 1 THEN v_first_inv_id ELSE NULL END,
    quantity      = CASE WHEN v_items_count = 1 THEN v_first_qty ELSE NULL END,
    purchase_rate = CASE WHEN v_items_count = 1 THEN v_first_pur_rate ELSE 0 END,
    selling_rate  = CASE WHEN v_items_count = 1 THEN v_first_sel_rate ELSE 0 END,
    subtotal      = v_overall_subtotal,
    tax_amount    = v_overall_tax,
    total_amount  = v_overall_total
  WHERE id = v_purchase_id;

  INSERT INTO public.purchase_audit_log (
    purchase_id, action, changed_by, details, created_at
  ) VALUES (
    v_purchase_id, 'CREATE_MULTI_ITEM', v_caller_id,
    jsonb_build_object('code', v_purchase_code, 'items_count', v_items_count, 'total', v_overall_total),
    now()
  );

  RETURN jsonb_build_object(
    'success', true,
    'purchase_id', v_purchase_id,
    'purchase_code', v_purchase_code,
    'supplier_name', v_supplier.name,
    'total_amount', v_overall_total,
    'items_count', v_items_count
  );
END;
$$;

REVOKE EXECUTE ON FUNCTION public.log_multi_item_purchase(UUID, TEXT, TEXT, TEXT, TEXT, TEXT, DATE, TEXT, TEXT, TEXT, JSONB, UUID) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.log_multi_item_purchase(UUID, TEXT, TEXT, TEXT, TEXT, TEXT, DATE, TEXT, TEXT, TEXT, JSONB, UUID) TO authenticated;

-- ── 6. Enable Realtime broadcasts on public.products and public.purchases ────
DO $$
BEGIN
  IF NOT EXISTS (
    SELECT 1 FROM pg_publication_tables
    WHERE pubname = 'supabase_realtime' AND schemaname = 'public' AND tablename = 'products'
  ) THEN
    ALTER PUBLICATION supabase_realtime ADD TABLE public.products;
  END IF;

  IF NOT EXISTS (
    SELECT 1 FROM pg_publication_tables
    WHERE pubname = 'supabase_realtime' AND schemaname = 'public' AND tablename = 'purchases'
  ) THEN
    ALTER PUBLICATION supabase_realtime ADD TABLE public.purchases;
  END IF;
END $$;

ALTER TABLE public.products REPLICA IDENTITY FULL;
ALTER TABLE public.inventory REPLICA IDENTITY FULL;

NOTIFY pgrst, 'reload schema';

COMMIT;
