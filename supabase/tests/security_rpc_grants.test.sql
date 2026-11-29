-- pgTAP security tests for B1 (RPC grants & role checks) and B2/B5 (RLS policies)
BEGIN;

SELECT plan(18);

-- Seed test users
INSERT INTO public.users (id, name, email, role, is_active) VALUES
  ('10000000-0000-0000-0000-000000000001', 'Test Admin', 'admin_sec@test.local', 'admin', true),
  ('10000000-0000-0000-0000-000000000002', 'Test Receptionist', 'rec_sec@test.local', 'receptionist', true),
  ('10000000-0000-0000-0000-000000000003', 'Test Technician', 'tech_sec@test.local', 'technician', true);

-- 1. Verify anon & PUBLIC have NO execute privilege on any hardened RPC
SELECT is(has_function_privilege('anon', 'public.get_pending_invoices(text, integer, integer)', 'EXECUTE'), false, 'anon cannot execute get_pending_invoices');
SELECT is(has_function_privilege('public', 'public.get_pending_invoices(text, integer, integer)', 'EXECUTE'), false, 'PUBLIC cannot execute get_pending_invoices');
SELECT is(has_function_privilege('anon', 'public.search_customers_v2(text, integer, integer)', 'EXECUTE'), false, 'anon cannot execute search_customers_v2');
SELECT is(has_function_privilege('anon', 'public.count_customers_v2(text)', 'EXECUTE'), false, 'anon cannot execute count_customers_v2');
SELECT is(has_function_privilege('anon', 'public.create_invoice_v2(text, text, text, text, text, numeric, text, text, text, uuid, jsonb)', 'EXECUTE'), false, 'anon cannot execute create_invoice_v2');
SELECT is(has_function_privilege('anon', 'public.find_or_create_device_type(text)', 'EXECUTE'), false, 'anon cannot execute find_or_create_device_type');
SELECT is(has_function_privilege('anon', 'public.get_unique_device_types()', 'EXECUTE'), false, 'anon cannot execute get_unique_device_types');
SELECT is(has_function_privilege('anon', 'public.get_job_status_counts(uuid)', 'EXECUTE'), false, 'anon cannot execute get_job_status_counts');

-- 2. Verify unauthenticated call inside body is rejected
RESET ROLE;
SELECT set_config('request.jwt.claims', '{}', true);
SELECT throws_ok(
  $$ SELECT public.get_pending_invoices('', 10, 0) $$,
  'UNAUTHORIZED: Authentication required.',
  'Unauthenticated get_pending_invoices is denied'
);

-- 3. Verify technician is denied admin/receptionist RPCs
SET LOCAL ROLE authenticated;
SELECT set_config('request.jwt.claims', '{"sub":"10000000-0000-0000-0000-000000000003","role":"authenticated"}', true);

SELECT throws_ok(
  $$ SELECT public.get_pending_invoices('', 10, 0) $$,
  'FORBIDDEN: Only administrators and receptionists can view pending invoices.',
  'Technician denied get_pending_invoices'
);
SELECT throws_ok(
  $$ SELECT public.search_customers_v2('', 10, 0) $$,
  'FORBIDDEN: Only administrators and receptionists can search customers.',
  'Technician denied search_customers_v2'
);
SELECT throws_ok(
  $$ SELECT public.count_customers_v2('') $$,
  'FORBIDDEN: Only administrators and receptionists can count customers.',
  'Technician denied count_customers_v2'
);
SELECT throws_ok(
  $$ SELECT public.find_or_create_device_type('Router') $$,
  'FORBIDDEN: Only administrators and receptionists can create device types.',
  'Technician denied find_or_create_device_type'
);
SELECT throws_ok(
  $$ SELECT public.get_job_status_counts('10000000-0000-0000-0000-000000000001'::uuid) $$,
  'FORBIDDEN: Technicians can only view their own job counts.',
  'Technician cannot query another user job counts'
);

-- 4. Verify technician CAN execute allowed staff RPCs
SELECT lives_ok(
  $$ SELECT public.get_unique_device_types() $$,
  'Technician can call get_unique_device_types'
);
SELECT lives_ok(
  $$ SELECT public.get_job_status_counts('10000000-0000-0000-0000-000000000003'::uuid) $$,
  'Technician can call get_job_status_counts for self'
);

-- 5. Verify receptionist CAN execute admin/receptionist RPCs
SELECT set_config('request.jwt.claims', '{"sub":"10000000-0000-0000-0000-000000000002","role":"authenticated"}', true);
SELECT lives_ok(
  $$ SELECT public.get_pending_invoices('', 10, 0) $$,
  'Receptionist can call get_pending_invoices'
);
SELECT lives_ok(
  $$ SELECT public.search_customers_v2('', 10, 0) $$,
  'Receptionist can call search_customers_v2'
);

ROLLBACK;
