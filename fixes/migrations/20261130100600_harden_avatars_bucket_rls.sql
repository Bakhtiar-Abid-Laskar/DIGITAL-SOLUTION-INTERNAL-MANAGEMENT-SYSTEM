-- ============================================================================
-- Migration: 20261130100600_harden_avatars_bucket_rls.sql
-- Finding ID: B3 (AUD-SEC-004)
-- What: Restrict UPDATE and DELETE on storage.objects (bucket 'avatars') to
--       the object owner or an active admin, and scope INSERT to the caller's
--       own user-id prefix (<userId>_* or <userId>/*) or admin.
-- Why:  20260822140000_profile_pictures_and_avatars.sql allowed any
--       authenticated user to update or delete any avatar in the bucket.
--       Public SELECT is preserved because the avatars bucket is public.
-- ============================================================================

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
    AND (
      owner = auth.uid()
      OR (SELECT public.is_admin())
    )
  )
  WITH CHECK (
    bucket_id = 'avatars'
    AND (
      owner = auth.uid()
      OR (SELECT public.is_admin())
    )
  );

DROP POLICY IF EXISTS "avatars_auth_delete" ON storage.objects;
CREATE POLICY "avatars_auth_delete" ON storage.objects
  FOR DELETE TO authenticated
  USING (
    bucket_id = 'avatars'
    AND (
      owner = auth.uid()
      OR (SELECT public.is_admin())
    )
  );

-- ROLLBACK:
-- Re-run section 3 of 20260822140000_profile_pictures_and_avatars.sql
