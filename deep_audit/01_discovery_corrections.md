# Phase 0 — Discovery Inventory Verification & Corrections

> **Audit Baseline Check**: Verification of discovery claims against actual repository code and live migration state. Every discrepancy investigated with explicit `CONFIRMED`, `WRONG`, or `PARTIAL` verdict and file:line proof.

---

## 1. Discrepancy Verification Findings

### a) Database Views: Actual Final Migration State
- **Verdict**: **PARTIAL**
- **Detailed Findings**:
  - `export_jobs_latest`: **EXISTS**. Defined in `supabase/migrations/20260820000004_restore_google_drive.sql:79` as `CREATE OR REPLACE VIEW public.export_jobs_latest WITH (security_invoker = true) AS SELECT DISTINCT ON (type, target_month) ...`. Actively queried by `admin-panel/src/app/(admin)/reports/page.tsx:21,39`.
  - `stuck_uploads`: **EXISTS**. Defined in `supabase/migrations/20260820000004_restore_google_drive.sql:85` as `CREATE OR REPLACE VIEW public.stuck_uploads WITH (security_invoker = true) AS SELECT ... FROM public.pending_uploads WHERE status = 'pending' AND attempts >= 3`.
  - `job_types_staff_catalog`: **EXISTS**. Defined in `supabase/migrations/20261101000000_billing_payment_privacy_fixes.sql:13` as `CREATE OR REPLACE VIEW public.job_types_staff_catalog AS SELECT id, title, customer_charge_amount, is_active, created_at FROM public.job_types WHERE is_active = true`. Actively queried by `RepairShopApp/src/screens/receptionist/CustomerIntakeScreen.tsx:90`.
  - `v_customer_balances`: **DOES NOT EXIST**. Zero occurrences in active migrations, archived migrations, or application code. Never created in SQL.
  - `v_customer_ledgers`: **DOES NOT EXIST**. Zero occurrences in active migrations, archived migrations, or application code. Never created in SQL.
- **Corrected Fact**: The database has exactly **3 views** (`export_jobs_latest`, `stuck_uploads`, `job_types_staff_catalog`). `v_customer_balances` and `v_customer_ledgers` were fictional documentation artifacts.

---

### b) Storage Buckets: Existence, Public/Private Flags & Policies
- **Verdict**: **PARTIAL**
- **Detailed Findings**:
  - `purchase-invoices`: **EXISTS IN MIGRATIONS**. Created in `supabase/migrations/20260821300000_inventory_purchase_intake_module.sql:109-110` with `public = true`. Hardened in `supabase/migrations/20261026050000_full_audit_remediation.sql:109-111` to `public = false` (private). Policies: `purchase_invoices_auth_read` (admin only, `20261026050000:115-121`), `purchase_invoices_auth_insert` (admin only, `20261026050000:126-132`).
  - `avatars`: **EXISTS IN MIGRATIONS**. Created in `supabase/migrations/20260822140000_profile_pictures_and_avatars.sql:12-21` with `public = true`, size limit 2MB, MIME types JPEG/PNG/WebP. Policies: `avatars_public_read` (public SELECT), `avatars_auth_insert`, `avatars_auth_update`, `avatars_auth_delete` (all `TO authenticated USING (bucket_id = 'avatars')`). **SECURITY VULNERABILITY**: Any authenticated user can overwrite or delete any avatar without owner check.
  - `attendance-selfies`: **MISSING FROM ACTIVE MIGRATIONS CHAIN**. Defined in `RepairShopApp/supabase/migrations/004_storage_rls.sql:2` and archived `supabase/migrations/_archive/20260728000003_create_storage_buckets.sql:13` with `public = false` (private). Active migrations in `supabase/migrations/` never insert it into `storage.buckets`. However, it is actively utilized in code: `supabase.storage.from('attendance-selfies')` in `supabase/functions/upload-attendance-selfie/index.ts:133`, `RepairShopApp/src/screens/shared/AttendanceScreen.tsx`, and `packages/shared/src/storageUrlCache.ts`.
  - `onsite-visits`: **MISSING FROM ACTIVE MIGRATIONS CHAIN**. Defined in archived `_archive/20260728000003_create_storage_buckets.sql:14` with `public = false`. Not inserted into `storage.buckets` by any active migration in `supabase/migrations/`. Actively used in `supabase/functions/upload-job-photo/index.ts:167` and `RepairShopApp/src/screens/technician/OnsiteVisitScreen.tsx`.
  - `invoices`: **DOES NOT EXIST AS A STORAGE BUCKET**. There is no storage bucket named `invoices`. Invoice PDFs are dynamically generated in memory or uploaded directly to Google Drive via `generate-invoice` Edge Function.
- **Corrected Fact**: Only **2 buckets** are created by active migrations (`purchase-invoices` [private] and `avatars` [public]). `attendance-selfies` and `onsite-visits` rely on legacy or dashboard-level creation. `invoices` is a PostgreSQL table, not a storage bucket.

---

### c) Discovery Cross-Reference Items Existence Check
- **Verdict**: **WRONG** (Many items in `discovery/05_cross_references.md` were hallucinated or misnamed)
- **Detailed Findings**:
  1. `create_job_atomic`: **DOES NOT EXIST**. Neither as an RPC nor as a TypeScript helper. Job creation uses direct `supabase.from('jobs').insert(...)` preceded by `generate_job_code()`.
  2. `calculate_billing_totals`: **DOES NOT EXIST IN DATABASE**. It is a pure client/shared TypeScript function in `packages/shared/src/billing.ts:283`.
  3. `adjust_stock`: **DOES NOT EXIST**. Stock changes are handled by `public.add_stock()` (`20260821300000:334`) and trigger `process_inventory_stock_change()`.
  4. `auto_mark_absent_staff()`: **DOES NOT EXIST**. The actual function is named `public.mark_absent_for_date(...)` (`20261104085500:81`).
  5. `upload-onsite-photo`: **DOES NOT EXIST**. The actual Edge Function handling onsite job photos is `upload-job-photo` (`supabase/functions/upload-job-photo/index.ts`).
  6. `notify-on-job-assigned`: **DOES NOT EXIST**. There is no such Edge Function directory. Job assignment push is handled either in `notify-on-job-created` or `notify-on-status-change`.
  7. `notify-on-job-completed`: **DOES NOT EXIST**. Completion notifications are processed by `notify-on-status-change` (`supabase/functions/notify-on-status-change/index.ts:133`).
  8. `trg_notify_job_created`: **DOES NOT EXIST AS AN ACTIVE DB TRIGGER**. Replaced in migration `20261101030000` with unified DB webhook triggers.
  9. `trg_notify_invoice`: **DOES NOT EXIST**. Trigger is `trg_whatsapp_invoice_generated` (`baseline:1684`).
  10. `trg_update_invoice_payment_status`: **DOES NOT EXIST**. Payment updates are orchestrated by `record_payment` RPC or trigger `trg_update_invoice_status_on_payment` (`20260905163600:46`).
  11. `statusTransitions.ts`: **DOES NOT EXIST**. There is no such file in `packages/shared/src/` or mobile mirror. Valid status arrays are in `RepairShopApp/src/types/job.ts` and `badgeConfig.ts`.
  12. `NewJobScreen`: **DOES NOT EXIST AS A CODE FILE**. The screen is named `CustomerIntakeScreen.tsx` (`RepairShopApp/src/screens/receptionist/CustomerIntakeScreen.tsx`). `NewJobScreen` only existed in documentation specs.
  13. `/billing` Web Route: **DOES NOT EXIST**. There is no `admin-panel/src/app/(admin)/billing/page.tsx`. Invoicing on web is embedded inside `/jobs/[id]` and `/sales/[id]`.
  14. `/dashboard` Web Route: **DOES NOT EXIST**. The web admin dashboard lives at the root route `/` (`admin-panel/src/app/(admin)/page.tsx`), not `/dashboard`.

---

### d) Auto-Absent Schedule & Function Name
- **Verdict**: **WRONG in Discovery** (Discovery claimed 23:59 IST and `auto_mark_absent_staff()`)
- **Evidence**: `supabase/migrations/20261104085500_task3_auto_absent_attendance_engine.sql:173-177`:
  ```sql
  SELECT cron.schedule(
    'daily-auto-absent-ist',
    '35 18 * * *',
    $$SELECT public.mark_absent_for_date((now() AT TIME ZONE 'Asia/Kolkata' - interval '1 day')::date);$$
  );
  ```
- **Corrected Fact**:
  - The schedule is cron `'35 18 * * *'` in UTC, which translates to **00:05 IST** (18:35 UTC + 5:30 = 00:05 IST the following calendar day).
  - The function is `public.mark_absent_for_date(...)`, which marks absent for the previous calendar day.

---

### e) Role Access of `/inventory` and `/attendance` on Web
- **Verdict**: **WRONG in Discovery** (Discovery claimed "Admin Only")
- **Evidence**:
  - `admin-panel/src/components/layout/Sidebar.tsx:102-108`:
    ```tsx
    const filteredNavItems = NAV_ITEMS.filter((item) => {
      if (profile?.role === 'receptionist') {
        const adminOnlyPrefixes = ['/staff', '/reports', '/expenditure', '/settings'];
        return !adminOnlyPrefixes.some(prefix => item.href.startsWith(prefix));
      }
      return true;
    });
    ```
  - `admin-panel/src/lib/permissionMatrix.test.ts:63`: `{ path: '/inventory', allowedRoles: ['admin', 'receptionist'] }`.
- **Corrected Fact**: Both `/inventory` and `/attendance` are accessible to **both Admin and Receptionist** roles. They are NOT admin-only.

---

### f) Verified Exact Counts Across Repository
- **Active Migrations**: **78** (`supabase/migrations/*.sql`, including `20261130090000`).
- **Archived Migrations**: **65** (`supabase/migrations/_archive/*.sql`).
- **Database Views**: **3** (`export_jobs_latest`, `stuck_uploads`, `job_types_staff_catalog`).
- **Database Tables**: **59** active application tables.
- **Edge Functions**: **24** directories in `supabase/functions/` containing `index.ts` (excluding `_shared/`).
- **Web Routes**: **23** pages in `admin-panel/src/app` (2 public + 21 in `(admin)`).
- **Mobile Screens**: **38** screen files in `RepairShopApp/src/screens/`.
- **Web Components**: **76** `.tsx` files in `admin-panel/src/components/`.
- **Mobile Components**: **65** `.tsx` files in `RepairShopApp/src/components/`.
- **Test Files**: **48** test files total (16 in `packages/shared/src/`, 17 in `RepairShopApp/src/`, 15 in `admin-panel/src/`).
- **Test Cases**: **286** automated test assertions (179 in `packages/shared`, 107 in `admin-panel`).

---

### g) Twilio vs WATI Code Presence
- **Verdict**: **CONFIRMED**
- **Evidence**:
  - `WATI`: Zero implementation code exists. WATI is only mentioned in documentation (`SKILL.md:21`, `GEMINI.md:58`, `PROJECT_ANALYSIS/21_MASTER_REFERENCE.md`). No API calls or SDKs exist.
  - `Twilio`: Legacy configuration exists in `whatsapp_settings.provider` enum (`default 'twilio'`), but active messaging code exclusively uses Meta WhatsApp Cloud API (`supabase/functions/_shared/whatsappClient.ts:1-127`).

---

### h) Version Mismatch: Android Gradle vs Package/Expo Config
- **Verdict**: **CONFIRMED DISCREPANCY**
- **Evidence**:
  - `RepairShopApp/app.json:6,25`: `version: "1.0.4"`, `versionCode: 5`.
  - `RepairShopApp/package.json:3`: `version: "1.0.4"`.
  - `RepairShopApp/android/app/build.gradle:154,155`: `versionCode 4`, `versionName "1.0.3"`.
- **Impact**: Building the native Android app using Gradle directly results in v1.0.3 (code 4), conflicting with EAS builds which inject v1.0.4 (code 5) from `app.json`.

---

### i) Files Missed in Discovery Inventory
- **Verdict**: Only **1 file** out of 831 git-tracked files was absent from `discovery/00_project_map.md`:
  - `supabase/migrations/20261130090000_fix_accrue_incentives_created_at_v2.sql` (created during the immediate prior session).
