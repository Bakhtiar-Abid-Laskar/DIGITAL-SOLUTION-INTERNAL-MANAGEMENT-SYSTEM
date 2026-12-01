# Phase 5 — Cross-References, Security Audit, Schema Mismatches & Codebase Health

> Read-only factual cross-reference catalog correlating database schema, Edge Functions, web admin panel, Android mobile app, environment variables, test suites, and third-party integrations. No source files were modified.

---

## 1. Cross-Layer Data Flow Architecture

### 1.1 Web Admin Panel to Backend Call Matrix
| Route Pattern | Primary Database Tables Read/Written | RPCs & Edge Functions Triggered | Role Boundary |
|---|---|---|---|
| `/login` | `users` (reads `role`, `is_active`) | Supabase Auth (`signInWithPassword`) | Public / All |
| `/dashboard` | `jobs`, `users`, `attendance`, `sales`, `payments` | `get_job_status_counts` | Admin, Receptionist |
| `/jobs` | `jobs`, `customers`, `job_types` | — | Admin, Receptionist |
| `/jobs/new` | `jobs`, `customers`, `job_technicians` | `generate_job_code()`, `create_job_atomic` | Admin, Receptionist |
| `/jobs/[id]` | `jobs`, `job_materials`, `job_technicians`, `onsite_visits` | `set_job_service_type`, `complete_job_materials` | Admin, Receptionist |
| `/billing` | `jobs`, `invoices`, `invoice_items`, `customers` | `create_invoice_v2`, `calculate_billing_totals` | Admin, Receptionist |
| `/inventory` | `inventory`, `products`, `suppliers`, `purchases` | `log_inventory_purchase`, `adjust_stock` | Admin |
| `/attendance` | `attendance`, `shift_settings`, `users` | `compute_attendance_metrics` | Admin |
| `/salary` | `salary`, `staff_rates`, `payments`, `staff_incentives` | `calculate-monthly-salary` (Edge Function) | Admin Only |
| `/expenditure` | `payments`, `users` | — | Admin Only |
| `/reports` | `jobs`, `sales`, `payments`, `invoices` | `export-monthly-data`, `export-attendance-reports` | Admin Only |
| `/settings` | `whatsapp_settings`, `geofence_settings`, `shift_settings` | `test-drive-auth` | Admin Only |

### 1.2 Android Mobile App to Backend Call Matrix
| Screen / Destination | Primary Tables Read/Written | RPCs & Edge Functions Triggered | Role Boundary |
|---|---|---|---|
| `LoginScreen` | `users` (role check, `is_active`) | Supabase Auth (`signInWithPassword`) | Public / Staff |
| `AttendanceScreen` | `attendance`, `geofence_settings` | `upload-attendance-selfie`, `compute_attendance_metrics` | Receptionist, Technician |
| `TechnicianDashboardScreen` | `jobs`, `job_technicians`, `notifications` | Supabase Realtime (`public:jobs`) | Technician |
| `UpdateWorkScreen` | `jobs`, `job_materials`, `job_types`, `material_allotments` | `complete_job_materials`, `set_job_service_type` | Technician |
| `OnsiteVisitScreen` | `onsite_visits`, `jobs` | `upload-onsite-photo` | Technician |
| `AllottedMaterialsScreen` | `material_allotments`, `inventory` | `return_allocated_material` | Technician, Receptionist |
| `NewJobScreen` | `jobs`, `customers`, `job_technicians` | `generate_job_code()`, `notify-on-job-created` | Receptionist |
| `BillingScreen` | `invoices`, `invoice_items`, `payments` | `create_invoice_v2`, `send-invoice-email` | Receptionist |
| `SalaryScreen` | `salary`, `staff_rates` (blocked by `ComingSoon`) | `get_technician_pending_salary` | Staff (Non-admin) |

---

## 2. Event-to-Notification Tracing Matrix

| Trigger Event | Source Trigger / Client Call | Processing Engine | Notification Channel | Recipient |
|---|---|---|---|---|
| **Job Created** | Web / Mobile New Job Form (`INSERT jobs`) | `trg_notify_job_created` -> `invoke_edge_webhook` -> `notify-on-job-created` | Expo Push + WhatsApp | Assigned Technician & Customer |
| **Job Assigned / Reassigned** | Receptionist updates `jobs.technician_id` or `job_technicians` | `trg_notify_job_assigned` -> `notify-on-job-assigned` | Expo Push | New Technician |
| **Job Status Changed** | `UPDATE jobs.status` (In Progress, Waiting, etc.) | `trg_notify_job_status` -> `notify-on-status-change` | Expo Push + WhatsApp | Receptionist, Admin & Customer |
| **Job Completed** | Technician taps Complete (`complete_job_materials`) | `trg_accrue_job_incentives` + `notify-on-job-completed` | Expo Push + WhatsApp | Customer (Pickup Link) & Admin |
| **Invoice Generated** | Billing Screen (`INSERT invoices`) | `trg_notify_invoice` -> `send-invoice-email` / Meta API | WhatsApp + Email (Resend) | Customer |
| **Payment Received** | Customer pays invoice (`INSERT invoice_payments`) | `trg_update_invoice_payment_status` | WhatsApp | Customer |
| **Leave Request Submitted** | Staff submits leave (`INSERT employee_leave`) | `trigger_notify_leave_event` -> Webhook | Expo Push | Admin |
| **Daily Auto-Absent** | `pg_cron` at 23:59 IST daily | SQL function `auto_mark_absent_staff()` | In-app Attendance Flag | System Audit |

---

## 3. End-to-End Core Business Journeys

### Journey A: Job Intake to Delivery & Customer Feedback
```text
[Customer Walks In]
       │
       ▼
1. Receptionist Intake (admin-panel/src/app/jobs/new or RepairShopApp/NewJobScreen)
   ├── Lookup / create customer (customers table)
   ├── Fetch server-side job code (generate_job_code() RPC -> DS-YYYY-NNNN)
   ├── Insert into jobs & job_technicians
   └── Database Trigger trg_notify_job_created fires notify-on-job-created
       ├── Expo push sent to assigned technician device
       └── WhatsApp intake confirmation sent to customer
       │
       ▼
2. Diagnosis & Work Execution (RepairShopApp/UpdateWorkScreen)
   ├── Technician assigns Service Type catalog (job_types table)
   ├── Technician checks out materials (job_materials table, decrements inventory.quantity)
   ├── If Onsite: Captures arrival selfie & GPS (onsite_visits table -> upload-onsite-photo)
   └── Updates work notes and status
       │
       ▼
3. Job Completion & Material Reconciliation (MaterialUsageModal)
   ├── Technician specifies units actually used vs units returned
   ├── complete_job_materials() RPC executes atomically:
   │   ├── Updates job_materials (sets checkout_status = 'confirmed')
   │   ├── Inserts leftover unused materials into material_allotments (technician holding)
   │   ├── Marks jobs.status = 'Completed' and sets completed_at = now()
   │   └── Fires trg_accrue_job_incentives -> splits commission into staff_incentives
   └── Status change notification sent to customer ("Ready for Pickup")
       │
       ▼
4. Invoicing & Billing (admin-panel/src/app/billing or RepairShopApp/BillingScreen)
   ├── Auto-populates labor charge + confirmed job materials
   ├── Calculates CGST/SGST/IGST using strict 2-decimal arithmetic
   ├── create_invoice_v2() RPC generates invoice (INV-YYYY-NNNN / DS/YYYY-YY/NNNN)
   ├── Payment recorded in invoice_payments & customer_wallet_transactions
   └── send-invoice-email triggers Resend PDF delivery
       │
       ▼
5. Device Delivery & Review
   └── Job status updated to 'Delivered' -> WhatsApp review link sent to customer
```

### Journey B: Staff Attendance to Payroll & Settlement
```text
1. Shift Check-In (RepairShopApp/AttendanceScreen)
   ├── Requests camera + high-accuracy GPS coordinates
   ├── Validates distance against geofence_settings (lat/long boundary)
   ├── Uploads selfie image to private Supabase Storage (attendance-selfies bucket)
   └── Upserts attendance row (date = today IST, check_in = now())
       │
       ▼
2. Shift Check-Out & Metrics Calculation
   ├── Staff captures departure selfie + GPS
   ├── Attendance trigger compute_attendance_metrics fires:
   │   ├── Compares against shift_settings (09:30 - 18:30 IST)
   │   ├── Calculates late_in_minutes, early_out_minutes, ot_hours
   │   └── Determines status: 'Present', 'Half Day', 'Late', 'Overtime'
   └── Daily auto-absent pg_cron job marks missing check-ins at 23:59 IST
       │
       ▼
3. Monthly Payroll Calculation (admin-panel/src/app/salary)
   ├── Admin triggers calculate-monthly-salary Edge Function
   ├── Aggregates working days, present days, leaves, overtime, and deductions
   ├── Reads staff_rates configuration for employee base rates and penalties
   ├── Deducts uncollected advance salary from payments table (type = 'advance_salary')
   ├── Adds accrued staff_incentives earned across completed jobs & sales
   └── Inserts / updates salary table row with calculated net_salary
       │
       ▼
4. Salary Payout & Expenditure Linking
   └── Admin marks salary as 'paid' -> trigger_salary_to_expenditure creates
       an immutable staff_salary payment record in payments table
```

### Journey C: Inventory Intake, Serial Tracking, Allotment & Invoicing
```text
1. Purchase Order & Intake (admin-panel/src/app/inventory/purchases)
   ├── Admin logs purchase from supplier (purchases & purchase_items tables)
   ├── Scans or inputs unit serial numbers (inventory_unit_serials table, status = 'available')
   └── Increments central inventory.quantity
       │
       ▼
2. Material Checkout to Job (RepairShopApp/AddMaterialModal)
   ├── Technician searches stock suggestions (inventory table)
   ├── Reserves serial number if serialized (status = 'reserved', reserved_job_id = jobId)
   └── Inserts job_materials row -> process_inventory_stock_change decrements inventory.quantity
       │
       ▼
3. Job Reconciliation & Holding (MaterialUsageModal)
   ├── Unused units move to material_allotments table (status = 'allotted')
   └── Technician can physically return allotment -> return_allocated_material() RPC
       credits inventory.quantity and writes inventory_transactions audit ledger
       │
       ▼
4. Tax Invoicing & Stock Relief
   └── Customer invoice generated with HSN/SAC codes and itemized GST breakdown
```

---

## 4. Shared Package Parity & Drift Analysis

Comparison between canonical `packages/shared/` and mobile inlined mirror `RepairShopApp/src/lib/shared/`:

| File | Status | Comparison Details |
|---|---|---|
| `index.ts` | **Identical** | Byte-for-byte matching barrel exports |
| `package.json` | **Identical** | Byte-for-byte matching dependencies & metadata |
| `badgeConfig.ts` | **Identical** | Byte-for-byte matching status and priority badge configs |
| `billing.ts` | **Minor Drift** | Canonical has 658 lines (extra JSDoc comments); mobile mirror has 638 lines. Core calculation logic is mathematically identical. |
| `billing.test.ts` | **Drift** | Canonical has 603 lines (includes test cases for FY format `DS/YYYY-YY/NNNN`); mobile has 588 lines. |
| `date.ts` | **Identical** | Byte-for-byte matching IST date formatters |
| `formatCurrency.ts` | **Identical** | Byte-for-byte matching INR currency formatter |
| `imageUtils.ts` | **Identical** | Byte-for-byte matching Google Drive thumbnail parser |
| `incentive.ts` | **Identical** | Byte-for-byte matching equal incentive split logic |
| `jobCardTemplate.ts` | **Functional Drift** | Mobile mirror adds `itemsReceived?: string | null` and renders `data.itemsReceived || data.remarks`. Canonical renders `data.remarks`. |
| `jobDetailPermissions.ts` | **Identical** | Byte-for-byte matching role permission matrix |
| `jobMaterials.ts` | **Identical** | Byte-for-byte matching validation rules |
| `payrollEngine.ts` | **Identical** | Byte-for-byte matching payroll math and proration logic |
| `phone.ts` | **Identical** | Byte-for-byte matching Indian phone validation & normalizer |
| `salaryConfig.ts` | **Identical** | Byte-for-byte matching ComingSoon feature flag |
| `statusTransitions.ts` | **Identical** | Byte-for-byte matching state machine rules |
| `whatsappTemplates.ts` | **Identical** | Byte-for-byte matching unified WhatsApp template generator |

---

---

## 5. Consolidated Security, Auth, RLS & Schema Mismatches

### 4.2 Consolidated Security, Auth, RLS & Code Mismatch Findings
1. **Hardcoded Fallback Credentials in Source/SQL (Values Redacted)**:
   - `supabase/functions/_shared/notifications.ts:132-136,325`: Hardcoded fallbacks for `VAPID_PUBLIC_KEY`, `VAPID_PRIVATE_KEY`, `VAPID_SUBJECT`, and `APP_WEBHOOK_SECRET`.
   - `supabase/migrations/20261106023500_fix_push_notification_webhook_secret.sql:35,65-67`: `invoke_edge_webhook()` hardcodes project URL, anon JWT, and `x-webhook-secret` directly in SQL (overwriting Vault lookup from `20261026050000`). Similar hardcoded anon JWT exists in `20261101040000:275` and `_archive/20260803000002:182-215`.
   - `admin-panel/src/lib/webPushManager.ts:9-11` & `RepairShopApp/src/utils/webPushManager.ts:9-11`: Fallback `VAPID_PUBLIC_KEY` (public key); `RepairShopApp/src/lib/supabase.ts:55-56`: fallback `DEFAULT_SUPABASE_URL` & `DEFAULT_SUPABASE_ANON_KEY`; `admin-panel/.env.example:1-2`: anon key checked into example.
2. **RLS & Grant Over-Permissiveness**:
   - `whatsapp_messages` (`20261026050000:163` dropped wrong policy name `"whatsapp_messages_read"`): `"Staff can view whatsapp messages"` (`SELECT TO authenticated USING (true)`, `20260903100000:133`) remains active, exposing customer WhatsApp messages to technicians.
   - `avatars` Storage bucket (`20260822140000:42-66`): `avatars_auth_insert`, `avatars_auth_update`, `avatars_auth_delete` allow any `authenticated` user to overwrite/delete any avatar without owner/path check.
   - `anon` RPC Grants Remaining Active: `create_invoice_v2` (`20260904120000:525`), `get_pending_invoices` (`20260906165500:84`), `get_job_status_counts` (`20260903000000:35`, `20260906163500:121`), `find_or_create_device_type` & `get_unique_device_types` (`20260821100000:60,76`), `find_or_create_supplier` (`20260821300000:311`), `log_inventory_purchase` (`20260821300000:653`). *(Unauthenticated callers can invoke them unless internal role checks inside `SECURITY DEFINER` reject `auth.uid() IS NULL`.)*
   - `export-attendance-reports` (`:64-74`), `export-monthly-data` (`:61-71`), `upload-*` (`:24-36`), and 5 `notify-on-*` staff queries omit `is_active = true` checks.
   - `job_types_staff_read` (`baseline:890`) still allows direct `SELECT` on `job_types` (including `technician_incentive`), alongside the restricted `job_types_staff_catalog` view (`20261101000000:13-21`).
   - `salary_own_select` (`20261024180000:374`) & `staff_rates_own_read` (`20260821000000:135`) allow staff to read their own `salary` and `staff_rates` rows.
3. **Edge Function & SQL Runtime Bugs / Schema Mismatches**:
   - `test-drive-auth/index.ts:25`: Checks `!auth.authorized` instead of `!auth.isAuthorized` (blocks authorized callers).
   - `send-invoice-email/index.ts:163`: References undefined `billing.grand_total` (variable is `invoice`).
   - `export-customer-ledger/index.ts:105,141-144`: Reads nonexistent `customers.advance_balance` and queries `payments.in('invoice_id', ...)` (`payments` has no `invoice_id`; should be `invoice_payments`).
   - `upload-attendance-selfie/index.ts:75`: Defines `MAX_FILE_SIZE` (10MB) but never validates `imageBytes.length`.
   - `calculate-monthly-salary/index.ts:204-205` vs `compute_attendance_metrics` (`20261101010000:266`): Payroll Edge Function hardcodes `10:30–19:00 IST`, whereas attendance trigger reads `shift_settings` (`09:30–18:30`).
   - `get_technician_pending_salary` (`20261101010000:478`): Reads `v_rates.halfday_deduction_rate` (table column is `halfday_deduction`).
   - `update_invoice` (`20261106020500:277`) & `create_revised_invoice` (`20261106022000:209,308`): Query `hsn_code, tax_rate` from `products` (columns are `hsn_sac, cgst_rate, sgst_rate, igst_rate`), and `create_revised_invoice` explicitly writes generated columns `invoices.total_tax` / `invoice_items.total_amount`.
   - `get_customer_ledger` (`20260905170000:432`): Selects `contact` from `customers` (column is `phone`).
   - `create_product_with_opening_stock` (`20260819180137:3`): Overwritten without `SECURITY DEFINER`, reverting to `SECURITY INVOKER` (which conflicts with `products_write_admin` if non-admin calls it).
   - `trigger_whatsapp_{sale_created,invoice_generated,payment_received}` (`baseline:1679-1691`): Still active on `sales`/`invoices`, posting to `whatsapp_settings.webhook_url` when configured, even though `trigger_whatsapp_job_*` were removed in `20261101030000`.

---

## 1. Environment Variables & Config Keys (Names Only — Zero Secret Values)

### 1.1 Env & Credential Definition Files
- **`admin-panel/.env.example`**:
  - `NEXT_PUBLIC_SUPABASE_URL` (`admin-panel/.env.example:1`)
  - `NEXT_PUBLIC_SUPABASE_ANON_KEY` (`admin-panel/.env.example:2`)
  - `NEXT_PUBLIC_SITE_URL` (`admin-panel/.env.example:4`)
- **`admin-panel/.env.local`**:
  - `NEXT_PUBLIC_SUPABASE_URL` (`admin-panel/.env.local:1`)
  - `NEXT_PUBLIC_SUPABASE_ANON_KEY` (`admin-panel/.env.local:2`)
  - `NEXT_PUBLIC_SITE_URL` (`admin-panel/.env.local:3`)
- **`RepairShopApp/.env`**:
  - `EXPO_PUBLIC_SUPABASE_URL` (`RepairShopApp/.env:1`)
  - `EXPO_PUBLIC_SUPABASE_ANON_KEY` (`RepairShopApp/.env:2`)
  - `EXPO_PUBLIC_RESET_REDIRECT_URL` (`RepairShopApp/.env:4`)
- **`firebase-adminsdk.example.json`**:
  - Keys (`firebase-adminsdk.example.json:2-12`): `type`, `project_id`, `private_key_id`, `private_key`, `client_email`, `client_id`, `auth_uri`, `token_uri`, `auth_provider_x509_cert_url`, `client_x509_cert_url`, `universe_domain`.
- **`.github/workflows/ci.yml`**: No `env:` or `${{ secrets.* }}` references (`.github/workflows/ci.yml:1-59`).
- **Maestro `env:` keys**: `ADMIN_EMAIL`/`ADMIN_PASS` (`RepairShopApp/.maestro/01_auth/login_admin.yaml:3-4`), `RECEPT_EMAIL`/`RECEPT_PASS` (`RepairShopApp/.maestro/01_auth/login_receptionist.yaml:3-4`, `05_e2e_integration/full_job_lifecycle.yaml:3-4`), `TECH_EMAIL`/`TECH_PASS` (`RepairShopApp/.maestro/01_auth/login_technician.yaml:3-4`, `05_e2e_integration/full_job_lifecycle.yaml:5-6`).

### 1.2 Every Env Var & Expo Config Read Across Source Code
- **Web (`admin-panel/src/`)**:
  - `NEXT_PUBLIC_SUPABASE_URL`: `admin-panel/src/lib/supabase.ts:3`, `admin-panel/src/lib/invoiceClient.ts:68,133`, `admin-panel/src/components/salary/PayrollRunPanel.tsx:115,158`, `admin-panel/src/components/salary/SalaryBreakdownCard.tsx:43`, `admin-panel/src/components/salary/SalaryCalculatorForm.tsx:34`
  - `NEXT_PUBLIC_SUPABASE_ANON_KEY`: `admin-panel/src/lib/supabase.ts:4`, `admin-panel/src/lib/invoiceClient.ts:75,140`
  - `NEXT_PUBLIC_SITE_URL`: `admin-panel/src/lib/siteUrl.ts:15-16` (also tested in `admin-panel/src/lib/siteUrl.test.ts:11,21,27,35`)
  - `NEXT_PUBLIC_VERCEL_PROJECT_PRODUCTION_URL` / `VERCEL_PROJECT_PRODUCTION_URL`: `admin-panel/src/lib/siteUrl.ts:23` (tested in `siteUrl.test.ts:12,28,36`)
  - `NEXT_PUBLIC_VERCEL_URL` / `VERCEL_URL`: `admin-panel/src/lib/siteUrl.ts:29` (tested in `siteUrl.test.ts:13,37`)
  - `NEXT_PUBLIC_VAPID_PUBLIC_KEY`: `admin-panel/src/lib/webPushManager.ts:10` (falls back to hardcoded public key literal at `:11`)
  - `NODE_ENV`: `admin-panel/src/app/(admin)/settings/page.tsx:265`, `admin-panel/src/lib/siteUrl.ts:35` (tested in `siteUrl.test.ts:14,38`)
- **Mobile (`RepairShopApp/src/`)**:
  - `EXPO_PUBLIC_SUPABASE_URL`: `RepairShopApp/src/lib/supabase.ts:58` (falls back to hardcoded `DEFAULT_SUPABASE_URL` at `:55`), `RepairShopApp/src/lib/invoiceService.ts:147`, `RepairShopApp/src/screens/receptionist/BillingScreen.tsx:422`
  - `EXPO_PUBLIC_SUPABASE_ANON_KEY`: `RepairShopApp/src/lib/supabase.ts:59` (falls back to hardcoded `DEFAULT_SUPABASE_ANON_KEY` at `:56`), `RepairShopApp/src/lib/invoiceService.ts:156`, `RepairShopApp/src/components/shared/SelfieCapture.tsx:74`, `RepairShopApp/src/screens/receptionist/BillingScreen.tsx:421`
  - `EXPO_PUBLIC_RESET_REDIRECT_URL`: `RepairShopApp/src/screens/auth/LoginScreen.tsx:226` (falls back to `DEFAULT_RESET_URL` at `:225`)
  - `EXPO_PUBLIC_SALARY_COMING_SOON`: `RepairShopApp/src/config/featureFlags.ts:10`
  - `EXPO_PUBLIC_VAPID_PUBLIC_KEY`: `RepairShopApp/src/utils/webPushManager.ts:10` (falls back to hardcoded public key literal at `:11`)
  - `Constants.expoConfig` / `Constants.easConfig`: `RepairShopApp/src/hooks/usePushNotifications.ts:219-220` (`Constants?.expoConfig?.extra?.eas?.projectId ?? Constants?.easConfig?.projectId`, fallback UUID at `:221`), `RepairShopApp/src/hooks/usePushNotifications.ts:247` (`Constants.expoConfig?.version || '1.0.2'`)
- **Supabase Edge Functions (`supabase/functions/`)**:
  - `SUPABASE_URL`: `admin-create-user/index.ts:19`, `admin-delete-user/index.ts:19`, `calculate-monthly-salary/index.ts:119`, `export-attendance-reports/index.ts:48,52`, `export-customer-ledger/index.ts:57`, `export-monthly-data/index.ts:45,49`, `generate-invoice/index.ts:307`, `notify-on-finance-event/index.ts:21`, `notify-on-inventory-change/index.ts:19`, `notify-on-job-created/index.ts:22`, `notify-on-late-checkin/index.ts:19`, `notify-on-leave-event/index.ts:19`, `notify-on-material-event/index.ts:19`, `notify-on-onsite-visit/index.ts:19`, `notify-on-status-change/index.ts:22`, `process-pending-uploads/index.ts:50`, `send-invoice-email/index.ts:28`, `send-notification/index.ts:31`, `upload-attendance-selfie/index.ts:26`, `upload-avatar/index.ts:26`, `upload-job-photo/index.ts:26`, `upload-material-photo/index.ts:26`, `whatsapp-webhook/index.ts:90`, `_shared/notifications.ts:357`
  - `SUPABASE_SERVICE_ROLE_KEY`: `admin-create-user/index.ts:20`, `admin-delete-user/index.ts:20`, `calculate-monthly-salary/index.ts:120`, `export-attendance-reports/index.ts:49`, `export-customer-ledger/index.ts:58`, `export-monthly-data/index.ts:46`, `generate-invoice/index.ts:308`, `notify-on-finance-event/index.ts:22`, `notify-on-inventory-change/index.ts:20`, `notify-on-job-created/index.ts:23`, `notify-on-late-checkin/index.ts:20`, `notify-on-leave-event/index.ts:20`, `notify-on-material-event/index.ts:20`, `notify-on-onsite-visit/index.ts:20`, `notify-on-status-change/index.ts:23`, `process-pending-uploads/index.ts:51`, `send-invoice-email/index.ts:29`, `send-notification/index.ts:32`, `whatsapp-webhook/index.ts:91`, `_shared/notifications.ts:326`
  - `SUPABASE_ANON_KEY`: `admin-create-user/index.ts:35`, `calculate-monthly-salary/index.ts:121`, `export-attendance-reports/index.ts:53`, `export-monthly-data/index.ts:50`, `upload-attendance-selfie/index.ts:27`, `upload-avatar/index.ts:27`, `upload-job-photo/index.ts:27`, `upload-material-photo/index.ts:27`, `_shared/notifications.ts:327`
  - `ADMIN_URL`: `supabase/functions/send-invoice-email/index.ts:8`
  - `RESEND_API_KEY`: `supabase/functions/send-invoice-email/index.ts:30`
  - `APP_WEBHOOK_SECRET`: `supabase/functions/_shared/notifications.ts:325` (**hardcoded fallback string present at `:325`**)
  - `VAPID_PUBLIC_KEY`: `supabase/functions/_shared/notifications.ts:132` (hardcoded fallback string at `:133`)
  - `VAPID_PRIVATE_KEY`: `supabase/functions/_shared/notifications.ts:135` (**hardcoded fallback private key string present at `:135`**)
  - `VAPID_SUBJECT`: `supabase/functions/_shared/notifications.ts:136`
  - `GOOGLE_CLIENT_ID`, `GOOGLE_CLIENT_SECRET`, `GOOGLE_REFRESH_TOKEN`: `supabase/functions/_shared/googleAuth.ts:33-35`
  - `WHATSAPP_PHONE_NUMBER_ID`, `WHATSAPP_ACCESS_TOKEN`: `supabase/functions/_shared/whatsappClient.ts:94-95` (fallback if not present in `whatsapp_settings` table)
  - `WHATSAPP_VERIFY_TOKEN`, `WEBHOOK_VERIFY_TOKEN`: `supabase/functions/whatsapp-webhook/index.ts:110`
  - `WHATSAPP_APP_SECRET`, `META_APP_SECRET`: `supabase/functions/whatsapp-webhook/index.ts:147`
- **Scripts**:
  - `SUPABASE_URL`, `SUPABASE_ANON_KEY`: `scripts/rls-smoke-test.ts:41,47-48` (loaded from `scripts/.env.local`)
  - `NEXT_PUBLIC_SUPABASE_URL`, `SUPABASE_SERVICE_ROLE_KEY`, `NEXT_PUBLIC_SUPABASE_ANON_KEY`: `e2e_expenditure_test.ts:4-5`, `scratch_test.ts:3-4`
  - `VITE_SUPABASE_URL`, `REACT_APP_SUPABASE_URL`, `VITE_SUPABASE_ANON_KEY`, `REACT_APP_SUPABASE_ANON_KEY`: `RepairShopApp/src/scripts/checkColumns.js:8-9` (reads `../admin-panel/.env`, which does not exist; uses `.env.local` in practice)

---

---

## 2. Verified Unimplemented, Drift & Contradicted Claims in Documentation

1. **Twilio / WATI WhatsApp Integration (`README.md:179,652-653,671,802-804,1133,1664`, `GEMINI.md:84,191-193`, `SKILL.md:862,890,896-898,964,968`, `docs/codebase-audit/00-repository-map.md:156`, `docs/production-checklist.md:56`)**:
   - **Reality**: Zero Twilio or WATI client code or env vars (`TWILIO_*`, `WATI`) exist in `supabase/functions/`, `admin-panel/src/`, `RepairShopApp/src/`, or `packages/`. All automated WhatsApp sending uses **Meta WhatsApp Cloud API** (`https://graph.facebook.com/v20.0/...`) via `WHATSAPP_PHONE_NUMBER_ID` / `WHATSAPP_ACCESS_TOKEN` in `supabase/functions/_shared/whatsappClient.ts:94-95,175` and `supabase/functions/whatsapp-webhook/index.ts:110,147`.
2. **Playwright E2E Tests (`README.md:944,1209`, `admin-panel/package.json:41`)**:
   - **Reality**: `playwright` (`^1.62.1`) is installed in `admin-panel/package.json:41`, but there are **0** Playwright config files (`playwright.config.*`), **0** `*.spec.*` test files, **0** `playwright` imports anywhere in code, and no `test` or `e2e` script in `admin-panel/package.json`.
3. **Claimed Files That Do Not Exist**:
   - `packages/shared/tsconfig.json` (claimed in `docs/codebase-audit/00-repository-map.md:136` & `scripts/build_full_documentation.js:188`): **DOES NOT EXIST**.
   - `RepairShopApp/babel.config.js` (claimed in `docs/codebase-audit/00-repository-map.md:133`): **DOES NOT EXIST**.
   - `RepairShopApp/supabase/functions/_shared/verifyAuth.ts` (claimed in `RepairShopApp/supabase/functions/SECURITY.md:56`): **DOES NOT EXIST** (auth helper is `authorizeEdgeRequest` in `supabase/functions/_shared/notifications.ts:320`).
   - `admin-panel/src/app/api/test/route.ts` (claimed in `scripts/build_full_documentation.js:108,877` & `scripts/build_test_report.js:195`): **DOES NOT EXIST**.
   - `RepairShopApp/src/hooks/useNetworkStatus.ts`, `admin-panel/src/context/ToastContext.tsx`, `admin-panel/src/components/layout/Header.tsx` (claimed in `docs/codebase-audit/00-repository-map.md:90,62` & `07-notifications-integrations.md:10`): **DO NOT EXIST** (toast is `admin-panel/src/components/common/ToastProvider.tsx`).
4. **Google Drive Service Account & Storage Exclusivity (`docs/codebase-audit/00-repository-map.md:157`, `docs/google-drive-integration.md:83`, `GEMINI.md:83`, `SKILL.md:428,747`)**:
   - **Reality**: `GOOGLE_SERVICE_ACCOUNT_EMAIL` / `GOOGLE_PRIVATE_KEY` are not used; `supabase/functions/_shared/googleAuth.ts:4-6,33-35` uses OAuth 2.0 (`GOOGLE_CLIENT_ID`, `GOOGLE_CLIENT_SECRET`, `GOOGLE_REFRESH_TOKEN`). `GOOGLE_DRIVE_FOLDER_ID` (`README.md:811`) is never read via `Deno.env.get()`. Meanwhile, `docs/google-drive-integration.md:83` claims Drive is used *instead* of Supabase Storage, whereas `supabase.storage` IS used in `admin-panel/src/components/inventory/PurchaseIntakeModal.tsx:156`, `RepairShopApp/src/utils/supabaseStorage.ts:28`, `PurchaseIntakeModalMobile.tsx:21`, `PurchaseIntakeScreen.tsx:26`, and `ProfileScreen.tsx:14` (while attendance/onsite selfies use Drive Edge Functions via `SelfieCapture.tsx:83`).
5. **Unused Env Vars Claimed in Docs**:
   - `RESEND_FROM_EMAIL` (`docs/environment-variables.md:63,79`, `RepairShopApp/supabase/functions/SECURITY.md:14`): Never read; `supabase/functions/send-invoice-email/index.ts:149` hardcodes `from: 'Digital Solution <billing@yourdomain.com>'`.
   - `WEBHOOK_SECRET` (`docs/environment-variables.md:64,82`, `docs/production-checklist.md:136`, `RepairShopApp/supabase/functions/SECURITY.md:15`): Code reads `APP_WEBHOOK_SECRET` (`supabase/functions/_shared/notifications.ts:325`), not `WEBHOOK_SECRET`.
   - `REACT_APP_SUPABASE_URL` / `REACT_APP_SUPABASE_ANON_KEY` (`GEMINI.md:174-175`, `SKILL.md:1035-1036,1700-1701`): CRA env vars unused because `admin-panel` is Next.js (`NEXT_PUBLIC_*`).
6. **Job Code Prefix, Invoice Format & Branding (`GEMINI.md:31,394`, `SKILL.md:205,1274`, `README.md:382`, `docs/production-checklist.md:14,77`)**:
   - Docs specify `RS-YYYY-NNNN` job codes and `"RepairShop"` invoice branding, whereas active migrations/code changed job codes to `DS-YYYY-XXXX` (`supabase/migrations/20260909143000_rename_job_code_prefix_to_ds.sql`), invoice codes to `DS/YYYY-YY/XXXX` (`20261129100000_update_invoice_code_format.sql`, `packages/shared/src/billing.ts:126-144`), and branding to `"Digital Solution"` (`packages/shared/src/shopConfig.ts:17`, `supabase/functions/generate-invoice/companyConfig.ts:8`).
7. **Salary Formula & UI Library Divergence (`GEMINI.md:69,119-135`, `SKILL.md:1048,1363-1375`, `README.md:166`)**:
   - `GEMINI.md:69` / `SKILL.md:1048` mandate plain CSS modules with no UI/utility library by default, whereas `admin-panel` uses `tailwindcss` v4 (`admin-panel/package.json:42`, `postcss.config.mjs:3`), `clsx` (`:16`), and `tailwind-merge` (`:27`).
   - `GEMINI.md:119-135` / `SKILL.md:1363-1375` specify daily-rate salary (`present_days * base_daily_rate + ...`, `leave_pay = 0`), whereas `admin-panel/src/utils/salary.ts:38-86` and `supabase/functions/calculate-monthly-salary/index.ts:75-108` implement a fixed `monthly_salary` with `allowed_leave_days`, `early_in`/`late_out` bonuses, review bonus/penalty, and job-completion threshold bonus.
8. **Unused Dependencies & Mismatched Counts / Version Refs**:
   - `es-toolkit` (`admin-panel/package.json:18`) and `lucide-react` (`packages/shared/package.json:7`) have 0 imports in their workspaces.
   - `RepairShopApp/AGENTS.md:3` cites Expo SDK `v57.0.0`, while `RepairShopApp/package.json:16` uses `expo: ~54.0.0`.
   - `docs/admin_panel_audit.md:8,11` claims Next.js 14 and `HTML2Canvas / JSPDF`, while `admin-panel/package.json:22` uses Next.js `^16.2.9` with no `html2canvas` or `jspdf` dependencies.
   - `README.md:44` claims 57 git commits (actual `git rev-list --count HEAD` is **108**), `README.md:731` claims 21 Edge Functions (actual `supabase/functions/` has **24** directories excluding `_shared`), and `README.md:887` lists `db_dump.sql` (which is **0 bytes**).
   - `scripts/build_full_documentation.js:160` / `TEST_REPORT.md:205` mention "Biometrics UI" on `LoginScreen.tsx`, whereas `RepairShopApp/src/screens/auth/LoginScreen.tsx:71-73` only renders `Fingerprint` icon as a `"Biometric\nSales & Service"` shop-service badge (no biometric authentication code exists).
   - `admin-panel/src/app/(admin)/settings/page.tsx:159-175`: Shop details (`shopName`, `shopAddress`) only save to browser `localStorage`, not Supabase (`handleSaveProfile` at `:117-157` does update `users` and `supabase.auth`).
