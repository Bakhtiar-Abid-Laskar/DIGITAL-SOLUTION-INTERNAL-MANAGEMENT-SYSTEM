# Phase 4 — Backend, Edge Functions, Shared Packages & Third-Party Integrations

> Read-only factual inventory generated from source inspection of `supabase/functions/`, `packages/shared/`, and third-party SDK integrations. No source files were modified. Secret values are omitted.

---

> Read-only inventory for `discovery/04_backend_data_integrations.md`. All line citations are relative to `d:\Digital Solution\`. Secret/token **values** are intentionally omitted; only env/Vault/header key names and `file:line` locations are recorded.

---

## 0. Scope & Count Verification Notes
- **Edge Functions (`supabase/functions/`)**: Prompt referenced "21 Edge Function `index.ts` files" while listing 24 names; the directory actually contains **24** Edge Functions plus **9** `_shared/*.ts` helper modules (`38` source/config files total).
- **Supabase Project Refs**:
  - Active root project (`supabase/.temp/project-ref:1`, `supabase/migrations/20261106023500_fix_push_notification_webhook_secret.sql:32`, `admin-panel/.env.example:1`, `RepairShopApp/src/lib/supabase.ts:55`): `sssdjuxbelektszepikt`.
  - Legacy mobile-subdir linked project (`RepairShopApp/supabase/.temp/linked-project.json:1`, `RepairShopApp/supabase/functions/SECURITY.md:47`): `pjlqluyghnmiiyrkkwgl`.
  - Legacy archived cron target (`supabase/migrations/_archive/20260803000002_google_drive_integration.sql:180`): `jywydhtiorslayghcycf`.

---

## 1. Supabase Edge Functions (`supabase/functions/`)

### 1.1 `supabase/config.toml` Gateway Settings (`supabase/config.toml:1-16`)
| Function | `enabled` | `verify_jwt` | `import_map` | `entrypoint` | Ref |
|---|---|---|---|---|---|
| `admin-delete-user` | `true` | `false` | `./functions/admin-delete-user/deno.json` (`@supabase/functions-js` v2.4.2, `@supabase/server` v1.0.2 at `deno.json:1-6`; `.npmrc:1-3` comment-only) | `./functions/admin-delete-user/index.ts` | `supabase/config.toml:2-8` |
| `whatsapp-webhook` | `true` | `false` | — | `./functions/whatsapp-webhook/index.ts` | `supabase/config.toml:13-16` |
| All other 22 functions | *(default `true`)* | *(default `true` unless deployed `--no-verify-jwt`)* | — | *(default `index.ts`)* | `supabase/config.toml:1-16` |

### 1.2 Shared Deno Helpers (`supabase/functions/_shared/`)
1. **`_shared/shopConfig.ts`** (`:1-25`): Exports `ShopConfig` interface (`:5-14`) and `SHOP_CONFIG` (`:16-25`: Digital Solution, Silchar address, GSTIN, working hours, `defaultReviewUrl`).
2. **`_shared/googleAuth.ts`** (`:1-93`):
   - `getAccessToken()` (`:27-73`): Exchanges env secrets `GOOGLE_CLIENT_ID`, `GOOGLE_CLIENT_SECRET`, `GOOGLE_REFRESH_TOKEN` (`:33-35`) at `POST https://oauth2.googleapis.com/token` (`:42`) with a 5-min in-memory token expiry buffer (`:21-29`).
   - `verifyAuth()` (`:78-93`): Calls `GET https://www.googleapis.com/drive/v3/about?fields=user` (`:81`).
3. **`_shared/driveFolders.ts`** (`:1-163`):
   - `ensureFolderPath(token, segments)` (`:126-155`) & `clearFolderCache()` (`:161-163`): Queries/creates Drive folder hierarchy via `GET`/`POST https://www.googleapis.com/drive/v3/files` (`:76,99`) with `[0, 2000, 8000]` ms exponential backoff on HTTP `429`/`5xx` (`:33-57`).
4. **`_shared/driveUpload.ts`** (`:1-164`):
   - `uploadFileToDrive(token, opts)` (`:42-132`): Multipart upload to `POST https://www.googleapis.com/upload/drive/v3/files?uploadType=multipart&fields=id,webViewLink` (`:78-79`) with `[0, 2000, 8000]` ms retry.
   - Helpers: `sanitizeFilenameSegment` (`:138`), `formatDateForFilename` (`:150`), `monthName` (`:162`).
5. **`_shared/attendanceReport.ts`** (`:1-167`):
   - `buildStaffAttendanceWorkbook(...)` (`:45-167`): Uses `npm:xlsx@0.18.5` (`:10`), paginates `attendance` (`PAGE_SIZE = 500`, `:63`) for IST month boundaries, builds single-sheet `.xlsx`.
6. **`_shared/exportWorkbook.ts`** (`:1-281`):
   - `buildMonthlyWorkbook(supabase, year, month)` (`:127-281`): Uses `npm:xlsx@0.18.5` (`:16`), paginates `jobs` (joined `users`, `invoices`, `:142`), `sales` (joined `users`, `sale_items`, `:201`), `inventory` (`:247`) -> 3-sheet `.xlsx` (`Jobs`, `Sales`, `Stock Snapshot`).
7. **`_shared/notifications.ts`** (`:1-400`):
   - `isValidExpoPushToken(token)` (`:30`), `sendPushNotification(supabase, payload)` (`:51-286`): Inserts row into `notifications` (`:60`) -> reads active `device_tokens` (`:81`, fallback to `users.expo_push_token` `:98`) -> sends Expo push (`POST https://exp.host/--/api/v2/push/send` `:146`) and/or Web Push (`esm.sh/web-push@3.6.7` `:4`, `webpush.sendNotification` `:233` using `VAPID_PUBLIC_KEY` `:132`, `VAPID_PRIVATE_KEY` `:135`, `VAPID_SUBJECT` `:136` — **note: `VAPID_PUBLIC_KEY` and `VAPID_PRIVATE_KEY` have hardcoded fallback strings at `:133,135`!**) -> logs every attempt into `notification_logs` (`:176,193,240,260`) -> prunes dead tokens (`DeviceNotRegistered` or HTTP `404`/`410`) in `device_tokens` & clears `users.expo_push_token` (`:161-173,248-257`).
   - `timingSafeCompare(a, b)` (`:291`): Constant-time string compare.
   - `authorizeEdgeRequest(req, allowedRoles?)` (`:320-400`): Accepts:
     1. `x-webhook-secret` or `webhook-signature` header matching `Deno.env.get('APP_WEBHOOK_SECRET')` (hardcoded fallback string at `:325`!).
     2. `Authorization: Bearer <SUPABASE_SERVICE_ROLE_KEY>` or `apikey: <SUPABASE_SERVICE_ROLE_KEY>` (`:345-351`).
     3. Rejects `SUPABASE_ANON_KEY` without webhook/JWT auth with HTTP `401` (`:354-361`).
     4. Otherwise validates user Bearer JWT via `auth.getUser(token)` (`:369`), queries `public.users` (`role, is_active` `:375-379`), rejects inactive (`403`) or disallowed roles (`403`).
8. **`_shared/whatsappClient.ts`** (`:1-297`):
   - `formatPhoneForWhatsApp` (`:35`), `sendCustomerWhatsApp` (`:43-255`), `logFailedAttempt` (`:257-297`): Reads `whatsapp_settings` (`is_active=true`, `:71`) falling back to env `WHATSAPP_PHONE_NUMBER_ID` & `WHATSAPP_ACCESS_TOKEN` (`:89-90`), checks per-event boolean toggles (`:99-113`), calls `POST https://graph.facebook.com/v20.0/${phoneNumberId}/messages` (`:175`) as `document` / `template` / `text`, and writes audit rows to `whatsapp_messages` (`:184,216,281`) and `whatsapp_logs` (`:243,287`).
9. **`_shared/whatsappTemplates.ts`** (`:1-639`):
   - `WhatsAppEventType` (`:6-19`: `JOB_CREATED`, `ESTIMATE_READY`, `JOB_APPROVED`, `JOB_IN_PROGRESS`, `JOB_WAITING_MATERIALS`, `READY_FOR_PICKUP`, `DEVICE_DELIVERED`, `REVIEW_REQUEST`, `INVOICE_READY`, `SALE_CREATED`, `PAYMENT_PENDING`, `PAYMENT_RECEIVED`).
   - Pure formatters & builders: `cleanWhatsAppText` (`:137`), `formatCustomerName` (`:149`), `formatWhatsAppCurrency` (`:168`), `formatSignedWhatsAppCurrency` (`:182`), `formatWhatsAppDate` (`:197`), `formatWhatsAppDateTime` (`:216`), `normalizePhoneForWhatsApp` (`:239`), `buildWhatsAppLink` (`:271`), `buildWhatsAppMessage` (`:322-639`).

### 1.3 All 24 Edge Functions Inventory

1. **`admin-create-user`** (`supabase/functions/admin-create-user/index.ts`, 105 lines)
   - **Endpoint**: `/functions/v1/admin-create-user` | **Handler**: `serve` (`:13`) | **`config.toml`**: default (`verify_jwt=true`).
   - **Methods & CORS**: `OPTIONS` (`:14-16`), JSON request (`:59`). CORS: `Allow-Origin: *`, `Allow-Headers: authorization, x-client-info, apikey, content-type` (`:8-11`).
   - **Auth**: Manual Bearer JWT via `SUPABASE_ANON_KEY || SUPABASE_SERVICE_ROLE_KEY` (`:27-40`) + service-role `users` check requiring `role === 'admin' && is_active === true` (`:45-56`).
   - **Request**: `{ email, password, name, phone?, role }` (`:59-63`).
   - **Response**: `200 { success: true, user }` (`:93`), `403 { error }`, `400 { error }` (`:100`).
   - **DB/Auth/External**: Calls `auth.admin.createUser` (`email_confirm: true`, `:66`), inserts into `public.users` (`is_active: true`, `:78`), rolls back via `auth.admin.deleteUser` on insert error (`:89`).

2. **`admin-delete-user`** (`supabase/functions/admin-delete-user/index.ts`, 208 lines)
   - **Endpoint**: `/functions/v1/admin-delete-user` | **Handler**: `serve` (`:13`) | **`config.toml`**: `enabled=true, verify_jwt=false`, `deno.json` import map (`supabase/config.toml:2-8`).
   - **Methods & CORS**: `OPTIONS` (`:14-16`), JSON request (`:55`). Standard `*` + `authorization, x-client-info, apikey, content-type` (`:8-11`).
   - **Auth**: Manual Bearer JWT via `SUPABASE_SERVICE_ROLE_KEY` client (`:34-39`) + `users` check (`role === 'admin' && is_active`, `:41-52`); blocks self-delete/deactivate (`:63-65`).
   - **Request**: `{ userId, action = 'delete' }` (`:55-56`).
   - **Response**: `200` returning RPC JSON or fallback `{ success: true, action: 'activated'|'deactivated'|'deleted', has_records?, message }` (`:96,116,151,177,196`), `403`/`400 { error }`.
   - **DB/Auth/External**: Calls `rpc('admin_manage_staff_status', { p_user_id, p_action })` (`:68`), syncs Supabase Auth via `auth.admin.{updateUserById(ban_duration), signOut, deleteUser}` (`:75-94`). Fallback (`:103-199`) queries `users`, `jobs`, `job_technicians`, `payments`, `attendance` and mutates `users` + Auth.

3. **`calculate-monthly-salary`** (`supabase/functions/calculate-monthly-salary/index.ts`, 550 lines)
   - **Endpoint**: `/functions/v1/calculate-monthly-salary` | **Handler**: `serve` (`:113`) | **`config.toml`**: default (`verify_jwt=true`).
   - **Methods & CORS**: `OPTIONS` (`:114-116`), JSON request (`:141`). Standard `*` + `authorization, x-client-info, apikey, content-type` (`:8-11`).
   - **Auth**: Manual Bearer JWT (`:124-130`) + `users.is_active` (`:135-139`). Non-admins restricted to `user_id === callerUser.id && action === 'preview'` (`:145-152`); `action === 'mark_paid'` admin-only (`:155-158`).
   - **Request**: `{ user_id, month (YYYY-MM), action?: 'calculate'|'preview'|'mark_paid', force_recalculate?: boolean, salary_id? }` (`:141-171`).
   - **Response**: `200 { data: breakdown }` (`:544`) or `mark_paid` `{ success: true, status: 'paid' }` (`:166`), `400/401/403/404/409/500 { error }`.
   - **DB Touched**: Reads `users` (`:136,180`), `staff_rates` (`:185`), `holidays` (`:209`), `employee_leave` (`:222`), `attendance` (`review_status='approved'`, `:237`), `staff_incentives` (`:366`), `employee_bonus` (`:377`), `payments` (`type='advance_salary'`, `:393`), `salary` (`:405`); writes `salary` (`:162,461,464`) and `payroll_audit_log` (`:63`).
   - **Note**: Uses hardcoded `10:30–19:00 IST` schedule (`:204-205`) and tier penalties (`<=60m` tier1 default 30, `>60m` tier2 default 60, `:288-321`) — diverging from DB `shift_settings` (`09:30–18:30`) used by `compute_attendance_metrics`.

4. **`export-attendance-reports`** (`supabase/functions/export-attendance-reports/index.ts`, 196 lines)
   - **Endpoint**: `/functions/v1/export-attendance-reports` | **Handler**: `Deno.serve` (`:34`) | **`config.toml`**: default.
   - **Methods & CORS**: `OPTIONS` (`204`), `POST` only (`:36-40`). `*` + `authorization, x-client-info, apikey, content-type` + `Allow-Methods: POST, OPTIONS` (`:28-32`).
   - **Auth**: Manual Bearer JWT + `users.role === 'admin'` (`:46-74`; **note: does NOT check `is_active`**).
   - **Request**: Optional JSON `{ month?: 'YYYY-MM' | number, year?: number }` (defaults to previous IST calendar month, `:83-100`).
   - **Response**: `200/500 { success, targetMonth, folder, results: [{ staffId, staffName, status, driveLink?, error? }] }` (`:187-195`).
   - **DB/External**: Reads `users` (`is_active=true`, `:113`), `attendance` (`_shared/attendanceReport.ts:63`), inserts `export_jobs` (`type='attendance-report'`, `:179`). Calls Google OAuth2 + Drive API (`ATTENDANCE REPORTS/{year}/{MM}/{sanitized-name}_{MMYY}.xlsx`, `:130,154,161`).

5. **`export-customer-ledger`** (`supabase/functions/export-customer-ledger/index.ts`, 606 lines)
   - **Endpoint**: `/functions/v1/export-customer-ledger` | **Handler**: `Deno.serve` (`:43`) | **`config.toml`**: default.
   - **Methods & CORS**: `OPTIONS` (`204`), `POST` only (`:44-53`). `*` + `authorization, x-client-info, apikey, content-type` + `Allow-Methods: POST, OPTIONS` (`:12-16`).
   - **Auth**: Manual Bearer JWT via service client (`:62-76`) + `users` (`is_active && role in ['admin','receptionist']`, `:79-90`).
   - **Request**: `{ customer_id }` (`:92-99`).
   - **Response**: `200 { success: true, filename, base64 }` (`:590-597`) or `400/401/403/404/405/500 { error }`.
   - **DB/External**: Reads `customers` (`:104`), `invoices` joined `jobs` (`:118`), `payments` (`:141`). Generates styled `.xlsx` in memory via `npm:exceljs@4.4.0` (`:8`).
   - **Bugs**: Queries `customers.advance_balance` (`:105` — column doesn't exist on `customers`) and `payments.in('invoice_id', ...)` (`:141-144` — `payments` has no `invoice_id`; installment ledger is in `invoice_payments`).

6. **`export-monthly-data`** (`supabase/functions/export-monthly-data/index.ts`, 192 lines)
   - **Endpoint**: `/functions/v1/export-monthly-data` | **Handler**: `Deno.serve` (`:32`) | **`config.toml`**: default.
   - **Methods & CORS**: `OPTIONS` (`204`), `POST` only (`:33-37`). `*` + `authorization, x-client-info, apikey, content-type` + `Allow-Methods: POST, OPTIONS` (`:25-29`).
   - **Auth**: Manual Bearer JWT + `users.role === 'admin'` (`:48-71`; **no `is_active` check**).
   - **Request**: Optional JSON `{ month?: 'YYYY-MM' | number, year?: number }` (defaults previous IST month, `:80-101`).
   - **Response**: `200 { success: true, link, filename, targetMonth }` (`:181-184`) or `500 { success: false, error }` (`:187-190`).
   - **DB/External**: Reads `users` (`:62`), `jobs` / `sales` / `inventory` (`_shared/exportWorkbook.ts`), inserts/updates `export_jobs` (`type='monthly-data'`, `:117,136,171`). Uploads `.xlsx` to Google Drive `REPORTS/{year}/{MM}/Monthly_Data_{MMYY}.xlsx` (`:111,160-161`).

7. **`generate-invoice`** (`supabase/functions/generate-invoice/index.ts`, 407 lines + `calc.ts`, `companyConfig.ts`, `svgAssets.ts`, `svgTemplate.ts`)
   - **Endpoint**: `/functions/v1/generate-invoice` | **Handler**: `Deno.serve` (`:269`) | **`config.toml`**: default.
   - **Methods & CORS**: `OPTIONS` (`204`), `POST` only (`:270-279`). `*` + `authorization, x-client-info, apikey, content-type` + `Allow-Methods: POST, OPTIONS` (`:28-32`).
   - **Auth**: `authorizeEdgeRequest(req, ['admin', 'receptionist'])` (`:281`).
   - **Request**: `{ docType: 'final' | 'receipt' | 'sale', invoiceId?, jobId?, saleId?, inline? }` (`:289-326`).
   - **Response**: `200 { html, driveLink }` (`:403`) or `400/403/405/422/500 { error }`.
   - **DB/External**: Reads `invoices`+`invoice_items`+`customers`+`jobs` (`:57`), or `jobs`+`billing_legacy`+`job_materials`+`customers`+`job_types` (`:111`), or `sales`+`sale_items`+`customers` (`:173`). Renders inline SVG HTML via `svgTemplate.ts` (`:1-807` with `svgAssets.ts` base64 `LOGO_B64` `:6` & `QR_B64` `:8`), uploads `.html` to Drive (`JOBS BILL` or `SALE BILL` `/{YYYY}/{MM}/`), updates `invoices` (`:255`) or `sales` (`:260`) `drive_link`/`drive_file_id`, queues Drive failures into `pending_uploads` (`:381-395`).

8. **`notify-on-finance-event`** (`supabase/functions/notify-on-finance-event/index.ts`, 290 lines)
   - **Endpoint**: `/functions/v1/notify-on-finance-event` | **Handler**: `serve` (`:11`) | **`config.toml`**: default.
   - **Methods & CORS**: Any (expects JSON); **no CORS headers & no `OPTIONS` handler**.
   - **Auth**: `authorizeEdgeRequest(req, ['admin', 'receptionist'])` (`:13`).
   - **Request**: DB webhook (`INSERT`/`UPDATE` on `salary`, `payments` `advance_salary`, `employee_bonus`, `sales`) OR direct actions `{ type/action: 'SEND_INVOICE_PDF'|'SEND_PENDING_REMINDER', phone, ... }` (`:33-276`).
   - **Response**: `200 { success: true, message }` or `whatsappClient` result (`:54,83,113,181,239,273`), `400/401/403/500 { error }`.
   - **DB/External**: Reads `users` (`:37,66,95,130`), `whatsapp_settings` (`:153`); calls `sendPushNotification` (`:46,75,105,138`) & `sendCustomerWhatsApp` (`:172,228,264`).

9. **`notify-on-inventory-change`** (`supabase/functions/notify-on-inventory-change/index.ts`, 78 lines)
   - **Endpoint**: `/functions/v1/notify-on-inventory-change` | **Handler**: `serve` (`:9`) | **`config.toml`**: default.
   - **Methods & CORS**: Any; **no CORS / no `OPTIONS`**.
   - **Auth**: `authorizeEdgeRequest(req, ['admin', 'receptionist'])` (`:11`).
   - **Request**: DB webhook `UPDATE` on `inventory` (`quantity <= low_stock_threshold`).
   - **Response**: `200 { success: true, message }` (`:61`), `400/401/403/500 { error }`.
   - **DB/External**: Reads `products` (`:39`), `users` (`role='admin'`, `:43` — **does not filter `is_active`**); calls `sendPushNotification` (`:50`).

10. **`notify-on-job-created`** (`supabase/functions/notify-on-job-created/index.ts`, 162 lines)
    - **Endpoint**: `/functions/v1/notify-on-job-created` | **Handler**: `serve` (`:11`) | **`config.toml`**: default.
    - **Methods & CORS**: Any; **no CORS / no `OPTIONS`**.
    - **Auth**: `authorizeEdgeRequest(req, ['admin', 'receptionist'])` (`:14`).
    - **Request**: DB webhook `INSERT` on `jobs`.
    - **Response**: `200 { success: true, message }` (`:144`), `400/401/403/500 { error }`.
    - **DB/External**: Reads `users` (`:51,97`), `job_technicians` (`:72`, `removed_at is null`); calls `sendPushNotification` (`:58,82,111`) and `sendCustomerWhatsApp` (`JOB_CREATED`, `:135`).

11. **`notify-on-late-checkin`** (`supabase/functions/notify-on-late-checkin/index.ts`, 85 lines)
    - **Endpoint**: `/functions/v1/notify-on-late-checkin` | **Handler**: `serve` (`:9`) | **`config.toml`**: default.
    - **Methods & CORS**: Any; **no CORS / no `OPTIONS`**.
    - **Auth**: `authorizeEdgeRequest(req, ['admin', 'receptionist'])` (`:11`).
    - **Request**: DB webhook `INSERT` on `attendance` (triggers alert if IST check-in > `10:30` by `> 30` min).
    - **Response**: `200 { success: true, message }` (`:68`), `400/401/403/500 { error }`.
    - **DB/External**: Reads `users` (`:45,49` — **does not filter `is_active`**); calls `sendPushNotification` (`:56`).

12. **`notify-on-leave-event`** (`supabase/functions/notify-on-leave-event/index.ts`, 90 lines)
    - **Endpoint**: `/functions/v1/notify-on-leave-event` | **Handler**: `serve` (`:9`) | **`config.toml`**: default.
    - **Methods & CORS**: Any; **no CORS / no `OPTIONS`**.
    - **Auth**: `authorizeEdgeRequest(req, ['admin', 'receptionist'])` (`:11`).
    - **Request**: DB webhook `INSERT`/`UPDATE` on `employee_leave`.
    - **Response**: `200 { success: true, message }` (`:73`), `400/401/403/500 { error }`.
    - **DB/External**: Reads `users` (`:36,40,61` — **no `is_active` filter on admin/receptionist lookup**); calls `sendPushNotification` (`:46,63`).

13. **`notify-on-material-event`** (`supabase/functions/notify-on-material-event/index.ts`, 106 lines)
    - **Endpoint**: `/functions/v1/notify-on-material-event` | **Handler**: `serve` (`:9`) | **`config.toml`**: default.
    - **Methods & CORS**: Any; **no CORS / no `OPTIONS`**.
    - **Auth**: `authorizeEdgeRequest(req, ['admin', 'receptionist', 'technician'])` (`:11`).
    - **Request**: `{ action: 'remind_return', allotment_id }` OR DB webhook `INSERT` on `material_allotments`.
    - **Response**: `200 { success: true, message }` (`:53,89`), `400/401/403/500 { error }`.
    - **DB/External**: Reads `material_allotments` (joined `users`, `inventory`, `jobs`, `:33,67`); calls `sendPushNotification` (`:44,78`).

14. **`notify-on-onsite-visit`** (`supabase/functions/notify-on-onsite-visit/index.ts`, 75 lines)
    - **Endpoint**: `/functions/v1/notify-on-onsite-visit` | **Handler**: `serve` (`:9`) | **`config.toml`**: default.
    - **Methods & CORS**: Any; **no CORS / no `OPTIONS`**.
    - **Auth**: `authorizeEdgeRequest(req, ['admin', 'receptionist', 'technician'])` (`:11`).
    - **Request**: DB webhook `INSERT` on `onsite_visits`.
    - **Response**: `200 { success: true, message }` (`:58`), `400/401/403/500 { error }`.
    - **DB/External**: Reads `jobs` (`:33`), `users` (`:34,40` — **no `is_active` filter**); calls `sendPushNotification` (`:47`).

15. **`notify-on-status-change`** (`supabase/functions/notify-on-status-change/index.ts`, 253 lines)
    - **Endpoint**: `/functions/v1/notify-on-status-change` | **Handler**: `serve` (`:11`) | **`config.toml`**: default.
    - **Methods & CORS**: Any; **no CORS / no `OPTIONS`**.
    - **Auth**: `authorizeEdgeRequest(req, ['admin', 'receptionist', 'technician'])` (`:14`).
    - **Request**: DB webhook `UPDATE` on `jobs` (only acts if `status` or `technician_id` changed, `:38-44`).
    - **Response**: `200 { message }` / `{ success: true, message }` (`:42,236`), `400/401/403/500 { error }`.
    - **DB/External**: Reads `users` (`:53,77,85` — **no `is_active` filter**), `job_technicians` (`:110`), `invoices` (`:142`), `whatsapp_settings` (`:176`). Calls `sendPushNotification` (`:60,97,121`) and `sendCustomerWhatsApp` (`READY_FOR_PICKUP` `:163`, `REVIEW_REQUEST` `:193`, `JOB_WAITING_MATERIALS` `:208`, `JOB_IN_PROGRESS` `:223`).

16. **`process-pending-uploads`** (`supabase/functions/process-pending-uploads/index.ts`, 233 lines)
    - **Endpoint**: `/functions/v1/process-pending-uploads` | **Handler**: `Deno.serve` (`:38`) | **`config.toml`**: default.
    - **Methods & CORS**: `OPTIONS` (`204`), otherwise processes queued uploads (`:39`). `*` + `authorization, x-client-info, apikey, content-type` + `Allow-Methods: POST, OPTIONS` (`:28-32`).
    - **Auth**: `authorizeEdgeRequest(req, ['admin'])` (`:41`).
    - **Request**: Empty / triggered worker body (`pending_uploads` where `attempts < 3`, limit `20`).
    - **Response**: `200 { processed, succeeded?, failed?, results?, message? }` (`:71,229-231`), `401/403/500 { error }`.
    - **DB/External**: Reads/updates/deletes `pending_uploads` (`:58,211,217`); reads/updates `attendance` (`:92,119`), `onsite_visits` (`:128,154`), `invoices` (`:172,202`); fetches `check_in_selfie_url` / `arrival_selfie_url` from Storage URL if present (`:93,130`) and uploads to Google Drive (`:76,109,112,144,147,186,191`).

17. **`send-invoice-email`** (`supabase/functions/send-invoice-email/index.ts`, 179 lines)
    - **Endpoint**: `/functions/v1/send-invoice-email` | **Handler**: `serve` (`:15`) | **`config.toml`**: default.
    - **Methods & CORS**: `OPTIONS` (`:16-18`), JSON POST (`:37`). **Origin-restricted CORS**: `Allow-Origin: Deno.env.get('ADMIN_URL') || 'http://localhost:3000'` (`:8-13`).
    - **Auth**: `authorizeEdgeRequest(req, ['admin', 'receptionist'])` (`:21`).
    - **Request**: `{ job_id?, record?: { job_id }, customer_email? }` (`:37-41,106`).
    - **Response**: `200 { message }` or `{ success: true, message }` (`:110,118,168`), `400/403/429/500 { error }`.
    - **DB/External**: Rate-limit query against `notifications` (`channel='email'`, 60s window `:51-70`), reads `invoices` (`:74`), fallback `billing_legacy` (`:81`), reads `jobs` (`:97`), calls `POST https://api.resend.com/emails` (`:142`) with `RESEND_API_KEY` (`:30`, sender `'Digital Solution <billing@yourdomain.com>'` `:149`), inserts into `notifications` (`:159`).
    - **Bug**: Line `:163` references undefined `billing.grand_total` (variable is `invoice`) — throws `ReferenceError` after Resend succeeds!

18. **`send-notification`** (`supabase/functions/send-notification/index.ts`, 147 lines)
    - **Endpoint**: `/functions/v1/send-notification` | **Handler**: `serve` (`:9`) | **`config.toml`**: default.
    - **Methods & CORS**: `OPTIONS` (`:11-19`), JSON POST (`:40`). Preflight includes `Allow-Methods: POST, OPTIONS` & `Allow-Headers: authorization, x-client-info, apikey, content-type, x-webhook-secret` (`:14-17`); JSON responses include `Allow-Origin: *` (`:26,54,76,106,135,142`).
    - **Auth**: `authorizeEdgeRequest(req, ['admin', 'receptionist'])` (`:23`).
    - **Request**: `{ user_ids?, roles?, title?, body, data?, channel?, jobId?, idempotency_key? }` (`:40-50`).
    - **Response**: `200 { message, idempotency_key, existing_log_id }` (`:70`) or `{ success: true, recipients_count, results }` (`:129`), `400/401/403/500 { error }`.
    - **DB/External**: Checks `notification_logs.payload->>idempotency_key` (`:62-66`), queries active `users` by `roles` (`:94-97`), calls `sendPushNotification` (`:117`).

19. **`test-drive-auth`** (`supabase/functions/test-drive-auth/index.ts`, 66 lines)
    - **Endpoint**: `/functions/v1/test-drive-auth` | **Handler**: `serve` (`:21`) | **`config.toml`**: default.
    - **Methods & CORS**: `OPTIONS` (`204`, `:22`). Standard `*` + `authorization, x-client-info, apikey, content-type` (`:16-19`).
    - **Auth**: Calls `authorizeEdgeRequest(req, ['admin'])` (`:24`).
    - **Bug**: Line `:25` checks `if (!auth.authorized)` (always `undefined` because `authorizeEdgeRequest` returns `{ isAuthorized }`), so **valid requests are rejected with `200 { error: 'UNAUTHORIZED' }` (`:25-29`)**!
    - **Response (if fixed)**: `{ ok: true, authenticatedAs, testFolderPath, testFolderId, message }` (`:49-58`).
    - **External**: Google OAuth2 + Drive API (`getAccessToken`, `verifyAuth`, `ensureFolderPath(['RepairShop Test', 'Auth Verification'])` `:34-43`).

20. **`upload-attendance-selfie`** (`supabase/functions/upload-attendance-selfie/index.ts`, 123 lines)
    - **Endpoint**: `/functions/v1/upload-attendance-selfie` | **Handler**: `Deno.serve` (`:16`) | **`config.toml`**: default.
    - **Methods & CORS**: `OPTIONS` (`204`), `POST` only (`:17-22`). `*` + `Allow-Methods: POST, OPTIONS` (`:9-13`).
    - **Auth**: Manual `supabaseUser.auth.getUser()` via `Authorization` header (`:24-36`; **no `is_active` or role check**).
    - **Request**: `FormData { staffName, timestamp, type: 'checkin'|'checkout', image: File|base64 }` (`:40-63`).
    - **Response**: `200 { success: true, fileId, link }` (`:114-116`), `400/401/405/500 { error }`.
    - **External**: Uploads `.webp` to Google Drive `STAFF_ATTENDCE_IMG/{YYYY}/{MM}/` (`:101-107`). Note: `MAX_FILE_SIZE = 10MB` declared at `:75` is **never enforced**.

21. **`upload-avatar`** (`supabase/functions/upload-avatar/index.ts`, 91 lines)
    - **Endpoint**: `/functions/v1/upload-avatar` | **Handler**: `Deno.serve` (`:16`) | **`config.toml`**: default.
    - **Methods & CORS**: `OPTIONS` (`204`), `POST` only (`:17-22`). `*` + `Allow-Methods: POST, OPTIONS` (`:9-13`).
    - **Auth**: Manual `auth.getUser()` (`:24-36`; no `is_active`/role check).
    - **Request**: `FormData { staffName, image }` (`:47-51`).
    - **Response**: `200 { success: true, fileId, link }` (`:82-84`).
    - **External**: Uploads `.webp` to Google Drive `App Photos/{staffName}/Avatar/` (`:69-75`).

22. **`upload-job-photo`** (`supabase/functions/upload-job-photo/index.ts`, 135 lines)
    - **Endpoint**: `/functions/v1/upload-job-photo` | **Handler**: `Deno.serve` (`:16`) | **`config.toml`**: default.
    - **Methods & CORS**: `OPTIONS` (`204`), `POST` only (`:17-22`). `*` + `Allow-Methods: POST, OPTIONS` (`:9-13`).
    - **Auth**: Manual `auth.getUser()` (`:24-36`; no `is_active`/role check).
    - **Request**: `FormData { staffName, jobCode, timestamp, type, image }` (`:47-56`). Enforces `<= 10MB` (`:95-99`) and WebP/JPEG/PNG magic-byte signature (`:102-110`).
    - **Response**: `200 { success: true, fileId, link }` (`:126-128`).
    - **External**: Uploads `.webp` to Google Drive `ONSITE_VISIT_IMG/{YYYY}/{MM}/{jobCode}{_A|_D|_DEVICE_IMG}.webp` (`:63-67,113-119`).

23. **`upload-material-photo`** (`supabase/functions/upload-material-photo/index.ts`, 96 lines)
    - **Endpoint**: `/functions/v1/upload-material-photo` | **Handler**: `Deno.serve` (`:16`) | **`config.toml`**: default.
    - **Methods & CORS**: `OPTIONS` (`204`), `POST` only (`:17-22`). `*` + `Allow-Methods: POST, OPTIONS` (`:9-13`).
    - **Auth**: Manual `auth.getUser()` (`:24-36`).
    - **Request**: `FormData { jobId, materialName, image }` (`:47-54`).
    - **Response**: `200 { success: true, fileId, link }` (`:87-89`).
    - **DB/External**: Reads `jobs.job_code` as caller (`:58`); uploads `.webp` to Google Drive `App Photos/{jobCode}/Materials/` (`:74-80`).

24. **`whatsapp-webhook`** (`supabase/functions/whatsapp-webhook/index.ts`, 262 lines)
    - **Endpoint**: `/functions/v1/whatsapp-webhook` | **Handler**: `serve` (`:85`) | **`config.toml`**: `enabled=true, verify_jwt=false` (`supabase/config.toml:13-16`).
    - **Methods & CORS**: `OPTIONS`, `GET`, `POST` (405 otherwise, `:86,103,141,261`). `*` + `Allow-Headers: authorization, x-client-info, apikey, content-type, x-hub-signature-256` (`:15-18`).
    - **Auth**:
      - `GET`: Verifies `hub.mode === 'subscribe'` & `hub.verify_token` against `WHATSAPP_VERIFY_TOKEN` / `WEBHOOK_VERIFY_TOKEN` or DB `whatsapp_settings.verify_token` (`:103-138`).
      - `POST`: Verifies `x-hub-signature-256` (64-hex HMAC-SHA256 using `crypto.subtle`) against `WHATSAPP_APP_SECRET` / `META_APP_SECRET` or DB `whatsapp_settings.app_secret` (`:46-80,141-178`).
    - **Request / Response**: `GET` returns `200 <hub.challenge>` or `403` (`:128,133,137`); `POST` processes Meta `statuses` + inbound `messages` and returns `200 { success: true }` (note `:254` returns HTTP `200` on handler error to stop Meta retry storms).
    - **DB**: Reads `whatsapp_settings` (`:114,151`), updates `whatsapp_messages` by `meta_message_id` (`:210`), inserts inbound messages into `whatsapp_messages` (`:225`) & `whatsapp_logs` (`:235`).

*(Part 2/3 next: Complete Database Schema, Migrations, 59 Tables, 3 Views, Triggers, Indexes, RLS Policies, RPCs, Storage, pg_cron, pg_net & Realtime.)*

---

## 3. Shared Package (`packages/shared/`) & Mobile Mirror Comparison

### 3.1 Package Metadata & Root Barrel
- **`packages/shared/package.json:1-12`**: Name `@repairshop/shared`, entry `index.ts`, dependencies `@types/react ^19.2.17`, `lucide-react ^0.344.0`, peerDep `react *`. Referenced by `admin-panel/package.json:13` via `file:../packages/shared`.
- **`packages/shared/index.ts:1-18`**: Barrel re-exporting all 17 non-test modules under `packages/shared/src/`. Also includes 17 Vitest/Jest test files (`src/*.test.ts`, including `src/concurrencyStock.test.ts` which tests stock concurrency without a matching source file).

### 3.2 Complete `packages/shared/src/` Module & Export Inventory
1. **`src/badgeConfig.ts`**: Types `BadgeVariant` (`:1`), `BadgeConfig` (`:3-6`); functions `getStatusBadgeConfig` (`:8-33`), `getPriorityBadgeConfig` (`:35-54`).
2. **`src/billing.ts`**:
   - Calculations & rounding: `calculatePartsTotal` (`:6`), `calculateTaxAmount` (`:19`), `calculateGrandTotal` (`:35`), `roundToNearestTen` (`:64` — paise math rounding nearest 10 INR), `roundMoney` (`:83`), `calculateItemizedSubtotal` (`:234`), `calculateItemizedTaxAmount` (`:243`), `calculateItemizedGrandTotal` (`:255`), `calculateBillingTotals` (`:283`), `forwardCalcLine` (`:338`), `reverseCalcLineFromTotal` (`:356`), `recalcBill` (`:387`), `reverseCalcBillFromGrandTotal` (`:431`), `amountToWordsIndian` (`:550`).
   - Invoice codes & formatting: `getFinancialYear` (`:90` — April–March IST), `formatInvoiceCode` (`:126` — `INV-YYYY-NNNN` -> `DS/YYYY-YY/NNNN`), `generateNewInvoiceCode` (`:141`), `getInvoiceSearchPatterns` (`:151`), `sanitizeInvoiceFilename` (`:167`), `generateLegacyInvoiceCode` (`:623`), `formatDateKolkata` (`:633`), `formatInvoiceSerial` (`:654`).
   - Validation & status: `validatePaymentAmount` (`:175`), `validateDiscount` (`:195`), `derivePaymentStatus` (`:215`).
   - Types/Interfaces: `ItemizedBillLine` (`:225`), `BillingTotalsParams` (`:263`), `BillingTotalsResult` (`:271`), `LineItem` (`:307`), `BillingTaxRegime` (`:314`), `CalculatedLine` (`:316`), `BillRecalcResult` (`:322`).
3. **`src/date.ts`**: Functions `formatDate` (`:1`), `formatDateShort` (`:11`), `formatMonthLabel` (`:17`), `getCurrentMonth` (`:22`), `getTodayDateString` (`:27`), `getAttendanceDateIST` (`:35`), `getStartOfTodayIST` (`:45`), `getDateIST` (`:50`), `formatTime` (`:60`), `formatRelativeTime` (`:75`), `formatFullDateTime` (`:122`).
4. **`src/formatCurrency.ts`**: Constant `RUPEE` (`'\u20B9'`, `:4`), function `formatCurrency` (`:10-22` — `en-IN`, INR, 2 decimals).
5. **`src/imageUtils.ts`**: Drive/image URL helpers `extractGoogleDriveFileId` (`:10`), `isGoogleDriveUrl` (`:29`), `getImageThumbnailUrl` (`:38` -> `drive.google.com/thumbnail?id=...&sz=w{width}`), `getFullImageUrl` (`:55` -> `sz=w1600`).
6. **`src/incentive.ts`**: Interface `TechnicianIncentiveAllocation` (`:3-6`), function `calculateEqualIncentiveSplit` (`:16-51` — penny-preserving split).
7. **`src/jobCardTemplate.ts`**: Interfaces `JobCardMaterialItem` (`:5-8`), `JobCardCompanyInfo` (`:10-17`), `JobCardData` (`:19-44`); function `generateJobCardHtml` (`:95-548` — operational A4 HTML job card excluding all pricing).
8. **`src/jobDetailPermissions.ts`**: Types `UserRole` (`:1`), `JobActionType` (`:3`), interfaces `JobActionPermissionConfig` (`:5-9`), `JobBillingState` (`:48-55`); constant `JOB_DETAIL_ROLE_PERMISSIONS` (`:16-32` — `technician` denied `print_job_card`, `whatsapp`, `billing`); functions `canPerformJobAction` (`:37-46`), `resolveJobBillingState` (`:65-100`).
9. **`src/jobMaterials.ts`**: Functions `validateJobMaterial` (`:8-32`), `canCompleteJobMaterials` (`:38-46` — serials optional, always allows), `canGenerateTaxInvoice` (`:52-60`), `parseSerialNumbers` (`:65-71`).
10. **`src/payrollEngine.ts`**: Interfaces `PayrollCalculationInputs` (`:7-34`), `PayrollCalculationResult` (`:36-69`); functions `roundCurrency` (`:72`), `calculateWorkingDays` (`:79-105`), `calculateStaffSalary` (`:110-222` — note `:115` `isProrated` stays `false`), `calculateIncentiveSplitShares` (`:228-250`).
11. **`src/phone.ts`**: Interface `PhoneValidationResult` (`:35-41`); functions `cleanPhoneNumber` (`:6`), `formatIndianPhoneForWhatsApp` (`:15`), `createWhatsAppWebUrl` (`:23`), `createWhatsAppUrl` (`:31`), `validateAndNormalizeIndianPhone` (`:49-101` — strict 10-digit `[6-9]` Indian mobile), `formatPhoneInput` (`:107-122`).
12. **`src/salaryConfig.ts`**: Constants `SALARY_COMING_SOON_ENABLED` (`true`, `:7`), `SALARY_COMING_SOON_ROLES` (`['receptionist','technician','reception']`, `:9-13`); functions `normalizeRole` (`:15`), `isSalaryComingSoonFor` (`:22-30`), alias `isSalaryComingSoon` (`:33`).
13. **`src/shopConfig.ts`**: Interface `ShopConfig` (`:5-14`), constant `SHOP_CONFIG` (`:16-25`). *(Mirrored separately in `supabase/functions/_shared/shopConfig.ts`.)*
14. **`src/storageUrlCache.ts`**: Functions `extractStoragePath` (`:14-50`), `getSignedUrlCached` (`:52-90` — module-level `Map` cache with 5-min expiry buffer).
15. **`src/hooks/useDebounceValue.ts`**: Hook `useDebounceValue<T>(value, delay)` (`:3-17`).
16. **`src/types.ts`**: Exports 38 domain types/interfaces covering `Role`, `JobStatus`, `JobPriority`, `JobType`, `AttendanceStatus`, `User`, `Job`, `JobMaterial`, `JobMaterialSerial`, `MaterialAllotment`, `Customer`, `CustomerAuditLog`, `Attendance`, `InventoryItem` (deprecated), `TaxMode`, `TaxRegime`, `InvoiceStatus`, `PaymentMethod`, `Product`, `InventoryRow`, `InventoryWithProduct`, `InvoiceItem`, `Invoice`, `JobTypeCatalogItem`, `Holiday`, `CustomerReview`, `GeofenceSettings`, `Supplier`, `Purchase`, `PurchaseWithDetails`, `LogPurchasePayload`, `SerialStatus`, `InventoryUnitSerial`, `AvailableSerial`, `PurchaseItem`, `MultiItemPurchaseLinePayload`, `MultiItemPurchasePayload`, `PurchaseOrderDetails` (`:1-511`).
17. **`src/whatsappTemplates.ts`**: Re-exports `SHOP_CONFIG`, `ShopConfig` (`:2`); exports `WhatsAppEventType` (`:6-21`, 12 event constants), 13 payload interfaces (`:25-127`), formatters (`cleanWhatsAppText` `:137`, `formatCustomerName` `:149`, `formatWhatsAppCurrency` `:168`, `formatSignedWhatsAppCurrency` `:182`, `formatWhatsAppDate` `:197`, `formatWhatsAppDateTime` `:216`, `normalizePhoneForWhatsApp` `:239`, `buildWhatsAppLink` `:271`), and `buildWhatsAppMessage` (`:322-639`). *(Separate Deno copy in `supabase/functions/_shared/whatsappTemplates.ts`.)*

### 3.3 Comparison: `packages/shared/` vs `RepairShopApp/src/lib/shared/` & Root `types.ts`
- **File Tree Parity**: Identical file names/layout across all 37 source/test/package files.
- **SHA-256 Hash Comparison**: 35 of 37 source/test files are byte-identical (`SHA-256` match). Only **3 files differ**:
  1. `src/billing.ts`: `packages/shared/src/billing.ts` has 657 lines (`getFinancialYear`..`sanitizeInvoiceFilename` at `:86-169` carry full JSDoc blocks); `RepairShopApp/src/lib/shared/src/billing.ts` has 637 lines (same functions present at `:86-149`, condensed comments). Functional code matches.
  2. `src/billing.test.ts`: differs in line/test coverage alongside `billing.ts`.
  3. `src/jobCardTemplate.ts`: **Actual functional divergence** — `RepairShopApp/src/lib/shared/src/jobCardTemplate.ts` adds `itemsReceived?: string | null` (`:39`) and renders `"Items Received & Physical Condition"` from `data.itemsReceived || data.remarks` (`:496-500`), whereas `packages/shared/src/jobCardTemplate.ts:495-499` lacks `itemsReceived` and only checks `data.remarks`.
- **Root `types.ts` (2,776 lines)**: Generated Supabase `Database` type (`PostgrestVersion: "14.15"` at `:12`) is **stale** — `Tables` (`:41-2145`) only covers the 42 baseline tables (missing all 17 new tables), `Views` (`:2146-218`) is empty, while `Functions` (`:2149-2645`) covers 37 RPCs through `update_invoice` (`:2617`).

---

## 4. Third-Party Services, SDKs & Security Configuration Audit

### 4.1 External APIs & SDK Inventory
| Integration / SDK | Version / Endpoint | Usage & Citations |
|---|---|---|
| **Supabase JS Client** | `@supabase/supabase-js ^2.45.4` (`admin-panel/package.json:14`, `RepairShopApp/package.json:13`, Edge Functions `esm.sh/@supabase/supabase-js@2.45.4`) | Web (`admin-panel/src/lib/supabase.ts:1-6`), Mobile (`RepairShopApp/src/lib/supabase.ts:1-68`, `ExpoSecureStoreAdapter` on native + `safeWebStorage` on web; fallback URL/anon key at `:55-56`), Edge Functions. Note: `admin-panel/src/app/` has **zero** Next.js `/api/*` route handlers; web client calls Supabase RPCs, PostgREST, and Edge Functions (`admin-panel/src/lib/invoiceClient.ts:68`) directly. |
| **Meta WhatsApp Cloud API** | `https://graph.facebook.com/v20.0/{phoneNumberId}/messages` | Outbound Edge dispatch (`supabase/functions/_shared/whatsappClient.ts:175`); Inbound webhook GET verify + POST `x-hub-signature-256` HMAC-SHA256 (`supabase/functions/whatsapp-webhook/index.ts:4-178`). Client deep-links (`wa.me/` / `whatsapp://send`): `packages/shared/src/whatsappTemplates.ts:271-283`, `RepairShopApp/src/utils/openWhatsAppChat.ts:9-49`. |
| **Google OAuth2 & Drive API v3** | `oauth2.googleapis.com/token`, `googleapis.com/drive/v3/{about,files}`, `googleapis.com/upload/drive/v3/files` | `_shared/googleAuth.ts:42,81`, `_shared/driveFolders.ts:76,99`, `_shared/driveUpload.ts:78-79`. Used by `upload-*`, `export-monthly-data`, `export-attendance-reports`, `generate-invoice`, `process-pending-uploads`, `test-drive-auth`. Thumbnail/viewer helpers in `packages/shared/src/imageUtils.ts:38-66`, `admin-panel/src/lib/driveHelpers.ts:1-4`, `admin-panel/next.config.ts:17-23`. |
| **Expo Push API & Firebase (FCM)** | `https://exp.host/--/api/v2/push/send` | Server dispatch (`_shared/notifications.ts:146`); client token registration via `expo-notifications ~0.32.17` (`RepairShopApp/src/hooks/usePushNotifications.ts:3,218-249` using EAS `projectId` from `RepairShopApp/app.json:77`). Android FCM configured via `google-services.json` (`project_id: digitalsolution-76a79`, `project_number: 942617918361`, `package_name: com.repairshop.app`; `RepairShopApp/app.json:32-33`); `firebase-adminsdk.example.json:1-13` is redacted template only. |
| **Web Push (RFC 8291 VAPID) & PWA** | `esm.sh/web-push@3.6.7`, `/sw.js`, PushManager API | Edge Function (`_shared/notifications.ts:4,216,233`), Next.js Admin (`admin-panel/src/lib/webPushManager.ts:9-189`, `admin-panel/public/sw.js:1-74`, `admin-panel/public/manifest.webmanifest`), Mobile Web (`RepairShopApp/src/utils/webPushManager.ts:9-211`). Registers token via `register_device_token` RPC. |
| **Resend Email API** | `POST https://api.resend.com/emails` | `supabase/functions/send-invoice-email/index.ts:142-154` (uses `RESEND_API_KEY`; sender hardcoded `'Digital Solution <billing@yourdomain.com>'` `:149`). |
| **OpenStreetMap & Leaflet** | `nominatim.openstreetmap.org/search`, `{s}.tile.openstreetmap.org` | `leaflet ^1.9.4` & `react-leaflet ^5.0.0` (`admin-panel/package.json:20,25`); `admin-panel/src/components/settings/GeofenceMap.tsx:3,141,333-336` (keyless OSM tiles & Nominatim geocoding search). |
| **Excel Export (`xlsx` / `exceljs`)** | `xlsx ^0.18.5`, `exceljs ^4.4.0` | Edge `xlsx` (`_shared/attendanceReport.ts:10`, `_shared/exportWorkbook.ts:16`), Edge `exceljs` (`export-customer-ledger/index.ts:8`), Web `xlsx` (`admin-panel/src/app/(admin)/expenditure/page.tsx:103`, `pending-payments/page.tsx:340`), Web `exceljs` (`admin-panel/src/lib/customerLedgerExcel.ts:79`, `CustomerLedgerTab.tsx:336`). |
| **Recharts** | `recharts ^3.9.1` (`admin-panel/package.json:26`) | `admin-panel/src/components/dashboard/{JobsPieChart,RevenueChart,TechPerformanceChart}.tsx:4`. |
| **DOMPurify** | `dompurify ^3.4.13` (`admin-panel/package.json:17`) | `admin-panel/src/components/salary/AdvanceSalaryForm.tsx:67-68`. |
| **Zod** | **Not present (`0` matches)** | Verified 0 hits across `admin-panel/src`, `RepairShopApp/src`, `packages/`, `supabase/`, and all `package.json` files. |
| **Expo Native / Web Hardware SDKs** (`RepairShopApp/package.json:16-45`) | Expo SDK `~54.0.0`, RN `0.81.6`, React `19.1.4` | `expo-camera ~17.0.10` (`SelfieCapture.tsx:5`, `CameraBarcodeScannerModalMobile.tsx:3`, `MaterialCameraView.tsx:4`, `useCameraPermission.ts:1`), `expo-location ~19.0.8` (`SelfieCapture.tsx:7`, `useLocationPermission.ts:1`), `expo-image-manipulator ~14.0.8` (`SelfieCapture.tsx:8`, `compressImage.ts:1`), `expo-image-picker 17.0.11` (`SelfieCapture.tsx:6`, `ProfileScreen.tsx:3`, `PurchaseIntakeScreen.tsx:13`, `MaterialCameraView.tsx:5`), `expo-print ~15.0.8` (`invoiceService.ts:2`, `jobCardService.ts:2`, `PendingPaymentsScreen.tsx:18`, `SalaryScreen.tsx:4`), `expo-sharing ~14.0.8` (`invoiceService.ts:3`, `jobCardService.ts:3`, `CustomerLedgerView.tsx:28`, `SalaryScreen.tsx:5`), `expo-file-system ~19.0.23` (`expo-file-system/legacy` in `supabaseStorage.ts:2`, `CustomerLedgerView.tsx:27`, `SalaryScreen.tsx:6`), `expo-secure-store ~15.0.8` (`supabase.ts:2`, `rememberMe.ts:2`), `expo-av ~16.0.8` (`playNotificationSound.ts:2`). *(Note: `expo-media-library` is NOT installed.)* |
| **Navigation & Hosting** | `@react-navigation/* ^7.x`, Next.js `16.2.x`, Vercel | Mobile stacks/tabs (`RepairShopApp/src/navigation/*.tsx`, `RepairShopApp/package.json:9-12`); Web deployed via Vercel (`vercel.json:1-6`, `admin-panel/next.config.ts:1-31`, `admin-panel/src/lib/siteUrl.ts:8-41` -> `internalmanagement.digitalsolution.cc`). |
