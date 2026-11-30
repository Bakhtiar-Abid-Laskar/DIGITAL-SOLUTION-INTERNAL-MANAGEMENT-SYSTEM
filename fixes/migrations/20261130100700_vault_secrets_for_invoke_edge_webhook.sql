-- ============================================================================
-- Migration: 20261130100700_vault_secrets_for_invoke_edge_webhook.sql
-- Finding ID: B4 (AUD-SEC-005, AUD-EDGE-006)
-- What: Redefine public.invoke_edge_webhook() to read the webhook secret
--       (app_webhook_secret) and API gateway token (edge_webhook_auth_token)
--       from Supabase Vault (vault.decrypted_secrets) instead of hardcoded
--       literals.
-- Why:  20261106023500_fix_push_notification_webhook_secret.sql embedded a
--       plaintext webhook secret and anon JWT directly in SQL. If a Vault
--       secret is missing, this function logs a WARNING and returns without
--       raising an exception so business writes are never blocked.
-- ============================================================================

CREATE OR REPLACE FUNCTION public.invoke_edge_webhook()
RETURNS trigger
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public, pg_temp
AS $$
DECLARE
  base_url text;
  target_func text;
  webhook_url text;
  payload jsonb;
  request_id bigint;
  webhook_secret text;
  auth_token text;
  headers_obj jsonb;
BEGIN
  base_url := COALESCE(
    nullif(current_setting('app.settings.edge_functions_base_url', true), ''),
    'https://sssdjuxbelektszepikt.supabase.co/functions/v1/'
  );

  target_func := TG_ARGV[0];

  IF target_func IS NULL OR target_func = '' THEN
    RETURN CASE WHEN TG_OP = 'DELETE' THEN OLD ELSE NEW END;
  END IF;

  IF target_func LIKE 'http://%' OR target_func LIKE 'https://%' THEN
    webhook_url := target_func;
  ELSE
    webhook_url := base_url || target_func;
  END IF;

  -- 1. Read internal webhook secret from Supabase Vault (app_webhook_secret)
  BEGIN
    SELECT decrypted_secret INTO webhook_secret
    FROM vault.decrypted_secrets
    WHERE name = 'app_webhook_secret'
    LIMIT 1;
  EXCEPTION WHEN OTHERS THEN
    webhook_secret := NULL;
  END;

  IF webhook_secret IS NULL OR webhook_secret = '' THEN
    webhook_secret := nullif(current_setting('app.settings.webhook_secret', true), '');
  END IF;

  -- 2. Read gateway Authorization/apikey token from Supabase Vault (edge_webhook_auth_token)
  BEGIN
    SELECT decrypted_secret INTO auth_token
    FROM vault.decrypted_secrets
    WHERE name = 'edge_webhook_auth_token'
    LIMIT 1;
  EXCEPTION WHEN OTHERS THEN
    auth_token := NULL;
  END;

  IF webhook_secret IS NULL OR webhook_secret = '' THEN
    RAISE WARNING 'invoke_edge_webhook: Vault secret "app_webhook_secret" is not configured; skipping webhook dispatch for %', target_func;
    RETURN CASE WHEN TG_OP = 'DELETE' THEN OLD ELSE NEW END;
  END IF;

  payload := jsonb_build_object(
    'type', TG_OP,
    'table', TG_TABLE_NAME,
    'schema', TG_TABLE_SCHEMA,
    'record', CASE WHEN TG_OP = 'DELETE' THEN NULL ELSE row_to_json(NEW) END,
    'old_record', CASE WHEN TG_OP = 'INSERT' THEN NULL ELSE row_to_json(OLD) END
  );

  headers_obj := jsonb_build_object(
    'Content-Type', 'application/json',
    'x-webhook-secret', webhook_secret,
    'webhook-signature', webhook_secret
  );

  IF auth_token IS NOT NULL AND auth_token <> '' THEN
    headers_obj := headers_obj || jsonb_build_object(
      'apikey', auth_token,
      'Authorization', 'Bearer ' || auth_token
    );
  END IF;

  BEGIN
    SELECT net.http_post(
      url := webhook_url,
      headers := headers_obj,
      body := payload
    ) INTO request_id;
  EXCEPTION WHEN OTHERS THEN
    RAISE WARNING 'Edge webhook dispatch failed: %', SQLERRM;
  END;

  RETURN CASE WHEN TG_OP = 'DELETE' THEN OLD ELSE NEW END;
END;
$$;

-- ROLLBACK:
-- Re-run 20261026050000_full_audit_remediation.sql section 3A
