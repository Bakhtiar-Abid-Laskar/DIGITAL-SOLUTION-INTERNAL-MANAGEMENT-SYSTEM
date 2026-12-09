-- ============================================================================
-- Migration: 20261209010000_phase1_technician_job_lock.sql
-- Phase 1: Lock jobs for technicians once status is Completed, Not Repairable,
--          or Delivered.
--
-- Rollback notes:
--   - DROP TRIGGER IF EXISTS trg_enforce_job_material_technician_lock ON public.job_materials;
--   - DROP TRIGGER IF EXISTS trg_enforce_onsite_visit_technician_lock ON public.onsite_visits;
--   - Restore enforce_job_status_permissions() from 20261202050000_strict_completed_only_for_delivered.sql
--   - Restore job_materials_technician_* policies from 20260819000000_baseline_schema.sql
--   - DROP FUNCTION IF EXISTS public.is_job_locked_for_technician(uuid);
--   - DROP FUNCTION IF EXISTS public.is_technician_assigned_to_job(uuid, uuid);
-- ============================================================================

-- 1. Single source-of-truth helpers for technician assignment & lock status
CREATE OR REPLACE FUNCTION public.is_technician_assigned_to_job(
  p_job_id  uuid,
  p_user_id uuid DEFAULT auth.uid()
)
RETURNS boolean
LANGUAGE sql
STABLE
SECURITY DEFINER
SET search_path = public, pg_temp
AS $$
  SELECT
    p_user_id IS NOT NULL
    AND EXISTS (
      SELECT 1
      FROM public.jobs j
      WHERE j.id = p_job_id
        AND (
          j.technician_id = p_user_id
          OR EXISTS (
            SELECT 1
            FROM public.job_technicians jt
            WHERE jt.job_id = j.id
              AND jt.technician_id = p_user_id
              AND jt.removed_at IS NULL
          )
        )
    );
$$;

CREATE OR REPLACE FUNCTION public.is_job_locked_for_technician(p_job_id uuid)
RETURNS boolean
LANGUAGE sql
STABLE
SECURITY DEFINER
SET search_path = public, pg_temp
AS $$
  SELECT EXISTS (
    SELECT 1
    FROM public.jobs j
    WHERE j.id = p_job_id
      AND lower(trim(coalesce(j.status, ''))) IN (
        'completed',
        'not repairable',
        'not_repairable',
        'delivered'
      )
  );
$$;

REVOKE ALL ON FUNCTION public.is_technician_assigned_to_job(uuid, uuid) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.is_technician_assigned_to_job(uuid, uuid) TO authenticated;

REVOKE ALL ON FUNCTION public.is_job_locked_for_technician(uuid) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.is_job_locked_for_technician(uuid) TO authenticated;

-- 2. Enforce technician lock on public.jobs BEFORE UPDATE (preserving Delivered rules)
CREATE OR REPLACE FUNCTION public.enforce_job_status_permissions()
RETURNS trigger
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public, pg_temp
AS $$
BEGIN
  IF NEW.status IS DISTINCT FROM OLD.status THEN
    IF NEW.status = 'Delivered' THEN
      IF current_setting('role', true) <> 'service_role'
         AND auth.uid() IS NOT NULL
         AND NOT (public.is_admin() OR public.is_receptionist()) THEN
        RAISE EXCEPTION 'FORBIDDEN: Only receptionists and admins can mark a job as Delivered.'
          USING ERRCODE = '42501';
      END IF;

      IF COALESCE(OLD.status, '') <> 'Completed' THEN
        RAISE EXCEPTION 'INVALID_DELIVERED_TRANSITION: Only jobs with status Completed can be marked as Delivered.'
          USING ERRCODE = '23514';
      END IF;
    END IF;
  END IF;

  -- Lock jobs in Completed / Not Repairable / Delivered for technicians.
  -- Allows transitioning INTO Completed or Not Repairable from active statuses,
  -- and blocks any technician modifications once OLD.status is locked.
  IF current_setting('role', true) <> 'service_role'
     AND auth.uid() IS NOT NULL
     AND NOT (public.is_admin() OR public.is_receptionist()) THEN
    IF lower(trim(COALESCE(OLD.status, ''))) IN ('completed', 'not repairable', 'not_repairable', 'delivered') THEN
      IF NEW.status IS DISTINCT FROM OLD.status
         OR NEW.work_notes IS DISTINCT FROM OLD.work_notes
         OR NEW.other_status_reason IS DISTINCT FROM OLD.other_status_reason
         OR NEW.job_type_ref_id IS DISTINCT FROM OLD.job_type_ref_id
         OR NEW.completed_at IS DISTINCT FROM OLD.completed_at
         OR NEW.onsite_arrival_selfie_id IS DISTINCT FROM OLD.onsite_arrival_selfie_id
         OR NEW.onsite_arrival_selfie_url IS DISTINCT FROM OLD.onsite_arrival_selfie_url
         OR NEW.onsite_arrival_at IS DISTINCT FROM OLD.onsite_arrival_at
         OR NEW.onsite_completion_selfie_id IS DISTINCT FROM OLD.onsite_completion_selfie_id
         OR NEW.onsite_completion_selfie_url IS DISTINCT FROM OLD.onsite_completion_selfie_url
         OR NEW.onsite_completion_at IS DISTINCT FROM OLD.onsite_completion_at THEN
        RAISE EXCEPTION 'JOB_LOCKED: Job is locked: technicians cannot modify a job that is %.', OLD.status
          USING ERRCODE = '42501';
      END IF;
    END IF;
  END IF;

  RETURN NEW;
END;
$$;

DROP TRIGGER IF EXISTS trg_enforce_job_status_permissions ON public.jobs;
CREATE TRIGGER trg_enforce_job_status_permissions
  BEFORE UPDATE ON public.jobs
  FOR EACH ROW
  EXECUTE FUNCTION public.enforce_job_status_permissions();

-- 3. Update RLS policies on public.job_materials (supports multi-tech & locks finished jobs)
-- Admin & receptionist policy (job_materials_admin_receptionist_all) and admin delete
-- policy (job_materials_admin_delete) remain untouched.
DROP POLICY IF EXISTS "job_materials_technician_select" ON public.job_materials;
CREATE POLICY "job_materials_technician_select"
  ON public.job_materials FOR SELECT TO authenticated
  USING (
    (SELECT public.is_technician())
    AND (
      technician_id = (SELECT auth.uid())
      OR public.is_technician_assigned_to_job(job_id)
    )
  );

DROP POLICY IF EXISTS "job_materials_technician_insert" ON public.job_materials;
CREATE POLICY "job_materials_technician_insert"
  ON public.job_materials FOR INSERT TO authenticated
  WITH CHECK (
    (SELECT public.is_technician())
    AND public.is_technician_assigned_to_job(job_id)
    AND (technician_id IS NULL OR technician_id = (SELECT auth.uid()))
    AND NOT public.is_job_locked_for_technician(job_id)
  );

DROP POLICY IF EXISTS "job_materials_technician_update" ON public.job_materials;
CREATE POLICY "job_materials_technician_update"
  ON public.job_materials FOR UPDATE TO authenticated
  USING (
    (SELECT public.is_technician())
    AND public.is_technician_assigned_to_job(job_id)
    AND NOT public.is_job_locked_for_technician(job_id)
  )
  WITH CHECK (
    (SELECT public.is_technician())
    AND public.is_technician_assigned_to_job(job_id)
    AND NOT public.is_job_locked_for_technician(job_id)
  );

-- Explicit error-raising BEFORE trigger on job_materials for locked jobs (does not alter stock trigger)
CREATE OR REPLACE FUNCTION public.enforce_job_material_technician_lock()
RETURNS trigger
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public, pg_temp
AS $$
DECLARE
  v_job_id uuid;
BEGIN
  IF current_setting('role', true) <> 'service_role'
     AND auth.uid() IS NOT NULL
     AND NOT (public.is_admin() OR public.is_receptionist()) THEN
    v_job_id := COALESCE(NEW.job_id, OLD.job_id);
    IF public.is_job_locked_for_technician(v_job_id) THEN
      RAISE EXCEPTION 'JOB_LOCKED: Job is locked: technicians cannot add, edit, or delete materials on a Completed, Not Repairable, or Delivered job.'
        USING ERRCODE = '42501';
    END IF;
  END IF;
  RETURN COALESCE(NEW, OLD);
END;
$$;

DROP TRIGGER IF EXISTS trg_enforce_job_material_technician_lock ON public.job_materials;
CREATE TRIGGER trg_enforce_job_material_technician_lock
  BEFORE INSERT OR UPDATE OR DELETE ON public.job_materials
  FOR EACH ROW
  EXECUTE FUNCTION public.enforce_job_material_technician_lock();

-- 4. Lock onsite_visits mutations for technicians once a job is locked
CREATE OR REPLACE FUNCTION public.enforce_onsite_visit_technician_lock()
RETURNS trigger
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public, pg_temp
AS $$
DECLARE
  v_job_id uuid;
BEGIN
  IF current_setting('role', true) <> 'service_role'
     AND auth.uid() IS NOT NULL
     AND NOT (public.is_admin() OR public.is_receptionist()) THEN
    v_job_id := COALESCE(NEW.job_id, OLD.job_id);
    IF public.is_job_locked_for_technician(v_job_id) THEN
      RAISE EXCEPTION 'JOB_LOCKED: Job is locked: technicians cannot modify onsite visit photos once a job is Completed, Not Repairable, or Delivered.'
        USING ERRCODE = '42501';
    END IF;
  END IF;
  RETURN COALESCE(NEW, OLD);
END;
$$;

DROP TRIGGER IF EXISTS trg_enforce_onsite_visit_technician_lock ON public.onsite_visits;
CREATE TRIGGER trg_enforce_onsite_visit_technician_lock
  BEFORE INSERT OR UPDATE OR DELETE ON public.onsite_visits
  FOR EACH ROW
  EXECUTE FUNCTION public.enforce_onsite_visit_technician_lock();

-- 5. Add technician lock guards to SECURITY DEFINER RPCs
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

  SELECT * INTO v_job FROM public.jobs WHERE id = p_job_id FOR UPDATE;
  IF NOT FOUND THEN
    RAISE EXCEPTION 'Job with ID % not found', p_job_id;
  END IF;

  IF auth.uid() IS NOT NULL AND NOT (public.is_admin() OR public.is_receptionist()) THEN
    IF NOT public.is_technician_assigned_to_job(p_job_id, auth.uid()) THEN
      RAISE EXCEPTION 'UNAUTHORIZED: You can only complete materials on jobs assigned to you.';
    END IF;

    IF public.is_job_locked_for_technician(p_job_id) THEN
      RAISE EXCEPTION 'JOB_LOCKED: Job is locked: technicians cannot modify materials or status once a job is %.', v_job.status
        USING ERRCODE = '42501';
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

      IF v_used_qty = 0 AND v_mat.serial_id IS NOT NULL THEN
        UPDATE public.inventory_unit_serials
        SET status = 'available',
            reserved_job_id = NULL,
            reserved_at = NULL
        WHERE id = v_mat.serial_id
          AND status = 'reserved'
          AND reserved_job_id = p_job_id;
      END IF;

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
    END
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

CREATE OR REPLACE FUNCTION public.set_job_service_type(
  p_job_id uuid,
  p_job_type_ref_id uuid,
  p_user_id uuid DEFAULT NULL
)
RETURNS jsonb
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public, pg_temp
AS $$
DECLARE
  v_caller_id uuid;
  v_job RECORD;
  v_job_type RECORD;
  v_is_assigned boolean := false;
  v_is_admin boolean := false;
  v_is_receptionist boolean := false;
BEGIN
  v_caller_id := COALESCE(auth.uid(), p_user_id);
  IF v_caller_id IS NULL THEN
    RAISE EXCEPTION 'Unauthorized';
  END IF;

  SELECT * INTO v_job FROM public.jobs WHERE id = p_job_id FOR UPDATE;
  IF NOT FOUND THEN
    RAISE EXCEPTION 'Job % not found', p_job_id;
  END IF;

  SELECT * INTO v_job_type FROM public.job_types WHERE id = p_job_type_ref_id;
  IF NOT FOUND THEN
    RAISE EXCEPTION 'Service catalog item % not found', p_job_type_ref_id;
  END IF;

  SELECT (role = 'admin') INTO v_is_admin FROM public.users WHERE id = v_caller_id;
  SELECT (role = 'receptionist') INTO v_is_receptionist FROM public.users WHERE id = v_caller_id;
  v_is_assigned := public.is_technician_assigned_to_job(p_job_id, v_caller_id);

  IF NOT (COALESCE(v_is_admin, false) OR COALESCE(v_is_receptionist, false) OR v_is_assigned) THEN
    RAISE EXCEPTION 'Not authorized to set service type for job %', p_job_id;
  END IF;

  IF NOT (COALESCE(v_is_admin, false) OR COALESCE(v_is_receptionist, false))
     AND public.is_job_locked_for_technician(p_job_id) THEN
    RAISE EXCEPTION 'JOB_LOCKED: Job is locked: technicians cannot modify service type once a job is %.', v_job.status
      USING ERRCODE = '42501';
  END IF;

  IF v_job.status IN ('Completed', 'Delivered') AND NOT COALESCE(v_is_admin, false) THEN
    RAISE EXCEPTION 'Cannot modify job service type once job is % without admin privileges', v_job.status;
  END IF;

  UPDATE public.jobs
  SET
    job_type_ref_id = p_job_type_ref_id,
    snap_technician_incentive = COALESCE(v_job_type.technician_incentive, 0),
    status = CASE WHEN status = 'Received' THEN 'In Progress' ELSE status END,
    status_changed_at = CASE WHEN status = 'Received' THEN now() ELSE status_changed_at END
  WHERE id = p_job_id;

  RETURN jsonb_build_object(
    'success', true,
    'job_id', p_job_id,
    'job_type_ref_id', p_job_type_ref_id,
    'title', v_job_type.title,
    'customer_charge_amount', v_job_type.customer_charge_amount,
    'snap_technician_incentive', v_job_type.technician_incentive,
    'status', CASE WHEN v_job.status = 'Received' THEN 'In Progress' ELSE v_job.status END,
    'message', 'Job service type assigned successfully.'
  );
END;
$$;

CREATE OR REPLACE FUNCTION public.use_material_allotment(
  p_allotment_id uuid,
  p_job_id       uuid,
  p_quantity     numeric
)
RETURNS jsonb
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public, pg_temp
AS $$
DECLARE
  v_allotment     RECORD;
  v_job           RECORD;
  v_inv           RECORD;
  v_caller_id     uuid;
  v_new_allot_qty numeric;
  v_jm_id         uuid;
BEGIN
  v_caller_id := auth.uid();
  IF v_caller_id IS NULL THEN
    RAISE EXCEPTION 'UNAUTHORIZED: Authentication required.';
  END IF;

  SELECT * INTO v_job
  FROM public.jobs
  WHERE id = p_job_id
  FOR UPDATE;

  IF NOT FOUND THEN
    RAISE EXCEPTION 'Job % not found', p_job_id;
  END IF;

  IF NOT (public.is_admin() OR public.is_receptionist()) THEN
    IF NOT public.is_technician_assigned_to_job(p_job_id, v_caller_id) THEN
      RAISE EXCEPTION 'FORBIDDEN: You can only apply allotted materials to jobs assigned to you.'
        USING ERRCODE = '42501';
    END IF;
    IF public.is_job_locked_for_technician(p_job_id) THEN
      RAISE EXCEPTION 'JOB_LOCKED: Job is locked: technicians cannot add materials once a job is %.', v_job.status
        USING ERRCODE = '42501';
    END IF;
  END IF;

  SELECT * INTO v_allotment
  FROM public.material_allotments
  WHERE id = p_allotment_id
  FOR UPDATE;

  IF NOT FOUND THEN
    RAISE EXCEPTION 'Allotment % not found', p_allotment_id;
  END IF;

  IF v_allotment.status <> 'allotted' THEN
    RAISE EXCEPTION 'Allotment % is not available (status: %)', p_allotment_id, v_allotment.status;
  END IF;

  IF p_quantity <= 0 THEN
    RAISE EXCEPTION 'Quantity must be greater than zero';
  END IF;

  IF p_quantity > v_allotment.quantity THEN
    RAISE EXCEPTION 'Cannot use % — only % available in this allotment',
      p_quantity, v_allotment.quantity;
  END IF;

  SELECT * INTO v_inv FROM public.inventory WHERE id = v_allotment.inventory_id;

  INSERT INTO public.job_materials (
    job_id, material_name, quantity, added_qty, used_qty, remaining_qty,
    unit_cost, inventory_id, technician_id, checkout_status, usage_confirmed_at, status
  ) VALUES (
    p_job_id,
    COALESCE(v_inv.item_name, 'Material'),
    p_quantity, p_quantity, p_quantity, 0,
    COALESCE(v_inv.cost_price, 0),
    NULL,
    v_caller_id,
    'confirmed',
    now(),
    'used'
  ) RETURNING id INTO v_jm_id;

  UPDATE public.job_materials
  SET inventory_id = v_allotment.inventory_id
  WHERE id = v_jm_id;

  v_new_allot_qty := v_allotment.quantity - p_quantity;

  IF v_new_allot_qty <= 0 THEN
    UPDATE public.material_allotments
    SET status = 'returned', returned_at = now(), returned_by = v_caller_id, quantity = 0
    WHERE id = p_allotment_id;
  ELSE
    UPDATE public.material_allotments
    SET quantity = v_new_allot_qty
    WHERE id = p_allotment_id;
  END IF;

  RETURN jsonb_build_object(
    'success',             true,
    'job_material_id',     v_jm_id,
    'used_qty',            p_quantity,
    'remaining_allotment', v_new_allot_qty
  );
END;
$$;

CREATE OR REPLACE FUNCTION public.record_onsite_arrival_checkin(
  p_job_id        uuid,
  p_technician_id uuid,
  p_drive_file_id text,
  p_drive_link    text,
  p_gps_lat       numeric,
  p_gps_lng       numeric
)
RETURNS jsonb
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public, pg_temp
AS $$
DECLARE
  v_job           public.jobs%ROWTYPE;
  v_existing_id   uuid;
  v_visit_id      uuid;
  v_now           timestamptz := now();
BEGIN
  IF auth.uid() IS NULL THEN
    RAISE EXCEPTION 'Unauthorized';
  END IF;

  SELECT * INTO v_job FROM public.jobs WHERE id = p_job_id FOR UPDATE;
  IF NOT FOUND THEN
    RAISE EXCEPTION 'Job not found';
  END IF;

  IF NOT (public.is_admin() OR public.is_receptionist()) THEN
    IF auth.uid() <> p_technician_id OR NOT public.is_technician_assigned_to_job(p_job_id, auth.uid()) THEN
      RAISE EXCEPTION 'FORBIDDEN: You are not assigned to this job.';
    END IF;
    IF public.is_job_locked_for_technician(p_job_id) THEN
      RAISE EXCEPTION 'JOB_LOCKED: Job is locked: technicians cannot record arrival on a % job.', v_job.status
        USING ERRCODE = '42501';
    END IF;
  END IF;

  IF COALESCE(trim(p_drive_file_id), '') = '' THEN
    RAISE EXCEPTION 'Arrival selfie is required.';
  END IF;

  SELECT id INTO v_existing_id
  FROM public.onsite_visits
  WHERE job_id = p_job_id AND technician_id = p_technician_id
  ORDER BY arrival_time DESC NULLS LAST
  LIMIT 1;

  IF v_existing_id IS NOT NULL THEN
    UPDATE public.onsite_visits
    SET
      arrival_time                 = COALESCE(arrival_time, v_now),
      arrival_gps_lat              = p_gps_lat,
      arrival_gps_lng              = p_gps_lng,
      arrival_selfie_drive_file_id = p_drive_file_id,
      arrival_photo_drive_link     = p_drive_link
    WHERE id = v_existing_id
    RETURNING id INTO v_visit_id;
  ELSE
    INSERT INTO public.onsite_visits (
      job_id, technician_id, arrival_time, arrival_gps_lat, arrival_gps_lng,
      arrival_selfie_drive_file_id, arrival_photo_drive_link
    ) VALUES (
      p_job_id, p_technician_id, v_now, p_gps_lat, p_gps_lng,
      p_drive_file_id, p_drive_link
    )
    RETURNING id INTO v_visit_id;
  END IF;

  UPDATE public.jobs
  SET
    onsite_arrival_selfie_id  = COALESCE(onsite_arrival_selfie_id, p_drive_file_id),
    onsite_arrival_selfie_url = COALESCE(onsite_arrival_selfie_url, p_drive_link),
    onsite_arrival_at         = COALESCE(onsite_arrival_at, v_now),
    status = CASE WHEN status = 'Received' THEN 'In Progress' ELSE status END
  WHERE id = p_job_id;

  RETURN jsonb_build_object('success', true, 'visit_id', v_visit_id, 'arrival_at', v_now);
END;
$$;

CREATE OR REPLACE FUNCTION public.record_onsite_completion_selfie(
  p_job_id        uuid,
  p_technician_id uuid,
  p_drive_file_id text,
  p_drive_link    text,
  p_gps_lat       numeric,
  p_gps_lng       numeric
)
RETURNS jsonb
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public, pg_temp
AS $$
DECLARE
  v_job         public.jobs%ROWTYPE;
  v_visit_id    uuid;
  v_now         timestamptz := now();
  v_has_arrival boolean := false;
BEGIN
  IF auth.uid() IS NULL THEN
    RAISE EXCEPTION 'Unauthorized';
  END IF;

  SELECT * INTO v_job FROM public.jobs WHERE id = p_job_id FOR UPDATE;
  IF NOT FOUND THEN
    RAISE EXCEPTION 'Job not found';
  END IF;

  IF NOT (public.is_admin() OR public.is_receptionist()) THEN
    IF auth.uid() <> p_technician_id OR NOT public.is_technician_assigned_to_job(p_job_id, auth.uid()) THEN
      RAISE EXCEPTION 'FORBIDDEN: You are not assigned to this job.';
    END IF;
    IF public.is_job_locked_for_technician(p_job_id) THEN
      RAISE EXCEPTION 'JOB_LOCKED: Job is locked: technicians cannot record completion selfie on a % job.', v_job.status
        USING ERRCODE = '42501';
    END IF;
  END IF;

  IF COALESCE(trim(p_drive_file_id), '') = '' THEN
    RAISE EXCEPTION 'Completion selfie is required.';
  END IF;

  v_has_arrival := (
    v_job.onsite_arrival_at IS NOT NULL OR
    v_job.onsite_arrival_selfie_id IS NOT NULL OR
    EXISTS (
      SELECT 1 FROM public.onsite_visits ov
      WHERE ov.job_id = p_job_id AND (ov.arrival_selfie_drive_file_id IS NOT NULL OR ov.arrival_time IS NOT NULL)
    )
  );

  IF NOT v_has_arrival THEN
    RAISE EXCEPTION 'ONSITE_ARRIVAL_REQUIRED: Take arrival selfie before capturing completion selfie.';
  END IF;

  SELECT id INTO v_visit_id
  FROM public.onsite_visits
  WHERE job_id = p_job_id AND technician_id = p_technician_id
  ORDER BY arrival_time DESC NULLS LAST
  LIMIT 1;

  IF v_visit_id IS NOT NULL THEN
    UPDATE public.onsite_visits
    SET
      departure_time                 = COALESCE(departure_time, v_now),
      departure_gps_lat              = p_gps_lat,
      departure_gps_lng              = p_gps_lng,
      departure_selfie_drive_file_id = p_drive_file_id,
      departure_photo_drive_link     = p_drive_link
    WHERE id = v_visit_id;
  ELSE
    INSERT INTO public.onsite_visits (
      job_id, technician_id, departure_time, departure_gps_lat, departure_gps_lng,
      departure_selfie_drive_file_id, departure_photo_drive_link
    ) VALUES (
      p_job_id, p_technician_id, v_now, p_gps_lat, p_gps_lng,
      p_drive_file_id, p_drive_link
    )
    RETURNING id INTO v_visit_id;
  END IF;

  UPDATE public.jobs
  SET
    onsite_completion_selfie_id  = p_drive_file_id,
    onsite_completion_selfie_url = p_drive_link,
    onsite_completion_at         = COALESCE(onsite_completion_at, v_now)
  WHERE id = p_job_id;

  RETURN jsonb_build_object('success', true, 'visit_id', v_visit_id, 'completion_at', v_now);
END;
$$;

CREATE OR REPLACE FUNCTION public.verify_job_completion_id(
  p_job_id        uuid,
  p_completion_id text
)
RETURNS jsonb
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public, pg_temp
AS $$
DECLARE
  v_job public.jobs%ROWTYPE;
  v_caller_role text;
BEGIN
  IF auth.uid() IS NULL THEN
    RAISE EXCEPTION 'Unauthorized';
  END IF;

  SELECT role INTO v_caller_role FROM public.users WHERE id = auth.uid();
  IF v_caller_role NOT IN ('admin', 'receptionist', 'technician') THEN
    RAISE EXCEPTION 'Forbidden';
  END IF;

  SELECT * INTO v_job FROM public.jobs WHERE id = p_job_id FOR UPDATE;
  IF NOT FOUND THEN
    RAISE EXCEPTION 'Job not found';
  END IF;

  IF v_caller_role = 'technician' THEN
    IF NOT public.is_technician_assigned_to_job(p_job_id, auth.uid()) THEN
      RAISE EXCEPTION 'FORBIDDEN: This job is not assigned to you.'
        USING ERRCODE = '42501';
    END IF;
    IF public.is_job_locked_for_technician(p_job_id) THEN
      RAISE EXCEPTION 'JOB_LOCKED: Job is locked: technicians cannot verify completion ID once a job is %.', v_job.status
        USING ERRCODE = '42501';
    END IF;
  END IF;

  IF UPPER(TRIM(COALESCE(p_completion_id, ''))) != UPPER(TRIM(COALESCE(v_job.completion_id, ''))) THEN
    RAISE EXCEPTION 'Invalid Job Completion ID. Please verify the code provided by the customer.';
  END IF;

  UPDATE public.jobs
    SET completion_id_verified_at = now()
    WHERE id = p_job_id;

  RETURN jsonb_build_object(
    'success', true,
    'message', 'Job Completion ID verified successfully. Commission unlocked.',
    'job_id', p_job_id,
    'verified_at', now()
  );
END;
$$;

NOTIFY pgrst, 'reload schema';
