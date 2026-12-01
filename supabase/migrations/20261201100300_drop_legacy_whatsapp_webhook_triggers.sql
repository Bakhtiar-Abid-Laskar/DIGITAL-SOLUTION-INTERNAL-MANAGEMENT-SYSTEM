-- ============================================================================
-- Migration: 20261201100300_drop_legacy_whatsapp_webhook_triggers.sql
-- Hotfix: Drop legacy baseline triggers & invoke_whatsapp_webhook() that read
--         removed columns (webhook_url, auth_token_enc) from whatsapp_settings.
-- Safe:   Modern Edge Function triggers (trigger_notify_sale_event,
--         trigger_notify_job_created, trigger_notify_job_updated,
--         trigger_notify_invoice_paid_insert/_update) remain intact.
-- ============================================================================

DROP TRIGGER IF EXISTS trigger_whatsapp_job_created ON public.jobs;
DROP TRIGGER IF EXISTS trigger_whatsapp_job_updated ON public.jobs;
DROP TRIGGER IF EXISTS trigger_whatsapp_sale_created ON public.sales;
DROP TRIGGER IF EXISTS trigger_whatsapp_invoice_generated ON public.invoices;
DROP TRIGGER IF EXISTS trigger_whatsapp_payment_received ON public.invoices;

-- Drop function with CASCADE to also clear any legacy trigger attached to `billing` / `billing_legacy`
DROP FUNCTION IF EXISTS public.invoke_whatsapp_webhook() CASCADE;

NOTIFY pgrst, 'reload schema';
