# Phase 6 — Environment Variables, Tooling, Test Suites & Deployment

> Read-only factual inventory generated from package manifests, environment definitions, CI/CD workflows, scripts, and test files across the repository. No secret values are printed.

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

## 2. Scripts Inventory

### 2.1 `scripts/` Directory
- `scripts/build_apk.js:1-77`: Reads version from `RepairShopApp/package.json` (`:13`), runs `.\gradlew assembleRelease` in `RepairShopApp/android` (`:44-49`), copies `app-release.apk` into `releases/DS{YYYYMMDD}v{version}.apk`, `releases/DS{YYYY-MM-DD}v{version}.apk`, and root `DigitalSolution-release.apk` (`:58-65`).
- `scripts/build_full_documentation.js:1-1038`: Static generator that writes `PROJECT_DOCUMENTATION.md` (`:1037`) with architecture, schema, routes, components, Edge Functions, env vars, and a 5-item punch list.
- `scripts/build_test_report.js:1-325`: Static generator that writes `TEST_REPORT.md` (`:324`) summarizing 141 verification checks (123 PASS, 18 FAIL) and 8 punch-list findings (`BUG-001`..`BUG-008`).
- `scripts/deep_audit.js:1-78`: Walks `admin-panel/src`, `RepairShopApp/src`, `packages/shared/src` to count files (`:22-34`), extract `.rpc(...)` calls (`:47-50`), env var reads (`:53-56`), and `TODO/FIXME/HACK/XXX` comments (`:59-63`).
- `scripts/extract_admin_pages.js:1-51`: Scans 25 hardcoded `admin-panel/src/app` files for `supabase.from`/`rpc`/`functions.invoke` and `useState`/`useReducer` counts; writes `admin_pages_summary.json` (`:50`).
- `scripts/extract_mobile_screens.js:1-67`: Scans 36 hardcoded `RepairShopApp/src/screens` files for imports, Supabase calls, and state hooks; writes `mobile_screens_summary.json` (`:66`).
- `scripts/generate_all_logos.js:1-241`: Uses `sharp` to resize root `logo.png` into PNG/WebP/ICO favicons and icons across `admin-panel/public/`, `admin-panel/src/app/`, `RepairShopApp/assets/`, Android `drawable-*`/`mipmap-*`, and updates `LOGO_B64` inside `supabase/functions/generate-invoice/svgAssets.ts` (`:227-233`).
- `scripts/generate_doc.js:1-11`: Unfinished stub initializing `docSections` and logging `'Preparing comprehensive documentation generation...'`.
- `scripts/get-google-refresh-token.mjs:1-103`: Interactive CLI that prompts for Google Client ID & Secret (`:20-21`), starts a temporary HTTP server on `localhost:3000/oauth2callback` (`:40,96`), exchanges OAuth code at `oauth2.googleapis.com/token` (`:54`), and prints `npx supabase secrets set` commands (`:76-82`).
- `scripts/parse.js:1-21`: Parses `react_doctor_exhaustive_audit.md` (not present in workspace) to group lint rules and affected component filenames.
- `scripts/parse_edge_functions.js:1-39`: Scans `supabase/functions/*/index.ts` for line counts and string matches (`Authorization`, `auth.getUser`, `SUPABASE_SERVICE_ROLE_KEY`, `TWILIO`, `RESEND`, `GOOGLE`).
- `scripts/parse_schema.js:1-45`: Regex-parses `all_migrations_combined.sql` (not present in workspace) for `CREATE TABLE`, `CREATE TYPE`, `CREATE FUNCTION`, `CREATE POLICY`, and `CREATE TRIGGER`.
- `scripts/refactor_imports.js:1-64`: One-off codemod that rewrites local `billing|phone|formatCurrency`, `types`, and `StatusBadge` imports in `admin-panel/src` and `RepairShopApp/src` to `'@repairshop/shared'` (`:38-45`).
- `scripts/rls-smoke-test.ts:1-361`: Interactive RLS verifier (`npx tsx scripts/rls-smoke-test.ts`, `:12`) loading `scripts/.env.local`, signing in via anon key as Admin/Receptionist/Tech1/Tech2 (`:80-258`) plus anon checks (`:260-302`) against `users`, `jobs`, `billing` (legacy table name at `:135`), `salary`, `staff_rates`, `payments`, `attendance`, `inventory`, `notifications`, `whatsapp_settings`, `search_suppliers`, `log_inventory_purchase`.
- `scripts/run_all_tests.js:1-95`: Checks file-by-file equality between `packages/shared/src` and `RepairShopApp/src/lib/shared/src` (`:6-50`, exits 1 on drift), then runs 19 Jest suites via `npx jest <file> --passWithNoTests --runInBand` with `cwd: 'admin-panel'` (`:79-85`), saving `test_run_results.json` (`:94`). *(Bug: because `cwd` is `admin-panel` and paths aren't relative to `admin-panel`, 13 of 19 entries in `test_run_results.json` report `"No tests found, exiting with code 0"`.)*
- `scripts/scan_mojibake.js:1-58`: Scans `admin-panel`, `RepairShopApp`, `packages`, `supabase`, `docs` for UTF-8 BOMs, mojibake sequences (`â‚¹`, etc.), and raw `₹` literals.
- `scripts/scan_screens.js:1-60`: Walks `admin-panel/src/app` and `RepairShopApp/src/screens` and prints line counts + Supabase/state/effect usage.

### 2.2 App & Root Utility Scripts
- `admin-panel/scripts/check-bundle-budget.mjs:1-90`: Reads `.next/static/chunks/*.js`, computes raw & gzip sizes (`:32-52`), enforces budgets (`maxIndividualRawKb: 1000`, `maxIndividualGzipKb: 280`, `maxTotalRawMb: 4.5`, `maxTotalGzipMb: 1.5`, `:7-12`), prints top 8 chunks, exits 1 on violation (`:82-89`).
- `admin-panel/script.py:1-188`: One-off Python codemod that rewrote `src/app/(admin)/sales/new/page.tsx` to add debounced inventory search, SKU getter, and tax/amount auto-calc. *(Note: line 67 contains malformed JS syntax `ame.ilike.%%,sku.ilike.%%` from shell escaping.)*
- `RepairShopApp/src/scripts/checkColumns.js:1-26`: Reads `../admin-panel/.env` for `VITE_*`/`REACT_APP_*` Supabase keys and queries `invoice_items` (`:13`) and `sale_items` (`:19`) to log column names.
- `build_phase1.js:1-47`: Reads `mobile_tree.txt`, `admin_tree.txt`, `supabase_tree.txt` and initializes `APP_DOCUMENTATION.md` with TOC and Phase 1.
- `build_phases.js:1-143`: Walks `RepairShopApp/src/screens`, `admin-panel/src/app/(admin)`, `supabase/live_schema.sql`, and `supabase/functions` to append Phase 2 and Phase 4 to `APP_DOCUMENTATION.md`.
- `build_phases_2.js:1-79`: Scans `RepairShopApp/src/hooks` and `utils` and appends hardcoded Phase 3, 5, 6, 7, and Gaps sections to `APP_DOCUMENTATION.md`.
- `fix_phase4.js:1-133`: Parses root `types.ts` and `supabase/functions` to regenerate Phase 4 (tables, FKs, Mermaid ER diagram, edge functions) inside `APP_DOCUMENTATION.md`.
- `fix_phases2_3.js:1-184`: Uses `glob` over `RepairShopApp/src/screens/**/*.tsx`, `admin-panel/src/app/**/*.tsx`, and non-UI `.ts/.tsx` files to rewrite Phase 2 and Phase 3 in `APP_DOCUMENTATION.md`.
- `e2e_expenditure_test.ts:1-29`: Scaffold (`@supabase/supabase-js`) with commented-out RPC logic; logs instructions for manual UI testing (`:21-24`).
- `scratch_test.ts:1-9`: Empty scratch stub importing `createClient` from `@supabase/supabase-js` with an empty `testExpenditureLinks()` function (`:6-8`).

---

## 3. Test Infrastructure, CI/CD & Complete Test Inventory

### 3.1 Jest Config & GitHub Actions CI
- **`admin-panel/jest.config.js:1-15`**: Uses `ts-jest` `createDefaultPreset()` (`:1-3`), `testEnvironment: "node"` (`:7`), `modulePathIgnorePatterns: ["<rootDir>/../RepairShopApp/src/lib/shared", "<rootDir>/RepairShopApp/src/lib/shared"]` (`:11-14`).
- **`.github/workflows/ci.yml:1-59`**: Triggers on `push` (`master`, `main`, `fix/*`, `feature/*`) and `pull_request` (`master`, `main`, `:3-7`). Runs on `ubuntu-latest` with Node `22.x`:
  1. `web-check` (`:11-36`): `npm install --no-audit --prefer-offline` -> `cd admin-panel && npx tsc --noEmit` -> `cd admin-panel && npx jest --rootDir .. --coverage --coverageThreshold='{"packages/shared/src/": {"statements": 90, "branches": 80, "functions": 85, "lines": 90}}'`.
  2. `mobile-check` (`:39-59`): `cd RepairShopApp && npm install --no-audit --prefer-offline` -> `npx tsc --noEmit`. *(Note: Does not run `eslint`, `next build`, or Maestro.)*
- **`test_run_results.json:1-97`**: Recorded output from `scripts/run_all_tests.js`; 6 tests ran (`permissionMatrix`, `schemaValidation`, `edgeFunctions`, `purchaseIntakeFlow`, `resendRateLimit`, `salary`) and passed; 13 suites printed `"No tests found, exiting with code 0"` due to wrong `cwd`.

### 3.2 Jest Unit/Contract Test Files (48 files total across 3 locations; 32 distinct test files)
*(Framework for all `.test.ts` files: **Jest** `^30.4.2` + `ts-jest` `^29.4.11` in `node` env.)*

#### A. `packages/shared/src/` (16 files, 179 tests across 66 `describe` blocks)
1. `packages/shared/src/badgeConfig.test.ts` (32L; 3 `describe`, 4 `it` at `:3-31`): Tests real `getStatusBadgeConfig` & `getPriorityBadgeConfig` status/priority color variants and defaults.
2. `packages/shared/src/billing.test.ts` (603L; 15 `describe`, 62 `it` at `:29-599`): Tests real `calculateGrandTotal` (`500+300 @ 18% - 50 = 894`), `calculateTaxAmount`, `calculatePartsTotal`, `validatePaymentAmount`, `derivePaymentStatus`, `calculateBillingTotals`, `forwardCalcLine`, `reverseCalcLineFromTotal`, `recalcBill` (CGST/SGST vs IGST split), `reverseCalcBillFromGrandTotal`, `validateDiscount`, `amountToWordsIndian`, `getFinancialYear`, `formatInvoiceCode`, `generateNewInvoiceCode` (`DS/2026-27/...` at `:567-582`), `formatDateKolkata`, `formatInvoiceSerial`.
3. `packages/shared/src/concurrencyStock.test.ts` (77L; 1 `describe`, 2 `it` at `:43-76`): **Local mock harness only** (`class MockAtomicInventory` at `:7-41`); simulates mutex-locked decrement under 2 and 20 concurrent calls. Does NOT hit Supabase or import production code.
4. `packages/shared/src/date.test.ts` (137L; 9 `describe`, 19 `it` at `:15-136`): Tests real `formatDate`, `formatDateShort`, `formatMonthLabel`, `getCurrentMonth`, `getTodayDateString`, `getAttendanceDateIST`, `getDateIST`, `formatTime`, `formatRelativeTime`, `formatFullDateTime`.
5. `packages/shared/src/formatCurrency.test.ts` (33L; 1 `describe`, 6 `it` at `:3-32`): Tests real `RUPEE` constant (`\u20B9`) and `formatCurrency` formatting/fallbacks.
6. `packages/shared/src/hooks/useDebounceValue.test.ts` (42L; 1 `describe`, 2 `it` at `:3-41`): Tests real `useDebounceValue` export (`:12`) and fake-timer debounce simulation (`:16`, note `:25-39` tests `setTimeout` directly rather than rendering a React hook).
7. `packages/shared/src/imageUtils.test.ts` (51L; 1 `describe`, 6 `it` at `:8-50`): Tests real `extractGoogleDriveFileId`, `isGoogleDriveUrl`, `getImageThumbnailUrl`, `getFullImageUrl`.
8. `packages/shared/src/incentive.test.ts` (56L; 1 `describe`, 6 `it` at `:3-55`): Tests real `calculateEqualIncentiveSplit` (single tech, 2-tech split, 3-tech paise rounding, removed/duplicate filtering).
9. `packages/shared/src/jobCardTemplate.test.ts` (107L; 1 `describe`, 5 `it` at `:3-106`): Tests real `generateJobCardHtml` metadata, zero-pricing exclusion, parts quantity table, T&C/signatures, and HTML escaping.
10. `packages/shared/src/jobDetailPermissions.test.ts` (96L; 3 `describe`, 10 `it` at `:9-95`): Tests real role visibility map (admin/receptionist vs technician vs invalid) and `resolveJobBillingState` (`Generate Bill` / `View Bill` / Cancelled state).
11. `packages/shared/src/jobMaterials.test.ts` (202L; 5 `describe`, 15 `it` at `:9-201`): Tests real `validateJobMaterial` (optional serials), `canCompleteJobMaterials`, `canGenerateTaxInvoice`, and `parseSerialNumbers`.
12. `packages/shared/src/payroll.test.ts` (151L; 6 `describe`, 10 `it` at `:13-150`): Tests real `payrollEngine.ts` working days (Aug/Oct 2026, leap years), standard/mixed attendance payroll, advance carry-forward (`SAL-007`), and incentive split rounding (`SAL-004`).
13. `packages/shared/src/phone.test.ts` (149L; 6 `describe`, 24 `it` at `:3-148`): Tests real `cleanPhoneNumber`, `formatIndianPhoneForWhatsApp`, `createWhatsAppUrl`, `createWhatsAppWebUrl`, `validateAndNormalizeIndianPhone`, `formatPhoneInput`.
14. `packages/shared/src/salaryConfig.test.ts` (33L; 1 `describe`, 5 `it` at `:3-32`): Tests real `isSalaryComingSoon` & `SALARY_COMING_SOON_ROLES` across receptionist, technician, admin, and null/empty.
15. `packages/shared/src/storageUrlCache.test.ts` (104L; 2 `describe`, 10 `it` at `:3-103`): Tests real `extractStoragePath` and `getSignedUrlCached` using a mocked Supabase storage client.
16. `packages/shared/src/whatsappTemplates.test.ts` (291L; 4 `describe`, 13 `it` at `:26-290`): Tests real WhatsApp formatters, all `WhatsAppEventType` templates, custom shop overrides, and asserts file parity of `shopConfig.ts` & `whatsappTemplates.ts` across `packages/shared`, `RepairShopApp/src/lib/shared`, and `supabase/functions/_shared` (`:270-289`).

#### B. `RepairShopApp/src/` (17 files)
- `RepairShopApp/src/lib/shared/src/*.test.ts` (16 files): Exact mirror of the 16 files in `packages/shared/src/`, **except `RepairShopApp/src/lib/shared/src/billing.test.ts`** (588L, 15 `describe`, 62 `it`, missing the FY/new-format code assertions from `packages/shared/src/billing.test.ts:567-582`).
- `RepairShopApp/src/config/featureFlags.test.ts` (49L; 1 `describe`, 6 `it` at `:8-47`): Tests real `SALARY_COMING_SOON_ENABLED`, `SALARY_COMING_SOON_ROLES`, `normalizeRole`, and `isSalaryComingSoonFor`.

#### C. `admin-panel/src/` (15 files, 107 tests across 40 `describe` blocks)
1. `admin-panel/src/app/(admin)/jobs/[id]/reducer.test.ts` (156L; 1 `describe`, 10 `it` at `:18-155`): Tests real `jobDetailReducer` (`FETCH_START`, `FETCH_SUCCESS`, `FETCH_ERROR`, `SET_EDITING`, `UPDATE_EDIT_FORM`, `UPDATE_JOB/MATERIALS/BILLING`, modals, billing/notes/material form transitions).
2. `admin-panel/src/app/(admin)/sales/new/salesFlow.test.ts` (224L; 1 `describe`, 6 `it` at `:74-223`): Imports `calculateGrandTotal` from `@repairshop/shared` (`:6`), but tests a **local in-file `createSaleTransaction` simulator** (`:26-72`) and inline filter logic rather than `sales/new/page.tsx`.
3. `admin-panel/src/lib/authLink.test.ts` (38L; 1 `describe`, 4 `it` at `:3-37`): Imports and tests real `parseAuthUrl` from `RepairShopApp/src/utils/authLink` (`:1`).
4. `admin-panel/src/lib/billing.test.ts` (63L; 1 `describe`, 6 `it` at `:11-62`): Tests real `@repairshop/shared` billing functions (`calculateGrandTotal`, `calculateBillingTotals`, `recalcBill`, `amountToWordsIndian`, `formatInvoiceSerial`, `formatDateKolkata`).
5. `admin-panel/src/lib/customerLedgerExcel.test.ts` (146L; 1 `describe`, 8 `it` at `:3-145`): Tests real `buildCustomerLedgerWorkbook` (`exceljs`) worksheet title, freeze panes (`ySplit = 13`), landscape setup, currency formatting, alternating rows, footer, and XLSX buffer export.
6. `admin-panel/src/lib/edgeFunctions.test.ts` (154L; 2 `describe`, 6 `it` at `:59-153`): First `describe` (`:59-113`) tests a **local `validateInvoiceDoc` function** (`:23-57`); second `describe` (`:117-153`) tests real `parseEdgeFunctionError` from `./edgeFunctions` (`:115`).
7. `admin-panel/src/lib/jobCreationFlow.test.ts` (171L; 4 `describe`, 9 `it` including `it.each` at `:4-169`): Tests real `validateAndNormalizeIndianPhone`/`formatPhoneInput` from `@repairshop/shared` inside a **local `validateJobCreationForm`** helper (`:6-44`), plus local priority/nav filter assertions.
8. `admin-panel/src/lib/permissionMatrix.test.ts` (244L; 5 `describe`, 10 `it` at `:102-243`): **Static in-file policy tables only** (`RPC_PERMISSIONS` `:20-43`, `PAGE_ROUTE_PERMISSIONS` `:50-65`, `EDGE_FUNCTION_PERMISSIONS` `:68-82`); asserts against hardcoded local arrays, not real Supabase RLS/routes.
9. `admin-panel/src/lib/purchaseIntakeFlow.test.ts` (125L; 5 `describe`, 11 `it` at `:10-124`): Tests real `@repairshop/shared` `cleanPhoneNumber`, `isGoogleDriveUrl`, `extractGoogleDriveFileId`, `getImageThumbnailUrl`, `getFullImageUrl`, plus local PO regex and GST math.
10. `admin-panel/src/lib/resendRateLimit.test.ts` (90L; 1 `describe`, 4 `it` at `:44-89`): **Local mock harness only** (`class MockEmailDispatcher` `:12-42`) simulating 60s per-job email cooldown (`429`); does NOT invoke `send-invoice-email/index.ts`.
11. `admin-panel/src/lib/schemaValidation.test.ts` (79L; 3 `describe`, 10 `it` at `:16-78`): **Local regex/enum constants only** (`JOB_CODE_REGEX`, `SALE_CODE_REGEX`, `PURCHASE_CODE_REGEX`, `VALID_*` at `:5-14`).
12. `admin-panel/src/lib/serialInventoryTracking.test.ts` (181L; 6 `describe`, 8 `it` at `:7-180`): Imports TypeScript types from `@repairshop/shared` (`:1-5`) and tests inline validation/deduplication/GST/claim payload shaping in the test file.
13. `admin-panel/src/lib/siteUrl.test.ts` (44L; 1 `describe`, 4 `it` at `:3-43`): Tests real `getSiteUrl` (`./siteUrl`) across `NEXT_PUBLIC_SITE_URL`, `NEXT_PUBLIC_VERCEL_PROJECT_PRODUCTION_URL`, `NODE_ENV=production`, and localhost fallback.
14. `admin-panel/src/lib/unifiedPushNotifications.test.ts` (159L; 6 `describe`, 6 `it` at `:5-157`): **Local duplicate helpers only** (re-declares `isValidExpoPushToken`, `urlBase64ToUint8Array`, `buildExpoPayload`, `buildWebPushPayload`, `shouldPruneToken` at `:8-147` without importing `notifications.ts` or `webPushManager.ts`).
15. `admin-panel/src/utils/salary.test.ts` (142L; 1 `describe`, 8 `it` at `:3-141`): Tests real `calculateNetSalary` (`./salary`) covering monthly salary, additions, deductions, review bonus/penalty (`>=4.5` / `<3.0`), threshold bonus (`>30` jobs), leave allowance, and zero-floor net pay.

### 3.3 SQL Tests (`supabase/`)
- **`supabase/tests/expenditure_links.test.sql` (72L; framework: `pgTAP` inside `BEGIN ... ROLLBACK`)**:
  - `SELECT plan(4)` (`:4`).
  - Test 1 (`:8-26`): Calls `public.log_inventory_purchase(...)` and checks `payments` creates 1 `materials_purchase` row for `1000.0`.
  - Test 2 (`:30-46`): Inserts dummy user + draft `salary` (`5000`), updates to `'paid'`, asserts `payments` creates `staff_salary` expenditure (`5000.0`).
  - Test 3 (`:50-59`): Re-updates same `salary` to `'paid'`, asserts duplicate count remains `1`.
  - Test 4 (`:64-68`): Calls `log_inventory_purchase` with quantity `-5`, asserts `throws_ok` with `'INVALID_QUANTITY: Purchase quantity must be greater than zero.'`.
- **`RepairShopApp/supabase/migrations/test_technician.sql` (31L)**: Seed SQL script (not an automated test; inserts dummy tech user in `users`).

### 3.4 Maestro Mobile E2E Flows (`RepairShopApp/.maestro/`, 13 YAML files, `appId: com.repairshop.app`)
1. `RepairShopApp/.maestro/01_auth/invalid_login_validation.yaml` (`:1-13`): Enters invalid email/password, taps `Sign In`, asserts `"Invalid credentials"` and `"Login"` remains visible.
2. `RepairShopApp/.maestro/01_auth/login_admin.yaml` (`:1-19`): Selects `"Admin"`, enters `ADMIN_EMAIL`/`ADMIN_PASS`, asserts `"Overview"` & `"Total Jobs"`.
3. `RepairShopApp/.maestro/01_auth/login_receptionist.yaml` (`:1-19`): Selects `"Receptionist"`, enters `RECEPT_EMAIL`/`RECEPT_PASS`, asserts `"New Job"` visible & `"Overview"` not visible.
4. `RepairShopApp/.maestro/01_auth/login_technician.yaml` (`:1-19`): Selects `"Technician"`, enters `TECH_EMAIL`/`TECH_PASS`, asserts `"My Jobs"` visible & `"Overview"` not visible.
5. `RepairShopApp/.maestro/02_attendance/check_in_flow.yaml` (`:1-15`): Taps `"Attendance"` -> `"Check In"` -> `"Capture Selfie"`, asserts `"Uploading..."`, `"Check In Successful"`, `"Check Out"`.
6. `RepairShopApp/.maestro/02_attendance/check_out_flow.yaml` (`:1-11`): Taps `"Attendance"` -> `"Check Out"` -> `"Capture Selfie"`, asserts `"Check Out Successful"`, `"Completed for Today"`.
7. `RepairShopApp/.maestro/02_attendance/geofence_boundary_error.yaml` (`:1-11`): Taps `"Attendance"` -> `"Check In"`, asserts `"Not at Location"` & `"Are you sure you want to check in outside the designated area?"`, taps `"Cancel"`.
8. `RepairShopApp/.maestro/03_receptionist/assign_technician.yaml` (`:1-16`): Opens `"Jobs"` -> `"RS-"` job -> `"Assign Technician"` -> `"Select Technician"` -> `id: "technician-item-0"`, asserts `"Technician assigned successfully"`.
9. `RepairShopApp/.maestro/03_receptionist/create_job_validation.yaml` (`:1-23`): Submits empty `"New Job"` form to assert 4 required-field errors, then fills John Doe / Laptop / Screen is broken and asserts `"Job Created Successfully"` + `"RS-"`. *(Note: Asserts `"RS-"` while active DB generates `"DS-"`; see unimplemented/stale claims in Part 3.)*
10. `RepairShopApp/.maestro/04_technician/log_materials.yaml` (`:1-22`): Opens `"My Jobs"` -> `"RS-"` -> `"Add Material"`, logs qty `1` (`"Material logged successfully"`), then tests `-5` (`"Quantity must be greater than 0"`).
11. `RepairShopApp/.maestro/04_technician/role_boundary_check.yaml` (`:1-11`): Asserts `"Overview"`, `"Staff"`, `"Reports"` not visible and `"My Jobs"`, `"Attendance"`, `"Profile"` visible.
12. `RepairShopApp/.maestro/04_technician/update_job_status.yaml` (`:1-12`): Opens `"My Jobs"` -> `"RS-"`, taps `"Update Status"` -> `"In Progress"`, asserts `"Status updated successfully"`.
13. `RepairShopApp/.maestro/05_e2e_integration/full_job_lifecycle.yaml` (`:1-83`): End-to-end flow: Receptionist login -> create job -> assign tech -> logout -> Technician login -> mark In Progress -> add Diagnostic Fee material -> mark Completed.
