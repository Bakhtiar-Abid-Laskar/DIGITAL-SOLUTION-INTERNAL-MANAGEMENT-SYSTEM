-- pgTAP tests for Phase 1: Technician Job Lock (Completed, Not Repairable, Delivered)
BEGIN;

SELECT plan(24);

-- Seed test users (Admin, Receptionist, Primary Tech, Secondary Co-Assigned Tech)
INSERT INTO public.users (id, name, email, role, is_active) VALUES
  ('30000000-0000-0000-0000-000000000001', 'Phase1 Admin', 'p1_admin@test.local', 'admin', true),
  ('30000000-0000-0000-0000-000000000002', 'Phase1 Receptionist', 'p1_recept@test.local', 'receptionist', true),
  ('30000000-0000-0000-0000-000000000003', 'Phase1 Tech One', 'p1_tech1@test.local', 'technician', true),
  ('30000000-0000-0000-0000-000000000004', 'Phase1 Tech Two', 'p1_tech2@test.local', 'technician', true)
ON CONFLICT (id) DO NOTHING;

-- Seed service catalog item, inventory item, and material allotment
INSERT INTO public.job_types (id, title, customer_charge_amount, technician_incentive, is_active)
VALUES ('30000000-0000-0000-0000-000000000090', 'Phase1 Diagnostic', 500, 100, true)
ON CONFLICT (id) DO NOTHING;

INSERT INTO public.inventory (id, item_name, quantity, unit, cost_price, selling_rate)
VALUES ('30000000-0000-0000-0000-000000000091', 'Phase1 Fuse', 20, 'Pcs', 50, 100)
ON CONFLICT (id) DO NOTHING;

-- Seed jobs across active and locked states
INSERT INTO public.jobs (
  id, job_code, customer_name, customer_contact, reported_issue,
  job_type, status, technician_id, receptionist_id
) VALUES
  ('30000000-0000-0000-0000-000000000101', 'TEST-P1-101', 'Cust Active', '9876543211', 'No power',
   'Inhouse', 'In Progress', '30000000-0000-0000-0000-000000000003', '30000000-0000-0000-0000-000000000002'),
  ('30000000-0000-0000-0000-000000000102', 'TEST-P1-102', 'Cust Completed', '9876543212', 'Display issue',
   'Inhouse', 'Completed', '30000000-0000-0000-0000-000000000003', '30000000-0000-0000-0000-000000000002'),
  ('30000000-0000-0000-0000-000000000103', 'TEST-P1-103', 'Cust NotRep', '9876543213', 'Burnt board',
   'Inhouse', 'Not Repairable', '30000000-0000-0000-0000-000000000003', '30000000-0000-0000-0000-000000000002'),
  ('30000000-0000-0000-0000-000000000104', 'TEST-P1-104', 'Cust Delivered', '9876543214', 'Battery dead',
   'Inhouse', 'Delivered', '30000000-0000-0000-0000-000000000003', '30000000-0000-0000-0000-000000000002'),
  ('30000000-0000-0000-0000-000000000105', 'TEST-P1-105', 'Cust Transition', '9876543215', 'Port loose',
   'Inhouse', 'In Progress', '30000000-0000-0000-0000-000000000003', '30000000-0000-0000-0000-000000000002');

-- Co-assign Tech Two via job_technicians on Completed job 102 and Active job 101
INSERT INTO public.job_technicians (job_id, technician_id) VALUES
  ('30000000-0000-0000-0000-000000000101', '30000000-0000-0000-0000-000000000004'),
  ('30000000-0000-0000-0000-000000000102', '30000000-0000-0000-0000-000000000004');

-- Seed existing material rows on Completed job 102 and Active job 101
INSERT INTO public.job_materials (
  id, job_id, material_name, quantity, unit_cost, technician_id
) VALUES
  ('30000000-0000-0000-0000-000000000201', '30000000-0000-0000-0000-000000000101', 'Active Wire', 1, 20, '30000000-0000-0000-0000-000000000003'),
  ('30000000-0000-0000-0000-000000000202', '30000000-0000-0000-0000-000000000102', 'Completed Wire', 1, 20, '30000000-0000-0000-0000-000000000003');

-- Seed an active allotment for Tech One
INSERT INTO public.material_allotments (
  id, job_id, inventory_id, allotted_by, quantity, status
) VALUES
  ('30000000-0000-0000-0000-000000000301', '30000000-0000-0000-0000-000000000101', '30000000-0000-0000-0000-000000000091', '30000000-0000-0000-0000-000000000001', 5, 'allotted');

-- Helper function checks
SELECT is(public.is_job_locked_for_technician('30000000-0000-0000-0000-000000000101'), false, 'Active In Progress job is unlocked');
SELECT is(public.is_job_locked_for_technician('30000000-0000-0000-0000-000000000102'), true, 'Completed job is locked');
SELECT is(public.is_job_locked_for_technician('30000000-0000-0000-0000-000000000103'), true, 'Not Repairable job is locked');
SELECT is(public.is_job_locked_for_technician('30000000-0000-0000-0000-000000000104'), true, 'Delivered job is locked');

-- ============================================================================
-- Switch to Primary Technician (Tech One)
-- ============================================================================
SET LOCAL ROLE authenticated;
SELECT set_config('request.jwt.claims', '{"sub":"30000000-0000-0000-0000-000000000003","role":"authenticated"}', true);

-- 5-7: Active In Progress job allows material insert, notes update, and transition INTO Completed
SELECT lives_ok(
  $$ INSERT INTO public.job_materials (job_id, material_name, quantity, unit_cost, technician_id)
     VALUES ('30000000-0000-0000-0000-000000000101', 'Solder', 1, 15, '30000000-0000-0000-0000-000000000003') $$,
  'Tech can insert material on In Progress job'
);

SELECT lives_ok(
  $$ UPDATE public.jobs SET work_notes = 'Working on it' WHERE id = '30000000-0000-0000-0000-000000000101' $$,
  'Tech can update work_notes on In Progress job'
);

SELECT lives_ok(
  $$ UPDATE public.jobs SET status = 'Completed', completed_at = now() WHERE id = '30000000-0000-0000-0000-000000000105' $$,
  'Tech can transition In Progress job INTO Completed'
);

-- 8-14: Locked Completed job (102) rejects job edits, material edits, and RPCs
SELECT throws_ok(
  $$ UPDATE public.jobs SET status = 'In Progress' WHERE id = '30000000-0000-0000-0000-000000000102' $$,
  '42501',
  NULL,
  'Tech cannot change status on Completed job'
);

SELECT throws_ok(
  $$ UPDATE public.jobs SET work_notes = 'Late edit' WHERE id = '30000000-0000-0000-0000-000000000102' $$,
  '42501',
  NULL,
  'Tech cannot edit work_notes on Completed job'
);

SELECT throws_ok(
  $$ INSERT INTO public.job_materials (job_id, material_name, quantity, unit_cost, technician_id)
     VALUES ('30000000-0000-0000-0000-000000000102', 'Blocked Part', 1, 10, '30000000-0000-0000-0000-000000000003') $$,
  '42501',
  NULL,
  'Tech cannot insert material on Completed job'
);

UPDATE public.job_materials SET quantity = 9 WHERE id = '30000000-0000-0000-0000-000000000202';
SELECT is(
  (SELECT quantity FROM public.job_materials WHERE id = '30000000-0000-0000-0000-000000000202'),
  1::numeric,
  'Tech cannot update existing material on Completed job (RLS blocks update)'
);

DELETE FROM public.job_materials WHERE id = '30000000-0000-0000-0000-000000000202';
SELECT is(
  (SELECT count(*) FROM public.job_materials WHERE id = '30000000-0000-0000-0000-000000000202')::bigint,
  1::bigint,
  'Tech cannot delete existing material on Completed job'
);

SELECT throws_ok(
  $$ SELECT public.set_job_service_type('30000000-0000-0000-0000-000000000102', '30000000-0000-0000-0000-000000000090') $$,
  '42501',
  NULL,
  'Tech cannot call set_job_service_type on Completed job'
);

SELECT throws_ok(
  $$ SELECT public.use_material_allotment('30000000-0000-0000-0000-000000000301', '30000000-0000-0000-0000-000000000102', 1) $$,
  '42501',
  NULL,
  'Tech cannot apply allotted material on Completed job'
);

-- 15-16: RPCs on Completed job reject technician
SELECT throws_ok(
  $$ SELECT public.complete_job_materials('30000000-0000-0000-0000-000000000102', '[]'::jsonb, 'Attempted bypass') $$,
  '42501',
  NULL,
  'Tech cannot call complete_job_materials on Completed job'
);

SELECT throws_ok(
  $$ SELECT public.record_onsite_arrival_checkin('30000000-0000-0000-0000-000000000102', '30000000-0000-0000-0000-000000000003', 'file-1', 'https://example.com/1', 24.8, 92.8) $$,
  '42501',
  NULL,
  'Tech cannot record onsite arrival on Completed job'
);

-- 17-19: Not Repairable (103) and Delivered (104) lock technician
SELECT throws_ok(
  $$ UPDATE public.jobs SET status = 'In Progress' WHERE id = '30000000-0000-0000-0000-000000000103' $$,
  '42501',
  NULL,
  'Tech cannot reopen Not Repairable job'
);

SELECT throws_ok(
  $$ INSERT INTO public.job_materials (job_id, material_name, quantity, unit_cost, technician_id)
     VALUES ('30000000-0000-0000-0000-000000000103', 'Blocked Part NR', 1, 10, '30000000-0000-0000-0000-000000000003') $$,
  '42501',
  NULL,
  'Tech cannot insert material on Not Repairable job'
);

SELECT throws_ok(
  $$ UPDATE public.jobs SET work_notes = 'Delivered edit' WHERE id = '30000000-0000-0000-0000-000000000104' $$,
  '42501',
  NULL,
  'Tech cannot edit Delivered job'
);

-- ============================================================================
-- Switch to Co-Assigned Technician (Tech Two via job_technicians)
-- ============================================================================
SELECT set_config('request.jwt.claims', '{"sub":"30000000-0000-0000-0000-000000000004","role":"authenticated"}', true);

-- 20-21: Co-assigned tech can insert on Active job 101, blocked on Completed job 102
SELECT lives_ok(
  $$ INSERT INTO public.job_materials (job_id, material_name, quantity, unit_cost, technician_id)
     VALUES ('30000000-0000-0000-0000-000000000101', 'CoTech Part', 1, 25, '30000000-0000-0000-0000-000000000004') $$,
  'Co-assigned tech can insert material on In Progress job'
);

SELECT throws_ok(
  $$ INSERT INTO public.job_materials (job_id, material_name, quantity, unit_cost, technician_id)
     VALUES ('30000000-0000-0000-0000-000000000102', 'CoTech Blocked', 1, 25, '30000000-0000-0000-0000-000000000004') $$,
  '42501',
  NULL,
  'Co-assigned tech cannot insert material on Completed job'
);

-- ============================================================================
-- Switch to Receptionist & Admin — must retain full permissions
-- ============================================================================
SELECT set_config('request.jwt.claims', '{"sub":"30000000-0000-0000-0000-000000000002","role":"authenticated"}', true);

-- 22-23: Receptionist can mark Completed job 102 as Delivered and add correction material
SELECT lives_ok(
  $$ INSERT INTO public.job_materials (job_id, material_name, quantity, unit_cost, technician_id)
     VALUES ('30000000-0000-0000-0000-000000000102', 'Receptionist Adj', 1, 30, '30000000-0000-0000-0000-000000000003') $$,
  'Receptionist can insert material on Completed job'
);

SELECT lives_ok(
  $$ UPDATE public.jobs SET status = 'Delivered' WHERE id = '30000000-0000-0000-0000-000000000102' $$,
  'Receptionist can mark Completed job as Delivered'
);

SELECT set_config('request.jwt.claims', '{"sub":"30000000-0000-0000-0000-000000000001","role":"authenticated"}', true);

-- 24: Admin can reopen/edit Not Repairable job 103
SELECT lives_ok(
  $$ UPDATE public.jobs SET status = 'In Progress', work_notes = 'Admin reopened' WHERE id = '30000000-0000-0000-0000-000000000103' $$,
  'Admin can update and reopen Not Repairable job'
);

SELECT * FROM finish();
ROLLBACK;
