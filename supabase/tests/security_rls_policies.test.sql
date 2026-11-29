-- pgTAP RLS tests for B2 (whatsapp_messages) and B5 (customer_feedback)
BEGIN;

SELECT plan(3);

INSERT INTO public.users (id, name, email, role, is_active) VALUES
  ('20000000-0000-0000-0000-000000000001', 'Test Admin RLS', 'admin_rls@test.local', 'admin', true),
  ('20000000-0000-0000-0000-000000000003', 'Test Tech RLS', 'tech_rls@test.local', 'technician', true);

INSERT INTO public.whatsapp_messages (id, to_number, message_body, direction, status)
VALUES ('20000000-0000-0000-0000-000000000010', '+919876543210', 'Confidential customer message', 'outbound', 'sent');

-- B2: Technician must see 0 rows from whatsapp_messages
SET LOCAL ROLE authenticated;
SELECT set_config('request.jwt.claims', '{"sub":"20000000-0000-0000-0000-000000000003","role":"authenticated"}', true);

SELECT is(
  (SELECT count(*) FROM public.whatsapp_messages)::bigint,
  0::bigint,
  'B2: Technician sees 0 rows in whatsapp_messages'
);

-- B5: Technician and anon cannot insert into customer_feedback
SELECT throws_ok(
  $$ INSERT INTO public.customer_feedback (job_id, rating, comments) VALUES (gen_random_uuid(), 5, 'Spam') $$,
  '42501',
  NULL,
  'B5: Technician cannot insert into customer_feedback'
);

SET LOCAL ROLE anon;
SELECT throws_ok(
  $$ INSERT INTO public.customer_feedback (job_id, rating, comments) VALUES (gen_random_uuid(), 5, 'Anon spam') $$,
  '42501',
  NULL,
  'B5: Anon cannot insert into customer_feedback'
);

ROLLBACK;
