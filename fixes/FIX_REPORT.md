# Fix Report (`fixes/FIX_REPORT.md`)

**Branch:** `fix/crash-and-security`  
**Date:** 2026-11-30  
**DB Tests Status:** **DB TESTS NOT EXECUTED** (neither `supabase` CLI nor `deno` CLI is installed in this environment; all SQL migrations and Edge Functions were verified via static schema/column analysis, `tsc --noEmit`, and `jest`).

---

## Summary Counts
- **FIXED:** 13 items (A1, A2, A3, A4, A5, A6, A7, B1, B2, B3, B4, B5, B6)
  - Note: In B1, `find_or_create_supplier` was **SKIPPED-FALSE-POSITIVE** (already hardened in `20261026050000_full_audit_remediation.sql`), while the remaining 8 B1 functions were fixed. B6 (`VAPID_PRIVATE_KEY` fallback in `notifications.ts:135`) was fixed inside B4.
- **SKIPPED-FALSE-POSITIVE:** 0 whole items (1 sub-function in B1: `find_or_create_supplier`).
- **BLOCKED:** 0 items.

---

## Per-Item Details

### A1 — `create_revised_invoice` writes generated column `invoices.total_tax`
- **Status:** FIXED
- **Files Changed:** `supabase/migrations/20261130100000_fix_create_revised_invoice_total_tax.sql`
- **Commit:** `bec4298`
- **What Changed:** Redefined `public.create_revised_invoice()` from `20261106022000_revised_invoice_flow.sql` removing `total_tax` from both the `INSERT INTO public.invoices` column/value lists and the `UPDATE public.invoices SET` clause so PostgreSQL computes the `GENERATED ALWAYS` column automatically. Preserved `FOR UPDATE` locking, revision numbering, and inventory restock/deduction logic.
- **Verification:** Static schema check against `20260819000000_baseline_schema.sql:341` (`total_tax numeric generated always as ... stored`). No other `GENERATED ALWAYS` columns are written by `create_revised_invoice`, `update_invoice`, or `create_invoice`.
- **Rollback:** Re-run `20261106022000_revised_invoice_flow.sql` (commented in migration footer).

### A2 — `get_customer_ledger` reads nonexistent `customers.contact`
- **Status:** FIXED
- **Files Changed:** `supabase/migrations/20261130100100_fix_get_customer_ledger_phone.sql`
- **Commit:** `600d2ba`
- **What Changed:** Redefined `public.get_customer_ledger(uuid, int, int)` selecting `name, phone INTO v_customer FROM public.customers` and returning `'customer_contact', v_customer.phone` so the JSON response shape expected by clients is unchanged.
- **Verification:** Static column check against `20260820200000_customers_module.sql:12` (`phone TEXT`).
- **Rollback:** Re-run FUNCTION 4 from `20260905170000_ledger_system_phase2_rpc.sql`.

### A3 — `get_technician_pending_salary` reads nonexistent `staff_rates.halfday_deduction_rate`
- **Status:** FIXED
- **Files Changed:** `supabase/migrations/20261130100200_fix_get_technician_pending_salary_halfday.sql`
- **Commit:** `d2040ea`
- **What Changed:** Redefined `public.get_technician_pending_salary(uuid)` replacing `v_rates.halfday_deduction_rate` with `v_rates.halfday_deduction`, preserving the `COALESCE(..., (v_base_monthly / 60))` fallback.
- **Verification:** Static column check against `20260819000000_baseline_schema.sql:750` (`halfday_deduction`).
- **Rollback:** Re-run section 8 from `20261101010000_service_job_management_spec_fixes.sql`.

### A4 — `update_invoice` and `create_revised_invoice` read nonexistent `products.hsn_code` / `tax_rate`
- **Status:** FIXED
- **Files Changed:** `supabase/migrations/20261130100300_fix_invoice_product_tax_lookup.sql`
- **Commit:** `30d61c7`
- **What Changed:** Redefined `public.update_invoice(...)` and `public.create_revised_invoice(...)` so product lookups read `p.hsn_sac`, `p.igst_rate` (when `v_norm_regime = 'inter_state'`), and `COALESCE(p.cgst_rate, 0) + COALESCE(p.sgst_rate, 0)` (when `intra_state`), keeping the `18` fallback and preserving the A1 `total_tax` fix in `create_revised_invoice`.
- **Verification:** Static column check against `20260819000000_baseline_schema.sql:256-263` (`hsn_sac`, `cgst_rate`, `sgst_rate`, `igst_rate`).
- **Rollback:** Re-run `update_invoice` from `20261106020500` and `create_revised_invoice` from `20261130100000`.

### A5 — `test-drive-auth` checks `auth.authorized`
- **Status:** FIXED
- **Files Changed:** `supabase/functions/test-drive-auth/index.ts`
- **Commit:** `34a4acf`
- **What Changed:** Changed `if (!auth.authorized)` to `if (!auth.isAuthorized)` at `supabase/functions/test-drive-auth/index.ts:25` to match `EdgeAuthResult` in `_shared/notifications.ts:304-310`.
- **Verification:** Static type/property check against `EdgeAuthResult` (`isAuthorized`, `error`, `status`); `deno` CLI not installed.
- **Rollback:** `git revert 34a4acf`.

### A6 — `send-invoice-email` references undeclared `billing`
- **Status:** FIXED
- **Files Changed:** `supabase/functions/send-invoice-email/index.ts`
- **Commit:** `e379855`
- **What Changed:** Replaced `billing.grand_total` with `invoice?.grand_total ?? 0` and `job.id` with `jobId` (since `job` select omitted `id`), and wrapped the post-send `notifications` insert in its own `try/catch` so logging errors cannot trigger a 500 or client retry after email delivery.
- **Verification:** Static review of `send-invoice-email/index.ts:1-185`; `deno` CLI not installed.
- **Rollback:** `git revert e379855`.

### A7 — `export-customer-ledger` reads `customers.advance_balance` and `payments.invoice_id`
- **Status:** FIXED
- **Files Changed:** `supabase/functions/export-customer-ledger/index.ts`
- **Commit:** `542d374`
- **What Changed:** Removed `advance_balance` from the `customers` select, queried `public.invoice_payments` (`id, invoice_id, customer_id, amount, payment_method, reference_number, notes, created_at`) instead of `public.payments`, and fetched `walletBalance` via `supabase.rpc('get_customer_wallet_balance', { p_customer_id: customerId })`. Workbook columns and layout are unchanged.
- **Verification:** Static column check against `public.customers` (`20260820200000:10-20`), `public.invoice_payments` (`20260905163600:24-34`), and `get_customer_wallet_balance` (`20260905170000:130-146`).
- **Rollback:** `git revert 542d374`.

### B1 — `anon`-executable `SECURITY DEFINER` RPCs
- **Status:** FIXED (`find_or_create_supplier` SKIPPED-FALSE-POSITIVE — already safe)
- **Files Changed:**
  - `supabase/migrations/20261130100400_lock_down_security_definer_rpcs.sql`
  - `supabase/tests/security_rpc_grants.test.sql`
- **Commit:** `2f4f206`
- **What Changed:** Dropped the superseded 26-arg overload of `log_inventory_purchase`; revoked `PUBLIC` and `anon` `EXECUTE` on `get_pending_invoices`, `log_inventory_purchase` (24-arg), `search_customers_v2`, `count_customers_v2`, `create_invoice_v2`, `find_or_create_device_type`, `get_unique_device_types`, and `get_job_status_counts`; added `auth.uid()` + active role gates (`is_admin()/is_receptionist()` for billing/customers/purchases/device-type-write; `is_staff()` for `get_unique_device_types` and `get_job_status_counts` with technicians scoped to `auth.uid()`). Added pgTAP tests.
- **Verification:** Static call-site regression sweep confirmed all web/mobile callers use allowed roles (`admin`/`receptionist`, or `technician` on `get_unique_device_types` and self-scoped `get_job_status_counts`). pgTAP tests written; **DB TESTS NOT EXECUTED**.
- **Rollback:** Re-run prior definitions/grants listed in migration footer.

### B2 — `whatsapp_messages` leftover permissive policy `"Staff can view whatsapp messages"`
- **Status:** FIXED
- **Files Changed:**
  - `supabase/migrations/20261130100500_drop_permissive_whatsapp_messages_policy.sql`
  - `supabase/tests/security_rls_policies.test.sql`
- **Commit:** `c3a5993`
- **What Changed:** Dropped `"Staff can view whatsapp messages"` on `public.whatsapp_messages`. Remaining policies restrict `SELECT`/`ALL` to `admin` and `receptionist`. Added pgTAP assertion that a technician reads 0 rows.
- **Verification:** Static replay of all `whatsapp_messages` policies in `20260819000000`, `20260903100000`, and `20261026050000`; pgTAP test written (**DB TESTS NOT EXECUTED**).
- **Rollback:** Commented `CREATE POLICY` in migration footer.

### B3 — `avatars` bucket unrestricted update/delete
- **Status:** FIXED
- **Files Changed:** `supabase/migrations/20261130100600_harden_avatars_bucket_rls.sql`
- **Commit:** `0488121`
- **What Changed:** Replaced `avatars_auth_update` and `avatars_auth_delete` with `(owner = auth.uid() OR (SELECT public.is_admin()))`, and scoped `avatars_auth_insert` to `(name LIKE (auth.uid()::text || '_%') OR name LIKE (auth.uid()::text || '/%') OR (SELECT public.is_admin()))` matching `ProfileScreen.tsx:145` flat upload paths. Public `SELECT` is preserved.
- **Verification:** Static check of `ProfileScreen.tsx:145-152` and `20260822140000:33-64`.
- **Rollback:** Re-run section 3 of `20260822140000_profile_pictures_and_avatars.sql`.

### B4 & B6 — Hardcoded secrets in `_shared/notifications.ts` and `invoke_edge_webhook()`
- **Status:** FIXED
- **Files Changed:**
  - `supabase/functions/_shared/notifications.ts`
  - `supabase/migrations/20261130100700_vault_secrets_for_invoke_edge_webhook.sql`
- **Commit:** `8dd2fe3`
- **What Changed:** Removed hardcoded fallbacks for `APP_WEBHOOK_SECRET`, `VAPID_PUBLIC_KEY`, `VAPID_PRIVATE_KEY` (B6), and `VAPID_SUBJECT` in `_shared/notifications.ts`. `authorizeEdgeRequest` now fails closed when `APP_WEBHOOK_SECRET` is unset/empty; Web Push skips gracefully with a logged error when VAPID keys are unset while Expo push continues working. Redefined `invoke_edge_webhook()` to read `app_webhook_secret` and `edge_webhook_auth_token` from `vault.decrypted_secrets`, raising `WARNING` and returning without error if missing.
- **Verification:** Static code review (`notifications.ts:130-137,213-220,324-338`, `20261130100700`).
- **Rollback:** Re-run `20261026050000` section 3A / `git revert 8dd2fe3`.

### B5 — `customer_feedback` anonymous `INSERT` with `WITH CHECK (true)`
- **Status:** FIXED
- **Files Changed:**
  - `supabase/migrations/20261130100800_restrict_customer_feedback_insert.sql`
  - `supabase/tests/security_rls_policies.test.sql` (includes B5 pgTAP assertions)
- **Commit:** `4e604ed`
- **What Changed:** Dropped `feedback_public_insert` and created `feedback_staff_insert` for `authenticated` users where `is_admin() OR is_receptionist()`.
- **Verification:** Verified 0 anonymous callers exist across web, mobile, and edge functions; pgTAP assertions added (**DB TESTS NOT EXECUTED**).
- **Rollback:** Commented policy restore in migration footer.

---

## Tooling & Regression Verification Results
- `admin-panel`: `npx tsc --noEmit` → **PASS** (0 errors).
- `admin-panel`: `npx jest --silent` → **14/15 suites passed, 121/122 tests passed** (only pre-existing `src/lib/billing.test.ts` ₹890 vs ₹894 failure; 0 new failures).
- `RepairShopApp`: `npx tsc --noEmit` → **PASS** (0 errors).
- `git diff --stat master` → Only the 9 new migrations, 2 new pgTAP tests, and 4 Edge Function files (`_shared/notifications.ts`, `test-drive-auth/index.ts`, `send-invoice-email/index.ts`, `export-customer-ledger/index.ts`).
