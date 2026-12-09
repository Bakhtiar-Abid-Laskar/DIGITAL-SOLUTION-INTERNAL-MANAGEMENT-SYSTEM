-- pgTAP tests for Phase 3: LIKE wildcard escaping & role visibility across search RPCs
BEGIN;

SELECT plan(6);

INSERT INTO public.users (id, name, email, role, is_active) VALUES
  ('50000000-0000-0000-0000-000000000001', 'P3 Admin', 'p3_admin@test.local', 'admin', true),
  ('50000000-0000-0000-0000-000000000002', 'P3 Tech', 'p3_tech@test.local', 'technician', true);

INSERT INTO public.customers (id, name, phone, address) VALUES
  ('50000000-0000-0000-0000-000000000101', '100% Genuine Cust', '9876500101', 'Silchar'),
  ('50000000-0000-0000-0000-000000000102', 'Regular Cust_One', '9876500102', 'Guwahati');

-- 1. escape_like_pattern escapes \, %, _
SELECT is(
  public.escape_like_pattern('100%_test\x'),
  '100\%\_test\\x',
  'escape_like_pattern escapes \, %, and _ accurately'
);

-- Switch to Admin
SET LOCAL ROLE authenticated;
SELECT set_config('request.jwt.claims', '{"sub":"50000000-0000-0000-0000-000000000001","role":"authenticated"}', true);

-- 2-4: Literal "%" or "_" matches only records containing "%" or "_", not all rows
SELECT is(
  public.count_customers_v2('100%')::bigint,
  1::bigint,
  'count_customers_v2 treats % as literal character when escaped'
);

SELECT is(
  public.count_customers_v2('Cust_One')::bigint,
  1::bigint,
  'count_customers_v2 treats _ as literal character when escaped'
);

SELECT is(
  (SELECT count(*) FROM public.search_customers_v2('+91 98765-00101', 10, 0))::bigint,
  1::bigint,
  'search_customers_v2 matches formatted +91 phone query'
);

-- Switch to Technician
SELECT set_config('request.jwt.claims', '{"sub":"50000000-0000-0000-0000-000000000002","role":"authenticated"}', true);

-- 5-6: Technician cannot call get_pending_invoices or search_customers
SELECT throws_ok(
  $$ SELECT * FROM public.get_pending_invoices('') $$,
  '42501',
  NULL,
  'Technician cannot access get_pending_invoices'
);

SELECT throws_ok(
  $$ SELECT * FROM public.search_customers('100%') $$,
  '42501',
  NULL,
  'Technician cannot access search_customers'
);

SELECT * FROM finish();
ROLLBACK;
