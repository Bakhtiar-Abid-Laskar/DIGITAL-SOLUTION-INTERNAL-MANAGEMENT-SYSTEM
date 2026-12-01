-- ============================================================================
-- Migration: 20261201100200_remove_meta_whatsapp_columns.sql
-- Phase 5: Remove legacy Meta Cloud API & Twilio credential columns from
--          public.whatsapp_settings and standardize provider to 'baileys'.
-- Preserves:
--   - All customer notification toggles & google_review_url on whatsapp_settings
--   - All historical delivery records in public.whatsapp_messages and whatsapp_logs
-- ============================================================================

-- 1. Set default provider to 'baileys' and update existing configuration row(s)
ALTER TABLE public.whatsapp_settings
  ALTER COLUMN provider SET DEFAULT 'baileys';

UPDATE public.whatsapp_settings
SET provider = 'baileys',
    updated_at = now()
WHERE provider IS DISTINCT FROM 'baileys';

-- 2. Drop legacy Meta Cloud API & Twilio credential columns (confirmed in Phase 5)
ALTER TABLE public.whatsapp_settings
  DROP COLUMN IF EXISTS account_sid,
  DROP COLUMN IF EXISTS auth_token_enc,
  DROP COLUMN IF EXISTS from_number,
  DROP COLUMN IF EXISTS webhook_url,
  DROP COLUMN IF EXISTS phone_number_id,
  DROP COLUMN IF EXISTS waba_id,
  DROP COLUMN IF EXISTS access_token,
  DROP COLUMN IF EXISTS app_secret,
  DROP COLUMN IF EXISTS verify_token;

NOTIFY pgrst, 'reload schema';

-- ROLLBACK (columns only; previously stored secret values cannot be restored after DROP):
-- ALTER TABLE public.whatsapp_settings
--   ALTER COLUMN provider SET DEFAULT 'meta_cloud_api',
--   ADD COLUMN IF NOT EXISTS account_sid TEXT,
--   ADD COLUMN IF NOT EXISTS auth_token_enc TEXT,
--   ADD COLUMN IF NOT EXISTS from_number TEXT,
--   ADD COLUMN IF NOT EXISTS webhook_url TEXT,
--   ADD COLUMN IF NOT EXISTS phone_number_id TEXT,
--   ADD COLUMN IF NOT EXISTS waba_id TEXT,
--   ADD COLUMN IF NOT EXISTS access_token TEXT,
--   ADD COLUMN IF NOT EXISTS app_secret TEXT,
--   ADD COLUMN IF NOT EXISTS verify_token TEXT;
