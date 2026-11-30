-- ============================================================================
-- Migration: 20261130100500_drop_permissive_whatsapp_messages_policy.sql
-- Finding ID: B2 (AUD-RLS-001)
-- What: Drop the leftover permissive SELECT policy "Staff can view whatsapp
--       messages" on public.whatsapp_messages.
-- Why:  20261026050000_full_audit_remediation.sql attempted to drop
--       "whatsapp_messages_read", leaving "Staff can view whatsapp messages"
--       (USING (true)) active, which allowed technicians to read all customer
--       WhatsApp messages. Remaining policies restrict SELECT/ALL to admin
--       and receptionist.
-- ============================================================================

DROP POLICY IF EXISTS "Staff can view whatsapp messages" ON public.whatsapp_messages;

NOTIFY pgrst, 'reload schema';

-- ROLLBACK:
-- CREATE POLICY "Staff can view whatsapp messages"
--   ON public.whatsapp_messages FOR SELECT TO authenticated USING (true);
