-- ============================================================================
-- Migration: 20261130100800_restrict_customer_feedback_insert.sql
-- Finding ID: B5 (AUD-RLS-002)
-- What: Drop the unrestricted anonymous INSERT policy "feedback_public_insert"
--       on public.customer_feedback and replace it with an authenticated
--       admin/receptionist INSERT policy.
-- Why:  No anonymous feedback submission endpoint or client exists in the
--       codebase. Leaving WITH CHECK (true) for TO anon, authenticated allowed
--       unauthenticated spam/flooding into customer_feedback.
-- ============================================================================

DROP POLICY IF EXISTS "feedback_public_insert" ON public.customer_feedback;
DROP POLICY IF EXISTS "feedback_staff_insert" ON public.customer_feedback;

CREATE POLICY "feedback_staff_insert"
  ON public.customer_feedback FOR INSERT TO authenticated
  WITH CHECK (
    (SELECT public.is_admin())
    OR (SELECT public.is_receptionist())
  );

NOTIFY pgrst, 'reload schema';

-- ROLLBACK:
-- DROP POLICY IF EXISTS "feedback_staff_insert" ON public.customer_feedback;
-- CREATE POLICY "feedback_public_insert"
--   ON public.customer_feedback FOR INSERT TO anon, authenticated WITH CHECK (true);
