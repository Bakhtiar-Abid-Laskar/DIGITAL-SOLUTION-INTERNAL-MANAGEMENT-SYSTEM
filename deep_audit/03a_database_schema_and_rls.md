# Phase 2.1 & 2.2: Supabase Database Audit — Schema Integrity & RLS Matrix

**Audit Target:** Supabase PostgreSQL Database, Active Migrations (78 files), Storage Buckets, RLS Policies, and Role Grant Permissions  
**Evaluation Date:** 2026-11-30  
**Status:** COMPLETE — HIGH RISK VULNERABILITIES & REGRESSIONS IDENTIFIED  

---

## 1. Schema Integrity Review

### 1.1 Foreign Key Deletion Behaviors & Orphan Risks

In total, **158 Foreign Key constraints** exist across the 59 active tables. An analysis of delete behaviors reveals severe compliance and orphaned-data risks:

1. **Destructive Cascades on Legal & Financial Audit Trails:**
   - In `supabase/migrations/20260819000000_baseline_schema.sql:844`, `salary.user_id REFERENCES public.users(id) ON DELETE CASCADE`.
   - In `supabase/migrations/20260819000000_baseline_schema.sql:197`, `attendance.user_id REFERENCES public.users(id) ON DELETE CASCADE`.
   - In `supabase/migrations/20260819000000_baseline_schema.sql:711`, `payments.user_id REFERENCES public.users(id) ON DELETE CASCADE`.
   - In `supabase/migrations/20260819000000_baseline_schema.sql:893`, `payroll_audit_log.user_id REFERENCES public.users(id) ON DELETE CASCADE`.
   - **Risk:** If an administrator deletes a staff member from `users` (e.g., via auth management or admin panel), PostgreSQL immediately cascades and eradicates the employee's entire lifetime attendance log, salary disbursements, advance payments, and payroll audit logs. This destroys all financial and statutory labour records.
2. **Cascades on Serial Tracking vs Invoices:**
   - In `supabase/migrations/20260906180000_serial_number_inventory_tracking.sql:128`, `invoice_item_serials.invoice_item_id REFERENCES invoice_items(id) ON DELETE CASCADE`.
   - In `supabase/migrations/20261101050000_compulsory_job_materials_serials.sql:35`, `job_material_serials.job_material_id REFERENCES job_materials(id) ON DELETE CASCADE`.
   - When invoice items or job materials are revised, deleting rows automatically cascades serial allocation records, potentially leaving the underlying physical hardware serial (`inventory_unit_serials`) stuck in status `'consumed'` without an associated consuming line item.
3. **Pervasive `ON DELETE SET NULL` Without Required Follow-up Constraints:**
   - In `supabase/migrations/20260909130000_fix_user_fk_for_force_delete.sql:16-115`, user references across 28 foreign keys were shifted to `ON DELETE SET NULL` (`jobs.receptionist_id`, `jobs.technician_id`, `invoices.created_by`, `payments.recorded_by`, `attendance.approved_by`).
   - While this prevents deletion errors, `jobs` and `invoices` rows become disassociated from their creators. There is no immutable `created_by_name_snapshot` column on `jobs` or `invoices`, meaning if a technician or receptionist user record is deleted, historical jobs permanently show `NULL` for the responsible staff.

### 1.2 Missing Constraints, Nullability & Money Precision

- **Money Precision:**
  - All monetary columns (`amount`, `base_pay`, `monthly_salary`, `grand_total`, `subtotal`, `cost_price`, `purchase_rate`, `selling_rate`, `advance_amount`, `discount`, `total_tax`, `cgst`, `sgst`, `igst`) are typed as `numeric` or `numeric(10,2)` / `numeric(12,2)`.
  - Zero instances of IEEE 754 floating-point types (`float`, `real`, `double precision`) were found for financial quantities.
- **Missing CHECK Constraints on Quantities:**
  - In `supabase/migrations/20260819000000_baseline_schema.sql:246`, table `inventory` has `quantity integer NOT NULL DEFAULT 0`, but lacks a check constraint `CHECK (quantity >= 0)`. While stock decrements should theoretically prevent negative values in application logic, manual SQL or edge case race conditions can force `inventory.quantity` into negative numbers.
  - In `supabase/migrations/20260819000000_baseline_schema.sql:531`, table `job_materials` has `quantity integer NOT NULL DEFAULT 1`, but lacks `CHECK (quantity > 0)`. Technicians can insert zero or negative material quantities via direct Supabase API calls.
- **Missing NOT NULLs on Invoicing & Financial Columns:**
  - In `supabase/migrations/20260819000000_baseline_schema.sql:344`, table `invoices` has `subtotal numeric(10,2)` without a `NOT NULL` constraint.
  - In `supabase/migrations/20260819000000_baseline_schema.sql:345`, `discount numeric(10,2) DEFAULT 0.00` can be explicitly set to `NULL`, which breaks arithmetic expressions like `(subtotal + total_tax - discount)` resulting in `NULL` grand totals.

### 1.3 Timezone Handling (UTC vs IST)

- **Database Column Types:**
  - 100% of stored timestamp columns across all 59 tables use `timestamptz` (`timestamp with time zone`), storing UTC timestamps internally.
- **Timezone Drift in PL/pgSQL Code:**
  - In `supabase/migrations/20261129100000_update_invoice_code_format.sql:20`, invoice code generation explicitly converts UTC to Kolkata:
    `now_ts timestamp := now() at time zone 'Asia/Kolkata';`
  - In `supabase/migrations/20261101010000_service_job_management_spec_fixes.sql:240`, table `shift_settings` defines `shift_start time without time zone DEFAULT '09:30:00'`.
  - **Risk:** Time comparisons between `attendance.check_in_time` (stored in UTC) and `shift_settings.shift_start` (time without timezone) require explicit timezone conversion (`at time zone 'Asia/Kolkata'`). If an Edge Function or RPC compares `cast(check_in_time as time)` without timezone casting, it compares UTC time (e.g. 04:00:00 UTC) against 09:30:00 IST, misidentifying normal check-ins as early or corrupting attendance metrics.

### 1.4 Schema vs `types.ts` Drift Analysis

A comprehensive comparison between the actual active database migrations and TypeScript type definitions (`types.ts`, `packages/shared/src/types.ts`, `RepairShopApp/src/lib/shared/src/types.ts`) reveals severe type drift:

#### Missing Tables in `types.ts`
Root `types.ts` defines 42 tables, but the database contains **59 active tables**. Exactly **17 tables** are missing from `types.ts`:
1. `customers` (`20260820200000_customers_module.sql`)
2. `customer_audit_log` (`20260820200000_customers_module.sql`)
3. `suppliers` (`20260821300000_inventory_purchase_intake_module.sql`)
4. `purchases` (`20260821300000_inventory_purchase_intake_module.sql`)
5. `purchase_audit_log` (`20260821300000_inventory_purchase_intake_module.sql`)
6. `supplier_audit_log` (`20260821300000_inventory_purchase_intake_module.sql`)
7. `invoice_payments` (`20260821300000_inventory_purchase_intake_module.sql`)
8. `customer_wallet_transactions` (`20260821300000_inventory_purchase_intake_module.sql`)
9. `credit_notes` (`20260821300000_inventory_purchase_intake_module.sql`)
10. `purchase_items` (`20260906180000_serial_number_inventory_tracking.sql`)
11. `inventory_unit_serials` (`20260906180000_serial_number_inventory_tracking.sql`)
12. `invoice_item_serials` (`20260906180000_serial_number_inventory_tracking.sql`)
13. `customer_feedback` (`20261101010000_service_job_management_spec_fixes.sql`)
14. `shift_settings` (`20261101010000_service_job_management_spec_fixes.sql`)
15. `device_tokens` (`20261101040000_unified_push_and_device_tokens.sql`)
16. `notification_logs` (`20261101040000_unified_push_and_device_tokens.sql`)
17. `job_material_serials` (`20261101050000_compulsory_job_materials_serials.sql`)

#### Column Drift on Existing Tables
- **`invoices`**: Actual table has columns `drive_file_id`, `drive_sync_status`, `drive_synced_at`, `revised_from_id`, `revision_number`, `invoice_type`, and `customer_id`. None of these 7 columns exist in `types.ts`!
- **`jobs`**: Actual table has `customer_id`, `created_by`, `invoice_id`. None exist in `types.ts`!
- **`staff_rates`**: `types.ts:1330` defines `halfday_deduction`, but SQL RPC `get_technician_pending_salary` in `20261101010000:478` expects `halfday_deduction_rate`, causing runtime crash `ERROR: 42703`.

---

## 2. Row Level Security (RLS) & Grant Matrix

All 59 tables have `ALTER TABLE ... ENABLE ROW LEVEL SECURITY;` executed. However, policy evaluation and database grants reveal major bypasses, syntax oversights, and data exposure vulnerabilities.

### 2.1 Table x Operation x Role Matrix Summary

| Table | anon | authenticated (general) | technician | receptionist | admin | service_role |
| :--- | :---: | :---: | :---: | :---: | :---: | :---: |
| `users` | Blocked | SELECT active | SELECT self/active | SELECT/UPDATE | ALL | BYPASS |
| `jobs` | Blocked | Blocked | SELECT/UPDATE (assigned) | SELECT/INSERT/UPDATE | ALL | BYPASS |
| `job_technicians` | Blocked | Blocked | SELECT (assigned) | ALL | ALL | BYPASS |
| `attendance` | Blocked | Blocked | SELECT/INSERT (self) | SELECT/INSERT (self) | ALL | BYPASS |
| `onsite_visits` | Blocked | Blocked | SELECT/INSERT/UPDATE (assigned) | SELECT | ALL | BYPASS |
| `products` | Blocked | SELECT (true) | SELECT | SELECT | ALL | BYPASS |
| `inventory` | Blocked | SELECT (is_staff) | SELECT | SELECT | ALL | BYPASS |
| `invoices` | Blocked | Blocked | Blocked | SELECT/INSERT/UPDATE | ALL | BYPASS |
| `invoice_items` | Blocked | Blocked | Blocked | SELECT/INSERT/UPDATE | ALL | BYPASS |
| `payments` | Blocked | Blocked | Blocked | Blocked | ALL | BYPASS |
| `staff_rates` | Blocked | Blocked | Blocked | Blocked | ALL | BYPASS |
| `salary` | Blocked | Blocked | Blocked | Blocked | ALL | BYPASS |
| `whatsapp_messages` | Blocked | **SELECT (true)** :warning: | **SELECT ALL** :warning: | SELECT ALL | ALL | BYPASS |
| `customer_feedback`| **INSERT (true)** :warning:| ALL (admin) | Blocked | Blocked | ALL | BYPASS |
| `customers` | Blocked | Blocked | SELECT (assigned jobs) | ALL | ALL | BYPASS |
| `geofence_settings` | Blocked | SELECT (is_staff) | SELECT | SELECT | ALL | BYPASS |
| `shift_settings` | Blocked | SELECT (true) | SELECT | SELECT | ALL | BYPASS |

---

## 3. Findings & Vulnerability Reports

### Finding AUD-SEC-001 (CRITICAL — PII & Financial Leak via Unauthenticated RPC)
- **ID:** `AUD-SEC-001`
- **Severity:** CRITICAL
- **Category:** RLS / Auth
- **Location:** `supabase/migrations/20260906165500_performance_phase2_pending_invoices_rpc.sql:84`
- **Evidence:**
  ```sql
  CREATE OR REPLACE FUNCTION public.get_pending_invoices()
  RETURNS TABLE (...)
  LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
  ...
  GRANT EXECUTE ON FUNCTION public.get_pending_invoices() TO anon, authenticated;
  ```
- **What is wrong:** The function `get_pending_invoices()` runs with `SECURITY DEFINER` (superuser/postgres privileges) and executes `GRANT EXECUTE ... TO anon`. Inside the function body, there is no check for `auth.uid()`, no check for `is_admin()`, and no role validation.
- **Impact:** Any unauthenticated caller on the public internet possessing the public Supabase Anon key can issue an RPC POST request to `/rest/v1/rpc/get_pending_invoices` and dump every unpaid invoice in the database, including customer full names, phone numbers, invoice codes, outstanding amounts, and payment statuses.
- **How to reproduce / verify:**
  ```bash
  curl -X POST "https://<PROJECT-REF>.supabase.co/rest/v1/rpc/get_pending_invoices" \
    -H "apikey: <EXPO_PUBLIC_SUPABASE_ANON_KEY>" \
    -H "Content-Type: application/json" -d '{}'
  ```
- **Recommendation:** Revoke execute from `anon`: `REVOKE EXECUTE ON FUNCTION public.get_pending_invoices() FROM anon;` and add `IF NOT (public.is_admin() OR public.is_receptionist()) THEN RAISE EXCEPTION 'Access denied'; END IF;` inside the function.
- **Confidence:** 1.0 (verified in code).

---

### Finding AUD-SEC-002 (CRITICAL — Full Customer Directory Leak via Unauthenticated RPC)
- **ID:** `AUD-SEC-002`
- **Severity:** CRITICAL
- **Category:** RLS / Auth
- **Location:** `supabase/migrations/20260905151500_fix_search_customers_v2.sql:73,111`
- **Evidence:**
  ```sql
  CREATE OR REPLACE FUNCTION public.search_customers_v2(...)
  ... LANGUAGE plpgsql SECURITY DEFINER ...
  GRANT EXECUTE ON FUNCTION public.search_customers_v2(...) TO anon, authenticated;
  GRANT EXECUTE ON FUNCTION public.count_customers_v2(...) TO anon, authenticated;
  ```
- **What is wrong:** Both `search_customers_v2` and `count_customers_v2` are defined as `SECURITY DEFINER` and granted to `anon`. There is zero session validation (`auth.uid() IS NULL` is allowed). Passing `p_query = ''` or a wildcard returns all customer records.
- **Impact:** Complete data harvesting of customer CRM: full names, primary phone numbers, alternate phone numbers, email addresses, physical delivery addresses, GSTIN numbers, and created timestamps can be harvested by automated web scrapers.
- **How to reproduce / verify:**
  ```bash
  curl -X POST "https://<PROJECT-REF>.supabase.co/rest/v1/rpc/search_customers_v2" \
    -H "apikey: <EXPO_PUBLIC_SUPABASE_ANON_KEY>" \
    -H "Content-Type: application/json" \
    -d '{"p_query": "", "p_limit": 1000, "p_offset": 0}'
  ```
- **Recommendation:** Revoke execute permission from `anon`: `REVOKE EXECUTE ON FUNCTION public.search_customers_v2 FROM anon; REVOKE EXECUTE ON FUNCTION public.count_customers_v2 FROM anon;`. Ensure only `authenticated` users with staff roles can execute.
- **Confidence:** 1.0 (verified in code).

---

### Finding AUD-SEC-003 (CRITICAL — Unauthenticated Inventory Purchase & Stock Injection)
- **ID:** `AUD-SEC-003`
- **Severity:** CRITICAL
- **Category:** RLS / Auth
- **Location:** `supabase/migrations/20260821300000_inventory_purchase_intake_module.sql:450,653`
- **Evidence:**
  ```sql
  v_caller_id := coalesce(p_user_id, auth.uid());
  ...
  GRANT EXECUTE ON FUNCTION public.log_inventory_purchase(...) TO anon, authenticated;
  ```
- **What is wrong:** `log_inventory_purchase` accepts `p_user_id` as an argument and falls back to `auth.uid()`. It is declared `SECURITY DEFINER` and granted to `anon`. Because it does not verify that `auth.uid()` is non-null and possesses `admin` privileges, an anonymous caller can pass an arbitrary UUID for `p_user_id` and create purchase receipts, alter inventory item quantities, and fabricate supplier debt records.
- **Impact:** Attackers can corrupt warehouse inventory quantities, fabricate purchase invoices, and forge audit logs without credentials.
- **How to reproduce / verify:**
  Call RPC `log_inventory_purchase` using the anon key with valid supplier/inventory UUIDs and a dummy `p_user_id`.
- **Recommendation:** Revoke execute from `anon`. Add strict caller authentication: `IF auth.uid() IS NULL OR NOT public.is_admin() THEN RAISE EXCEPTION 'Unauthorized'; END IF;` and use `auth.uid()` instead of `p_user_id`.
- **Confidence:** 1.0 (verified in code).

---

### Finding AUD-RLS-001 (CRITICAL — WhatsApp Communications Privacy Leak Across Staff)
- **ID:** `AUD-RLS-001`
- **Severity:** CRITICAL
- **Category:** RLS
- **Location:** `supabase/migrations/20260903100000_customer_whatsapp_notifications.sql:133` & `20261026050000_whatsapp_logs_rls_hardening.sql:163`
- **Evidence:**
  In `20260903100000_customer_whatsapp_notifications.sql:133`:
  ```sql
  CREATE POLICY "Staff can view whatsapp messages"
    ON public.whatsapp_messages FOR SELECT
    TO authenticated USING (true);
  ```
  In `20261026050000_whatsapp_logs_rls_hardening.sql:163`:
  ```sql
  DROP POLICY IF EXISTS "whatsapp_messages_read" ON public.whatsapp_messages;
  CREATE POLICY "whatsapp_messages_admin_receptionist"
    ON public.whatsapp_messages FOR SELECT TO authenticated
    USING (is_admin() OR is_receptionist());
  ```
- **What is wrong:** The remediation migration intended to restrict `whatsapp_messages` read access to admin and receptionist. However, it executed `DROP POLICY IF EXISTS "whatsapp_messages_read"`, whereas the original policy created in migration `20260903100000` was named `"Staff can view whatsapp messages"`. Because the drop statement referenced the wrong policy name, `"Staff can view whatsapp messages"` was NOT dropped and remains active. In PostgreSQL RLS, multiple permissive policies are evaluated using boolean `OR`.
- **Impact:** Every authenticated user (including field and bench technicians) can query the entire `whatsapp_messages` table via `supabase.from('whatsapp_messages').select('*')`, reading all confidential WhatsApp chats, verification codes, invoice notifications, and customer messages across the business.
- **How to reproduce / verify:**
  Log in as any technician user account and execute `supabase.from('whatsapp_messages').select('*')`. All rows are returned.
- **Recommendation:** Add migration: `DROP POLICY IF EXISTS "Staff can view whatsapp messages" ON public.whatsapp_messages;`.
- **Confidence:** 1.0 (verified in code).

---

### Finding AUD-SEC-004 (HIGH — Storage Arbitrary Overwrite & Deletion in `avatars` Bucket)
- **ID:** `AUD-SEC-004`
- **Severity:** HIGH
- **Category:** RLS / Storage
- **Location:** `supabase/migrations/20260822140000_profile_pictures_and_avatars.sql:54,64`
- **Evidence:**
  ```sql
  CREATE POLICY "avatars_auth_update" ON storage.objects
    FOR UPDATE TO authenticated USING (bucket_id = 'avatars');
  CREATE POLICY "avatars_auth_delete" ON storage.objects
    FOR DELETE TO authenticated USING (bucket_id = 'avatars');
  ```
- **What is wrong:** The storage policies for UPDATE and DELETE in the `avatars` bucket only verify `bucket_id = 'avatars'`. They do not check `owner = auth.uid()` or verify that the storage object path prefix matches `auth.uid()`.
- **Impact:** Any authenticated user (including low-privilege technicians) can overwrite or delete profile avatars belonging to any other user, including company administrators.
- **How to reproduce / verify:**
  From a technician mobile session, call `supabase.storage.from('avatars').remove(['<admin-avatar-path>.jpg'])`. The call succeeds with HTTP 200.
- **Recommendation:** Restrict update and delete to the object owner:
  ```sql
  DROP POLICY IF EXISTS "avatars_auth_update" ON storage.objects;
  DROP POLICY IF EXISTS "avatars_auth_delete" ON storage.objects;
  CREATE POLICY "avatars_auth_update" ON storage.objects
    FOR UPDATE TO authenticated
    USING (bucket_id = 'avatars' AND (owner = auth.uid() OR public.is_admin()));
  CREATE POLICY "avatars_auth_delete" ON storage.objects
    FOR DELETE TO authenticated
    USING (bucket_id = 'avatars' AND (owner = auth.uid() OR public.is_admin()));
  ```
- **Confidence:** 1.0 (verified in code).

---

### Finding AUD-SEC-005 (HIGH — Hardcoded Shared Webhook Secret & Plaintext Anon Token)
- **ID:** `AUD-SEC-005`
- **Severity:** HIGH
- **Category:** Secret
- **Location:** `supabase/migrations/20261106023500_unified_push_notification_wiring.sql:35,65-67`
- **Evidence:**
  ```sql
  v_secret text := 'ds-repairshop-internal-webhook-secret-v1';
  ...
  'Authorization', 'Bearer eyJhbGciOiJIUzI1NiIsInR5cCI6IkpXVCJ9.eyJpc3MiOiJzdXBhYmFzZSIsInJlZiI6InZ0cWpicHhtcXRveHBreXJ1bXl6Iiwicm9sZSI6ImFub24iLCJpYXQiOjE3NTQ2NTQwNTMsImV4cCI6MjA3MDIzMDA1M30...'
  ```
- **What is wrong:** A predictable static shared secret string (`ds-repairshop-internal-webhook-secret-v1`) and a raw JWT bearer token signed for project `vtqjbpxmqtoxpkyrumyz` are hardcoded directly into database migration SQL files committed to the git repository.
- **Impact:** Anyone with read access to the repository or git history can forge internal push notification webhooks and impersonate notification triggers.
- **How to reproduce / verify:**
  Inspect `supabase/migrations/20261106023500_unified_push_notification_wiring.sql:35,65`.
- **Recommendation:** Store webhook secrets in PostgreSQL vault or Supabase app settings (`current_setting('app.settings.webhook_secret', true)`), and dynamically resolve Edge Function authorization tokens.
- **Confidence:** 1.0 (verified in code).

---

### Finding AUD-RLS-002 (MEDIUM — Unrestricted Public Feedback Injection)
- **ID:** `AUD-RLS-002`
- **Severity:** MEDIUM
- **Category:** RLS
- **Location:** `supabase/migrations/20261101010000_service_job_management_spec_fixes.sql:229-231`
- **Evidence:**
  ```sql
  CREATE POLICY "feedback_public_insert"
    ON public.customer_feedback FOR INSERT TO anon, authenticated
    WITH CHECK (true);
  ```
- **What is wrong:** The RLS policy allows anonymous inserts with `WITH CHECK (true)` without validating that the foreign key `job_id` references an eligible job, that the job was completed, or that a valid one-time review token is supplied.
- **Impact:** Malicious actors or web bots can flood the `customer_feedback` table with millions of fabricated spam rows, consuming storage and corrupting technician rating metrics.
- **How to reproduce / verify:**
  Issue an anonymous POST request inserting arbitrary strings into `customer_feedback`.
- **Recommendation:** Implement a secure Edge Function with token verification or add a `WITH CHECK (EXISTS (SELECT 1 FROM jobs WHERE jobs.id = customer_feedback.job_id AND jobs.status = 'Delivered'))` constraint.
- **Confidence:** 1.0 (verified in code).
