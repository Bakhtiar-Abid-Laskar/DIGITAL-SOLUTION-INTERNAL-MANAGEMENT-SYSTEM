# Phase 2.3 & 2.4: Supabase Database Audit — Functions, Triggers & Operational Health

**Audit Target:** Supabase PostgreSQL Stored Procedures (165 functions), Triggers (62 triggers), Cron Schedules, Indexes, and Sequences  
**Evaluation Date:** 2026-11-30  
**Status:** COMPLETE — RUNTIME CRASHES & LOGIC REGRESSIONS IDENTIFIED  

---

## 1. Stored Procedures & Functions Architecture Review

An exhaustive scan across all 78 active migrations identified **165 stored functions** and **62 active triggers**.

### 1.1 `SECURITY DEFINER` Without Fixed `search_path`

Writing `SECURITY DEFINER` functions in PostgreSQL without an explicit, fixed `search_path` (e.g. `SET search_path = public, extensions, pg_temp`) creates a privilege escalation risk. An unprivileged user can create a malicious function or operator in `pg_temp` or a user-owned schema that executes under superuser/postgres context when the function runs.

Exactly **7 functions** were found running `SECURITY DEFINER` without a fixed `search_path`:
1. `public.set_job_completed_at()` in `supabase/migrations/20260819000000_baseline_schema.sql:1584`
2. `public.sync_primary_technician()` in `supabase/migrations/20260819000000_baseline_schema.sql:1633`
3. `public.notify_job_event()` in `supabase/migrations/20260819000000_baseline_schema.sql:1653`
4. `public.generate_purchase_code()` in `supabase/migrations/20260821300000_inventory_purchase_intake_module.sql:363`
5. `public.log_inventory_purchase(...)` in `supabase/migrations/20260822120005_expenditure_links.sql:22`
6. `public.trg_fn_salary_to_expenditure()` in `supabase/migrations/20260822120005_expenditure_links.sql:135`
7. `public.generate_purchase_code()` in `supabase/migrations/20260906180000_serial_number_inventory_tracking.sql:38`

### 1.2 Concurrency, Row Locking & Race Condition Analysis

1. **Job Code & Invoice Code Sequences:**
   - Both `generate_job_code()` and `generate_invoice_code()` call `nextval('sequence_name')`. PostgreSQL sequences operate outside transaction rollbacks and provide guaranteed concurrency safety without race conditions or duplicate IDs under high load.
2. **Revised Invoice Concurrency:**
   - `create_revised_invoice` correctly employs row-level locks via `SELECT ... FROM public.invoices WHERE id = ... FOR UPDATE` (`20261106022000_revised_invoice_flow.sql:104`) and locks corresponding inventory rows (`20261106022000:142,260`).
3. **Attendance Check-In Race Condition:**
   - In `supabase/migrations/20260819000000_baseline_schema.sql:194`, `attendance` enforces a composite unique constraint `UNIQUE (user_id, date)`. Any concurrent double check-in attempt will be caught by the unique constraint and fail with `23505 unique_violation`.
4. **Inventory Stock Decrement Concurrency in Direct Item Insert:**
   - While `create_revised_invoice` locks inventory rows with `FOR UPDATE`, direct updates in older RPCs (`generate_invoice` in baseline schema) execute:
     `UPDATE public.inventory SET quantity = quantity - v_quantity WHERE product_id = v_product_id;`
     without a prior `SELECT ... FOR UPDATE` or a `CHECK (quantity >= 0)` constraint, meaning two concurrent invoice creations can drive stock below zero.

---

## 2. Findings: Broken Functions, Triggers & Logic Regressions

### Finding AUD-DB-001 (CRITICAL — Generated Column Runtime Crash in `create_revised_invoice`)
- **ID:** `AUD-DB-001`
- **Severity:** CRITICAL
- **Category:** Logic / Schema
- **Location:** `supabase/migrations/20261106022000_revised_invoice_flow.sql:182,308`
- **Evidence:**
  ```sql
  INSERT INTO public.invoices (
    ... total_cgst, total_sgst, total_igst, total_tax, discount, round_off, ...
  ) VALUES ( ... );
  ...
  UPDATE public.invoices
  SET subtotal   = round(v_subtotal, 2),
      total_tax  = round(v_total_tax, 2),
      discount   = COALESCE(p_discount, 0), ...
  ```
- **What is wrong:** The column `invoices.total_tax` is defined in `supabase/migrations/20260819000000_baseline_schema.sql:341` as:
  `total_tax numeric generated always as (total_cgst + total_sgst + total_igst) stored,`
  In PostgreSQL, any SQL statement attempting to explicitly `INSERT` into or `UPDATE` a column defined as `GENERATED ALWAYS` immediately aborts execution.
- **Impact:** 100% runtime failure. Any attempt by an administrator or receptionist to revise an invoice via RPC `create_revised_invoice` crashes with PostgreSQL error:
  `ERROR: 428C9: cannot insert into column "total_tax"`
  `DETAIL: Column "total_tax" is a generated column.`
- **How to reproduce / verify:**
  Execute `SELECT public.create_revised_invoice('<invoice-uuid>', '<user-uuid>', '[]'::jsonb, 0, 'Cash', 'Revision test');` against the database.
- **Recommendation:** Remove `total_tax` from both the `INSERT INTO public.invoices` column list / values and from the `UPDATE public.invoices SET ...` statement in `create_revised_invoice`.
- **Confidence:** 1.0 (verified in code).

---

### Finding AUD-DB-002 (CRITICAL — Missing Column Crash in `get_customer_ledger`)
- **ID:** `AUD-DB-002`
- **Severity:** CRITICAL
- **Category:** Logic / Schema
- **Location:** `supabase/migrations/20260905170000_ledger_system_phase2_rpc.sql:432,513`
- **Evidence:**
  ```sql
  SELECT name, contact INTO v_customer
    FROM public.customers WHERE id = p_customer_id;
  ...
  'customer_contact', v_customer.contact,
  ```
- **What is wrong:** `get_customer_ledger` queries `SELECT name, contact` from `public.customers`. The table `public.customers` defined in `supabase/migrations/20260820200000_customers_module.sql:10-18` possesses columns `phone` and `phone_clean`, but does NOT have a column named `contact`.
- **Impact:** 100% runtime failure. Whenever the web admin panel or mobile app attempts to open a customer's financial ledger, the RPC throws:
  `ERROR: 42703: column "contact" does not exist`
  `LINE 1: SELECT name, contact INTO v_customer FROM public.customers ...`
  The customer ledger screen completely fails to load.
- **How to reproduce / verify:**
  Call RPC `get_customer_ledger` with any valid customer UUID.
- **Recommendation:** Change `SELECT name, phone INTO v_customer FROM public.customers ...` and reference `v_customer.phone`.
- **Confidence:** 1.0 (verified in code).

---

### Finding AUD-DB-003 (HIGH — Missing Record Field Crash in `get_technician_pending_salary`)
- **ID:** `AUD-DB-003`
- **Severity:** HIGH
- **Category:** Logic / Schema
- **Location:** `supabase/migrations/20261101010000_service_job_management_spec_fixes.sql:478`
- **Evidence:**
  ```sql
  SELECT * INTO v_rates FROM public.staff_rates WHERE user_id = v_target_id;
  ...
  v_halfday_ded := round(v_halfday_days * COALESCE(v_rates.halfday_deduction_rate, (v_base_monthly / 60)), 2);
  ```
- **What is wrong:** The RPC selects the row from `public.staff_rates` into `v_rates` and reads `v_rates.halfday_deduction_rate`. However, the table `public.staff_rates` (defined in `20260819000000_baseline_schema.sql:750` and verified in TypeScript definitions) defines this column as `halfday_deduction`. No column named `halfday_deduction_rate` exists.
- **Impact:** When a technician or administrator queries pending monthly salary estimate via `get_technician_pending_salary`, PostgreSQL aborts with:
  `ERROR: 42703: record "v_rates" has no field "halfday_deduction_rate"`.
- **How to reproduce / verify:**
  Execute `SELECT public.get_technician_pending_salary('<technician-user-uuid>');`.
- **Recommendation:** Change `v_rates.halfday_deduction_rate` to `v_rates.halfday_deduction`.
- **Confidence:** 1.0 (verified in code).

---

### Finding AUD-DB-004 (MEDIUM — Unattached Trigger Function Leaves Payroll Audit Empty)
- **ID:** `AUD-DB-004`
- **Severity:** MEDIUM
- **Category:** Logic / Audit
- **Location:** `supabase/migrations/20260819000000_baseline_schema.sql:1615-1630`
- **Evidence:**
  ```sql
  create or replace function public.log_payroll_change()
  returns trigger language plpgsql security definer set search_path = public
  as $$
  begin
    insert into public.payroll_audit_log
      (salary_id, user_id, action, old_snapshot, new_snapshot, changed_by) ...
  ```
- **What is wrong:** Trigger function `public.log_payroll_change()` was created to record salary changes in `public.payroll_audit_log`. However, no `CREATE TRIGGER ... EXECUTE FUNCTION public.log_payroll_change()` statement was ever written on table `public.salary` or `public.staff_rates`.
- **Impact:** The function is completely dormant code. When administrators create, update, or approve salaries, no audit records are ever written to `payroll_audit_log`. The table remains permanently empty, violating financial audit trail requirements.
- **How to reproduce / verify:**
  Inspect all migrations for `log_payroll_change`. Only the function definition exists.
- **Recommendation:** Add migration creating triggers on `public.salary`:
  ```sql
  CREATE TRIGGER trg_salary_payroll_audit
    AFTER INSERT OR UPDATE OR DELETE ON public.salary
    FOR EACH ROW EXECUTE FUNCTION public.log_payroll_change();
  ```
- **Confidence:** 1.0 (verified in code).

---

### Finding AUD-DB-005 (HIGH — Nonexistent Column Query in Invoicing RPCs)
- **ID:** `AUD-DB-005`
- **Severity:** HIGH
- **Category:** Logic / Schema
- **Location:** `supabase/migrations/20261106020500_phase1_database_and_crash_errors.sql:277` & `20261106022000_revised_invoice_flow.sql:209`
- **Evidence:**
  ```sql
  IF v_product_id IS NOT NULL THEN
    SELECT hsn_code, tax_rate INTO v_hsn_code, v_tax_percent
    FROM public.products
    WHERE id = v_product_id;
    v_tax_percent := coalesce(v_tax_percent, 18);
  END IF;
  ```
- **What is wrong:** Both `update_invoice` and `create_revised_invoice` attempt to read columns `hsn_code` and `tax_rate` from `public.products`. The actual table `public.products` (defined in `20260819000000_baseline_schema.sql:253-270`) has columns `hsn_sac` and tax breakdown rates `cgst_rate`, `sgst_rate`, `igst_rate`. Neither `hsn_code` nor `tax_rate` exists on `products`.
- **Impact:** When updating an invoice or creating a revised invoice with line items that reference a catalog product (`product_id IS NOT NULL`), execution halts with:
  `ERROR: 42703: column "hsn_code" does not exist`
  `LINE 1: SELECT hsn_code, tax_rate FROM public.products ...`
- **How to reproduce / verify:**
  Invoke `update_invoice` with an item payload containing a valid `product_id`.
- **Recommendation:** Query the correct column names:
  `SELECT hsn_sac, (cgst_rate + sgst_rate) INTO v_hsn_code, v_tax_percent FROM public.products WHERE id = v_product_id;`
- **Confidence:** 1.0 (verified in code).

---

## 3. Operational Health: Cron, Indexes & Sequences

### 3.1 `pg_cron` Schedules
- **Job Name:** `daily-auto-absent-ist`
- **Schedule:** `'35 18 * * *'` (18:35 UTC)
- **Command:** `SELECT public.mark_absent_for_date((now() AT TIME ZONE 'Asia/Kolkata' - interval '1 day')::date);`
- **Verification:** 18:35 UTC corresponds to 00:05 AM Indian Standard Time (UTC+5:30) of the following calendar day. Subtracting 1 day accurately targets the day that just concluded. Function `public.mark_absent_for_date(date)` correctly respects Sundays, holidays in `public.holidays`, approved leaves in `public.employee_leave`, and is idempotent.

### 3.2 Index Inventory & Redundancy
- **Total Indexes Tracked:** 89 indexes.
- **Index Redundancy:** 16 indexes have duplicate `CREATE INDEX IF NOT EXISTS` definitions across multiple migration files (e.g., `idx_jobs_technician_id` in baseline and `20260822010000_phase2_optimizations.sql`). While harmless due to `IF NOT EXISTS`, it reflects migration layering drift.
- **Missing Foreign Key Indexes:**
  - `invoice_payments.recorded_by` has no index.
  - `customer_feedback.job_id` has no index.
  - `material_allotments.allotted_by` has no index.

### 3.3 Sequence Exhaustion & Collisions
- **Sequences:** `job_code_seq`, `sale_code_seq`, `invoice_code_seq`, `purchase_code_seq`.
- **Type:** PostgreSQL `bigint` sequences (max value $9 \times 10^{18}$). Exhaustion risk is zero under normal business volume.
- **Formatting:** `generate_invoice_code()` correctly parses Kolkata timezone to extract Indian financial year (April–March) and prepends `DS/YYYY-YY/` with zero-padded sequence values (`20261129100000_update_invoice_code_format.sql`).
