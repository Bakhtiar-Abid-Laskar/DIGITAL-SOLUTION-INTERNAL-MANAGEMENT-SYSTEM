-- ============================================================================
-- Migration: 20261128120000_fix_complete_job_materials_allotment_id.sql
-- Description: Fix ERROR 42703: record "v_mat" has no field "allotment_id"
--              in public.complete_job_materials() and restore atomic job
--              completion + technician holding allocation workflow.
--
-- Root Cause:
--   Migration 20261106024000_make_serial_number_optional.sql replaced
--   complete_job_materials() and introduced references to v_mat.allotment_id
--   (and non-existent material_allotments.used_quantity / 'consumed' statuses).
--   public.job_materials has never had an allotment_id column, so calling
--   complete_job_materials() on any job with materials raised SQLSTATE 42703.
--   That migration also omitted the atomic UPDATE public.jobs SET status = 'Completed'
--   and refunded central inventory directly instead of creating technician
--   holding rows in public.material_allotments.
--
-- Fix:
--   1. Allow quantity >= 0 on public.job_materials (supports used_qty = 0).
--   2. Replace public.complete_job_materials() with clean, schema-accurate,
--      idempotent, atomic reconciliation:
--      - Validates auth & role/technician assignment (including multi-tech).
--      - Skips already-confirmed lines (retry safe / no double allotments).
--      - Optional serial number update (preserves existing if omitted).
--      - Moves leftover qty (added_qty - used_qty > 0) to material_allotments.
--      - Releases reserved unit serial if used_qty = 0.
--      - Atomically marks job Completed with completed_at & work_notes.
-- ============================================================================

-- ─── 1. Ensure job_materials allows quantity = 0 when used_qty = 0 ──────────
ALTER TABLE public.job_materials
  DROP CONSTRAINT IF EXISTS job_materials_quantity_check;

ALTER TABLE public.job_materials
  ADD CONSTRAINT job_materials_quantity_check CHECK (quantity >= 0);

-- ─── 2. Fix public.complete_job_materials ───────────────────────────────────
CREATE OR REPLACE FUNCTION public.complete_job_materials(
  p_job_id        uuid,
  p_materials     jsonb,
  p_work_notes    text DEFAULT NULL,
  p_technician_id uuid DEFAULT NULL
)
RETURNS jsonb
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public, extensions, pg_temp
AS $$
DECLARE
  v_job             RECORD;
  v_tech_id         uuid;
  v_actor_id        uuid;
  v_item            jsonb;
  v_mat_id          uuid;
  v_used_qty        numeric;
  v_added_qty       numeric;
  v_mat             RECORD;
  v_rem_qty         numeric;
  v_serial_number   text;
  v_inv_id          uuid;
  v_prod_id         uuid;
  v_line_tech_id    uuid;
  v_allocated_count integer := 0;
  v_updated_count   integer := 0;
  v_total_used      numeric := 0;
BEGIN
  IF auth.uid() IS NULL AND current_setting('role', true) <> 'service_role' THEN
    RAISE EXCEPTION 'UNAUTHORIZED: Authentication required.';
  END IF;

  -- Lock job row
  SELECT * INTO v_job FROM public.jobs WHERE id = p_job_id FOR UPDATE;
  IF NOT FOUND THEN
    RAISE EXCEPTION 'Job with ID % not found', p_job_id;
  END IF;

  -- Caller check: admin, receptionist, or assigned technician (primary or multi-tech)
  IF auth.uid() IS NOT NULL AND NOT (public.is_admin() OR public.is_receptionist()) THEN
    IF auth.uid() <> COALESCE(v_job.technician_id, '00000000-0000-0000-0000-000000000000'::uuid)
       AND NOT EXISTS (
         SELECT 1
         FROM public.job_technicians jt
         WHERE jt.job_id = p_job_id
           AND jt.technician_id = auth.uid()
           AND jt.removed_at IS NULL
       ) THEN
      RAISE EXCEPTION 'UNAUTHORIZED: You can only complete materials on jobs assigned to you.';
    END IF;
  END IF;

  v_tech_id := COALESCE(p_technician_id, v_job.technician_id, auth.uid());
  IF v_tech_id IS NULL THEN
    RAISE EXCEPTION 'No technician assigned or identified for job %', p_job_id;
  END IF;
  v_actor_id := COALESCE(auth.uid(), v_tech_id);

  IF p_materials IS NOT NULL AND jsonb_array_length(p_materials) > 0 THEN
    FOR v_item IN SELECT * FROM jsonb_array_elements(p_materials)
    LOOP
      v_mat_id := NULLIF(trim(COALESCE(v_item->>'material_id', '')), '')::uuid;
      v_used_qty := (v_item->>'used_qty')::numeric;
      v_serial_number := trim(COALESCE(v_item->>'serial_number', ''));

      IF v_mat_id IS NULL OR v_used_qty IS NULL THEN
        RAISE EXCEPTION 'Invalid material payload element: missing material_id or used_qty';
      END IF;

      SELECT * INTO v_mat
      FROM public.job_materials
      WHERE id = v_mat_id AND job_id = p_job_id
      FOR UPDATE;

      IF NOT FOUND THEN
        RAISE EXCEPTION 'Material line % not found on job %', v_mat_id, p_job_id;
      END IF;

      -- Idempotency guard: if already confirmed, do not double-create allotments
      IF v_mat.checkout_status = 'confirmed' THEN
        v_total_used := v_total_used + COALESCE(v_mat.used_qty, v_mat.quantity, 0);
        CONTINUE;
      END IF;

      v_added_qty := COALESCE(NULLIF(v_mat.added_qty, 0), NULLIF(v_mat.qty_taken, 0), v_mat.quantity);

      IF v_used_qty < 0 THEN
        RAISE EXCEPTION 'Used quantity cannot be negative for %', v_mat.material_name;
      END IF;

      IF v_used_qty > v_added_qty THEN
        RAISE EXCEPTION 'Used quantity (%) cannot exceed added quantity (%) for %',
          v_used_qty, v_added_qty, v_mat.material_name;
      END IF;

      v_rem_qty := v_added_qty - v_used_qty;
      v_line_tech_id := COALESCE(v_mat.technician_id, v_tech_id);

      -- Release reserved unit serial if 0 units were actually consumed
      IF v_used_qty = 0 AND v_mat.serial_id IS NOT NULL THEN
        UPDATE public.inventory_unit_serials
        SET status = 'available',
            reserved_job_id = NULL,
            reserved_at = NULL
        WHERE id = v_mat.serial_id
          AND status = 'reserved'
          AND reserved_job_id = p_job_id;
      END IF;

      -- Serial number is optional: store if provided, preserve existing otherwise
      UPDATE public.job_materials
      SET
        added_qty = v_added_qty,
        used_qty = v_used_qty,
        remaining_qty = v_rem_qty,
        quantity = v_used_qty,
        serial_id = CASE WHEN v_used_qty = 0 THEN NULL ELSE serial_id END,
        serial_number = CASE
          WHEN v_serial_number <> '' THEN v_serial_number
          ELSE v_mat.serial_number
        END,
        technician_id = v_line_tech_id,
        checkout_status = 'confirmed',
        usage_confirmed_at = now(),
        status = CASE WHEN v_used_qty > 0 THEN 'used' ELSE 'unused' END
      WHERE id = v_mat_id;

      -- Leftover unused stock moves into technician holding (material_allotments).
      -- Central inventory is NOT credited here; process_inventory_stock_change skips
      -- confirmation updates, and return_allocated_material restores stock on physical return.
      IF v_rem_qty > 0 THEN
        v_inv_id := v_mat.inventory_id;
        IF v_inv_id IS NULL AND v_mat.product_id IS NOT NULL THEN
          SELECT id INTO v_inv_id
          FROM public.inventory
          WHERE product_id = v_mat.product_id
          LIMIT 1;
        END IF;

        v_prod_id := COALESCE(
          v_mat.product_id,
          (SELECT product_id FROM public.inventory WHERE id = v_inv_id)
        );

        INSERT INTO public.material_allotments (
          job_id,
          inventory_id,
          product_id,
          technician_id,
          allotted_by,
          quantity,
          status,
          allotted_at,
          source_job_material_id,
          notes
        ) VALUES (
          p_job_id,
          v_inv_id,
          v_prod_id,
          v_line_tech_id,
          v_actor_id,
          v_rem_qty,
          'allotted',
          now(),
          v_mat_id,
          'Unused leftover from Job ' || COALESCE(v_job.job_code, 'N/A')
        );

        v_allocated_count := v_allocated_count + 1;
      END IF;

      v_updated_count := v_updated_count + 1;
      v_total_used := v_total_used + v_used_qty;
    END LOOP;
  END IF;

  -- Atomically mark job Completed and update work notes without duplicating pre-filled text
  UPDATE public.jobs
  SET
    status = 'Completed',
    completed_at = COALESCE(completed_at, now()),
    completion_id_verified_at = COALESCE(completion_id_verified_at, now()),
    work_notes = CASE
      WHEN p_work_notes IS NULL OR trim(p_work_notes) = '' THEN work_notes
      WHEN work_notes IS NULL OR trim(work_notes) = '' THEN trim(p_work_notes)
      WHEN trim(p_work_notes) = trim(work_notes)
        OR position(trim(work_notes) in trim(p_work_notes)) = 1 THEN trim(p_work_notes)
      ELSE work_notes || E'\n' || trim(p_work_notes)
    END,
    updated_at = now()
  WHERE id = p_job_id;

  RETURN jsonb_build_object(
    'success', true,
    'job_id', p_job_id,
    'materials_updated', v_updated_count,
    'total_used', v_total_used,
    'total_used_quantity', v_total_used,
    'leftover_allocations_created', v_allocated_count
  );
END;
$$;

REVOKE EXECUTE ON FUNCTION public.complete_job_materials(uuid, jsonb, text, uuid) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.complete_job_materials(uuid, jsonb, text, uuid) TO authenticated;

NOTIFY pgrst, 'reload schema';
