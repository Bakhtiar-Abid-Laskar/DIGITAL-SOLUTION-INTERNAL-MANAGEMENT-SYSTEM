# Phase 0 — Project Map & Repository Inventory (`d:\Digital Solution`)

> Read-only factual inventory generated from source, manifest, configuration, and git inspection. No source files were modified. Secret values (API keys, passwords, tokens, keystore passwords) are omitted; only variable names and `file:line` references are recorded.

---

## 1. Repository & Workspace Topology

- **Root Workspace (`package.json:1-25`)**: `name: "repairshop-workspace"`, `private: true`, `workspaces: ["admin-panel", "packages/*"]`. `RepairShopApp/` is outside npm workspaces and maintains its own `package.json`, `package-lock.json`, and `node_modules/`.
- **Web Admin & Receptionist Panel (`admin-panel/`)**: Next.js `16.2.9` App Router (React `19.1.0`, Tailwind CSS v4, TypeScript), consuming `@repairshop/shared` via `file:../packages/shared` (`admin-panel/package.json:13`, `admin-panel/tsconfig.json:32-37`).
- **Mobile & Android App (`RepairShopApp/`)**: Expo `~54.0.0` / React Native `0.81.6` (TypeScript, New Architecture + Hermes), with prebuilt native Android Gradle project in `RepairShopApp/android/`. Resolves `@repairshop/shared` to an inlined mirror directory at `RepairShopApp/src/lib/shared/` (`RepairShopApp/metro.config.js:12-14`, `RepairShopApp/tsconfig.json:11-14`).
- **Shared Package (`packages/shared/`) & Mirror (`RepairShopApp/src/lib/shared/`)**:
  - Canonical package: `packages/shared/index.ts:1-18` re-exporting 17 modules in `packages/shared/src/` (plus 16 Jest `*.test.ts` files).
  - Byte-for-byte parity exists across `index.ts`, `package.json`, and 27 files under `src/`, while 3 files differ between `packages/shared/src/` and `RepairShopApp/src/lib/shared/src/`:
    - `billing.ts`: `packages/shared/src/billing.ts` (658 lines) includes extra JSDoc comment blocks (`:116-123`, `:137-140`, `:150-153`, `:164-166`) compared to `RepairShopApp/src/lib/shared/src/billing.ts` (638 lines).
    - `billing.test.ts`: `packages/shared/src/billing.test.ts:567-582` (603 lines) adds FY/new-format invoice code tests absent from `RepairShopApp/src/lib/shared/src/billing.test.ts` (588 lines).
    - `jobCardTemplate.ts`: `packages/shared/src/jobCardTemplate.ts:36-40,495-499` (549 lines) uses `data.remarks`; `RepairShopApp/src/lib/shared/src/jobCardTemplate.ts:36-41,496-500` (550 lines) adds `itemsReceived?: string | null` and renders `data.itemsReceived || data.remarks`.
- **Primary Backend (`supabase/`) & Legacy Backend Subdir (`RepairShopApp/supabase/`)**:
  - Active backend in root `supabase/`: `config.toml`, 24 Edge Function directories + `_shared/` (9 TypeScript modules), 77 active SQL migrations + 65 archived migrations in `supabase/migrations/_archive/`, `MIGRATIONS_README.md`, `tests/expenditure_links.test.sql`, and Supabase CLI metadata in `supabase/.temp/` (`project-ref: sssdjuxbelektszepikt`).
  - Legacy subset in `RepairShopApp/supabase/`: 13 early SQL migrations (`001`–`013` omitting `005`, plus `test_technician.sql`), `functions/SECURITY.md`, `functions/global.d.ts`, `functions/tsconfig.json`, empty `functions/_shared/`, `webhooks/README.md`, and `.temp/linked-project.json` (`pjlqluyghnmiiyrkkwgl`).

---

## 2. Full Directory Tree

Excluded directories (build caches, VCS metadata, and installed dependencies): `.git/`, `node_modules/`, `build/`, `dist/`, `.next/`, `.gradle/`, `.kotlin/`, `.cxx/`, `.expo/`, `coverage/`, `.turbo/`, `__pycache__/`.

```text
.
├── .agents/
│   └── skills/
│       └── repairshop-master/
│           └── SKILL.md
├── .easignore
├── .github/
│   └── workflows/
│       └── ci.yml
├── .gitignore
├── .vscode/
│   └── settings.json
├── admin-panel/
│   ├── .env.example
│   ├── .env.local
│   ├── .gitignore
│   ├── AGENTS.md
│   ├── CLAUDE.md
│   ├── eslint.config.mjs
│   ├── jest.config.js
│   ├── next-env.d.ts
│   ├── next.config.ts
│   ├── package-lock.json
│   ├── package.json
│   ├── postcss.config.mjs
│   ├── public/
│   │   ├── ds-8.webp
│   │   ├── favicon.ico
│   │   ├── favicon.png
│   │   ├── file.svg
│   │   ├── globe.svg
│   │   ├── letterhead-a4.png
│   │   ├── logo.png
│   │   ├── logo.webp
│   │   ├── manifest.webmanifest
│   │   ├── next.svg
│   │   ├── sw.js
│   │   ├── upi-qr.png
│   │   ├── vercel.svg
│   │   └── window.svg
│   ├── README.md
│   ├── script.py
│   ├── scripts/
│   │   └── check-bundle-budget.mjs
│   ├── src/
│   │   ├── app/
│   │   │   ├── (admin)/
│   │   │   │   ├── attendance/
│   │   │   │   │   └── page.tsx
│   │   │   │   ├── customers/
│   │   │   │   │   └── page.tsx
│   │   │   │   ├── expenditure/
│   │   │   │   │   └── page.tsx
│   │   │   │   ├── inventory/
│   │   │   │   │   └── page.tsx
│   │   │   │   ├── job-types/
│   │   │   │   │   └── page.tsx
│   │   │   │   ├── jobs/
│   │   │   │   │   ├── [id]/
│   │   │   │   │   │   ├── page.tsx
│   │   │   │   │   │   ├── reducer.test.ts
│   │   │   │   │   │   └── reducer.ts
│   │   │   │   │   ├── new/
│   │   │   │   │   │   ├── page.tsx
│   │   │   │   │   │   └── reducer.ts
│   │   │   │   │   └── page.tsx
│   │   │   │   ├── layout.tsx
│   │   │   │   ├── materials/
│   │   │   │   │   └── page.tsx
│   │   │   │   ├── page.tsx
│   │   │   │   ├── pending-payments/
│   │   │   │   │   └── page.tsx
│   │   │   │   ├── reports/
│   │   │   │   │   └── page.tsx
│   │   │   │   ├── salary/
│   │   │   │   │   └── page.tsx
│   │   │   │   ├── sales/
│   │   │   │   │   ├── [id]/
│   │   │   │   │   │   └── page.tsx
│   │   │   │   │   ├── new/
│   │   │   │   │   │   ├── page.tsx
│   │   │   │   │   │   └── salesFlow.test.ts
│   │   │   │   │   └── page.tsx
│   │   │   │   ├── settings/
│   │   │   │   │   ├── geofence/
│   │   │   │   │   │   └── page.tsx
│   │   │   │   │   ├── page.tsx
│   │   │   │   │   └── whatsapp/
│   │   │   │   │       └── page.tsx
│   │   │   │   └── staff/
│   │   │   │       ├── leaves/
│   │   │   │       │   └── page.tsx
│   │   │   │       └── page.tsx
│   │   │   ├── apple-icon.png
│   │   │   ├── error.tsx
│   │   │   ├── favicon.ico
│   │   │   ├── global-error.tsx
│   │   │   ├── globals.css
│   │   │   ├── icon.png
│   │   │   ├── layout.tsx
│   │   │   ├── login/
│   │   │   │   └── page.tsx
│   │   │   └── reset-password/
│   │   │       └── page.tsx
│   │   ├── components/
│   │   │   ├── attendance/
│   │   │   │   └── StaffAttendanceDrawer.tsx
│   │   │   ├── billing/
│   │   │   │   └── PaymentRecordingBox.tsx
│   │   │   ├── catalog/
│   │   │   │   └── JobTypeFormModal.tsx
│   │   │   ├── common/
│   │   │   │   ├── ActiveFiltersBar.tsx
│   │   │   │   ├── Badge.tsx
│   │   │   │   ├── Button.tsx
│   │   │   │   ├── CameraBarcodeScannerModal.tsx
│   │   │   │   ├── Card.tsx
│   │   │   │   ├── ComingSoon.tsx
│   │   │   │   ├── ConfirmationModal.tsx
│   │   │   │   ├── DataTable.tsx
│   │   │   │   ├── EmptyState.tsx
│   │   │   │   ├── ErrorState.tsx
│   │   │   │   ├── Input.tsx
│   │   │   │   ├── LoadingState.tsx
│   │   │   │   ├── Modal.tsx
│   │   │   │   ├── PageHeader.tsx
│   │   │   │   ├── Pagination.tsx
│   │   │   │   ├── PrintProgressModal.tsx
│   │   │   │   ├── PriorityBadge.tsx
│   │   │   │   ├── ProgressBar.tsx
│   │   │   │   ├── SearchFilterBar.tsx
│   │   │   │   ├── SectionCard.tsx
│   │   │   │   ├── Select.tsx
│   │   │   │   ├── Skeleton.tsx
│   │   │   │   ├── StatCard.tsx
│   │   │   │   ├── StatusBadge.tsx
│   │   │   │   ├── Tabs.tsx
│   │   │   │   ├── Textarea.tsx
│   │   │   │   ├── Toast.tsx
│   │   │   │   └── ToastProvider.tsx
│   │   │   ├── customers/
│   │   │   │   ├── CustomerLedgerTab.tsx
│   │   │   │   └── CustomerTypeahead.tsx
│   │   │   ├── dashboard/
│   │   │   │   ├── JobsPieChart.tsx
│   │   │   │   ├── RevenueChart.tsx
│   │   │   │   └── TechPerformanceChart.tsx
│   │   │   ├── expenditure/
│   │   │   │   ├── ExpenditureForm.tsx
│   │   │   │   ├── ExpenditureSummaryCards.tsx
│   │   │   │   └── ExpenditureTable.tsx
│   │   │   ├── inventory/
│   │   │   │   ├── AddStockModal.tsx
│   │   │   │   ├── InventoryFormModal.tsx
│   │   │   │   ├── ProductTypeahead.tsx
│   │   │   │   ├── PurchaseDetailModal.tsx
│   │   │   │   ├── PurchaseHistoryTab.tsx
│   │   │   │   ├── PurchaseIntakeModal.tsx
│   │   │   │   ├── SerialSelectionDropdown.tsx
│   │   │   │   └── StockSerialBackfillModal.tsx
│   │   │   ├── jobs/
│   │   │   │   ├── detail/
│   │   │   │   │   ├── JobBillingCard.tsx
│   │   │   │   │   ├── JobConfigCard.tsx
│   │   │   │   │   ├── JobInfoCard.tsx
│   │   │   │   │   ├── JobMaterialsCard.tsx
│   │   │   │   │   ├── JobNotesCard.tsx
│   │   │   │   │   ├── MaterialReconciliationModal.tsx
│   │   │   │   │   └── OnsiteDetailsCard.tsx
│   │   │   │   ├── new/
│   │   │   │   │   ├── AssignmentCard.tsx
│   │   │   │   │   ├── CustomerInfoCard.tsx
│   │   │   │   │   ├── DeviceIssueCard.tsx
│   │   │   │   │   ├── JobSuccessCard.tsx
│   │   │   │   │   └── ServiceCatalogCard.tsx
│   │   │   │   └── ReassignTechnicianModal.tsx
│   │   │   ├── layout/
│   │   │   │   ├── AdminLayout.tsx
│   │   │   │   ├── NotificationsDropdown.tsx
│   │   │   │   ├── Sidebar.tsx
│   │   │   │   └── Topbar.tsx
│   │   │   ├── providers/
│   │   │   ├── salary/
│   │   │   │   ├── AdvanceSalaryForm.tsx
│   │   │   │   ├── BonusForm.tsx
│   │   │   │   ├── HolidayCalendarForm.tsx
│   │   │   │   ├── LeaveManagement.tsx
│   │   │   │   ├── PayrollRunPanel.tsx
│   │   │   │   ├── SalaryBreakdownCard.tsx
│   │   │   │   ├── SalaryCalculatorForm.tsx
│   │   │   │   └── StaffRateForm.tsx
│   │   │   ├── screens/
│   │   │   ├── settings/
│   │   │   │   └── GeofenceMap.tsx
│   │   │   ├── staff/
│   │   │   │   ├── AddStaffModal.tsx
│   │   │   │   └── EditStaffModal.tsx
│   │   │   └── suppliers/
│   │   │       └── SupplierTypeahead.tsx
│   │   ├── constants/
│   │   │   └── colors.ts
│   │   ├── context/
│   │   │   ├── AppConfigContext.tsx
│   │   │   └── AuthContext.tsx
│   │   ├── hooks/
│   │   │   ├── useCountUp.ts
│   │   │   └── useHardwareBarcodeScanner.ts
│   │   ├── lib/
│   │   │   ├── authLink.test.ts
│   │   │   ├── billing.test.ts
│   │   │   ├── customerLedgerExcel.test.ts
│   │   │   ├── customerLedgerExcel.ts
│   │   │   ├── driveHelpers.ts
│   │   │   ├── edgeFunctions.test.ts
│   │   │   ├── edgeFunctions.ts
│   │   │   ├── invoiceClient.ts
│   │   │   ├── jobCardClient.ts
│   │   │   ├── jobCreationFlow.test.ts
│   │   │   ├── permissionMatrix.test.ts
│   │   │   ├── purchaseIntakeFlow.test.ts
│   │   │   ├── resendRateLimit.test.ts
│   │   │   ├── schemaValidation.test.ts
│   │   │   ├── serialInventoryTracking.test.ts
│   │   │   ├── siteUrl.test.ts
│   │   │   ├── siteUrl.ts
│   │   │   ├── supabase.ts
│   │   │   ├── tokens.ts
│   │   │   ├── unifiedPushNotifications.test.ts
│   │   │   ├── utils.ts
│   │   │   ├── webNotifications.ts
│   │   │   └── webPushManager.ts
│   │   ├── providers/
│   │   │   └── QueryProvider.tsx
│   │   ├── styles/
│   │   │   ├── expenditure.module.css
│   │   │   └── salary.module.css
│   │   ├── types/
│   │   │   ├── inventory.ts
│   │   │   ├── salary.ts
│   │   │   └── sales.ts
│   │   └── utils/
│   │       ├── csv.ts
│   │       ├── formatDate.ts
│   │       ├── materialsCsv.ts
│   │       ├── receiptHtml.ts
│   │       ├── salary.test.ts
│   │       ├── salary.ts
│   │       ├── salarySlipHtml.ts
│   │       └── salesCsv.ts
│   ├── tsconfig.json
│   └── tsconfig.tsbuildinfo
├── all_files.txt
├── APP_DOCUMENTATION.md
├── app.json
├── application-d10e3864-9147-46ee-8d47-93bebee815bb.apk
├── audit/
│   ├── 00-stack-overview.md
│   ├── 01-inventory.md
│   ├── 01a-screens-and-views.md
│   ├── 01b-api-and-endpoints.md
│   ├── 01c-database-schema.md
│   ├── 01d-auth-and-permissions.md
│   ├── 02-risk-assessment.md
│   ├── 03-test-plan.md
│   ├── 04-test-log.md
│   ├── 05-final-report.md
│   ├── 06-remediation-checklist.md
│   ├── 07-manual-hardware-checklist.md
│   ├── 08-remediation-summary.md
│   ├── 09-master-manual-testing-plan.md
│   ├── db-schema.md
│   ├── file-inventory.md
│   ├── findings-raw.md
│   └── route-map.md
├── Audit reports/
│   ├── audit-resolution.md
│   ├── mobile_audit_2026-07-19.md
│   ├── web audit 2026-07-17 (Page-Wise).md
│   └── web audit 2026-07-17.md
├── AUDIT_ATTENDANCE_SALARY_POSTFIX.md
├── AUDIT_ATTENDANCE_SALARY.md
├── AUDIT_FULL_PROJECT.md
├── AUDIT_REPORT/
│   └── Attendance_Salary/
│       ├── 01_EXECUTIVE_SUMMARY.md
│       ├── ATTENDANCE_API.md
│       ├── ATTENDANCE_SALARY_DATABASE.md
│       ├── ATTENDANCE_SALARY_FILE_MAP.md
│       ├── ATTENDANCE_SALARY_ROUTES.md
│       ├── ATTENDANCE_SALARY_SYSTEM_OVERVIEW.md
│       ├── ATTENDANCE_SALARY_UI_UX.md
│       ├── ATTENDANCE_WORKFLOW.md
│       ├── BUSINESS_RULES.md
│       ├── COMPONENT_TREE.md
│       ├── DEPENDENCY_GRAPH.md
│       ├── EVENT_FLOW.md
│       ├── FUNCTION_EXECUTION_TRACE.md
│       ├── KNOWN_ISSUES.md
│       ├── PERFORMANCE_AUDIT.md
│       ├── REACT_QUERY_ANALYSIS.md
│       ├── SALARY_WORKFLOW.md
│       ├── SECURITY_AUDIT.md
│       ├── STATE_MANAGEMENT.md
│       ├── SUPABASE_ATTENDANCE_ANALYSIS.md
│       └── SYSTEM_EXECUTION_TIMELINE.md
├── AUDIT_REPORT.md
├── build_phase1.js
├── build_phases_2.js
├── build_phases.js
├── ChromeSetup.exe
├── db_dump.sql
├── digitalsolution bill templete.svg
├── DigitalSolution-release.apk
├── docs/
│   ├── admin_panel_audit.md
│   ├── admin-vercel-deployment.md
│   ├── codebase-audit/
│   │   ├── 00-repository-map.md
│   │   ├── 01-jobs.md
│   │   ├── 02-attendance.md
│   │   ├── 03-inventory-materials.md
│   │   ├── 04-billing-sales.md
│   │   ├── 05-salary-financials.md
│   │   ├── 06-staff-customers-auth.md
│   │   ├── 07-notifications-integrations.md
│   │   ├── 08-reports-analytics.md
│   │   ├── 09-security-rls-deployment.md
│   │   └── README.md
│   ├── environment-variables.md
│   ├── google-drive-integration.md
│   ├── mobile-deployment.md
│   ├── production-checklist.md
│   ├── qa_audit_and_remediation_plan_2026_11_04.md
│   ├── receptionist_dashboard_audit.md
│   └── rls-testing.md
├── e2e_expenditure_test.ts
├── eas.json
├── firebase-adminsdk.example.json
├── FIX_CHANGELOG.md
├── FIX_LOG.md
├── fix_phase4.js
├── fix_phases2_3.js
├── GEMINI.md
├── git_files.txt
├── google-services.json
├── logo.png
├── maestro.zip
├── MASTER_AUDIT_REPORT.md
├── master_prompt_mobile_regeneration.md
├── mobile_app_ui_ux_specification.md
├── NAVIGATION_AUDIT_REPORT.md
├── NAVIGATION_REMEDIATION_REPORT.md
├── notify-on-job-created.zip
├── package-lock.json
├── package.json
├── packages/
│   └── shared/
│       ├── index.ts
│       ├── package.json
│       └── src/
│           ├── badgeConfig.test.ts
│           ├── badgeConfig.ts
│           ├── billing.test.ts
│           ├── billing.ts
│           ├── concurrencyStock.test.ts
│           ├── date.test.ts
│           ├── date.ts
│           ├── formatCurrency.test.ts
│           ├── formatCurrency.ts
│           ├── hooks/
│           │   ├── useDebounceValue.test.ts
│           │   └── useDebounceValue.ts
│           ├── imageUtils.test.ts
│           ├── imageUtils.ts
│           ├── incentive.test.ts
│           ├── incentive.ts
│           ├── jobCardTemplate.test.ts
│           ├── jobCardTemplate.ts
│           ├── jobDetailPermissions.test.ts
│           ├── jobDetailPermissions.ts
│           ├── jobMaterials.test.ts
│           ├── jobMaterials.ts
│           ├── payroll.test.ts
│           ├── payrollEngine.ts
│           ├── phone.test.ts
│           ├── phone.ts
│           ├── salaryConfig.test.ts
│           ├── salaryConfig.ts
│           ├── shopConfig.ts
│           ├── storageUrlCache.test.ts
│           ├── storageUrlCache.ts
│           ├── types.ts
│           ├── whatsappTemplates.test.ts
│           └── whatsappTemplates.ts
├── PERFORMANCE_AUDIT.md
├── PROJECT_ANALYSIS/
│   ├── 01_PROJECT_OVERVIEW.md
│   ├── 02_ARCHITECTURE.md
│   ├── 03_DIRECTORY_STRUCTURE.md
│   ├── 04_WEBSITE_FILE_ANALYSIS.md
│   ├── 05_MOBILE_APP_FILE_ANALYSIS.md
│   ├── 06_DATABASE_SCHEMA.md
│   ├── 07_API_EDGE_FUNCTIONS.md
│   ├── 08_USER_FLOWS.md
│   ├── 09_UI_UX_DESIGN_SYSTEM.md
│   ├── 10_COMPONENT_HIERARCHY.md
│   ├── 11_SECURITY_AUDIT.md
│   ├── 12_PERFORMANCE_ANALYSIS.md
│   ├── 13_DEPENDENCY_AUDIT.md
│   ├── 14_CODE_QUALITY_AUDIT.md
│   ├── 15_BUGS_AND_GAPS.md
│   ├── 16_DEVELOPER_SETUP_GUIDE.md
│   ├── 17_DEPLOYMENT_GUIDE.md
│   ├── 18_TESTING_GUIDE.md
│   ├── 19_BUSINESS_LOGIC.md
│   ├── 20_ROADMAP.md
│   ├── 21_MASTER_REFERENCE.md
│   ├── consolidated_issues_and_solutions.md
│   ├── METRO_RESOLUTION_ANALYSIS.md
│   ├── REACT_VERSION_AUDIT.md
│   ├── README.md
│   ├── ROOT_CAUSE_ANALYSIS.md
│   └── WORKSPACE_ANALYSIS.md
├── PROJECT_COMPLETE_DOCUMENTATION.md
├── PROJECT_DOCUMENTATION.md
├── PUSH_ROOT_CAUSE.md
├── PUSH_SETUP.md
├── qr.png
├── README.md
├── ref/
│   ├── ADMIN_JOB_MANAGEMENT_UPGRADE_REPORT.md
│   ├── AI_PROJECT_CONTEXT.md
│   ├── BUGS_AND_FIX_PLAN.md
│   ├── DATABASE_AND_BACKEND_AUDIT.md
│   ├── FEATURE_WORKING_STATUS_MATRIX.md
│   ├── FIX_IMPLEMENTATION_REPORT.md
│   ├── FULL_PROJECT_FEATURE_AUDIT.md
│   ├── mm1.md
│   ├── MOBILE_APP_FULL_DETAILED_REPORT.md
│   ├── original-31dd868a7f7f67bbfe78eb53ecb99374.mp4
│   ├── POST_FIX_TEST_REPORT.md
│   ├── PROJECT_AUDIT_CHECKLIST.md
│   ├── PROJECT_AUDIT_REPORT.md
│   ├── PROJECT_FIX_PLAN.md
│   ├── REMAINING_ISSUES.md
│   ├── RepairShop_UI_Forensic_Audit.md
│   ├── RepairShop_UIUX_Master_Prompt.md
│   ├── ROUTE_AND_SCREEN_MAP.md
│   ├── twilio_2FA_recovery_code.txt
│   ├── UI_UX_AUDIT_REPORT.md
│   ├── UI_UX_DETAILED_AUDIT.md
│   ├── ui-ux-master-prompt.md
│   └── UPDATED_PRODUCTION_READINESS_CHECKLIST.md
├── releases/
│   ├── .gitkeep
│   ├── DS2026-11-01v1.0.0.apk
│   ├── DS2026-11-01v1.0.1.apk
│   ├── DS2026-11-01v1.0.2.apk
│   ├── DS2026-11-01v1.0.3.apk
│   ├── DS2026-11-01v1.0.4.apk
│   ├── DS2026-11-06v1.0.4.apk
│   ├── DS20261101v1.0.0.apk
│   ├── DS20261101v1.0.1.apk
│   ├── DS20261101v1.0.2.apk
│   ├── DS20261101v1.0.3.apk
│   ├── DS20261101v1.0.4.apk
│   └── DS20261106v1.0.4.apk
├── repair_shop_app_guide.pdf
├── RepairShopApp/
│   ├── .claude/
│   │   └── settings.json
│   ├── .easignore
│   ├── .env
│   ├── .gitignore
│   ├── .maestro/
│   │   ├── 01_auth/
│   │   │   ├── invalid_login_validation.yaml
│   │   │   ├── login_admin.yaml
│   │   │   ├── login_receptionist.yaml
│   │   │   └── login_technician.yaml
│   │   ├── 02_attendance/
│   │   │   ├── check_in_flow.yaml
│   │   │   ├── check_out_flow.yaml
│   │   │   └── geofence_boundary_error.yaml
│   │   ├── 03_receptionist/
│   │   │   ├── assign_technician.yaml
│   │   │   └── create_job_validation.yaml
│   │   ├── 04_technician/
│   │   │   ├── log_materials.yaml
│   │   │   ├── role_boundary_check.yaml
│   │   │   └── update_job_status.yaml
│   │   └── 05_e2e_integration/
│   │       └── full_job_lifecycle.yaml
│   ├── AGENTS.md
│   ├── android/
│   │   ├── .gitignore
│   │   ├── app/
│   │   │   ├── build.gradle
│   │   │   ├── debug.keystore
│   │   │   ├── google-services.json
│   │   │   ├── proguard-rules.pro
│   │   │   └── src/
│   │   │       ├── debug/
│   │   │       │   └── AndroidManifest.xml
│   │   │       ├── debugOptimized/
│   │   │       │   └── AndroidManifest.xml
│   │   │       └── main/
│   │   │           ├── AndroidManifest.xml
│   │   │           ├── java/
│   │   │           │   └── com/
│   │   │           │       └── repairshop/
│   │   │           │           └── app/
│   │   │           │               ├── MainActivity.kt
│   │   │           │               └── MainApplication.kt
│   │   │           └── res/
│   │   │               ├── drawable/
│   │   │               │   ├── ic_launcher_background.xml
│   │   │               │   └── rn_edit_text_material.xml
│   │   │               ├── drawable-hdpi/
│   │   │               │   ├── notification_icon.png
│   │   │               │   └── splashscreen_logo.png
│   │   │               ├── drawable-mdpi/
│   │   │               │   ├── notification_icon.png
│   │   │               │   └── splashscreen_logo.png
│   │   │               ├── drawable-xhdpi/
│   │   │               │   ├── notification_icon.png
│   │   │               │   └── splashscreen_logo.png
│   │   │               ├── drawable-xxhdpi/
│   │   │               │   ├── notification_icon.png
│   │   │               │   └── splashscreen_logo.png
│   │   │               ├── drawable-xxxhdpi/
│   │   │               │   ├── notification_icon.png
│   │   │               │   └── splashscreen_logo.png
│   │   │               ├── mipmap-anydpi-v26/
│   │   │               │   ├── ic_launcher_round.xml
│   │   │               │   └── ic_launcher.xml
│   │   │               ├── mipmap-hdpi/
│   │   │               │   ├── ic_launcher_foreground.webp
│   │   │               │   ├── ic_launcher_monochrome.webp
│   │   │               │   ├── ic_launcher_round.webp
│   │   │               │   └── ic_launcher.webp
│   │   │               ├── mipmap-mdpi/
│   │   │               │   ├── ic_launcher_foreground.webp
│   │   │               │   ├── ic_launcher_monochrome.webp
│   │   │               │   ├── ic_launcher_round.webp
│   │   │               │   └── ic_launcher.webp
│   │   │               ├── mipmap-xhdpi/
│   │   │               │   ├── ic_launcher_foreground.webp
│   │   │               │   ├── ic_launcher_monochrome.webp
│   │   │               │   ├── ic_launcher_round.webp
│   │   │               │   └── ic_launcher.webp
│   │   │               ├── mipmap-xxhdpi/
│   │   │               │   ├── ic_launcher_foreground.webp
│   │   │               │   ├── ic_launcher_monochrome.webp
│   │   │               │   ├── ic_launcher_round.webp
│   │   │               │   └── ic_launcher.webp
│   │   │               ├── mipmap-xxxhdpi/
│   │   │               │   ├── ic_launcher_foreground.webp
│   │   │               │   ├── ic_launcher_monochrome.webp
│   │   │               │   ├── ic_launcher_round.webp
│   │   │               │   └── ic_launcher.webp
│   │   │               ├── values/
│   │   │               │   ├── colors.xml
│   │   │               │   ├── strings.xml
│   │   │               │   └── styles.xml
│   │   │               └── values-night/
│   │   │                   └── colors.xml
│   │   ├── build.gradle
│   │   ├── gradle/
│   │   │   └── wrapper/
│   │   │       ├── gradle-wrapper.jar
│   │   │       └── gradle-wrapper.properties
│   │   ├── gradle.properties
│   │   ├── gradlew
│   │   ├── gradlew.bat
│   │   ├── local.properties
│   │   └── settings.gradle
│   ├── app.json
│   ├── App.tsx
│   ├── assets/
│   │   ├── adaptive-icon.png
│   │   ├── android-icon-background.png
│   │   ├── android-icon-foreground.png
│   │   ├── android-icon-monochrome.png
│   │   ├── favicon.ico
│   │   ├── favicon.png
│   │   ├── icon.png
│   │   ├── logo.png
│   │   └── splash-icon.png
│   ├── CLAUDE.md
│   ├── DigitalSolution-release.apk
│   ├── eas.json
│   ├── eslint.config.mjs
│   ├── google-services.json
│   ├── index.ts
│   ├── LICENSE
│   ├── metro.config.js
│   ├── package-lock.json
│   ├── package.json
│   ├── public/
│   │   ├── assets/
│   │   │   ├── icon.png
│   │   │   └── logo.png
│   │   ├── manifest.webmanifest
│   │   └── sw.js
│   ├── src/
│   │   ├── components/
│   │   │   ├── billing/
│   │   │   │   ├── BillingFormCards.tsx
│   │   │   │   ├── ItemizedBillTable.tsx
│   │   │   │   ├── ItemizedBillTotals.tsx
│   │   │   │   └── PaymentRecordingBox.tsx
│   │   │   ├── ComingSoon.tsx
│   │   │   ├── common/
│   │   │   │   ├── AppHeader.tsx
│   │   │   │   ├── AppPressable.tsx
│   │   │   │   ├── BottomSheet.tsx
│   │   │   │   ├── Button.tsx
│   │   │   │   ├── CameraBarcodeScannerModalMobile.tsx
│   │   │   │   ├── ComingSoon.tsx
│   │   │   │   ├── DetailRow.tsx
│   │   │   │   ├── EmptyState.tsx
│   │   │   │   ├── ErrorBoundary.tsx
│   │   │   │   ├── ErrorState.tsx
│   │   │   │   ├── LoadingState.tsx
│   │   │   │   ├── ModalShell.tsx
│   │   │   │   ├── PdfProgressModal.tsx
│   │   │   │   ├── ScreenScrollView.tsx
│   │   │   │   ├── SectionLabel.tsx
│   │   │   │   ├── SkeletonCard.tsx
│   │   │   │   └── Toast.tsx
│   │   │   ├── customers/
│   │   │   │   ├── CustomerLedgerView.tsx
│   │   │   │   └── CustomerTypeaheadMobile.tsx
│   │   │   ├── inventory/
│   │   │   │   ├── InventoryFormSheet.tsx
│   │   │   │   ├── InventoryRow.tsx
│   │   │   │   ├── ProductTypeaheadMobile.tsx
│   │   │   │   ├── PurchaseDetailModalMobile.tsx
│   │   │   │   ├── PurchaseIntakeModalMobile.tsx
│   │   │   │   └── SerialSelectionModalMobile.tsx
│   │   │   ├── jobs/
│   │   │   │   ├── JobCard.tsx
│   │   │   │   ├── JobDetailActions.tsx
│   │   │   │   ├── JobDetailShell.tsx
│   │   │   │   ├── JobList.tsx
│   │   │   │   ├── PriorityBadge.tsx
│   │   │   │   ├── StatusBadge.tsx
│   │   │   │   └── TechnicianPicker.tsx
│   │   │   ├── materials/
│   │   │   │   ├── AddMaterialModal.tsx
│   │   │   │   ├── AllottedMaterialsCard.tsx
│   │   │   │   ├── MaterialCameraView.tsx
│   │   │   │   └── MaterialList.tsx
│   │   │   ├── onsite/
│   │   │   ├── profile/
│   │   │   │   ├── PhotoPickerModal.tsx
│   │   │   │   ├── ProfileInfoCard.tsx
│   │   │   │   └── ProfilePasswordCard.tsx
│   │   │   ├── salary/
│   │   │   │   ├── LeaveApplicationCard.tsx
│   │   │   │   ├── LeaveHistoryList.tsx
│   │   │   │   ├── SalaryAttendanceSummary.tsx
│   │   │   │   ├── SalaryBreakdownCard.tsx
│   │   │   │   ├── SalaryHeroCard.tsx
│   │   │   │   ├── SalaryHistoryList.tsx
│   │   │   │   └── SalaryRatesCard.tsx
│   │   │   ├── sales/
│   │   │   │   ├── SaleCustomerForm.tsx
│   │   │   │   ├── SaleItemsList.tsx
│   │   │   │   ├── SalePaymentForm.tsx
│   │   │   │   └── SaleSuccessCard.tsx
│   │   │   ├── shared/
│   │   │   │   ├── CreatableDropdown.tsx
│   │   │   │   ├── Dropdown.tsx
│   │   │   │   ├── LineItemTable.tsx
│   │   │   │   ├── RoleDashboard.tsx
│   │   │   │   ├── SegmentedControl.tsx
│   │   │   │   └── SelfieCapture.tsx
│   │   │   ├── suppliers/
│   │   │   │   └── SupplierTypeaheadMobile.tsx
│   │   │   ├── ui/
│   │   │   └── work/
│   │   │       ├── ArrivalSelfieBanner.tsx
│   │   │       ├── CompletionSelfieBanner.tsx
│   │   │       └── MaterialUsageModal.tsx
│   │   ├── config/
│   │   │   ├── featureFlags.test.ts
│   │   │   └── featureFlags.ts
│   │   ├── context/
│   │   │   ├── AppConfigContext.tsx
│   │   │   ├── AuthContext.tsx
│   │   │   ├── PdfProgressContext.tsx
│   │   │   └── ToastContext.tsx
│   │   ├── hooks/
│   │   │   ├── useBottomInsetPadding.ts
│   │   │   ├── useCameraPermission.ts
│   │   │   ├── useLocationPermission.ts
│   │   │   ├── usePushNotifications.ts
│   │   │   └── useRealtimeSubscription.ts
│   │   ├── lib/
│   │   │   ├── auth.ts
│   │   │   ├── invoiceService.ts
│   │   │   ├── jobCardService.ts
│   │   │   ├── shared/
│   │   │   │   ├── hooks/
│   │   │   │   ├── index.ts
│   │   │   │   ├── package.json
│   │   │   │   └── src/
│   │   │   │       ├── badgeConfig.test.ts
│   │   │   │       ├── badgeConfig.ts
│   │   │   │       ├── billing.test.ts
│   │   │   │       ├── billing.ts
│   │   │   │       ├── concurrencyStock.test.ts
│   │   │   │       ├── date.test.ts
│   │   │   │       ├── date.ts
│   │   │   │       ├── formatCurrency.test.ts
│   │   │   │       ├── formatCurrency.ts
│   │   │   │       ├── hooks/
│           │   │   │   ├── useDebounceValue.test.ts
│   │   │   │       │   └── useDebounceValue.ts
│   │   │   │       ├── imageUtils.test.ts
│   │   │   │       ├── imageUtils.ts
│   │   │   │       ├── incentive.test.ts
│   │   │   │       ├── incentive.ts
│   │   │   │       ├── jobCardTemplate.test.ts
│   │   │   │       ├── jobCardTemplate.ts
│   │   │   │       ├── jobDetailPermissions.test.ts
│   │   │   │       ├── jobDetailPermissions.ts
│   │   │   │       ├── jobMaterials.test.ts
│   │   │   │       ├── jobMaterials.ts
│   │   │   │       ├── payroll.test.ts
│   │   │   │       ├── payrollEngine.ts
│   │   │   │       ├── phone.test.ts
│   │   │   │       ├── phone.ts
│   │   │   │       ├── salaryConfig.test.ts
│   │   │   │       ├── salaryConfig.ts
│   │   │   │       ├── shopConfig.ts
│   │   │   │       ├── storageUrlCache.test.ts
│   │   │   │       ├── storageUrlCache.ts
│   │   │   │       ├── types.ts
│   │   │   │       ├── whatsappTemplates.test.ts
│   │   │   │       └── whatsappTemplates.ts
│   │   │   └── supabase.ts
│   │   ├── navigation/
│   │   │   ├── AdminStack.tsx
│   │   │   ├── AdminTabs.tsx
│   │   │   ├── CustomTabBar.tsx
│   │   │   ├── navigationRef.ts
│   │   │   ├── ReceptionistJobsStack.tsx
│   │   │   ├── ReceptionistStack.tsx
│   │   │   ├── ReceptionistTabs.tsx
│   │   │   ├── RootNavigator.tsx
│   │   │   ├── TechnicianJobsStack.tsx
│   │   │   ├── TechnicianStack.tsx
│   │   │   └── TechnicianTabs.tsx
│   │   ├── screens/
│   │   │   ├── admin/
│   │   │   │   ├── AdminCreateStaffScreen.tsx
│   │   │   │   ├── AdminJobDetailScreen.tsx
│   │   │   │   ├── AdminJobsScreen.tsx
│   │   │   │   ├── ExpenditureScreen.tsx
│   │   │   │   ├── OverviewScreen.tsx
│   │   │   │   ├── PurchaseIntakeScreen.tsx
│   │   │   │   ├── ReportsScreen.tsx
│   │   │   │   ├── SalaryScreen.tsx
│   │   │   │   ├── StaffAttendanceOverviewScreen.tsx
│   │   │   │   └── StaffScreen.tsx
│   │   │   ├── auth/
│   │   │   │   ├── LoginScreen.tsx
│   │   │   │   └── ResetPasswordScreen.tsx
│   │   │   ├── receptionist/
│   │   │   │   ├── AnalyticsScreen.tsx
│   │   │   │   ├── BillingScreen.tsx
│   │   │   │   ├── CustomerIntakeScreen.tsx
│   │   │   │   ├── CustomersScreen.tsx
│   │   │   │   ├── DashboardScreen.tsx
│   │   │   │   ├── JobAssignmentScreen.tsx
│   │   │   │   ├── JobDetailScreen.tsx
│   │   │   │   ├── JobListScreen.tsx
│   │   │   │   └── NewSaleScreen.tsx
│   │   │   ├── shared/
│   │   │   │   ├── AllottedMaterialsScreen.tsx
│   │   │   │   ├── AttendanceScreen.tsx
│   │   │   │   ├── InactiveUserScreen.tsx
│   │   │   │   ├── InventoryScreen.tsx
│   │   │   │   ├── LoadingScreen.tsx
│   │   │   │   ├── NotificationsScreen.tsx
│   │   │   │   ├── PendingPaymentsScreen.tsx
│   │   │   │   ├── ProfileScreen.tsx
│   │   │   │   ├── SalaryScreen.tsx
│   │   │   │   ├── SaleDetailScreen.tsx
│   │   │   │   └── SalesListScreen.tsx
│   │   │   └── technician/
│   │   │       ├── AllottedMaterialsScreen.tsx
│   │   │       ├── MyJobsScreen.tsx
│   │   │       ├── OnsiteVisitScreen.tsx
│   │   │       ├── TechnicianDashboardScreen.tsx
│   │   │       ├── TechnicianReportsScreen.tsx
│   │   │       └── UpdateWorkScreen.tsx
│   │   ├── scripts/
│   │   │   └── checkColumns.js
│   │   ├── tokens.ts
│   │   ├── types/
│   │   │   ├── attendance.ts
│   │   │   ├── billing.ts
│   │   │   ├── job.ts
│   │   │   ├── onsiteVisit.ts
│   │   │   └── user.ts
│   │   └── utils/
│   │       ├── authLink.ts
│   │       ├── compressImage.ts
│   │       ├── distance.ts
│   │       ├── errorMessages.ts
│   │       ├── openWhatsAppChat.ts
│   │       ├── playNotificationSound.ts
│   │       ├── rememberMe.ts
│   │       ├── storagePaths.ts
│   │       ├── supabaseStorage.ts
│   │       └── webPushManager.ts
│   ├── supabase/
│   │   ├── .temp/
│   │   │   └── linked-project.json
│   │   ├── functions/
│   │   │   ├── _shared/
│   │   │   ├── global.d.ts
│   │   │   ├── SECURITY.md
│   │   │   └── tsconfig.json
│   │   ├── migrations/
│   │   │   ├── 001_initial_schema.sql
│   │   │   ├── 002_attendance_check_out_selfie.sql
│   │   │   ├── 003_attendance_rls.sql
│   │   │   ├── 004_storage_rls.sql
│   │   │   ├── 006_phase3_rls.sql
│   │   │   ├── 007_phase4_schema.sql
│   │   │   ├── 008_phase4_rls.sql
│   │   │   ├── 009_phase4_photo_fix.sql
│   │   │   ├── 010_final_rls_policies.sql
│   │   │   ├── 011_security_triggers.sql
│   │   │   ├── 012_salary_incentive_system.sql
│   │   │   ├── 013_incentive_triggers.sql
│   │   │   └── test_technician.sql
│   │   └── webhooks/
│   │       └── README.md
│   ├── tree_mobile.txt
│   ├── tsconfig.json
│   └── vercel.json
├── reset_users.sql
├── scratch/
├── scratch_test.ts
├── scripts/
│   ├── build_apk.js
│   ├── build_full_documentation.js
│   ├── build_test_report.js
│   ├── deep_audit.js
│   ├── extract_admin_pages.js
│   ├── extract_mobile_screens.js
│   ├── generate_all_logos.js
│   ├── generate_doc.js
│   ├── get-google-refresh-token.mjs
│   ├── package-lock.json
│   ├── package.json
│   ├── parse_edge_functions.js
│   ├── parse_schema.js
│   ├── parse.js
│   ├── refactor_imports.js
│   ├── rls-smoke-test.ts
│   ├── run_all_tests.js
│   ├── scan_mojibake.js
│   └── scan_screens.js
├── SERIAL_TRACKING_AUDIT.md
├── SKILL.md
├── supabase/
│   ├── .temp/
│   │   ├── cli-latest
│   │   ├── gotrue-version
│   │   ├── linked-project.json
│   │   ├── pooler-url
│   │   ├── postgres-version
│   │   ├── project-ref
│   │   ├── rest-version
│   │   ├── storage-migration
│   │   └── storage-version
│   ├── config.toml
│   ├── functions/
│   │   ├── _shared/
│   │   │   ├── attendanceReport.ts
│   │   │   ├── driveFolders.ts
│   │   │   ├── driveUpload.ts
│   │   │   ├── exportWorkbook.ts
│   │   │   ├── googleAuth.ts
│   │   │   ├── notifications.ts
│   │   │   ├── shopConfig.ts
│   │   │   ├── whatsappClient.ts
│   │   │   └── whatsappTemplates.ts
│   │   ├── admin-create-user/
│   │   │   └── index.ts
│   │   ├── admin-delete-user/
│   │   │   ├── .npmrc
│   │   │   ├── deno.json
│   │   │   └── index.ts
│   │   ├── calculate-monthly-salary/
│   │   │   └── index.ts
│   │   ├── export-attendance-reports/
│   │   │   └── index.ts
│   │   ├── export-customer-ledger/
│   │   │   └── index.ts
│   │   ├── export-monthly-data/
│   │   │   └── index.ts
│   │   ├── generate-invoice/
│   │   │   ├── calc.ts
│   │   │   ├── companyConfig.ts
│   │   │   ├── index.ts
│   │   │   ├── svgAssets.ts
│   │   │   └── svgTemplate.ts
│   │   ├── notify-on-finance-event/
│   │   │   └── index.ts
│   │   ├── notify-on-inventory-change/
│   │   │   └── index.ts
│   │   ├── notify-on-job-created/
│   │   │   └── index.ts
│   │   ├── notify-on-late-checkin/
│   │   │   └── index.ts
│   │   ├── notify-on-leave-event/
│   │   │   └── index.ts
│   │   ├── notify-on-material-event/
│   │   │   └── index.ts
│   │   ├── notify-on-onsite-visit/
│   │   │   └── index.ts
│   │   ├── notify-on-status-change/
│   │   │   └── index.ts
│   │   ├── process-pending-uploads/
│   │   │   └── index.ts
│   │   ├── send-invoice-email/
│   │   │   └── index.ts
│   │   ├── send-notification/
│   │   │   └── index.ts
│   │   ├── test-drive-auth/
│   │   │   └── index.ts
│   │   ├── upload-attendance-selfie/
│   │   │   └── index.ts
│   │   ├── upload-avatar/
│   │   │   └── index.ts
│   │   ├── upload-job-photo/
│   │   │   └── index.ts
│   │   ├── upload-material-photo/
│   │   │   └── index.ts
│   │   └── whatsapp-webhook/
│   │       └── index.ts
│   ├── migrations/
│   │   ├── _archive/
│   │   │   ├── 20260721000000_rls_policies.sql
│   │   │   ├── 20260721010000_sales.sql
│   │   │   ├── 20260721011000_inventory_cost_price.sql
│   │   │   ├── 20260722000000_salary_incentive_system.sql
│   │   │   ├── 20260722000001_incentive_triggers.sql
│   │   │   ├── 20260723000000_user_avatar_and_profile_rls.sql
│   │   │   ├── 20260726000000_add_customer_gstin.sql
│   │   │   ├── 20260727000000_remove_receptionist_incentive.sql
│   │   │   ├── 20260727000001_redesign_salary_system.sql
│   │   │   ├── 20260728000000_comprehensive_master_schema.sql
│   │   │   ├── 20260728000001_fix_users_rls_recursion.sql
│   │   │   ├── 20260728000002_add_created_at_to_notifications.sql
│   │   │   ├── 20260728000003_create_storage_buckets.sql
│   │   │   ├── 20260728000004_extend_attendance_columns.sql
│   │   │   ├── 20260728000005_add_job_types_catalog_and_ref_id.sql
│   │   │   ├── 20260728000006_fix_sales_schema_and_rpc.sql
│   │   │   ├── 20260728000007_fix_onsite_visits_rls.sql
│   │   │   ├── 20260728000008_allotted_materials_schema_and_rls.sql
│   │   │   ├── 20260728000009_automatic_stock_deduction.sql
│   │   │   ├── 20260801000001_add_missing_billing_columns.sql
│   │   │   ├── 20260801000002_ui_lookup_tables.sql
│   │   │   ├── 20260801000003_fix_sale_items_trigger.sql
│   │   │   ├── 20260801000004_fix_device_type_check.sql
│   │   │   ├── 20260801000005_payroll_rules_engine.sql
│   │   │   ├── 20260801000006_simplify_payroll_schema.sql
│   │   │   ├── 20260801000007_simplify_payroll_schema_final.sql
│   │   │   ├── 20260801000008_feed_july_salary_arshad.sql
│   │   │   ├── 20260801000009_salary_rls.sql
│   │   │   ├── 20260802000000_add_low_accuracy_to_attendance.sql
│   │   │   ├── 20260803000001_drive_export_infrastructure.sql
│   │   │   ├── 20260803000002_google_drive_integration.sql
│   │   │   ├── 20260804000002_react_doctor_security_fixes.sql
│   │   │   ├── 20260812000001_phase1_sales_rls.sql
│   │   │   ├── 20260812000002_phase2_multi_tech.sql
│   │   │   ├── 20260813000001_phase3_geofence.sql
│   │   │   ├── 20260813000002_phase3c_attendance_monitoring.sql
│   │   │   ├── 20260814000001_fix_rls_auth_init_plan.sql
│   │   │   ├── 20260814000002_fix_function_search_path.sql
│   │   │   ├── 20260814000003_lock_down_security_definer_grants.sql
│   │   │   ├── 20260814000004_add_missing_fk_indexes.sql
│   │   │   ├── 20260814000005_drop_duplicate_and_unused_indexes.sql
│   │   │   ├── 20260814000006_fix_extension_and_storage.sql
│   │   │   ├── 20260816000000_allotted_materials_and_payments.sql
│   │   │   ├── 20260816000001_c1_drop_misfiring_job_update_trigger.sql
│   │   │   ├── 20260816000001_return_allotted_material.sql
│   │   │   ├── 20260816000002_c2_rotate_webhook_secrets.sql
│   │   │   ├── 20260816000003_c3_secure_remaining_webhooks.sql
│   │   │   ├── 20260816000004_c4_fix_permissive_rls_policies.sql
│   │   │   ├── 20260816000005_h2_add_missing_fk_indexes.sql
│   │   │   ├── 20260816000006_h3_resolve_cascade_deletes.sql
│   │   │   ├── 20260816000007_h4_drop_orphaned_legacy_functions.sql
│   │   │   ├── 20260816000008_h5_consolidate_stock_deduction.sql
│   │   │   ├── 20260816000009_h6_consolidate_incentive_logic.sql
│   │   │   ├── 20260816000010_h7_payroll_audit_log_trigger.sql
│   │   │   ├── 20260816000011_h8_drop_invoices_bucket.sql
│   │   │   ├── 20260816000012_m1_drop_receptionist_job_incentive.sql
│   │   │   ├── 20260816000013_m2_drop_computed_totals.sql
│   │   │   ├── 20260816000014_m3_drop_avatars_bucket.sql
│   │   │   ├── 20260816000015_m5_audit_security_definer_functions.sql
│   │   │   ├── 20260816000016_c4_drop_leaky_inventory_policies.sql
│   │   │   ├── 20260816000017_m4_standardize_remaining_rls_policies.sql
│   │   │   ├── 20260816000018_m5_secure_return_allotted_material.sql
│   │   │   ├── 20260818000001_phase4_serial_numbers.sql
│   │   │   ├── 20260818000002_leave_notification_triggers.sql
│   │   │   └── 20260818000003_fix_create_invoice_serial_number.sql
│   │   ├── 20260819000000_baseline_schema.sql
│   │   ├── 20260819175458_add_missing_inventory_rpc_columns.sql
│   │   ├── 20260819180137_rename_selling_price_to_selling_rate.sql
│   │   ├── 20260820000001_add_preview_invoice_and_amount_paid.sql
│   │   ├── 20260820000002_drop_leave_type.sql
│   │   ├── 20260820000003_fix_amount_paid_in_create_invoice.sql
│   │   ├── 20260820000004_restore_google_drive.sql
│   │   ├── 20260820000005_fix_inventory_stock_trigger.sql
│   │   ├── 20260820100000_allocated_materials_lifecycle.sql
│   │   ├── 20260820200000_customers_module.sql
│   │   ├── 20260821000000_salary_engine_schema_fixes.sql
│   │   ├── 20260821100000_device_type_resolution.sql
│   │   ├── 20260821200000_push_notifications_webhook_pipeline.sql
│   │   ├── 20260821300000_inventory_purchase_intake_module.sql
│   │   ├── 20260821400000_salary_rpcs_and_staff_rates_schema_fixes.sql
│   │   ├── 20260821500000_fix_notifications_rls_and_insert_policy.sql
│   │   ├── 20260821600000_inventory_stock_lifecycle_fixes.sql
│   │   ├── 20260821700000_add_user_last_login_at.sql
│   │   ├── 20260822000000_record_payment_rpc.sql
│   │   ├── 20260822010000_phase2_optimizations.sql
│   │   ├── 20260822020000_remove_duplicate_notification_triggers.sql
│   │   ├── 20260822030000_cleanup_old_webhooks.sql
│   │   ├── 20260822100000_itemized_billing_enhancements.sql
│   │   ├── 20260822100001_job_type_technician_flow.sql
│   │   ├── 20260822110000_multi_technician_equal_incentive.sql
│   │   ├── 20260822120000_drop_old_search_customers.sql
│   │   ├── 20260822120001_drop_search_query_function.sql
│   │   ├── 20260822120002_search_customers_v2.sql
│   │   ├── 20260822120003_search_customers_v2_fix.sql
│   │   ├── 20260822120004_record_payment_partial_status.sql
│   │   ├── 20260822120005_expenditure_links.sql
│   │   ├── 20260822140000_profile_pictures_and_avatars.sql
│   │   ├── 20260822150000_fix_invoices_and_sales_status_check.sql
│   │   ├── 20260822160000_add_tax_columns_to_items.sql
│   │   ├── 20260903000000_get_job_status_counts_rpc.sql
│   │   ├── 20260903100000_customer_whatsapp_notifications.sql
│   │   ├── 20260904120000_fix_inventory_stock_quantity_and_invoice_rpcs.sql
│   │   ├── 20260905151500_fix_search_customers_v2.sql
│   │   ├── 20260905163600_ledger_system_phase1_schema.sql
│   │   ├── 20260905170000_ledger_system_phase2_rpc.sql
│   │   ├── 20260906163500_performance_phase1_indexes.sql
│   │   ├── 20260906165500_performance_phase2_pending_invoices_rpc.sql
│   │   ├── 20260906180000_serial_number_inventory_tracking.sql
│   │   ├── 20260906190000_update_purchase_history_multi_item.sql
│   │   ├── 20260906191000_enhance_claim_invoice_serials_line_index.sql
│   │   ├── 20260909101500_onsite_arrival_checkin_rpc.sql
│   │   ├── 20260909103000_admin_manage_staff_status_rpc.sql
│   │   ├── 20260909130000_fix_user_fk_for_force_delete.sql
│   │   ├── 20260909130001_update_admin_manage_staff_status_simplified.sql
│   │   ├── 20260909143000_rename_job_code_prefix_to_ds.sql
│   │   ├── 20260917120000_reconcile_payroll_leave_engine.sql
│   │   ├── 20260918000001_add_update_invoice_rpc.sql
│   │   ├── 20260918000002_consolidate_stock_columns.sql
│   │   ├── 20261024180000_attendance_salary_audit_remediation.sql
│   │   ├── 20261026050000_full_audit_remediation.sql
│   │   ├── 20261101000000_billing_payment_privacy_fixes.sql
│   │   ├── 20261101010000_service_job_management_spec_fixes.sql
│   │   ├── 20261101020000_fix_accrue_incentives_trigger.sql
│   │   ├── 20261101030000_atomic_complete_job_materials_and_rls_fix.sql
│   │   ├── 20261101040000_unified_push_and_device_tokens.sql
│   │   ├── 20261101045000_repair_mojibake_data.sql
│   │   ├── 20261101050000_compulsory_job_materials_serials.sql
│   │   ├── 20261104084500_task1_fix_job_materials_serial_number.sql
│   │   ├── 20261104085000_task2_jobs_staff_rls_multi_tech_fix.sql
│   │   ├── 20261104085500_task3_auto_absent_attendance_engine.sql
│   │   ├── 20261106020500_phase1_database_and_crash_errors.sql
│   │   ├── 20261106022000_revised_invoice_flow.sql
│   │   ├── 20261106022500_phase2_issue1_staff_edit_and_safe_delete.sql
│   │   ├── 20261106023500_fix_push_notification_webhook_secret.sql
│   │   ├── 20261106023600_enable_realtime_on_jobs_and_operations.sql
│   │   ├── 20261106024000_make_serial_number_optional.sql
│   │   ├── 20261106033000_fix_purchases_status_check_constraint.sql
│   │   ├── 20261106034500_fix_purchase_intake_serials_key_mapping.sql
│   │   ├── 20261128120000_fix_complete_job_materials_allotment_id.sql
│   │   ├── 20261128121000_fix_complete_job_materials_no_updated_at.sql
│   │   ├── 20261128122000_fix_accrue_incentives_job_technicians_order.sql
│   │   └── 20261129100000_update_invoice_code_format.sql
│   ├── MIGRATIONS_README.md
│   └── tests/
│       └── expenditure_links.test.sql
├── supabase issues.md
├── TEST_REPORT.md
├── test_run_results.json
├── types.ts
├── ui update.md
├── UI_DESIGN_AND_CODE_REPORT.md
├── uiux-audit-repairshop.md
├── Updates/
│   └── web ui/
│       ├── full_master_prompt.txt
│       ├── master_prompt_admin_redesign_phase4.txt
│       ├── master_prompt_admin_redesign_recovered.md
│       ├── master_prompt_admin_redesign.md
│       └── phase4_utf8.txt
├── vercel.json
├── VERIFICATION_REPORT.md
└── WhatsApp Unknown 2026-07-02 at 11.47.23 PM.zip
```

---

## 3. Modules, Packages, Tech Stacks & Dependencies

### 3.1 Summary Matrix
| Module / Area | Path | Language | Framework / Runtime | Build Tool & Package Manager | Source Ref |
|---|---|---|---|---|---|
| Root Workspace | `package.json` | JSON / JS | npm Workspaces (`admin-panel`, `packages/*`) | npm + Vercel (`vercel.json`) | `package.json:1-25`, `vercel.json:1-6` |
| Web Admin Panel | `admin-panel/` | TypeScript `^5`, CSS | Next.js `16.2.9` (App Router), React `19.1.0`, Tailwind CSS v4 | Next.js / Turbopack + PostCSS + npm | `admin-panel/package.json:1-46`, `admin-panel/next.config.ts:1-31` |
| Mobile & Android App | `RepairShopApp/` | TypeScript `~5.9.2` | Expo `~54.0.0`, React Native `0.81.6`, React `19.1.4` | Metro (`metro.config.js`), EAS CLI `>=12.0.0`, npm | `RepairShopApp/package.json:1-63`, `RepairShopApp/eas.json:1-29` |
| Android Native Shell | `RepairShopApp/android/` | Kotlin `2.1.20`, Groovy, XML | Android SDK `24..36` (AGP `8.11.0`, New Arch + Hermes) | Gradle `8.14.3` (`gradlew`) | `RepairShopApp/android/app/build.gradle:1-226`, `RepairShopApp/android/build.gradle:1-25` |
| Shared Package | `packages/shared/` | TypeScript | Pure TS domain/utility package (`@repairshop/shared@1.0.0`) | Consumed directly from source (`main: "index.ts"`) via TS path mapping & npm file link | `packages/shared/package.json:1-12`, `packages/shared/index.ts:1-18` |
| Mobile Inlined Shared Mirror | `RepairShopApp/src/lib/shared/` | TypeScript | Inlined `@repairshop/shared@1.0.0` copy | Metro `extraNodeModules` & TS path mapping | `RepairShopApp/src/lib/shared/package.json:1-12`, `RepairShopApp/metro.config.js:12-14` |
| Primary Backend | `supabase/` | SQL (PostgreSQL 14.15+ / `types.ts:13`), TypeScript (Deno) | Supabase (PostgREST, Auth, Storage, Realtime, Edge Functions, pg_cron, pg_net) | Supabase CLI (`supabase: ^2.109.1`), Deno runtime | `supabase/config.toml:1-16`, `package.json:12` |
| Legacy Backend Subdir | `RepairShopApp/supabase/` | SQL, TS config | Early Supabase scaffold | Supabase CLI (`linked-project.json`) | `RepairShopApp/supabase/functions/tsconfig.json:1-10` |
| Automation & Audit Scripts | `scripts/` & root | JavaScript / TypeScript / Python 3 | Node.js CommonJS/ESM, Python (`admin-panel/script.py`) | npm (`scripts/package.json`) | `scripts/package.json:1-17` |
| Infrastructure & CI/CD | `.github/`, root & app configs | YAML, JSON | GitHub Actions, Vercel, EAS, Google Services / Firebase | GitHub Actions, Vercel CLI, EAS CLI | `.github/workflows/ci.yml:1-59` |
| Documentation & Specs | `docs/`, `audit/`, `Audit reports/`, `AUDIT_REPORT/`, `PROJECT_ANALYSIS/`, `ref/`, `Updates/`, root `*.md` | Markdown, Text, PDF | Static documentation & agent prompt files | — | `SKILL.md:1-1787`, `GEMINI.md:1-806`, `README.md:1-1755` |

### 3.2 Root Workspace (`package.json:1-25`)
- **Workspaces**: `["admin-panel", "packages/*"]` (`package.json:4-6`).
- **Scripts**: `build:apk` -> `node scripts/build_apk.js` (`package.json:9`).
- **Dependencies**: `next: ^16.2.12` (`package.json:15`).
- **DevDependencies**: `supabase: ^2.109.1` (`package.json:12`).
- **Overrides & Resolutions**: `react: "19.1.4"`, `react-dom: "19.1.4"` (`package.json:17-24`).

### 3.3 Web Admin Panel (`admin-panel/package.json:1-46`)
- **Identity**: `name: "admin-panel"`, `version: "0.1.0"`, `private: true` (`admin-panel/package.json:2-4`).
- **Dependencies (`admin-panel/package.json:12-29`)**:
  - `@repairshop/shared`: `file:../packages/shared` (`:13`)
  - `@supabase/supabase-js`: `^2.45.4` (`:14`)
  - `@tanstack/react-query`: `^5.102.8` (`:15`)
  - `clsx`: `^2.1.1` (`:16`)
  - `dompurify`: `^3.4.13` (`:17`)
  - `es-toolkit`: `^1.50.0` (`:18`; 0 imports found in `admin-panel/src/`)
  - `exceljs`: `^4.4.0` (`:19`)
  - `leaflet`: `^1.9.4` (`:20`)
  - `lucide-react`: `^0.344.0` (`:21`)
  - `next`: `^16.2.9` (`:22`)
  - `react`: `19.1.0` (`:23`)
  - `react-dom`: `19.1.0` (`:24`)
  - `react-leaflet`: `^5.0.0` (`:25`)
  - `recharts`: `^3.9.1` (`:26`)
  - `tailwind-merge`: `^3.6.0` (`:27`)
  - `xlsx`: `^0.18.5` (`:28`)
- **DevDependencies (`admin-panel/package.json:30-45`)**:
  - `@tailwindcss/postcss`: `^4` (`:31`)
  - `@types/dompurify`: `^3.0.5` (`:32`)
  - `@types/jest`: `^30.0.0` (`:33`)
  - `@types/leaflet`: `^1.9.22` (`:34`)
  - `@types/node`: `^20` (`:35`)
  - `@types/react`: `^19` (`:36`)
  - `@types/react-dom`: `^19` (`:37`)
  - `eslint`: `^9` (`:38`)
  - `eslint-config-next`: `16.2.9` (`:39`)
  - `jest`: `^30.4.2` (`:40`)
  - `playwright`: `^1.62.1` (`:41`; 0 `playwright` imports or `*.spec.*` files found)
  - `tailwindcss`: `^4` (`:42`)
  - `ts-jest`: `^29.4.11` (`:43`)
  - `typescript`: `^5` (`:44`)

### 3.4 Mobile / Android JS App (`RepairShopApp/package.json:1-63`)
- **Identity**: `name: "repairshopapp"`, `version: "1.0.4"`, `private: true`, `main: "index.ts"` (`RepairShopApp/package.json:2-4,62`).
- **Dependencies (`RepairShopApp/package.json:5-46`)**:
  - `@expo-google-fonts/inter`: `^0.4.2` (`:6`)
  - `@expo/metro-runtime`: `~6.1.2` (`:7`)
  - `@react-native-community/datetimepicker`: `^9.1.0` (`:8`)
  - `@react-navigation/bottom-tabs`: `^7.18.3` (`:9`)
  - `@react-navigation/native`: `^7.3.4` (`:10`)
  - `@react-navigation/native-stack`: `^7.18.8` (`:11`)
  - `@react-navigation/stack`: `^7.10.6` (`:12`)
  - `@supabase/supabase-js`: `^2.45.4` (`:13`)
  - `@tanstack/react-query`: `^5.101.3` (`:14`)
  - `base64-arraybuffer`: `^1.0.2` (`:15`)
  - `expo`: `~54.0.0` (`:16`)
  - `expo-av`: `~16.0.8` (`:17`)
  - `expo-camera`: `~17.0.10` (`:18`)
  - `expo-constants`: `~18.0.13` (`:19`)
  - `expo-dev-client`: `~6.0.21` (`:20`)
  - `expo-device`: `~8.0.10` (`:21`)
  - `expo-file-system`: `~19.0.23` (`:22`)
  - `expo-font`: `~14.0.12` (`:23`)
  - `expo-image`: `~3.0.11` (`:24`)
  - `expo-image-manipulator`: `~14.0.8` (`:25`)
  - `expo-image-picker`: `17.0.11` (`:26`)
  - `expo-linear-gradient`: `~15.0.8` (`:27`)
  - `expo-location`: `~19.0.8` (`:28`)
  - `expo-notifications`: `~0.32.17` (`:29`)
  - `expo-print`: `~15.0.8` (`:30`)
  - `expo-secure-store`: `~15.0.8` (`:31`)
  - `expo-sharing`: `~14.0.8` (`:32`)
  - `expo-status-bar`: `~3.0.9` (`:33`)
  - `lucide-react-native`: `^1.23.0` (`:34`)
  - `react`: `19.1.4` (`:35`)
  - `react-dom`: `19.1.4` (`:36`)
  - `react-native`: `0.81.6` (`:37`)
  - `react-native-gesture-handler`: `~2.28.0` (`:38`)
  - `react-native-reanimated`: `~4.1.1` (`:39`)
  - `react-native-safe-area-context`: `~5.6.0` (`:40`)
  - `react-native-screens`: `~4.16.0` (`:41`)
  - `react-native-svg`: `15.15.5` (`:42`)
  - `react-native-url-polyfill`: `^3.0.0` (`:43`)
  - `react-native-web`: `^0.21.2` (`:44`)
  - `react-native-worklets`: `^0.5.1` (`:45`)
- **DevDependencies (`RepairShopApp/package.json:47-51`)**:
  - `@types/react`: `~19.1.10` (`:48`)
  - `babel-preset-expo`: `~54.0.10` (`:49`)
  - `typescript`: `~5.9.2` (`:50`)

### 3.5 Android Native Gradle Project (`RepairShopApp/android/`)
- **Gradle Wrapper**: Gradle `8.14.3` (`RepairShopApp/android/gradle/wrapper/gradle-wrapper.properties:3`).
- **Buildscript Dependencies (`RepairShopApp/android/build.gradle:8-13`)**:
  - `com.google.gms:google-services:4.4.1` (`:9`)
  - `com.android.tools.build:gradle` (`:10`, resolved to AGP `8.11.0` via `node_modules/react-native/gradle/libs.versions.toml:9`)
  - `com.facebook.react:react-native-gradle-plugin` (`:11`)
  - `org.jetbrains.kotlin:kotlin-gradle-plugin` (`:12`, resolved to Kotlin `2.1.20`)
- **Plugins Applied (`RepairShopApp/android/app/build.gradle:1-3,184`)**: `com.android.application`, `org.jetbrains.kotlin.android`, `com.facebook.react`, `com.google.gms.google-services`.
- **App Module Dependencies (`RepairShopApp/android/app/build.gradle:155-182`)**:
  - `com.facebook.react:react-android` (`:157`)
  - `com.facebook.fresco:animated-gif:${expoLibs.versions.fresco.get()}` (`:165`)
  - `com.facebook.fresco:webpsupport:${expoLibs.versions.fresco.get()}` (`:170`)
  - `com.facebook.fresco:animated-webp:${expoLibs.versions.fresco.get()}` (conditional when `expo.webp.animated=true`, `:173`)
  - `com.facebook.react:hermes-android` (`:178`) or `jscFlavor` (`:180`)
  - Autolinked Expo & React Native native modules loaded via `useExpoModules()` (`RepairShopApp/android/settings.gradle:32`) and `PackageList` (`MainApplication.kt:24`).

### 3.6 Shared Package (`packages/shared/package.json:1-12` & `RepairShopApp/src/lib/shared/package.json:1-12`)
- **Identity**: `name: "@repairshop/shared"`, `version: "1.0.0"`, `main: "index.ts"` (`:2-4`).
- **Dependencies**: `@types/react: ^19.2.17` (`:6`), `lucide-react: ^0.344.0` (`:7`; 0 imports inside `packages/shared/src/`).
- **PeerDependencies**: `react: "*"` (`:10`).
- **Scripts**: None.

### 3.7 Supabase Edge Functions (`supabase/functions/`)
- **Runtime**: Supabase Edge Runtime (Deno).
- **Explicit Deno / JSR / NPM / ESM Imports**:
  - `https://deno.land/std@0.168.0/http/server.ts` (used in 15 functions: `admin-create-user:2`, `admin-delete-user:2`, `calculate-monthly-salary:2`, `notify-on-finance-event:2`, `notify-on-inventory-change:2`, `notify-on-job-created:2`, `notify-on-late-checkin:2`, `notify-on-leave-event:2`, `notify-on-material-event:2`, `notify-on-onsite-visit:2`, `notify-on-status-change:2`, `send-invoice-email:1`, `send-notification:2`, `test-drive-auth:2`, `whatsapp-webhook:9`; remaining 9 functions use global `Deno.serve`).
  - `https://esm.sh/@supabase/supabase-js@2.45.4` (imported across all 23 DB-accessing functions plus `_shared/notifications.ts:2`).
  - `https://esm.sh/web-push@3.6.7` (`supabase/functions/_shared/notifications.ts:4`).
  - `npm:exceljs@4.4.0` (`supabase/functions/export-customer-ledger/index.ts:8`).
  - `npm:xlsx@0.18.5` (`supabase/functions/_shared/attendanceReport.ts:10`, `supabase/functions/_shared/exportWorkbook.ts:16`).
  - `jsr:@supabase/functions-js@^2` and `npm:@supabase/server@^1` (`supabase/functions/admin-delete-user/deno.json:3-4`).

### 3.8 Scripts Package (`scripts/package.json:1-17`) & Root Artifacts
- **`scripts/package.json`**: `name: "scripts"`, `version: "1.0.0"`, `type: "commonjs"`, `license: "ISC"` (`:2-5,12`). DevDependencies: `@supabase/supabase-js: ^2.110.0` (`:14`), `@types/node: ^26.0.1` (`:15`).
- **Root Artifacts & Non-Code Binaries / Dumps** (present in repository root & `releases/`):
  - `releases/*.apk` (12 dated/versioned APKs `DS2026-11-01v1.0.0.apk` through `DS2026-11-06v1.0.4.apk`, plus `.gitkeep`), `DigitalSolution-release.apk`, `RepairShopApp/DigitalSolution-release.apk`, `application-d10e3864-9147-46ee-8d47-93bebee815bb.apk`.
  - `db_dump.sql` (0 bytes), `reset_users.sql:1-46` (destructive test seed script resetting public tables & `auth.users`), `digitalsolution bill templete.svg`, `logo.png`, `qr.png`, `ChromeSetup.exe`, `maestro.zip`, `notify-on-job-created.zip`, `WhatsApp Unknown 2026-07-02 at 11.47.23 PM.zip`, `repair_shop_app_guide.pdf`, `types.ts` (2,776-line generated Supabase database TypeScript definition targeting PostgREST `14.15`).
  - Root scripts: `build_phase1.js:1-47`, `build_phases.js:1-143`, `build_phases_2.js:1-79`, `fix_phase4.js:1-133`, `fix_phases2_3.js:1-184`, `e2e_expenditure_test.ts:1-29`, `scratch_test.ts:1-9`, `admin-panel/script.py:1-188`.

---

## 4. Documentation Files Inventory (161 Doc, Prompt, Spec & Tree Files)

### 4.1 Root & Module Core Docs (35 Files)
| File | Lines | Summary of Contents | Ref |
|---|---:|---|---|
| `SKILL.md` | 1,787 | Master project build prompt/spec for Phases 1–9, schema source of truth (`:166-315`), billing/salary rules, RLS & checklists | `SKILL.md:1-1787` |
| `.agents/skills/repairshop-master/SKILL.md` | 804 | Excerpt of `SKILL.md` covering Phases 1–4 (`(End of SKILL.md excerpt)` at `:804`) | `.agents/skills/repairshop-master/SKILL.md:1-804` |
| `GEMINI.md` | 806 | Agent rulebook: approved tech stack, build order, hard rules (`generate_job_code`, no client `service_role`, salary formula prompt rule, RLS, hardware testing), role boundaries | `GEMINI.md:1-806` |
| `README.md` | 1,755 | Project overview, Mermaid diagrams, tech stack table, module summaries, dev/build/deploy guides, env matrix, QA checklist | `README.md:1-1755` |
| `APP_DOCUMENTATION.md` | 2,779 | Auto-generated file/screen/schema/ER documentation produced by `build_phase*.js` & `fix_phase*.js` | `APP_DOCUMENTATION.md` |
| `PROJECT_DOCUMENTATION.md` | 1,030 | Canonical architecture reference generated by `scripts/build_full_documentation.js` | `PROJECT_DOCUMENTATION.md` |
| `PROJECT_COMPLETE_DOCUMENTATION.md` | 1,473 | July 30, 2026 system documentation of admin pages, mobile screens, and architecture | `PROJECT_COMPLETE_DOCUMENTATION.md` |
| `AUDIT_ATTENDANCE_SALARY.md` | 885 | 2026-10-24 pre-fix attendance & payroll audit | `AUDIT_ATTENDANCE_SALARY.md` |
| `AUDIT_ATTENDANCE_SALARY_POSTFIX.md` | 473 | 2026-10-24 post-remediation attendance & payroll report (`fix/attendance-salary-audit`) | `AUDIT_ATTENDANCE_SALARY_POSTFIX.md` |
| `AUDIT_FULL_PROJECT.md` | 543 | 2026-10-26 full-repository audit across source files, migrations, Edge Functions, tests | `AUDIT_FULL_PROJECT.md` |
| `AUDIT_REPORT.md` | 150 | 2026-11-01 full-stack audit covering structure, security/config, backend, client lifecycle | `AUDIT_REPORT.md` |
| `FIX_CHANGELOG.md` | 222 | Attendance & salary remediation tracker (`SEC-001`, `SEC-002`) and owner sign-off notes | `FIX_CHANGELOG.md` |
| `FIX_LOG.md` | 137 | Resolution log for `BUG-001`..`BUG-008` from `TEST_REPORT.md` | `FIX_LOG.md` |
| `MASTER_AUDIT_REPORT.md` | 344 | Consolidated Attendance & Salary forensic audit report | `MASTER_AUDIT_REPORT.md` |
| `NAVIGATION_AUDIT_REPORT.md` | 289 | Mobile screen, widget, icon, and notification navigation inventory | `NAVIGATION_AUDIT_REPORT.md` |
| `NAVIGATION_REMEDIATION_REPORT.md` | 257 | Sept 4, 2026 mobile navigation remediation (`GAP-01`..`GAP-21`) | `NAVIGATION_REMEDIATION_REPORT.md` |
| `PERFORMANCE_AUDIT.md` | 351 | Bundle, runtime, and database performance report | `PERFORMANCE_AUDIT.md` |
| `PUSH_ROOT_CAUSE.md` | 84 | 2026-11-01 Android FCM and Web Push root-cause checklist | `PUSH_ROOT_CAUSE.md` |
| `PUSH_SETUP.md` | 127 | Firebase/FCM v1, EAS credentials, and iOS Safari PWA / Web Push VAPID setup guide | `PUSH_SETUP.md` |
| `SERIAL_TRACKING_AUDIT.md` | 168 | Technical design/audit for serial-tracked inventory and multi-item purchase intake | `SERIAL_TRACKING_AUDIT.md` |
| `TEST_REPORT.md` | 317 | Generated verification matrix from `scripts/build_test_report.js` (141 checks + `BUG-001`..`BUG-008`) | `TEST_REPORT.md` |
| `UI_DESIGN_AND_CODE_REPORT.md` | 452 | July 30, 2026 page-by-page UI/UX & code report for web and mobile | `UI_DESIGN_AND_CODE_REPORT.md` |
| `VERIFICATION_REPORT.md` | 81 | 2026-11-01 verification summary (push notifications, full project audit) | `VERIFICATION_REPORT.md` |
| `master_prompt_mobile_regeneration.md` | 290 | Mobile UI/UX regeneration prompt with screen mapping and token rules | `master_prompt_mobile_regeneration.md` |
| `mobile_app_ui_ux_specification.md` | 472 | UI/UX spec derived from 14 iPhone mockup screenshots | `mobile_app_ui_ux_specification.md` |
| `supabase issues.md` | 17 | Note on Supabase advisor warning for `public.export_jobs_latest` `SECURITY DEFINER` view | `supabase issues.md` |
| `ui update.md` | 185 | Screen-by-screen mobile UI update notes | `ui update.md` |
| `uiux-audit-repairshop.md` | 349 | 2026-09-03 UX & accessibility audit of Web Admin and Mobile | `uiux-audit-repairshop.md` |
| `all_files.txt` / `git_files.txt` / `RepairShopApp/tree_mobile.txt` | 740 / 499 / 630 | Generated workspace, git, and mobile file-tree text dumps | `all_files.txt`, `git_files.txt`, `RepairShopApp/tree_mobile.txt` |
| `admin-panel/README.md` | 62 | Next.js Admin Panel local setup, `.env.local` vars, scripts, Vercel deployment steps | `admin-panel/README.md:1-62` |
| `admin-panel/AGENTS.md` / `admin-panel/CLAUDE.md` | 5 / 1 | Instructs agents to check `node_modules/next/dist/docs/` (`CLAUDE.md` imports `@AGENTS.md`) | `admin-panel/AGENTS.md:1-5`, `admin-panel/CLAUDE.md:1` |
| `RepairShopApp/AGENTS.md` / `RepairShopApp/CLAUDE.md` | 3 / 1 | Points agents to Expo v57 docs URL (`CLAUDE.md` imports `@AGENTS.md`) | `RepairShopApp/AGENTS.md:1-3`, `RepairShopApp/CLAUDE.md:1` |
| `RepairShopApp/LICENSE` | — | MIT / project license file inside Expo directory | `RepairShopApp/LICENSE` |
| `RepairShopApp/supabase/functions/SECURITY.md` | 97 | Legacy Edge Function auth & secret reference (`verifyAuth.ts`, `WEBHOOK_SECRET`, `pjlqluyghnmiiyrkkwgl`) | `RepairShopApp/supabase/functions/SECURITY.md` |
| `RepairShopApp/supabase/webhooks/README.md` | 48 | Legacy Supabase Dashboard webhook setup instructions | `RepairShopApp/supabase/webhooks/README.md` |
| `supabase/MIGRATIONS_README.md` | 82 | Documents baseline schema squashing (`20260819000000_baseline_schema.sql` + 65 `_archive` files) | `supabase/MIGRATIONS_README.md:1-82` |

### 4.2 `docs/` Directory (20 Files)
- `docs/admin_panel_audit.md` (494L): Page-by-page Web Admin Panel audit.
- `docs/admin-vercel-deployment.md` (87L): Vercel deployment steps and env configuration.
- `docs/environment-variables.md` (114L): Frontend vs Supabase secret variable reference.
- `docs/google-drive-integration.md` (84L): Google Cloud OAuth 2.0 setup and Drive folder hierarchy.
- `docs/mobile-deployment.md` (139L): Expo EAS build profiles, permissions, physical-device verification steps.
- `docs/production-checklist.md` (142L): Production go-live checklist across modules and RLS.
- `docs/qa_audit_and_remediation_plan_2026_11_04.md` (239L): Live DB audit snapshot and auto-absent remediation plan.
- `docs/receptionist_dashboard_audit.md` (485L): Mobile dashboards & receptionist workflow audit.
- `docs/rls-testing.md` (199L): Role-isolated RLS test plan (`scripts/rls-smoke-test.ts`, Storage & Edge Functions).
- `docs/codebase-audit/` (11 files): Sept 2026 module forensic audit (`README.md` [43L], `00-repository-map.md` [159L], `01-jobs.md` [747L], `02-attendance.md` [316L], `03-inventory-materials.md` [264L], `04-billing-sales.md` [245L], `05-salary-financials.md` [211L], `06-staff-customers-auth.md` [233L], `07-notifications-integrations.md` [170L], `08-reports-analytics.md` [152L], `09-security-rls-deployment.md` [136L]).

### 4.3 Audit, Analysis, Reference & Redesign Folders (96 Files + 1 PDF)
- **`audit/` (18 files, 2,849L)**: `00-stack-overview.md` [118L], `01-inventory.md` [62L], `01a-screens-and-views.md` [90L], `01b-api-and-endpoints.md` [61L], `01c-database-schema.md` [95L], `01d-auth-and-permissions.md` [78L], `02-risk-assessment.md` [114L], `03-test-plan.md` [59L], `04-test-log.md` [124L], `05-final-report.md` [87L], `06-remediation-checklist.md` [61L], `07-manual-hardware-checklist.md` [57L], `08-remediation-summary.md` [67L], `09-master-manual-testing-plan.md` [500L], `db-schema.md` [210L], `file-inventory.md` [451L], `findings-raw.md` [440L], `route-map.md` [76L].
- **`Audit reports/` (4 files, 2,434L)**: `audit-resolution.md` [44L], `mobile_audit_2026-07-19.md` [216L], `web audit 2026-07-17 (Page-Wise).md` [1,428L], `web audit 2026-07-17.md` [746L].
- **`AUDIT_REPORT/Attendance_Salary/` (21 files, 260L)**: `01_EXECUTIVE_SUMMARY.md` [13L], `ATTENDANCE_API.md` [9L], `ATTENDANCE_SALARY_DATABASE.md` [31L], `ATTENDANCE_SALARY_FILE_MAP.md` [27L], `ATTENDANCE_SALARY_ROUTES.md` [17L], `ATTENDANCE_SALARY_SYSTEM_OVERVIEW.md` [25L], `ATTENDANCE_SALARY_UI_UX.md` [11L], `ATTENDANCE_WORKFLOW.md` [26L], `BUSINESS_RULES.md` [7L], `COMPONENT_TREE.md` [13L], `DEPENDENCY_GRAPH.md` [6L], `EVENT_FLOW.md` [6L], `FUNCTION_EXECUTION_TRACE.md` [11L], `KNOWN_ISSUES.md` [9L], `PERFORMANCE_AUDIT.md` [6L], `REACT_QUERY_ANALYSIS.md` [5L], `SALARY_WORKFLOW.md` [25L], `SECURITY_AUDIT.md` [7L], `STATE_MANAGEMENT.md` [6L], `SUPABASE_ATTENDANCE_ANALYSIS.md` [11L], `SYSTEM_EXECUTION_TIMELINE.md` [9L].
- **`PROJECT_ANALYSIS/` (27 files, 9,410L)**: `README.md` [73L], `01_PROJECT_OVERVIEW.md` [239L] through `21_MASTER_REFERENCE.md` [312L], `METRO_RESOLUTION_ANALYSIS.md` [25L], `REACT_VERSION_AUDIT.md` [24L], `ROOT_CAUSE_ANALYSIS.md` [15L], `WORKSPACE_ANALYSIS.md` [22L], `consolidated_issues_and_solutions.md` [345L].
- **`ref/` (22 text/md files, 3,864L + `original-31dd868a7f7f67bbfe78eb53ecb99374.mp4`)**: `ADMIN_JOB_MANAGEMENT_UPGRADE_REPORT.md` [69L], `AI_PROJECT_CONTEXT.md` [353L], `BUGS_AND_FIX_PLAN.md` [47L], `DATABASE_AND_BACKEND_AUDIT.md` [77L], `FEATURE_WORKING_STATUS_MATRIX.md` [21L], `FIX_IMPLEMENTATION_REPORT.md` [21L], `FULL_PROJECT_FEATURE_AUDIT.md` [121L], `MOBILE_APP_FULL_DETAILED_REPORT.md` [115L], `POST_FIX_TEST_REPORT.md` [35L], `PROJECT_AUDIT_CHECKLIST.md` [40L], `PROJECT_AUDIT_REPORT.md` [185L], `PROJECT_FIX_PLAN.md` [26L], `REMAINING_ISSUES.md` [26L], `ROUTE_AND_SCREEN_MAP.md` [91L], `RepairShop_UIUX_Master_Prompt.md` [183L], `RepairShop_UI_Forensic_Audit.md` [391L], `UI_UX_AUDIT_REPORT.md` [61L], `UI_UX_DETAILED_AUDIT.md` [70L], `UPDATED_PRODUCTION_READINESS_CHECKLIST.md` [38L], `mm1.md` [529L], `ui-ux-master-prompt.md` [1,326L], and `twilio_2FA_recovery_code.txt` [1L; secret file, contents omitted].
- **`Updates/web ui/` (5 files)**: `full_master_prompt.txt` [2L], `master_prompt_admin_redesign.md` [31L], `master_prompt_admin_redesign_phase4.txt` [2L], `master_prompt_admin_redesign_recovered.md` [2L], `phase4_utf8.txt` [2L].
- **Root PDF**: `repair_shop_app_guide.pdf` (binary guide document).

---

## 5. Environment Variables & Config Keys (Names Only)

> Full reverse lookup `Env Var -> Files` also appears in `discovery/05_cross_references.md`. Secret values are never printed.

| Key / Config Name | Scope | Defined / Read At (`file:line`) |
|---|---|---|
| `NEXT_PUBLIC_SUPABASE_URL` | Web Admin (`admin-panel`) | `admin-panel/.env.example:1`, `admin-panel/.env.local:1`, `admin-panel/src/lib/supabase.ts:3`, `admin-panel/src/lib/invoiceClient.ts:68,133`, `admin-panel/src/components/salary/PayrollRunPanel.tsx:115,158`, `admin-panel/src/components/salary/SalaryBreakdownCard.tsx:43`, `admin-panel/src/components/salary/SalaryCalculatorForm.tsx:34`, `e2e_expenditure_test.ts:4`, `scratch_test.ts:3` |
| `NEXT_PUBLIC_SUPABASE_ANON_KEY` | Web Admin (`admin-panel`) | `admin-panel/.env.example:2`, `admin-panel/.env.local:2`, `admin-panel/src/lib/supabase.ts:4`, `admin-panel/src/lib/invoiceClient.ts:75,140`, `scratch_test.ts:4` |
| `NEXT_PUBLIC_SITE_URL` | Web Admin (`admin-panel`) | `admin-panel/.env.example:4`, `admin-panel/.env.local:3`, `admin-panel/src/lib/siteUrl.ts:15-16`, `admin-panel/src/lib/siteUrl.test.ts:11,21,27,35` |
| `NEXT_PUBLIC_VERCEL_PROJECT_PRODUCTION_URL` / `VERCEL_PROJECT_PRODUCTION_URL` | Web Admin (`admin-panel`) | `admin-panel/src/lib/siteUrl.ts:23`, `admin-panel/src/lib/siteUrl.test.ts:12,28,36` |
| `NEXT_PUBLIC_VERCEL_URL` / `VERCEL_URL` | Web Admin (`admin-panel`) | `admin-panel/src/lib/siteUrl.ts:29`, `admin-panel/src/lib/siteUrl.test.ts:13,37` |
| `NEXT_PUBLIC_VAPID_PUBLIC_KEY` | Web Admin (`admin-panel`) | `admin-panel/src/lib/webPushManager.ts:10` (fallback literal at `:11`) |
| `NODE_ENV` | Web Admin (`admin-panel`) | `admin-panel/src/app/(admin)/settings/page.tsx:265`, `admin-panel/src/lib/siteUrl.ts:35`, `admin-panel/src/lib/siteUrl.test.ts:14,38` |
| `EXPO_PUBLIC_SUPABASE_URL` | Mobile (`RepairShopApp`) | `RepairShopApp/.env:1`, `RepairShopApp/src/lib/supabase.ts:58` (fallback at `:55`), `RepairShopApp/src/lib/invoiceService.ts:147`, `RepairShopApp/src/screens/receptionist/BillingScreen.tsx:422` |
| `EXPO_PUBLIC_SUPABASE_ANON_KEY` | Mobile (`RepairShopApp`) | `RepairShopApp/.env:2`, `RepairShopApp/src/lib/supabase.ts:59` (fallback at `:56`), `RepairShopApp/src/lib/invoiceService.ts:156`, `RepairShopApp/src/components/shared/SelfieCapture.tsx:74`, `RepairShopApp/src/screens/receptionist/BillingScreen.tsx:421` |
| `EXPO_PUBLIC_RESET_REDIRECT_URL` | Mobile (`RepairShopApp`) | `RepairShopApp/.env:4`, `RepairShopApp/src/screens/auth/LoginScreen.tsx:226` (fallback at `:225`) |
| `EXPO_PUBLIC_SALARY_COMING_SOON` | Mobile (`RepairShopApp`) | `RepairShopApp/src/config/featureFlags.ts:10` |
| `EXPO_PUBLIC_VAPID_PUBLIC_KEY` | Mobile Web PWA | `RepairShopApp/src/utils/webPushManager.ts:10` (fallback literal at `:11`) |
| `VITE_SUPABASE_URL` / `REACT_APP_SUPABASE_URL` | Script (`checkColumns.js`) | `RepairShopApp/src/scripts/checkColumns.js:8` |
| `VITE_SUPABASE_ANON_KEY` / `REACT_APP_SUPABASE_ANON_KEY` | Script (`checkColumns.js`) | `RepairShopApp/src/scripts/checkColumns.js:9` |
| `SUPABASE_URL` | Edge Functions & RLS Script | All 23 DB-accessing Edge Functions + `_shared/notifications.ts:357` + `scripts/rls-smoke-test.ts:41,47` |
| `SUPABASE_SERVICE_ROLE_KEY` | Edge Functions & Test Script | 18 Edge Functions + `_shared/notifications.ts:326` + `e2e_expenditure_test.ts:5` |
| `SUPABASE_ANON_KEY` | Edge Functions & RLS Script | 8 Edge Functions (`admin-create-user:35`, `calculate-monthly-salary:121`, `export-attendance-reports:53`, `export-monthly-data:50`, `upload-*:27`) + `_shared/notifications.ts:327` + `scripts/rls-smoke-test.ts:48` |
| `ADMIN_URL` | Edge Function (`send-invoice-email`) | `supabase/functions/send-invoice-email/index.ts:8` |
| `RESEND_API_KEY` | Edge Function (`send-invoice-email`) | `supabase/functions/send-invoice-email/index.ts:30` |
| `APP_WEBHOOK_SECRET` | Edge Function Auth Helper | `supabase/functions/_shared/notifications.ts:325` (hardcoded fallback present at `:325`) |
| `VAPID_PUBLIC_KEY` | Edge Function Push Helper | `supabase/functions/_shared/notifications.ts:132` (hardcoded fallback present at `:133`) |
| `VAPID_PRIVATE_KEY` | Edge Function Push Helper | `supabase/functions/_shared/notifications.ts:135` (hardcoded fallback present at `:135`) |
| `VAPID_SUBJECT` | Edge Function Push Helper | `supabase/functions/_shared/notifications.ts:136` |
| `GOOGLE_CLIENT_ID` | Edge Function Drive Auth | `supabase/functions/_shared/googleAuth.ts:33`, referenced in `admin-panel/src/app/(admin)/settings/page.tsx:287` |
| `GOOGLE_CLIENT_SECRET` | Edge Function Drive Auth | `supabase/functions/_shared/googleAuth.ts:34`, referenced in `admin-panel/src/app/(admin)/settings/page.tsx:288` |
| `GOOGLE_REFRESH_TOKEN` | Edge Function Drive Auth | `supabase/functions/_shared/googleAuth.ts:35`, referenced in `admin-panel/src/app/(admin)/settings/page.tsx:289` |
| `WHATSAPP_PHONE_NUMBER_ID` | Edge Function WhatsApp Client | `supabase/functions/_shared/whatsappClient.ts:94` |
| `WHATSAPP_ACCESS_TOKEN` | Edge Function WhatsApp Client | `supabase/functions/_shared/whatsappClient.ts:95` |
| `WHATSAPP_VERIFY_TOKEN` / `WEBHOOK_VERIFY_TOKEN` | Edge Function (`whatsapp-webhook`) | `supabase/functions/whatsapp-webhook/index.ts:110` |
| `WHATSAPP_APP_SECRET` / `META_APP_SECRET` | Edge Function (`whatsapp-webhook`) | `supabase/functions/whatsapp-webhook/index.ts:147` |
| `ADMIN_EMAIL` / `ADMIN_PASS` / `RECEPT_EMAIL` / `RECEPT_PASS` / `TECH_EMAIL` / `TECH_PASS` | Maestro E2E YAML `env` | `RepairShopApp/.maestro/01_auth/*.yaml:3-4`, `05_e2e_integration/full_job_lifecycle.yaml:3-6` |
| `firebase-adminsdk.example.json` schema keys | Template JSON (no live key file committed) | `firebase-adminsdk.example.json:2-12` (`type`, `project_id`, `private_key_id`, `private_key`, `client_email`, `client_id`, `auth_uri`, `token_uri`, `auth_provider_x509_cert_url`, `client_x509_cert_url`, `universe_domain`) |
| `SHOP_CONFIG` / `COMPANY_CONFIG` static constants | Shared + Edge Functions | `packages/shared/src/shopConfig.ts:16-25`, `RepairShopApp/src/lib/shared/src/shopConfig.ts:16-25`, `supabase/functions/_shared/shopConfig.ts:16-25`, `supabase/functions/generate-invoice/companyConfig.ts:6-17` |

---

## 6. Git Summary

- **Current Checked-Out Branch**: `master`
- **Local Branches**: `master`, `fix/attendance-salary-audit`, `fix/expo-web-audit`, `fix/full-audit-remediation`, `fix/repairshop-audit-remediation`
- **Remote Tracking Branches**: `remotes/origin/master`, `remotes/origin/fix/expo-web-audit`, `remotes/origin/fix/repairshop-audit-remediation`
- **Total Commits on `HEAD`**: `108` (`git rev-list --count HEAD`)
- **Contributors (`git shortlog -sn --all`)**:
  - `110` — Bakhtiar Abid
  - `28` — Bakhtiar-Abid-Laskar
  - `1` — Bakhtiar Abid Laskar

### Last 30 Commits (`HEAD` on `master`)
| Hash | Date | Author | Subject |
|---|---|---|---|
| `89eaa31` | 2026-11-30 | Bakhtiar Abid | `feat: unify invoice format/header and shared WhatsApp templates across all channels` |
| `a30ee7e` | 2026-11-29 | Bakhtiar Abid | `fix: resolve complete_job_materials allotment_id, accrue_incentives created_at, and mojibake migration bugs` |
| `6624914` | 2026-11-14 | Bakhtiar Abid | `fix(mobile): unify Job Details actions and restore Print, WhatsApp, and Billing for Admin` |
| `6324f80` | 2026-11-06 | Bakhtiar Abid | `fix(inventory): resolve serials key mapping mismatch in purchase intake RPC and payload` |
| `ba1c039` | 2026-11-06 | Bakhtiar Abid | `fix(inventory): allow valid statuses in purchases_status_check and update log_multi_item_purchase` |
| `543e2c6` | 2026-11-06 | Bakhtiar Abid | `fix(phase2): fix issues 2-6 (attendance export IST, calendar boundary, push webhook auth, realtime jobs refresh, and optional serials)` |
| `36b7448` | 2026-11-06 | Bakhtiar Abid | `feat(staff): implement staff modify, edit modal, and smart soft/hard delete with audit preservation` |
| `52d5a86` | 2026-11-06 | Bakhtiar Abid | `feat(billing): implement revised invoice flow (INV-XXXX-R1) for finalized paid invoices` |
| `47e5ae2` | 2026-11-06 | Bakhtiar Abid | `fix(phase1): resolve users and invoices updated_at column errors and invoice_items immutability protection` |
| `5ce89d9` | 2026-11-06 | Bakhtiar Abid | `feat(audit-remediation): fix Add Material serial error, reconcile Load More RLS and KPIs, deploy Auto-Absent engine` |
| `bb587ec` | 2026-11-04 | Bakhtiar Abid | `docs: add full QA audit findings and Phase 2 remediation plan` |
| `79d5cd1` | 2026-11-01 | Bakhtiar Abid | `chore: bump version to 1.0.4 (versionCode 5)` |
| `8cc1685` | 2026-11-01 | Bakhtiar Abid | `chore: format ComingSoon component export` |
| `d545576` | 2026-11-01 | Bakhtiar Abid | `feat(salary-gate): gate salary screen for staff, remove dashboard pending salary card, fix rupee symbol and print invoice button` |
| `2cbea60` | 2026-11-01 | Bakhtiar Abid | `feat(phase-5): responsive 2-column layout, compact notes, settled payment banner, and whitespace cleanup` |
| `31816d5` | 2026-11-01 | Bakhtiar Abid | `feat(task-2): salary coming soon screen for reception and technician roles` |
| `5dda5e5` | 2026-11-01 | Bakhtiar Abid | `feat(task-1): remove pick file and gallery selection from all selfie uploads` |
| `2d0ddc7` | 2026-11-01 | Bakhtiar Abid | `feat(phase-4): bill and tax invoice audit, gst split, serial numbers, and print styling` |
| `46a5e2f` | 2026-11-01 | Bakhtiar Abid | `feat(phase-3): implement compulsory serial numbers ui in admin panel and mobile app` |
| `55d2b8a` | 2026-11-01 | Bakhtiar Abid | `feat(phase-2): add compulsory job material serial numbers database schema and business rules` |
| `9b47290` | 2026-11-01 | Bakhtiar Abid | `fix(phase-1): resolve mojibake rupee symbol and normalize utf-8 encoding` |
| `71777d0` | 2026-11-01 | Bakhtiar Abid | `feat: full project audit, unified multi-device push notifications, safari pwa, and v1.0.3 release` |
| `08dd7d7` | 2026-10-29 | Bakhtiar Abid | `fix(ci): resolve timeout types, isolate openWhatsAppChat, and prevent jest haste collision` |
| `cc4c739` | 2026-10-26 | Bakhtiar Abid | `fix(web): XW-013 add camera onMountError recovery and fallback photo picker for web` |
| `457a101` | 2026-10-26 | Bakhtiar Abid | `fix(web): XW-010 replace static module-level Dimensions with useWindowDimensions and responsive styles` |
| `8e2f278` | 2026-10-26 | Bakhtiar Abid | `fix(web): XW-009 safe memory-fallback storage for Supabase auth and rememberMe on web` |
| `7049864` | 2026-10-26 | Bakhtiar Abid | `fix(web): XW-011 guard web push token registration and add realtime foreground reconnection` |
| `521a6fa` | 2026-10-26 | Bakhtiar Abid | `fix(web): XW-007 web linking configuration and route map with documentTitle` |
| `39e83f3` | 2026-10-26 | Bakhtiar Abid | `fix(web): XW-006 XW-012 PWA metadata, hosting headers, and iOS Safari input zoom prevention` |
| `5872173` | 2026-10-26 | Bakhtiar Abid | `fix(web): XW-005 add manual barcode entry and web hardware scanner support` |
