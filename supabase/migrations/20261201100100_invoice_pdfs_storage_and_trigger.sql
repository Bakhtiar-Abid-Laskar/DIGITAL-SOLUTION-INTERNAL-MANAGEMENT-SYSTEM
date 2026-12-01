-- ============================================================================
-- Migration: 20261201100100_invoice_pdfs_storage_and_trigger.sql
-- Phase 3: Private Invoice PDF Storage Bucket & Paid-Invoice WhatsApp Trigger
-- What:
--   1. Creates private Storage bucket `invoice-pdfs` (application/pdf, 10MB max)
--      with RLS restricted to authenticated admin & receptionist roles.
--   2. Adds `invoice_id`, `storage_bucket`, and `storage_path` to
--      public.whatsapp_messages for tracking private PDF artifacts.
--   3. Creates trigger `trigger_notify_invoice_paid` on public.invoices to
--      automatically enqueue customer invoice PDFs when an invoice is paid.
-- ============================================================================

-- 1. Create private Storage bucket for rendered invoice PDFs
INSERT INTO storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
VALUES (
  'invoice-pdfs',
  'invoice-pdfs',
  false,
  10485760,
  ARRAY['application/pdf']::text[]
)
ON CONFLICT (id) DO UPDATE SET
  public = false,
  file_size_limit = 10485760,
  allowed_mime_types = ARRAY['application/pdf']::text[];

DROP POLICY IF EXISTS "invoice_pdfs_staff_read" ON storage.objects;
CREATE POLICY "invoice_pdfs_staff_read" ON storage.objects
  FOR SELECT TO authenticated
  USING (
    bucket_id = 'invoice-pdfs'
    AND (
      (SELECT public.is_admin())
      OR (SELECT public.is_receptionist())
    )
  );

DROP POLICY IF EXISTS "invoice_pdfs_staff_insert" ON storage.objects;
CREATE POLICY "invoice_pdfs_staff_insert" ON storage.objects
  FOR INSERT TO authenticated
  WITH CHECK (
    bucket_id = 'invoice-pdfs'
    AND (
      (SELECT public.is_admin())
      OR (SELECT public.is_receptionist())
    )
  );

-- 2. Link outbox rows to invoices and private Storage paths
ALTER TABLE public.whatsapp_messages
  ADD COLUMN IF NOT EXISTS invoice_id     uuid REFERENCES public.invoices(id) ON DELETE SET NULL,
  ADD COLUMN IF NOT EXISTS storage_bucket text,
  ADD COLUMN IF NOT EXISTS storage_path   text;

CREATE INDEX IF NOT EXISTS idx_whatsapp_messages_invoice_id
  ON public.whatsapp_messages (invoice_id)
  WHERE invoice_id IS NOT NULL;

-- 3. Trigger paid invoices -> notify-on-finance-event -> outbox INVOICE_PDF
--    Split into INSERT and UPDATE triggers because PostgreSQL WHEN clauses
--    cannot reference TG_OP or OLD values on INSERT triggers.
DROP TRIGGER IF EXISTS trigger_notify_invoice_paid ON public.invoices;
DROP TRIGGER IF EXISTS trigger_notify_invoice_paid_insert ON public.invoices;
DROP TRIGGER IF EXISTS trigger_notify_invoice_paid_update ON public.invoices;

CREATE TRIGGER trigger_notify_invoice_paid_insert
  AFTER INSERT ON public.invoices
  FOR EACH ROW
  WHEN (lower(COALESCE(NEW.status, '')) = 'paid')
  EXECUTE FUNCTION public.invoke_edge_webhook('notify-on-finance-event');

CREATE TRIGGER trigger_notify_invoice_paid_update
  AFTER UPDATE OF status ON public.invoices
  FOR EACH ROW
  WHEN (
    lower(COALESCE(NEW.status, '')) = 'paid'
    AND lower(COALESCE(OLD.status, '')) IS DISTINCT FROM 'paid'
  )
  EXECUTE FUNCTION public.invoke_edge_webhook('notify-on-finance-event');

NOTIFY pgrst, 'reload schema';

-- ROLLBACK:
-- DROP TRIGGER IF EXISTS trigger_notify_invoice_paid_update ON public.invoices;
-- DROP TRIGGER IF EXISTS trigger_notify_invoice_paid_insert ON public.invoices;
-- DROP POLICY IF EXISTS "invoice_pdfs_staff_insert" ON storage.objects;
-- DROP POLICY IF EXISTS "invoice_pdfs_staff_read" ON storage.objects;
-- ALTER TABLE public.whatsapp_messages DROP COLUMN IF EXISTS storage_path;
-- ALTER TABLE public.whatsapp_messages DROP COLUMN IF EXISTS storage_bucket;
-- ALTER TABLE public.whatsapp_messages DROP COLUMN IF EXISTS invoice_id;
