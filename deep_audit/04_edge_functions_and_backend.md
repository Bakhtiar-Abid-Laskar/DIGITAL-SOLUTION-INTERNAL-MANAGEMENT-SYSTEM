# Phase 3: Supabase Edge Functions & Backend Audit

**Audit Target:** 24 Supabase Edge Functions & 9 Shared Backend Modules (`supabase/functions/`)  
**Evaluation Date:** 2026-11-30  
**Status:** COMPLETE — CRITICAL & HIGH RUNTIME REGRESSIONS IDENTIFIED  

---

## 1. Edge Functions Architecture & Inventory

The backend contains **24 deployed Deno Edge Functions** supported by **9 shared modules** in `supabase/functions/_shared/`.

### 1.1 Complete Functions Inventory & Gating Matrix

| Function Name | Primary Role | Auth Mechanism | Roles Allowed | Service Role Key Used |
| :--- | :--- | :--- | :--- | :---: |
| `admin-create-user` | Staff creation with Auth & DB sync | JWT `auth.getUser()` | Admin only | YES |
| `admin-delete-user` | Staff deletion & audit cascade | JWT `auth.getUser()` | Admin only | YES |
| `calculate-monthly-salary` | Payroll calculation & slip generation | JWT `auth.getUser()` | Admin only | YES |
| `export-attendance-reports` | Attendance XLSX/CSV export | JWT `auth.getUser()` | Admin, Receptionist | YES |
| `export-customer-ledger` | Customer accounting statement generation | JWT `auth.getUser()` | Admin, Receptionist | YES |
| `export-monthly-data` | Financial & operational dump | JWT `auth.getUser()` | Admin only | YES |
| `generate-invoice` | Invoice PDF/HTML rendering | `authorizeEdgeRequest` | Admin, Receptionist | YES |
| `notify-on-finance-event` | Payment/expense push alert | `authorizeEdgeRequest` | Admin, Receptionist | YES |
| `notify-on-inventory-change`| Low stock alerts | `authorizeEdgeRequest` | Admin, Receptionist | YES |
| `notify-on-job-created` | Job assignment notifications | `authorizeEdgeRequest` | Admin, Receptionist | YES |
| `notify-on-late-checkin` | Shift tardiness alerts | `authorizeEdgeRequest` | Admin, Receptionist | YES |
| `notify-on-leave-event` | Staff leave requests/approvals | `authorizeEdgeRequest` | Admin, Receptionist | YES |
| `notify-on-material-event` | Material allotment alerts | `authorizeEdgeRequest` | All staff | YES |
| `notify-on-onsite-visit` | Technician onsite status alerts | `authorizeEdgeRequest` | All staff | YES |
| `notify-on-status-change` | Job status progression alerts | `authorizeEdgeRequest` | All staff | YES |
| `process-pending-uploads` | Offline photo sync to Drive | `authorizeEdgeRequest` | Admin only | YES |
| `send-invoice-email` | Customer invoice email delivery | `authorizeEdgeRequest` | Admin, Receptionist | YES |
| `send-notification` | Ad-hoc notification dispatch | `authorizeEdgeRequest` | Admin, Receptionist | YES |
| `test-drive-auth` | Google Drive connectivity check | `authorizeEdgeRequest` | Admin only | NO (OAuth) |
| `upload-attendance-selfie` | Attendance photo validation & upload | JWT `auth.getUser()` | All staff | NO |
| `upload-avatar` | User profile avatar upload | JWT `auth.getUser()` | All staff | NO |
| `upload-job-photo` | Job intake photo upload | JWT `auth.getUser()` | All staff | NO |
| `upload-material-photo` | Scrap/parts verification photo | JWT `auth.getUser()` | All staff | NO |
| `whatsapp-webhook` | Meta Cloud API inbound receiver | HMAC SHA-256 & verify_token| Public Meta Webhook | YES |

---

## 2. Findings & Vulnerabilities

### Finding AUD-EDGE-001 (HIGH — Property Name Mismatch Blocks `test-drive-auth` 100%)
- **ID:** `AUD-EDGE-001`
- **Severity:** HIGH
- **Category:** Logic / Auth
- **Location:** `supabase/functions/test-drive-auth/index.ts:24-25` vs `supabase/functions/_shared/notifications.ts:325`
- **Evidence:**
  In `supabase/functions/test-drive-auth/index.ts:24-25`:
  ```typescript
  const auth = await authorizeEdgeRequest(req, ['admin']);
  if (!auth.authorized) {
    return new Response(JSON.stringify({ error: auth.error || 'UNAUTHORIZED' }), { status: auth.status ... });
  }
  ```
  In `supabase/functions/_shared/notifications.ts:333`:
  ```typescript
  return { isAuthorized: true, callerType: 'service_role', status: 200 };
  ```
- **What is wrong:** `authorizeEdgeRequest` returns an object of type `EdgeAuthResult` which defines property `isAuthorized: boolean`. In `test-drive-auth/index.ts:25`, the code checks `if (!auth.authorized)`. Because `auth.authorized` is `undefined`, `!auth.authorized` is always `true`.
- **Impact:** The `test-drive-auth` function will NEVER execute for any authenticated user. Every call from the admin panel returns HTTP 401 `UNAUTHORIZED`, making it impossible for administrators to test or verify Google Drive OAuth credentials.
- **How to reproduce / verify:**
  Issue an authenticated HTTP POST with a valid admin Bearer token to `/functions/v1/test-drive-auth`. The response is `{ "error": "UNAUTHORIZED" }` with status 401.
- **Recommendation:** Change line 25 in `test-drive-auth/index.ts` from `if (!auth.authorized)` to `if (!auth.isAuthorized)`.
- **Confidence:** 1.0 (verified in code).

---

### Finding AUD-EDGE-002 (HIGH — Undeclared Identifier `billing` Crashes `send-invoice-email`)
- **ID:** `AUD-EDGE-002`
- **Severity:** HIGH
- **Category:** Logic / Runtime Crash
- **Location:** `supabase/functions/send-invoice-email/index.ts:163`
- **Evidence:**
  ```typescript
  await supabase.from('notifications').insert({
    job_id: job.id,
    recipient_user_id: null,
    channel: 'email',
    message: `Invoice email sent for job ${job.job_code} (Total: ₹${billing.grand_total})`,
    status: resendRes.ok ? 'sent' : 'failed',
    sent_at: new Date().toISOString()
  })
  ```
- **What is wrong:** The variable representing the fetched invoice is named `invoice` (`const { data: invoice } = await supabase.from('invoices')...`). The identifier `billing` is never declared anywhere in the function.
- **Impact:** After Resend successfully accepts and delivers the invoice email, JavaScript execution hits line 163 and throws `ReferenceError: billing is not defined`. This jumps directly to the `catch (error)` block, returning HTTP 500 `{ "error": "billing is not defined" }` to the client. The client UI marks the email send as failed, prompting the receptionist to retry and resulting in duplicate emails sent to the customer.
- **How to reproduce / verify:**
  Invoke `send-invoice-email` with a valid `job_id`. Observe the server logs throw `ReferenceError: billing is not defined` at line 163.
- **Recommendation:** Change `billing.grand_total` to `invoice.grand_total`.
- **Confidence:** 1.0 (verified in code).

---

### Finding AUD-EDGE-003 (HIGH — Nonexistent Columns Crash `export-customer-ledger`)
- **ID:** `AUD-EDGE-003`
- **Severity:** HIGH
- **Category:** Schema / Logic
- **Location:** `supabase/functions/export-customer-ledger/index.ts:105,141-143`
- **Evidence:**
  ```typescript
  // Line 105:
  .select('id, name, phone, email, address, gstin, advance_balance')
  // Lines 141-143:
  const { data: pData, error: pError } = await supabase
    .from('payments')
    .select('*')
    .in('invoice_id', invoiceIds)
  ```
- **What is wrong:** 
  1. The column `advance_balance` does not exist on table `public.customers` (verified in `20260820200000_customers_module.sql:10-18`).
  2. The table `public.payments` (defined in `20260819000000_baseline_schema.sql:707`) is dedicated to staff salary advances and expenditures (`user_id, amount, payment_date, type, notes`). It contains NO column named `invoice_id`. Customer payments are stored in `public.invoice_payments`.
- **Impact:** Any attempt to export a customer's ledger PDF/CSV crashes with Supabase PostgREST errors:
  `column customers.advance_balance does not exist` or `column payments.invoice_id does not exist`.
- **How to reproduce / verify:**
  Invoke `export-customer-ledger` passing any `customerId`.
- **Recommendation:** Remove `advance_balance` from the `customers` select query, and query `public.invoice_payments` instead of `public.payments`.
- **Confidence:** 1.0 (verified in code).

---

### Finding AUD-EDGE-004 (MEDIUM — Unchecked File Size Limit in `upload-attendance-selfie`)
- **ID:** `AUD-EDGE-004`
- **Severity:** MEDIUM
- **Category:** Logic / Denial of Service
- **Location:** `supabase/functions/upload-attendance-selfie/index.ts:75`
- **Evidence:**
  ```typescript
  // Server-side live capture & size guard
  const MAX_FILE_SIZE = 10 * 1024 * 1024; // 10MB
  const parsedDate = new Date(timestamp);
  ```
- **What is wrong:** The constant `MAX_FILE_SIZE` is declared on line 75, but `imageBytes` (the decoded binary buffer) is never validated against `MAX_FILE_SIZE`.
- **Impact:** A staff client can submit a multi-megabyte payload that bypasses the 10MB limit, exhausting memory during base64 decoding on Edge runtime instances.
- **How to reproduce / verify:**
  Inspect lines 75–120 in `upload-attendance-selfie/index.ts`. `MAX_FILE_SIZE` is never read after declaration.
- **Recommendation:** Add guard: `if (imageBytes.byteLength > MAX_FILE_SIZE) throw new Error('File exceeds 10MB limit');`.
- **Confidence:** 1.0 (verified in code).

---

### Finding AUD-EDGE-005 (HIGH — Shift Timing Contradiction Between Edge Function & Database)
- **ID:** `AUD-EDGE-005`
- **Severity:** HIGH
- **Category:** Logic / Business Drift
- **Location:** `supabase/functions/calculate-monthly-salary/index.ts:204-205` vs `supabase/migrations/20261101010000_service_job_management_spec_fixes.sql:240`
- **Evidence:**
  In `supabase/functions/calculate-monthly-salary/index.ts:204-205`:
  ```typescript
  // Fixed schedule constants (IST: 10:30 check-in, 19:00 check-out)
  const preferred_checkin_mins  = 10 * 60 + 30; // 10:30 IST
  const preferred_checkout_mins = 19 * 60;       // 19:00 IST
  ```
  In `supabase/migrations/20261101010000_service_job_management_spec_fixes.sql:240`:
  ```sql
  CREATE TABLE IF NOT EXISTS public.shift_settings (
    shift_start time without time zone DEFAULT '09:30:00',
    shift_end   time without time zone DEFAULT '18:30:00', ...
  ```
- **What is wrong:** `calculate-monthly-salary` hardcodes preferred check-in as 10:30 AM IST and check-out as 7:00 PM IST. However, the database schema migration `20261101010000` defines standard shift hours as 09:30 AM to 06:30 PM IST in `shift_settings`.
- **Impact:** A technician checking in at 10:00 AM is flagged as late by database triggers and daily auto-absent evaluations, but `calculate-monthly-salary` calculates their overtime and late deductions based on 10:30 AM. This produces discrepancies between daily attendance logs and monthly payroll calculations.
- **How to reproduce / verify:**
  Compare line 204 of `calculate-monthly-salary/index.ts` with line 240 of `20261101010000_service_job_management_spec_fixes.sql`.
- **Recommendation:** Read shift timings dynamically from table `public.shift_settings` in `calculate-monthly-salary`.
- **Confidence:** 1.0 (verified in code).

---

### Finding AUD-EDGE-006 (HIGH — Hardcoded Fallback Secret in `_shared/notifications.ts`)
- **ID:** `AUD-EDGE-006`
- **Severity:** HIGH
- **Category:** Secret
- **Location:** `supabase/functions/_shared/notifications.ts:325`
- **Evidence:**
  ```typescript
  const webhookSecret =
    Deno.env.get('APP_WEBHOOK_SECRET') || 'ds-repairshop-internal-webhook-secret-v1';
  ```
- **What is wrong:** If `APP_WEBHOOK_SECRET` is unset in the Supabase Edge environment, the function falls back to a plaintext static string that is committed to git.
- **Impact:** Anyone can bypass webhook authorization checks across all notification functions simply by sending header `x-webhook-secret: ds-repairshop-internal-webhook-secret-v1`.
- **How to reproduce / verify:**
  Inspect line 325 in `supabase/functions/_shared/notifications.ts`.
- **Recommendation:** Do not use a static fallback. If `APP_WEBHOOK_SECRET` is undefined, throw an error or reject the webhook authentication attempt.
- **Confidence:** 1.0 (verified in code).
