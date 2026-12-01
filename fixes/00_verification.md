# Phase 0: Verification Report (`fixes/00_verification.md`)

**Branch:** `fix/crash-and-security`  
**Verification Date:** 2026-11-30  
**Scope:** 14 confirmed/lead items (A1–A7, B1–B6) re-verified directly against source code and all 78 active migrations in `supabase/migrations/`.

---

## Summary Verdicts

| Item | Description | Verdict | Action |
| :--- | :--- | :--- | :--- |
| **A1** | `create_revised_invoice` writes generated column `invoices.total_tax` | **CONFIRMED** | Fix in new migration |
| **A2** | `get_customer_ledger` reads nonexistent `customers.contact` | **CONFIRMED** | Fix in new migration |
| **A3** | `get_technician_pending_salary` reads nonexistent `staff_rates.halfday_deduction_rate` | **CONFIRMED** | Fix in new migration |
| **A4** | `update_invoice` & `create_revised_invoice` read nonexistent `products.hsn_code` / `tax_rate` | **CONFIRMED** | Fix in new migration |
| **A5** | `test-drive-auth` checks `auth.authorized` instead of `isAuthorized` | **CONFIRMED** | Fix in Edge Function |
| **A6** | `send-invoice-email` references undeclared `billing` | **CONFIRMED** | Fix in Edge Function |
| **A7** | `export-customer-ledger` reads `customers.advance_balance` & `payments.invoice_id` | **CONFIRMED** | Fix in Edge Function |
| **B1** | `anon`-executable `SECURITY DEFINER` RPCs | **PARTIAL** (6 exposed, 3 already revoked/checked) | Lock down exposed 6 + pgTAP |
| **B2** | `whatsapp_messages` leftover `"Staff can view whatsapp messages"` (`USING (true)`) | **CONFIRMED** | Drop policy + pgTAP |
| **B3** | `avatars` bucket allows any authenticated user to update/delete any object | **CONFIRMED** | Owner/admin policy |
| **B4** | Hardcoded `APP_WEBHOOK_SECRET`, VAPID keys, and `invoke_edge_webhook()` secret + anon JWT | **CONFIRMED** | Fail-closed + Vault |
| **B5** | `customer_feedback` anonymous `INSERT` with `WITH CHECK (true)` | **CONFIRMED** (no anon caller exists) | Restrict to admin/rec + pgTAP |
| **B6** | Any other hardcoded private credential in B4 files | **CONFIRMED** (`VAPID_PRIVATE_KEY` fallback in `notifications.ts:135`; none in SQL beyond B4) | Fixed in B4 (`notifications.ts`), reported |

---

## Detailed Evidence

### a) A1 — `create_revised_invoice` & Generated Columns
- **Verdict:** **CONFIRMED**
- **Schema (`supabase/migrations/20260819000000_baseline_schema.sql:341`):**
  ```sql
  total_tax       numeric generated always as (total_cgst + total_sgst + total_igst) stored,
  ```
- **Final Definition (`supabase/migrations/20261106022000_revised_invoice_flow.sql:182,308`):**
  ```sql
  INSERT INTO public.invoices ( ... total_cgst, total_sgst, total_igst, total_tax, discount, round_off, ... )
  ...
  UPDATE public.invoices SET ... total_tax = round(v_total_tax, 2), ...
  ```
- **Other Generated Columns Checked:**
  All `GENERATED ALWAYS` columns in active migrations:
  - `invoices.total_tax` (`20260819000000_baseline_schema.sql:341`)
  - `sale_items.total_price` (`20260819000000_baseline_schema.sql:417`)
  - `job_materials.total_cost` (`20260819000000_baseline_schema.sql:428`)
  - `customers.phone_clean` (`20260820200000_customers_module.sql:14`)
  - `suppliers.phone_clean` (`20260821300000_inventory_purchase_intake_module.sql:43`)
  - `inventory_unit_serials.serial_number_clean` (`20260906180000_serial_number_inventory_tracking.sql:141`)
  `invoice_items` has `line_total` (regular `numeric`, not generated). Neither `update_invoice` (`20261106020500_phase1_database_and_crash_errors.sql`) nor `create_invoice` (`20261026050000_full_audit_remediation.sql`) writes to `total_tax` or any other generated column. Only `create_revised_invoice` writes `total_tax`.

---

### b) A2 — `get_customer_ledger` & Client Shape
- **Verdict:** **CONFIRMED**
- **Real `customers` columns (`supabase/migrations/20260820200000_customers_module.sql:10-20`):** `id, name, phone, phone_clean, email, gstin, address, created_via, created_by, created_at, updated_at`. There is NO `contact` column.
- **Final Definition (`supabase/migrations/20260905170000_ledger_system_phase2_rpc.sql:432,513`):**
  ```sql
  SELECT name, contact INTO v_customer FROM public.customers WHERE id = p_customer_id;
  ...
  'customer_contact', v_customer.contact,
  ```
- **Callers & JSON Shape:** `admin-panel/src/components/customers/CustomerLedgerTab.tsx:112-128` and `RepairShopApp/src/components/customers/CustomerLedgerView.tsx:128-159` query `invoices`, `invoice_payments`, and `customer_wallet_transactions` directly; `export-customer-ledger/index.ts:105` selects `phone` from `customers`. `get_customer_ledger` returns JSON key `'customer_contact'`, which must remain `'customer_contact'` while selecting `phone` into `v_customer`.

---

### c) A3 — `get_technician_pending_salary`
- **Verdict:** **CONFIRMED**
- **Real `staff_rates` column (`supabase/migrations/20260819000000_baseline_schema.sql:750` / `types.ts`):** `halfday_deduction numeric default 0`.
- **Final Definition (`supabase/migrations/20261101010000_service_job_management_spec_fixes.sql:478`):**
  ```sql
  v_halfday_ded := round(v_halfday_days * COALESCE(v_rates.halfday_deduction_rate, (v_base_monthly / 60)), 2);
  ```

---

### d) A4 — `update_invoice` & `create_revised_invoice` Product Lookups
- **Verdict:** **CONFIRMED**
- **Real `products` columns (`supabase/migrations/20260819000000_baseline_schema.sql:253-270`):** `hsn_sac text`, `cgst_rate numeric default 9`, `sgst_rate numeric default 9`, `igst_rate numeric default 18`, `tax_mode text`. Neither `hsn_code` nor `tax_rate` exists.
- **Tax Regimes:** Both functions normalize `v_norm_regime` to `'intra_state'` or `'inter_state'` (`20261106020500:167-169`, `20261106022000:119-121`).
- **Broken SELECTs:**
  - `20261106020500_phase1_database_and_crash_errors.sql:277`:
    ```sql
    SELECT hsn_code, tax_rate INTO v_hsn_code, v_tax_percent FROM public.products WHERE id = v_product_id;
    ```
  - `20261106022000_revised_invoice_flow.sql:209`:
    ```sql
    SELECT hsn_code, tax_rate INTO v_hsn_code, v_tax_percent FROM public.products WHERE id = v_product_id;
    ```

---

### e) B1 — Final `EXECUTE` Privileges & Body Checks (Replay of All 78 Active Migrations)
No `ALTER DEFAULT PRIVILEGES` statements exist in active migrations (`0` matches).

| Function | Signature | Security | Final Grantees | Body Checks `auth.uid()` / Role? | Verdict |
| :--- | :--- | :--- | :--- | :--- | :--- |
| `get_pending_invoices` | `(text, integer, integer)` | `DEFINER` | `PUBLIC, authenticated, anon` (`20260906165500:83-84`) | **NO** | **CONFIRMED** |
| `log_inventory_purchase` | `(uuid, uuid, uuid, text, text, text, date, numeric, numeric, numeric, numeric, text, text, text, text, text, text, numeric, numeric, numeric, text, integer, integer, text)` | `DEFINER` | `PUBLIC, authenticated, anon` (`20260821300000:653`) | Checks `auth.uid() IS NULL` (`20260822120005:73-75`), **NO role check** | **CONFIRMED** |
| `search_customers_v2` | `(text, integer, integer)` | `DEFINER` | `authenticated` ONLY (`20261026050000:971-972` revoked `PUBLIC, anon`) | **NO** (technician could call!) | **PARTIAL** (anon revoked, needs role check) |
| `count_customers_v2` | `(text)` | `DEFINER` | `authenticated` ONLY (`20261026050000:974-975` revoked `PUBLIC, anon`) | **NO** (technician could call!) | **PARTIAL** (anon revoked, needs role check) |
| `create_invoice_v2` | `(text, text, text, text, text, numeric, text, text, text, uuid, jsonb)` | `DEFINER` | `PUBLIC, authenticated, anon` (`20260904120000:524-525`) | Checks `auth.uid() IS NULL` (`20260904120000:92`), **NO role check** | **CONFIRMED** |
| `find_or_create_supplier` | `(uuid, text, text, text, text, text, uuid)` | `DEFINER` | `authenticated` ONLY (`20261026050000:374-375`) | Checks `auth.uid()` + `is_admin() OR is_receptionist()` (`20261026050000:247-253`) | **FALSE POSITIVE (Already Safe)** |
| `find_or_create_device_type` | `(text)` | `DEFINER` | `PUBLIC, authenticated, anon` (`20260821100000:60`) | **NO** | **CONFIRMED** |
| `get_unique_device_types` | `()` | `DEFINER` | `PUBLIC, authenticated, anon` (`20260821100000:76`) | **NO** | **CONFIRMED** |
| `get_job_status_counts` | `(uuid)` | `DEFINER` | `PUBLIC, authenticated, anon` (`20260906163500:120-121`) | **NO** | **CONFIRMED** |

---

### f) B1 — Legitimate Callers by Role
- `get_pending_invoices`: `admin-panel/src/app/(admin)/pending-payments/page.tsx:172`, `RepairShopApp/src/screens/shared/PendingPaymentsScreen.tsx:162` → **admin, receptionist** (no pre-login call).
- `log_inventory_purchase`: `RepairShopApp/src/components/inventory/PurchaseIntakeModalMobile.tsx:246`, `RepairShopApp/src/screens/admin/PurchaseIntakeScreen.tsx:387`, `admin-panel/src/lib/permissionMatrix.test.ts:34` → **admin, receptionist** (no pre-login call).
- `search_customers_v2` / `count_customers_v2`: `admin-panel/src/app/(admin)/customers/page.tsx:113,118`, `admin-panel/src/components/customers/CustomerTypeahead.tsx:48`, `RepairShopApp/src/components/customers/CustomerTypeaheadMobile.tsx:48`, `RepairShopApp/src/screens/receptionist/CustomersScreen.tsx:75` → **admin, receptionist** (no pre-login call).
- `create_invoice_v2`: Legacy/internal invoicing RPC → **admin, receptionist** (technicians are barred from billing).
- `find_or_create_device_type`: `admin-panel/src/app/(admin)/jobs/new/page.tsx:175`, `RepairShopApp/src/screens/receptionist/JobAssignmentScreen.tsx:89` → **admin, receptionist** (job intake).
- `get_unique_device_types`: `admin-panel/src/app/(admin)/jobs/[id]/page.tsx:62`, `admin-panel/src/lib/permissionMatrix.test.ts:24` → **admin, receptionist, technician** (`is_staff()`).
- `get_job_status_counts`: `admin-panel/src/app/(admin)/jobs/page.tsx:69`, `RepairShopApp/src/screens/admin/AdminJobsScreen.tsx:41`, `RepairShopApp/src/screens/receptionist/JobListScreen.tsx:38`, `RepairShopApp/src/screens/technician/MyJobsScreen.tsx:46`, `RepairShopApp/src/screens/technician/TechnicianDashboardScreen.tsx:102` → **admin, receptionist, technician** (`is_staff()`, and for `technician` enforce `p_technician_id = auth.uid()`).

---

### g) B2 — `whatsapp_messages` Leftover Policies
Active policies on `public.whatsapp_messages` after replaying all migrations:
1. `"whatsapp_messages_admin_only"` (`20260819000000_baseline_schema.sql:1173`) — `FOR ALL TO authenticated USING (is_admin())`
2. `"Staff can view whatsapp messages"` (`20260903100000_customer_whatsapp_notifications.sql:133`) — `FOR SELECT TO authenticated USING (true)` **← LEFTOVER PERMISSIVE POLICY**
3. `"Service role and admins can manage whatsapp messages"` (`20260903100000_customer_whatsapp_notifications.sql:139`) — `FOR ALL TO authenticated USING (role IN ('admin', 'receptionist'))`
4. `"whatsapp_messages_read_admin_receptionist"` (`20261026050000_full_audit_remediation.sql:165`) — `FOR SELECT TO authenticated USING (is_admin() OR is_receptionist())`
- `20261026050000:163` executed `DROP POLICY IF EXISTS "whatsapp_messages_read"`, missing `"Staff can view whatsapp messages"`.
- **Checked `whatsapp_settings` & `whatsapp_logs`:** `20261026050000:149` properly dropped `"Staff can view whatsapp settings"`. `whatsapp_logs` only has `"whatsapp_logs_admin_only"` (`20260819000000:1170`). Neither has leftovers.

---

### h) B3 — `avatars` Storage Bucket Policies & Upload Paths
- **Verdict:** **CONFIRMED**
- **Active Policies (`supabase/migrations/20260822140000_profile_pictures_and_avatars.sql:33-64`):**
  - `"avatars_public_read"`: `FOR SELECT USING (bucket_id = 'avatars')`
  - `"avatars_auth_insert"`: `FOR INSERT TO authenticated WITH CHECK (bucket_id = 'avatars')`
  - `"avatars_auth_update"`: `FOR UPDATE TO authenticated USING (bucket_id = 'avatars')` (no owner check)
  - `"avatars_auth_delete"`: `FOR DELETE TO authenticated USING (bucket_id = 'avatars')` (no owner check)
- **Upload Path Convention (`RepairShopApp/src/screens/shared/ProfileScreen.tsx:145-152`):**
  ```ts
  const fileName = `${user.id}_${Date.now()}.jpg`;
  const avatarUrl = await uploadFileToSupabaseStorage('avatars', fileName, compressedUri, 'image/jpeg');
  ```
  Files are uploaded as **flat filenames** (`<userId>_<timestamp>.jpg`), NOT `<userId>/...` folders! (`supabase/functions/upload-avatar/index.ts` uploads to Google Drive, not Supabase Storage).
- **Storage Schema Ownership Column:** `supabase/.temp/storage-migration` is `mark-filename-immutable`; no `storage.objects` DDL is in the repo. In Supabase Storage, `owner` (`uuid`) is populated with `auth.uid()` on authenticated uploads. Because flat filenames start with `<user.id>_`, we can use `(owner = auth.uid() OR (SELECT public.is_admin()))` for UPDATE/DELETE, and keep INSERT for `authenticated` with `(bucket_id = 'avatars' AND (name LIKE (auth.uid()::text || '_%') OR name LIKE (auth.uid()::text || '/%') OR (SELECT public.is_admin())))` — wait: let's verify if `uploadFileToSupabaseStorage` preserves `fileName` as the storage `name`. Let's check `uploadFileToSupabaseStorage` before tightening INSERT, or keep INSERT / record in `OPEN_QUESTIONS.md` if uncertain.

---

### i) B4 & B6 — Hardcoded Credentials
- **Verdict:** **CONFIRMED**
- **`supabase/functions/_shared/notifications.ts`:**
  - Line `131-133`: `VAPID_PUBLIC_KEY` fallback literal (public key)
  - Line `134-135`: `VAPID_PRIVATE_KEY` fallback literal (**B6 private credential!**)
  - Line `136`: `VAPID_SUBJECT` fallback (`mailto:support@digitalsolution.cc`)
  - Line `324-325`: `APP_WEBHOOK_SECRET` fallback literal
- **`supabase/migrations/20261106023500_fix_push_notification_webhook_secret.sql`:**
  - Line `35`: hardcoded `webhook_secret` literal
  - Line `65-66`: hardcoded `apikey` and `Authorization: Bearer <anon JWT>`
  - Project ref in anon JWT and `base_url` (`line 32`) **MATCHES** `supabase/.temp/project-ref` (`sssdjuxbelektszepikt`).
- **`supabase/migrations/20261101040000_unified_push_and_device_tokens.sql:275`:** Also had the fallback webhook secret (overwritten by `20261106023500`).
- **Vault Precedent (`20261026050000_full_audit_remediation.sql:62-65`):** Prior `invoke_edge_webhook()` read `vault.decrypted_secrets` where `name = 'app_webhook_secret'`.
- **`authorizeEdgeRequest` (`_shared/notifications.ts:320-399`):** Uses `timingSafeCompare(signature, webhookSecret)`. If `APP_WEBHOOK_SECRET` is unset and no fallback exists, `webhookSecret` is `undefined`/`''`, so `if (webhookSecret && signature && timingSafeCompare(signature, webhookSecret))` fails closed.

---

### j) B5 — `customer_feedback` Anonymous Insert
- **Verdict:** **CONFIRMED**
- **Policy (`supabase/migrations/20261101010000_service_job_management_spec_fixes.sql:229-231`):**
  ```sql
  CREATE POLICY "feedback_public_insert"
    ON public.customer_feedback FOR INSERT TO anon, authenticated WITH CHECK (true);
  ```
- **Callers:** Grep across `admin-panel/src`, `RepairShopApp/src`, and `supabase/functions` shows **0 callers** inserting into `customer_feedback` or calling `submit_customer_feedback`. No legitimate anonymous caller exists.

---

### k) A5–A7 — Edge Function Bugs
- **A5 (`supabase/functions/test-drive-auth/index.ts:24-25`):**
  ```ts
  const auth = await authorizeEdgeRequest(req, ['admin']);
  if (!auth.authorized) {
  ```
  `EdgeAuthResult` (`_shared/notifications.ts:304-310`) defines `isAuthorized: boolean`, `error?: string`, `status: number`. `auth.authorized` is always `undefined`. **CONFIRMED.**
- **A6 (`supabase/functions/send-invoice-email/index.ts:163`):**
  ```ts
  message: `Invoice email sent for job ${job.job_code} (Total: ₹${billing.grand_total})`,
  ```
  `billing` is undeclared anywhere in the file; the invoice object is `invoice` (`lines 73-94`). **CONFIRMED.** (No other undeclared identifiers in `send-invoice-email/index.ts`).
- **A7 (`supabase/functions/export-customer-ledger/index.ts:105,141-143,167`):**
  - Line `105`: `.select('id, name, phone, email, address, gstin, advance_balance')` — `customers.advance_balance` does not exist.
  - Line `141-143`: `.from('payments').select('*').in('invoice_id', invoiceIds)` — `payments` is the staff/expenditure table and has no `invoice_id`. Customer installment payments are in `public.invoice_payments` (`id, invoice_id, customer_id, amount, payment_method, reference_number, recorded_by, notes, created_at`).
  - Line `167`: `customer.advance_balance` — must use `get_customer_wallet_balance` RPC.
  **CONFIRMED.**
