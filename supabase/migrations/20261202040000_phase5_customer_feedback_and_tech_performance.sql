-- ============================================================================
-- Migration: 20261202040000_phase5_customer_feedback_and_tech_performance.sql
-- Phase 5: Customer feedback requests, hashed expiring single-use tokens,
--          per-technician review snapshots, DB rate limiting, strict RLS,
--          immutability guards, and technician performance aggregation RPCs.
-- ============================================================================

-- 1. public.feedback_requests (unique on job_id => max 1 request per job)
CREATE TABLE IF NOT EXISTS public.feedback_requests (
  id                           uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  job_id                       uuid NOT NULL UNIQUE REFERENCES public.jobs(id) ON DELETE CASCADE,
  customer_id                  uuid REFERENCES public.customers(id) ON DELETE SET NULL,
  token_hash                   text NOT NULL UNIQUE,
  reminder_token_hash          text UNIQUE,
  template_type                text NOT NULL CHECK (template_type IN ('completed', 'not_repairable')),
  status                       text NOT NULL DEFAULT 'pending' CHECK (status IN ('pending', 'submitted', 'expired')),
  assigned_technician_snapshot jsonb NOT NULL DEFAULT '[]'::jsonb,
  sent_at                      timestamptz,
  reminder_sent_at             timestamptz,
  expires_at                   timestamptz NOT NULL DEFAULT (now() + interval '30 days'),
  submitted_at                 timestamptz,
  experience_rating            int CHECK (experience_rating BETWEEN 1 AND 5),
  review_message               text CHECK (review_message IS NULL OR char_length(review_message) <= 1000),
  review_source                text NOT NULL DEFAULT 'whatsapp_feedback',
  created_at                   timestamptz NOT NULL DEFAULT now()
);

CREATE INDEX IF NOT EXISTS idx_feedback_requests_status_reminder
  ON public.feedback_requests(status, sent_at, reminder_sent_at)
  WHERE status = 'pending';

CREATE INDEX IF NOT EXISTS idx_feedback_requests_expires_at
  ON public.feedback_requests(expires_at);

ALTER TABLE public.feedback_requests ENABLE ROW LEVEL SECURITY;

-- Admin and Receptionist can read non-secret request status/metrics; no public/technician read/write.
DROP POLICY IF EXISTS "feedback_requests_select_admin_reception" ON public.feedback_requests;
CREATE POLICY "feedback_requests_select_admin_reception"
  ON public.feedback_requests FOR SELECT TO authenticated
  USING ((SELECT public.is_admin()) OR (SELECT public.is_receptionist()));

-- 2. public.technician_reviews (1 row per assigned technician per submitted request)
CREATE TABLE IF NOT EXISTS public.technician_reviews (
  id                  uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  feedback_request_id uuid NOT NULL REFERENCES public.feedback_requests(id) ON DELETE CASCADE,
  job_id              uuid NOT NULL REFERENCES public.jobs(id) ON DELETE CASCADE,
  technician_id       uuid NOT NULL REFERENCES public.users(id) ON DELETE CASCADE,
  customer_id         uuid REFERENCES public.customers(id) ON DELETE SET NULL,
  technician_rating   int NOT NULL CHECK (technician_rating BETWEEN 1 AND 5),
  review_source       text NOT NULL DEFAULT 'whatsapp_feedback',
  created_at          timestamptz NOT NULL DEFAULT now(),
  admin_response      text CHECK (admin_response IS NULL OR char_length(admin_response) <= 1000),
  admin_responded_at  timestamptz,
  resolved            boolean NOT NULL DEFAULT false,
  resolved_by         uuid REFERENCES public.users(id) ON DELETE SET NULL,
  resolved_at         timestamptz,
  UNIQUE (feedback_request_id, technician_id)
);

CREATE INDEX IF NOT EXISTS idx_technician_reviews_tech_created
  ON public.technician_reviews(technician_id, created_at DESC);

CREATE INDEX IF NOT EXISTS idx_technician_reviews_low_rating
  ON public.technician_reviews(resolved, technician_rating)
  WHERE technician_rating <= 2;

ALTER TABLE public.technician_reviews ENABLE ROW LEVEL SECURITY;

-- Admin & Receptionist read all reviews; Technicians read only aggregated scores via RPC.
DROP POLICY IF EXISTS "technician_reviews_select_admin_reception" ON public.technician_reviews;
CREATE POLICY "technician_reviews_select_admin_reception"
  ON public.technician_reviews FOR SELECT TO authenticated
  USING ((SELECT public.is_admin()) OR (SELECT public.is_receptionist()));

-- Admin can ONLY update response / resolution fields (never delete or alter ratings/IDs)
DROP POLICY IF EXISTS "technician_reviews_update_admin_response" ON public.technician_reviews;
CREATE POLICY "technician_reviews_update_admin_response"
  ON public.technician_reviews FOR UPDATE TO authenticated
  USING ((SELECT public.is_admin()))
  WITH CHECK ((SELECT public.is_admin()));

-- 3. Immutable guard: admins cannot edit customer ratings/text or delete reviews/requests
CREATE OR REPLACE FUNCTION public.protect_feedback_immutability()
RETURNS trigger
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public, pg_temp
AS $$
BEGIN
  IF TG_OP = 'DELETE' THEN
    IF current_setting('role', true) <> 'service_role' THEN
      RAISE EXCEPTION 'FORBIDDEN: Customer feedback and reviews cannot be deleted.' USING ERRCODE = '42501';
    END IF;
    RETURN OLD;
  END IF;

  IF TG_TABLE_NAME = 'technician_reviews' AND TG_OP = 'UPDATE' THEN
    IF current_setting('role', true) <> 'service_role' THEN
      IF NEW.feedback_request_id IS DISTINCT FROM OLD.feedback_request_id
         OR NEW.job_id IS DISTINCT FROM OLD.job_id
         OR NEW.technician_id IS DISTINCT FROM OLD.technician_id
         OR NEW.customer_id IS DISTINCT FROM OLD.customer_id
         OR NEW.technician_rating IS DISTINCT FROM OLD.technician_rating
         OR NEW.review_source IS DISTINCT FROM OLD.review_source
         OR NEW.created_at IS DISTINCT FROM OLD.created_at THEN
        RAISE EXCEPTION 'FORBIDDEN: Customer ratings cannot be modified. You may only add an admin response or resolve status.'
          USING ERRCODE = '42501';
      END IF;
    END IF;
  END IF;

  IF TG_TABLE_NAME = 'feedback_requests' AND TG_OP = 'UPDATE' THEN
    IF current_setting('role', true) <> 'service_role' THEN
      RAISE EXCEPTION 'FORBIDDEN: Feedback requests cannot be modified directly by clients.' USING ERRCODE = '42501';
    END IF;
  END IF;

  RETURN NEW;
END;
$$;

DROP TRIGGER IF EXISTS trg_protect_technician_reviews_immutable ON public.technician_reviews;
CREATE TRIGGER trg_protect_technician_reviews_immutable
  BEFORE UPDATE OR DELETE ON public.technician_reviews
  FOR EACH ROW
  EXECUTE FUNCTION public.protect_feedback_immutability();

DROP TRIGGER IF EXISTS trg_protect_feedback_requests_immutable ON public.feedback_requests;
CREATE TRIGGER trg_protect_feedback_requests_immutable
  BEFORE UPDATE OR DELETE ON public.feedback_requests
  FOR EACH ROW
  EXECUTE FUNCTION public.protect_feedback_immutability();

-- 4. DB-backed rate limiting table for public feedback lookups/submissions (service_role only)
CREATE TABLE IF NOT EXISTS public.feedback_rate_limits (
  bucket_key        text PRIMARY KEY,
  hit_count         int NOT NULL DEFAULT 1,
  window_started_at timestamptz NOT NULL DEFAULT now()
);

ALTER TABLE public.feedback_rate_limits ENABLE ROW LEVEL SECURITY;

CREATE OR REPLACE FUNCTION public.check_feedback_rate_limit(
  p_bucket_key      text,
  p_max_hits        int,
  p_window_seconds  int
)
RETURNS boolean
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public, pg_temp
AS $$
DECLARE
  v_now         timestamptz := now();
  v_window_min  timestamptz := v_now - make_interval(secs => p_window_seconds);
  v_hits        int;
BEGIN
  INSERT INTO public.feedback_rate_limits (bucket_key, hit_count, window_started_at)
  VALUES (p_bucket_key, 1, v_now)
  ON CONFLICT (bucket_key) DO UPDATE
  SET
    hit_count = CASE
      WHEN public.feedback_rate_limits.window_started_at < v_window_min THEN 1
      ELSE public.feedback_rate_limits.hit_count + 1
    END,
    window_started_at = CASE
      WHEN public.feedback_rate_limits.window_started_at < v_window_min THEN v_now
      ELSE public.feedback_rate_limits.window_started_at
    END
  RETURNING hit_count INTO v_hits;

  RETURN v_hits <= p_max_hits;
END;
$$;

REVOKE ALL ON FUNCTION public.check_feedback_rate_limit(text, int, int) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.check_feedback_rate_limit(text, int, int) TO service_role;

-- 5. Atomic one-time submission RPC (service_role only; enforces pending + unexpired in single UPDATE)
CREATE OR REPLACE FUNCTION public.submit_feedback_request(
  p_request_id        uuid,
  p_experience_rating int,
  p_review_message    text,
  p_tech_ratings      jsonb
)
RETURNS jsonb
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public, pg_temp
AS $$
DECLARE
  v_req          public.feedback_requests%ROWTYPE;
  v_item         jsonb;
  v_tech_id      uuid;
  v_rating       int;
  v_snap_ids     uuid[];
  v_seen_ids     uuid[] := ARRAY[]::uuid[];
  v_inserted     int := 0;
  v_low_ratings  boolean := false;
BEGIN
  IF p_experience_rating IS NULL OR p_experience_rating < 1 OR p_experience_rating > 5 THEN
    RAISE EXCEPTION 'INVALID_RATING: Experience rating must be between 1 and 5.';
  END IF;

  IF p_tech_ratings IS NULL OR jsonb_typeof(p_tech_ratings) <> 'array' THEN
    RAISE EXCEPTION 'INVALID_PAYLOAD: Technician ratings must be an array.';
  END IF;

  -- Single atomic state transition: only pending and unexpired requests succeed
  UPDATE public.feedback_requests
  SET
    status            = 'submitted',
    submitted_at      = now(),
    experience_rating = p_experience_rating,
    review_message    = NULLIF(left(trim(coalesce(p_review_message, '')), 1000), '')
  WHERE id = p_request_id
    AND status = 'pending'
    AND expires_at > now()
  RETURNING * INTO v_req;

  IF NOT FOUND THEN
    RETURN jsonb_build_object('success', false, 'reason', 'invalid_or_expired');
  END IF;

  SELECT coalesce(array_agg((elem->>'technician_id')::uuid), ARRAY[]::uuid[])
  INTO v_snap_ids
  FROM jsonb_array_elements(v_req.assigned_technician_snapshot) elem
  WHERE elem->>'technician_id' IS NOT NULL;

  IF array_length(v_snap_ids, 1) IS NOT NULL AND jsonb_array_length(p_tech_ratings) <> array_length(v_snap_ids, 1) THEN
    RAISE EXCEPTION 'INVALID_PAYLOAD: All assigned technicians must be rated.';
  END IF;

  FOR v_item IN SELECT * FROM jsonb_array_elements(p_tech_ratings)
  LOOP
    v_tech_id := (v_item->>'technician_id')::uuid;
    v_rating  := (v_item->>'rating')::int;

    IF v_rating IS NULL OR v_rating < 1 OR v_rating > 5 THEN
      RAISE EXCEPTION 'INVALID_RATING: Technician rating must be an integer between 1 and 5.';
    END IF;

    IF NOT (v_tech_id = ANY(v_snap_ids)) THEN
      RAISE EXCEPTION 'INVALID_TECHNICIAN: Technician does not belong to this job snapshot.';
    END IF;

    IF v_tech_id = ANY(v_seen_ids) THEN
      RAISE EXCEPTION 'DUPLICATE_TECHNICIAN: Duplicate rating for technician.';
    END IF;
    v_seen_ids := array_append(v_seen_ids, v_tech_id);

    INSERT INTO public.technician_reviews (
      feedback_request_id,
      job_id,
      technician_id,
      customer_id,
      technician_rating,
      review_source
    ) VALUES (
      v_req.id,
      v_req.job_id,
      v_tech_id,
      v_req.customer_id,
      v_rating,
      v_req.review_source
    )
    ON CONFLICT (feedback_request_id, technician_id) DO NOTHING;

    IF v_rating <= 2 THEN
      v_low_ratings := true;
    END IF;
    v_inserted := v_inserted + 1;
  END LOOP;

  RETURN jsonb_build_object(
    'success', true,
    'request_id', v_req.id,
    'job_id', v_req.job_id,
    'reviews_created', v_inserted,
    'has_low_rating', v_low_ratings
  );
END;
$$;

REVOKE ALL ON FUNCTION public.submit_feedback_request(uuid, int, text, jsonb) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.submit_feedback_request(uuid, int, text, jsonb) TO service_role;

-- 6. Technician performance aggregation RPC (Admin/Reception read all; Technician reads ONLY own aggregated summary)
CREATE OR REPLACE FUNCTION public.get_technician_performance_stats(
  p_technician_id uuid DEFAULT NULL,
  p_min_reviews   int DEFAULT 5
)
RETURNS jsonb
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public, pg_temp
AS $$
DECLARE
  v_uid           uuid := auth.uid();
  v_is_admin      boolean := public.is_admin();
  v_is_recept     boolean := public.is_receptionist();
  v_is_tech       boolean := public.is_technician();
  v_target_tech   uuid := p_technician_id;
  v_summary       jsonb;
  v_technicians   jsonb;
  v_history       jsonb := '[]'::jsonb;
  v_requests_sent bigint := 0;
  v_requests_sub  bigint := 0;
BEGIN
  IF v_uid IS NULL AND current_setting('role', true) <> 'service_role' THEN
    RAISE EXCEPTION 'Unauthorized';
  END IF;

  IF NOT (v_is_admin OR v_is_recept OR current_setting('role', true) = 'service_role') THEN
    IF v_is_tech THEN
      IF v_target_tech IS NOT NULL AND v_target_tech <> v_uid THEN
        RAISE EXCEPTION 'FORBIDDEN: Technicians can only view their own aggregated ratings.' USING ERRCODE = '42501';
      END IF;
      v_target_tech := v_uid;
    ELSE
      RAISE EXCEPTION 'Forbidden' USING ERRCODE = '42501';
    END IF;
  END IF;

  SELECT
    count(*) FILTER (WHERE sent_at IS NOT NULL OR status IN ('pending', 'submitted', 'expired')),
    count(*) FILTER (WHERE status = 'submitted')
  INTO v_requests_sent, v_requests_sub
  FROM public.feedback_requests;

  SELECT COALESCE(jsonb_agg(row_to_json(t) ORDER BY t.qualified DESC, t.performance_score DESC, t.review_count DESC, t.name ASC), '[]'::jsonb)
  INTO v_technicians
  FROM (
    SELECT
      u.id AS technician_id,
      u.name,
      u.is_active,
      COALESCE(r.review_count, 0)::int AS review_count,
      COALESCE(r.avg_technician_rating, 0)::numeric(4,2) AS avg_technician_rating,
      COALESCE(r.avg_experience_rating, 0)::numeric(4,2) AS avg_experience_rating,
      COALESCE(ROUND((r.avg_technician_rating / 5.0) * 100.0, 1), 0)::numeric(5,1) AS performance_score,
      COALESCE(r.low_rating_count, 0)::int AS low_rating_count,
      COALESCE(r.star_1, 0)::int AS star_1,
      COALESCE(r.star_2, 0)::int AS star_2,
      COALESCE(r.star_3, 0)::int AS star_3,
      COALESCE(r.star_4, 0)::int AS star_4,
      COALESCE(r.star_5, 0)::int AS star_5,
      COALESCE(jstats.completed_jobs, 0)::int AS completed_jobs,
      COALESCE(r.feedback_jobs_count, 0)::int AS feedback_count,
      COALESCE(r.review_count, 0) >= GREATEST(1, COALESCE(p_min_reviews, 5)) AS qualified
    FROM public.users u
    LEFT JOIN (
      SELECT
        tr.technician_id,
        count(*) AS review_count,
        count(DISTINCT tr.feedback_request_id) AS feedback_jobs_count,
        avg(tr.technician_rating) AS avg_technician_rating,
        avg(fr.experience_rating) AS avg_experience_rating,
        count(*) FILTER (WHERE tr.technician_rating <= 2) AS low_rating_count,
        count(*) FILTER (WHERE tr.technician_rating = 1) AS star_1,
        count(*) FILTER (WHERE tr.technician_rating = 2) AS star_2,
        count(*) FILTER (WHERE tr.technician_rating = 3) AS star_3,
        count(*) FILTER (WHERE tr.technician_rating = 4) AS star_4,
        count(*) FILTER (WHERE tr.technician_rating = 5) AS star_5
      FROM public.technician_reviews tr
      JOIN public.feedback_requests fr ON fr.id = tr.feedback_request_id
      GROUP BY tr.technician_id
    ) r ON r.technician_id = u.id
    LEFT JOIN (
      SELECT
        jt_u.tech_id,
        count(DISTINCT jt_u.job_id) AS completed_jobs
      FROM (
        SELECT id AS job_id, technician_id AS tech_id
        FROM public.jobs
        WHERE status IN ('Completed', 'Delivered') AND technician_id IS NOT NULL
        UNION
        SELECT j.id AS job_id, jt.technician_id AS tech_id
        FROM public.jobs j
        JOIN public.job_technicians jt ON jt.job_id = j.id
        WHERE j.status IN ('Completed', 'Delivered') AND jt.removed_at IS NULL
      ) jt_u
      GROUP BY jt_u.tech_id
    ) jstats ON jstats.tech_id = u.id
    WHERE u.role = 'technician'
      AND (v_target_tech IS NULL OR u.id = v_target_tech)
  ) t;

  IF v_target_tech IS NOT NULL THEN
    SELECT COALESCE(jsonb_agg(row_to_json(h) ORDER BY h.month ASC), '[]'::jsonb)
    INTO v_history
    FROM (
      SELECT
        to_char(date_trunc('month', tr.created_at), 'YYYY-MM') AS month,
        count(*)::int AS review_count,
        ROUND(avg(tr.technician_rating), 2) AS avg_rating,
        ROUND((avg(tr.technician_rating) / 5.0) * 100.0, 1) AS score
      FROM public.technician_reviews tr
      WHERE tr.technician_id = v_target_tech
        AND tr.created_at >= date_trunc('month', now()) - interval '5 months'
      GROUP BY date_trunc('month', tr.created_at)
    ) h;

    RETURN jsonb_build_object(
      'technician', COALESCE(v_technicians->0, 'null'::jsonb),
      'score_history', v_history
    );
  END IF;

  SELECT jsonb_build_object(
    'total_reviews', COALESCE(count(*), 0),
    'avg_technician_rating', COALESCE(ROUND(avg(tr.technician_rating), 2), 0),
    'low_ratings_count', COALESCE(count(*) FILTER (WHERE tr.technician_rating <= 2 AND NOT tr.resolved), 0),
    'requests_sent', v_requests_sent,
    'requests_submitted', v_requests_sub,
    'completion_rate', CASE WHEN v_requests_sent > 0 THEN ROUND((v_requests_sub::numeric / v_requests_sent::numeric) * 100.0, 1) ELSE 0 END,
    'min_reviews_threshold', GREATEST(1, COALESCE(p_min_reviews, 5))
  )
  INTO v_summary
  FROM public.technician_reviews tr;

  RETURN jsonb_build_object(
    'summary', v_summary,
    'technicians', v_technicians
  );
END;
$$;

GRANT EXECUTE ON FUNCTION public.get_technician_performance_stats(uuid, int) TO authenticated;

NOTIFY pgrst, 'reload schema';
