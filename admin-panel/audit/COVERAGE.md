# Audit Coverage Tracker

## Coverage Summary

| Category | Total Files | Read | % Coverage | Status |
|----------|-------------|------|------------|--------|
| **Config & Root** | 8 | 8 | 100% | ✅ Complete |
| **App Router Pages** | ~30 | 12 | 40% | 🔄 In Progress |
| **API Routes** | 6 | 6 | 100% | ✅ Complete |
| **Components (Layout)** | 5 | 5 | 100% | ✅ Complete |
| **Components (Common)** | 30+ | 0 | 0% | ⏳ Pending |
| **Components (Domain)** | 50+ | 0 | 0% | ⏳ Pending |
| **Context Providers** | 2 | 2 | 100% | ✅ Complete |
| **Hooks** | 2 | 0 | 0% | ⏳ Pending |
| **Lib (Business Logic)** | 30+ | 6 | 20% | 🔄 Partial |
| **Providers** | 1 | 1 | 100% | ✅ Complete |
| **Styles** | 2 | 0 | 0% | ⏳ Pending |
| **Types** | 3 | 0 | 0% | ⏳ Pending |
| **Utils** | 8 | 0 | 0% | ⏳ Pending |
| **Shared Package** | 25+ | 4 | 15% | 🔄 Partial |
| **Supabase Migrations** | 1 (baseline) | 1 | 100% | ✅ Complete |
| **Edge Functions** | 20 | 2 | 10% | 🔄 Partial |
| **Tests** | 30+ | 2 | 6% | 🔄 Partial |

**Overall: ~180 files, ~49 read (27%)**

---

## Detailed File Coverage

### ✅ Fully Read (Phase 1 + Phase 2)

| File | Lines | Category | Phase |
|------|-------|----------|-------|
| `package.json` | 47 | Config | 1 |
| `next.config.ts` | 64 | Config | 1 |
| `tsconfig.json` | 51 | Config | 1 |
| `.env.example` | 11 | Config | 1 |
| `AGENTS.md` | 5 | Config | 1 |
| `CLAUDE.md` | 1 | Config | 1 |
| `src/app/layout.tsx` | 56 | App Router | 1 |
| `src/app/(admin)/layout.tsx` | 5 | App Router | 1 |
| `src/lib/supabase.ts` | 6 | Lib | 1 |
| `src/context/AuthContext.tsx` | 186 | Context | 1 |
| `src/lib/permissionMatrix.test.ts` | 243 | Lib (Tests) | 1 |
| `src/lib/publicRoutes.ts` | 49 | Lib | 1 |
| `src/components/layout/AdminLayout.tsx` | 91 | Components | 1 |
| `src/context/AppConfigContext.tsx` | 151 | Context | 1 |
| `src/components/layout/Sidebar.tsx` | 325 | Components | 1 |
| `src/components/layout/Topbar.tsx` | 344 | Components | 1 |
| `src/components/layout/WhatsAppStatusBanner.tsx` | 126 | Components | 1 |
| `src/app/api/whatsapp/status/route.ts` | 25 | API Routes | 1 |
| `src/app/api/whatsapp/connect/route.ts` | 17 | API Routes | 1 |
| `src/app/api/whatsapp/disconnect/route.ts` | 17 | API Routes | 1 |
| `src/app/api/whatsapp/pair-code/route.ts` | 21 | API Routes | 1 |
| `src/app/api/feedback/route.ts` | 477 | API Routes | 1 |
| `src/lib/waGatewayServer.ts` | 139 | Lib | 1 |
| `src/lib/utils.ts` | 6 | Lib | 1 |
| `src/app/(admin)/page.tsx` | 936 | App Router | 1 |
| `src/app/login/page.tsx` | 609 | App Router | 1 |
| `packages/shared/src/types.ts` | 521 | Shared | 1 |
| `packages/shared/index.ts` | 21 | Shared | 1 |
| `packages/shared/package.json` | 12 | Shared | 1 |
| `packages/shared/src/payrollEngine.ts` | 250 | Shared | 1 |
| `supabase/MIGRATIONS_README.md` | 82 | Supabase | 1 |
| `supabase/config.toml` | 22 | Supabase | 1 |
| `supabase/migrations/20260819000000_baseline_schema.sql` | 2046 | Supabase | 1 |
| `supabase/functions/customer-feedback/index.ts` | 200+ | Edge Functions | 1 |
| `packages/shared/src/tokens/tokens.ts` | 25 | Shared | 1 |
| `packages/shared/src/shopConfig.ts` | 25 | Shared | 1 |
| `src/app/(admin)/jobs/page.tsx` | 200+ | App Router | 1 |
| `src/app/(admin)/jobs/new/page.tsx` | 200+ | App Router | 1 |
| `src/app/(admin)/jobs/[id]/page.tsx` | 200+ | App Router | 2 |
| `src/app/(admin)/jobs/new/reducer.ts` | 99 | App Router | 2 |
| `src/app/(admin)/sales/page.tsx` | 200+ | App Router | 2 |
| `src/app/(admin)/inventory/page.tsx` | 200+ | App Router | 2 |
| `src/app/(admin)/attendance/page.tsx` | 200+ | App Router | 2 |
| `src/app/(admin)/salary/page.tsx` | 159 | App Router | 2 |
| `src/app/(admin)/expenditure/page.tsx` | 181 | App Router | 2 |
| `src/app/(admin)/reports/page.tsx` | 200+ | App Router | 2 |
| `src/lib/edgeFunctions.ts` | 49 | Lib | 2 |
| `src/lib/feedbackSecurity.ts` | 200+ | Lib | 2 |
| `src/lib/jobCardClient.ts` | 200+ | Lib | 2 |

---

### 🔄 Partially Read / To Be Read (Phase 3+)

#### App Router Pages — Priority Order

| File | Est. Lines | Status | Notes |
|------|------------|--------|-------|
| `src/app/(admin)/jobs/new/reducer.test.ts` | ~200 | ⏳ | Tests for reducer |
| `src/app/(admin)/sales/new/page.tsx` | ~300 | ⏳ | Sale creation flow |
| `src/app/(admin)/sales/new/salesFlow.test.ts` | ~200 | ⏳ | Tests |
| `src/app/(admin)/sales/[id]/page.tsx` | ~300 | ⏳ | Sale detail |
| `src/app/(admin)/customers/page.tsx` | ~400 | ⏳ | Customer directory |
| `src/app/(admin)/materials/page.tsx` | ~400 | ⏳ | Allotted materials |
| `src/app/(admin)/staff/page.tsx` | ~300 | ⏳ | Staff management |
| `src/app/(admin)/staff/leaves/page.tsx` | ~300 | ⏳ | Leave requests |
| `src/app/(admin)/job-types/page.tsx` | ~300 | ⏳ | Service catalog |
| `src/app/(admin)/settings/page.tsx` | ~200 | ⏳ | Settings overview |
| `src/app/(admin)/settings/geofence/page.tsx` | ~300 | ⏳ | Geofence map |
| `src/app/(admin)/settings/whatsapp/page.tsx` | ~300 | ⏳ | WhatsApp gateway config |
| `src/app/(admin)/pending-payments/page.tsx` | ~300 | ⏳ | Outstanding invoices |
| `src/app/feedback/[token]/page.tsx` | ~300 | ⏳ | Public feedback form |
| `src/app/reset-password/page.tsx` | ~200 | ⏳ | Password reset |

#### Components — Common Primitives (30+ files)

| File | Status | Reuse Count (est.) |
|------|--------|-------------------|
| `src/components/common/Button.tsx` | ⏳ | 50+ |
| `src/components/common/Input.tsx` | ⏳ | 40+ |
| `src/components/common/Modal.tsx` | ⏳ | 20+ |
| `src/components/common/DataTable.tsx` | ⏳ | 15+ |
| `src/components/common/ToastProvider.tsx` | ⏳ | Global |
| `src/components/common/Toast.tsx` | ⏳ | Global |
| `src/components/common/Card.tsx` | ⏳ | 30+ |
| `src/components/common/Select.tsx` | ⏳ | 20+ |
| `src/components/common/StatusBadge.tsx` | ⏳ | 25+ |
| `src/components/common/PriorityBadge.tsx` | ⏳ | 15+ |
| `src/components/common/TableSkeleton.tsx` | ⏳ | 10+ |
| `src/components/common/EmptyState.tsx` | ⏳ | 15+ |
| `src/components/common/ErrorState.tsx` | ⏳ | 10+ |
| `src/components/common/LoadingState.tsx` | ⏳ | 10+ |
| `src/components/common/ConfirmationModal.tsx` | ⏳ | 10+ |
| `src/components/common/SearchFilterBar.tsx` | ⏳ | 8+ |
| `src/components/common/ActiveFiltersBar.tsx` | ⏳ | 8+ |
| `src/components/common/Pagination.tsx` | ⏳ | 10+ |
| `src/components/common/Tabs.tsx` | ⏳ | 8+ |
| `src/components/common/Badge.tsx` | ⏳ | 15+ |
| `src/components/common/ProgressBar.tsx` | ⏳ | 5+ |
| `src/components/common/CameraBarcodeScannerModal.tsx` | ⏳ | 3+ |
| `src/components/common/PageHeader.tsx` | ⏳ | 10+ |
| `src/components/common/StatCard.tsx` | ⏳ | 8+ |
| `src/components/common/SectionCard.tsx` | ⏳ | 8+ |
| `src/components/common/Skeleton.tsx` | ⏳ | 10+ |
| `src/components/common/Textarea.tsx` | ⏳ | 5+ |
| `src/components/common/PrintProgressModal.tsx` | ⏳ | 2+ |

#### Components — Domain-Specific (50+ files)

| File | Domain | Status |
|------|--------|--------|
| `src/components/jobs/detail/JobInfoCard.tsx` | Jobs | ⏳ |
| `src/components/jobs/detail/JobConfigCard.tsx` | Jobs | ⏳ |
| `src/components/jobs/detail/JobMaterialsCard.tsx` | Jobs | ⏳ |
| `src/components/jobs/detail/JobBillingCard.tsx` | Jobs | ⏳ |
| `src/components/jobs/detail/JobNotesCard.tsx` | Jobs | ⏳ |
| `src/components/jobs/detail/OnsiteDetailsCard.tsx` | Jobs | ⏳ |
| `src/components/jobs/detail/MaterialReconciliationModal.tsx` | Jobs | ⏳ |
| `src/components/jobs/new/CustomerInfoCard.tsx` | Jobs | ⏳ |
| `src/components/jobs/new/DeviceIssueCard.tsx` | Jobs | ⏳ |
| `src/components/jobs/new/ServiceCatalogCard.tsx` | Jobs | ⏳ |
| `src/components/jobs/new/AssignmentCard.tsx` | Jobs | ⏳ |
| `src/components/jobs/new/JobSuccessCard.tsx` | Jobs | ⏳ |
| `src/components/jobs/ReassignTechnicianModal.tsx` | Jobs | ⏳ |
| `src/components/inventory/PurchaseIntakeModal.tsx` | Inventory | ⏳ |
| `src/components/inventory/AddStockModal.tsx` | Inventory | ⏳ |
| `src/components/inventory/InventoryFormModal.tsx` | Inventory | ⏳ |
| `src/components/inventory/ProductTypeahead.tsx` | Inventory | ⏳ |
| `src/components/inventory/SerialSelectionDropdown.tsx` | Inventory | ⏳ |
| `src/components/inventory/StockSerialBackfillModal.tsx` | Inventory | ⏳ |
| `src/components/inventory/PurchaseHistoryTab.tsx` | Inventory | ⏳ |
| `src/components/inventory/PurchaseDetailModal.tsx` | Inventory | ⏳ |
| `src/components/salary/PayrollRunPanel.tsx` | Salary | ⏳ |
| `src/components/salary/SalaryCalculatorForm.tsx` | Salary | ⏳ |
| `src/components/salary/SalaryBreakdownCard.tsx` | Salary | ⏳ |
| `src/components/salary/LeaveManagement.tsx` | Salary | ⏳ |
| `src/components/salary/HolidayCalendarForm.tsx` | Salary | ⏳ |
| `src/components/salary/BonusForm.tsx` | Salary | ⏳ |
| `src/components/salary/AdvanceSalaryForm.tsx` | Salary | ⏳ |
| `src/components/salary/StaffRateForm.tsx` | Salary | ⏳ |
| `src/components/expenditure/ExpenditureTable.tsx` | Expenditure | ⏳ |
| `src/components/expenditure/ExpenditureForm.tsx` | Expenditure | ⏳ |
| `src/components/expenditure/ExpenditureSummaryCards.tsx` | Expenditure | ⏳ |
| `src/components/dashboard/RevenueChart.tsx` | Dashboard | ⏳ |
| `src/components/dashboard/JobsPieChart.tsx` | Dashboard | ⏳ |
| `src/components/dashboard/TechPerformanceChart.tsx` | Dashboard | ⏳ |
| `src/components/customers/CustomerLedgerTab.tsx` | Customers | ⏳ |
| `src/components/customers/CustomerTypeahead.tsx` | Customers | ⏳ |
| `src/components/staff/AddStaffModal.tsx` | Staff | ⏳ |
| `src/components/staff/EditStaffModal.tsx` | Staff | ⏳ |
| `src/components/suppliers/SupplierTypeahead.tsx` | Suppliers | ⏳ |
| `src/components/reports/TechnicianPerformanceSection.tsx` | Reports | ⏳ |
| `src/components/settings/SettingsNav.tsx` | Settings | ⏳ |
| `src/components/settings/GeofenceMap.tsx` | Settings | ⏳ |
| `src/components/billing/PaymentRecordingBox.tsx` | Billing | ⏳ |
| `src/components/catalog/JobTypeFormModal.tsx` | Catalog | ⏳ |
| `src/components/attendance/StaffAttendanceDrawer.tsx` | Attendance | ⏳ |
| `src/components/sales/SaleLineEditor.tsx` | Sales | ⏳ |

#### Lib Files (30+ files)

| File | Status | Priority |
|------|--------|----------|
| `src/lib/edgeFunctions.ts` | ✅ (49 lines) | High |
| `src/lib/jobCardClient.ts` | ✅ (200+ lines) | High |
| `src/lib/feedbackSecurity.ts` | ✅ (200+ lines) | High (security) |
| `src/lib/invoiceClient.ts` | ⏳ | High |
| `src/lib/billing.ts` | ❌ MISSING (only test exists) | High |
| `src/lib/customerLedgerExcel.ts` | ⏳ | Medium |
| `src/lib/siteUrl.ts` | ⏳ | Medium |
| `src/lib/permissionMatrix.ts` | ❌ MISSING | Critical (only test exists) |
| `src/lib/purchaseIntakeFlow.ts` | ⏳ | Medium |
| `src/lib/jobCreationFlow.ts` | ⏳ | Medium |
| `src/lib/schemaValidation.ts` | ⏳ | High |
| `src/lib/resendRateLimit.ts` | ⏳ | Medium |
| `src/lib/serialInventoryTracking.ts` | ⏳ | Medium |
| `src/lib/tokensSync.ts` | ⏳ | Low |
| `src/lib/unifiedPushNotifications.ts` | ⏳ | Low |
| `src/lib/authLink.ts` | ⏳ | Medium |
| `src/lib/driveHelpers.ts` | ⏳ | Medium |
| `src/lib/webPushManager.ts` | ⏳ | Low |
| `src/lib/webNotifications.ts` | ⏳ | Low |

#### Shared Package (25+ files)

| File | Status | Priority |
|------|--------|----------|
| `src/billing.ts` | ⏳ | High |
| `src/phone.ts` | ⏳ | Medium |
| `src/formatCurrency.ts` | ⏳ | Medium |
| `src/date.ts` | ⏳ | Medium |
| `src/hooks/useDebounceValue.ts` | ⏳ | Low |
| `src/storageUrlCache.ts` | ⏳ | Low |
| `src/badgeConfig.ts` | ⏳ | Low |
| `src/imageUtils.ts` | ⏳ | Low |
| `src/incentive.ts` | ⏳ | Medium |
| `src/jobCardTemplate.ts` | ⏳ | Medium |
| `src/jobMaterials.ts` | ⏳ | High |
| `src/salaryConfig.ts` | ⏳ | High |
| `src/technicianPerformance.ts` | ⏳ | Medium |
| `src/whatsappTemplates.ts` | ⏳ | Medium |
| `src/inventoryStock.ts` | ⏳ | High |
| `src/concurrencyStock.ts` | ⏳ | Medium |
| `src/jobDetailPermissions.ts` | ⏳ | High |

#### Edge Functions (20 functions)

| Function | Status | Priority |
|----------|--------|----------|
| `customer-feedback` | ✅ (200+ lines read) | High |
| `generate-invoice` | ⏳ | High |
| `send-notification` | ⏳ | High |
| `send-invoice-email` | ⏳ | Medium |
| `send-feedback-reminders` | ⏳ | Medium |
| `process-pending-uploads` | ⏳ | Medium |
| `onsite-completion-pin` | ⏳ | Medium |
| `notify-on-job-created` | ⏳ | Medium |
| `notify-on-status-change` | ⏳ | Medium |
| `notify-on-onsite-visit` | ⏳ | Medium |
| `notify-on-material-event` | ⏳ | Medium |
| `notify-on-leave-event` | ⏳ | Medium |
| `notify-on-late-checkin` | ⏳ | Medium |
| `notify-on-inventory-change` | ⏳ | Medium |
| `notify-on-finance-event` | ⏳ | Medium |
| `upload-attendance-selfie` | ⏳ | Medium |
| `upload-job-photo` | ⏳ | Medium |
| `upload-avatar` | ⏳ | Low |
| `upload-material-photo` | ⏳ | Low |
| `test-drive-auth` | ⏳ | Low |
| `export-monthly-data` | ⏳ | Medium |
| `_shared/*` (8 modules) | ⏳ | Medium |

---

## Exclusions (Not Counted in Coverage)

| Path | Reason |
|------|--------|
| `.next/**` | Build output |
| `node_modules/**` | Dependencies |
| `.env.local` | Secrets |
| `supabase/migrations/_archive/**` | Historical (65 files) |
| `public/**` | Static assets |
| `.expo/**` | Expo config only |
| `*.test.ts` / `*.test.tsx` | Tests (read for matrix, not line-by-line in Phase 1) |
| `supabase/functions/**/deno.json` | Lockfiles |

---

## Next Coverage Milestone

**Phase 2 Target**: Read all route files, API routes, and lib files (~60 files) to build complete inventories.

**Phase 3 Target**: Line-by-line review of all first-party source files (~180 files).