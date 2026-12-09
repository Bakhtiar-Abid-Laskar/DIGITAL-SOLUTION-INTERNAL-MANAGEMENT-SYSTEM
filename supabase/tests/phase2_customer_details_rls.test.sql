-- pgTAP RLS tests for Phase 2: Narrow technician visibility on public.customers
BEGIN;

SELECT plan(8);

INSERT INTO public.users (id, name, email, role, is_active) VALUES
  ('40000000-0000-0000-0000-000000000001', 'P2 Receptionist', 'p2_recept@test.local', 'receptionist', true),
  ('40000000-0000-0000-0000-000000000002', 'P2 Tech A', 'p2_techa@test.local', 'technician', true),
  ('40000000-0000-0000-0000-000000000003', 'P2 Tech B', 'p2_techb@test.local', 'technician', true),
  ('40000000-0000-0000-0000-000000000004', 'P2 CoTech A', 'p2_cotecha@test.local', 'technician', true);

INSERT INTO public.customers (id, name, phone, email, address) VALUES
  ('40000000-0000-0000-0000-000000000101', 'Customer A', '9876500001', 'a@test.local', '12 MG Road, Silchar'),
  ('40000000-0000-0000-0000-000000000102', 'Customer B', '9876500002', 'b@test.local', '44 Station Road, Guwahati'),
  ('40000000-0000-0000-0000-000000000103', 'Customer Unassigned', '9876500003', 'u@test.local', '99 Private Lane');

INSERT INTO public.jobs (
  id, job_code, customer_id, customer_name, customer_contact, customer_address,
  reported_issue, status, technician_id, receptionist_id
) VALUES
  ('40000000-0000-0000-0000-000000000201', 'TEST-P2-201', '40000000-0000-0000-0000-000000000101', 'Customer A', '9876500001', '12 MG Road, Silchar',
   'No display', 'In Progress', '40000000-0000-0000-0000-000000000002', '40000000-0000-0000-0000-000000000001'),
  ('40000000-0000-0000-0000-000000000202', 'TEST-P2-202', '40000000-0000-0000-0000-000000000102', 'Customer B', '9876500002', '44 Station Road, Guwahati',
   'Dead fan', 'In Progress', '40000000-0000-0000-0000-000000000003', '40000000-0000-0000-0000-000000000001');

-- Co-assign CoTech A to Job 201 (Customer A)
INSERT INTO public.job_technicians (job_id, technician_id)
VALUES ('40000000-0000-0000-0000-000000000201', '40000000-0000-0000-0000-000000000004');

-- Switch to Tech A
SET LOCAL ROLE authenticated;
SELECT set_config('request.jwt.claims', '{"sub":"40000000-0000-0000-0000-000000000002","role":"authenticated"}', true);

SELECT is(
  (SELECT count(*) FROM public.customers WHERE id = '40000000-0000-0000-0000-000000000101')::bigint,
  1::bigint,
  'Tech A can view linked customer for assigned job'
);

SELECT is(
  (SELECT count(*) FROM public.customers WHERE id IN ('40000000-0000-0000-0000-000000000102', '40000000-0000-0000-0000-000000000103'))::bigint,
  0::bigint,
  'Tech A sees 0 rows for Tech B customer and unassigned customer'
);

SELECT is(
  (SELECT count(*) FROM public.jobs WHERE id = '40000000-0000-0000-0000-000000000202')::bigint,
  0::bigint,
  'Tech A sees 0 rows for Tech B job'
);

SELECT throws_ok(
  $$ SELECT * FROM public.search_customers_v2('') $$,
  '42501',
  NULL,
  'Technician cannot bypass RLS via search_customers_v2'
);

-- Switch to CoTech A (multi-technician assignment via job_technicians)
SELECT set_config('request.jwt.claims', '{"sub":"40000000-0000-0000-0000-000000000004","role":"authenticated"}', true);

SELECT is(
  (SELECT count(*) FROM public.customers WHERE id = '40000000-0000-0000-0000-000000000101')::bigint,
  1::bigint,
  'Co-assigned tech can view linked customer via job_technicians'
);

SELECT is(
  (SELECT count(*) FROM public.customers WHERE id = '40000000-0000-0000-0000-000000000102')::bigint,
  0::bigint,
  'Co-assigned tech cannot view unrelated Customer B'
);

-- Switch to Receptionist
SELECT set_config('request.jwt.claims', '{"sub":"40000000-0000-0000-0000-000000000001","role":"authenticated"}', true);

SELECT is(
  (SELECT count(*) FROM public.customers WHERE id IN (
    '40000000-0000-0000-0000-000000000101',
    '40000000-0000-0000-0000-000000000102',
    '40000000-0000-0000-0000-000000000103'
  ))::bigint,
  3::bigint,
  'Receptionist can read all customers'
);

SELECT lives_ok(
  $$ SELECT * FROM public.search_customers_v2('Customer A', 10, 0) $$,
  'Receptionist can execute search_customers_v2'
);

SELECT * FROM finish();
ROLLBACK;
