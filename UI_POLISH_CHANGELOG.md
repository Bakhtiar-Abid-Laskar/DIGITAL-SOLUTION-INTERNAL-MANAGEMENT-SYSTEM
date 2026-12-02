# UI Polish & Gravitas Standardization Changelog

Branch: `ui-polish/gravitas`  
Base Reference: `ui-ux-discovery/01–09` & `ui-ux-discovery/design-tokens.json`

---

## Baseline Snapshot (Phase A — Pre-Fix)

- **Branch:** `ui-polish/gravitas` (branched from `master`)
- **Web TypeScript (`admin-panel` `npx tsc --noEmit`):** PASS (`exit 0`)
- **Web ESLint (`admin-panel` `npm run lint`):** FAIL pre-existing (`429` problems: `311` errors, `118` warnings — primarily `@typescript-eslint/no-explicit-any` and `react-hooks/set-state-in-effect` across existing modules)
- **Web Jest (`admin-panel` `npx jest`):** `15/16` suites passed (`130/131` tests passed; pre-existing failure in `src/lib/billing.test.ts` expected `894`, received `890`)
- **Mobile Lint + TypeScript (`RepairShopApp` `npm run lint`):** PASS (`0` errors, `33` pre-existing exhaustive-deps warnings)
- **Live `/login` Screenshots (`1440px`, `768px`, `390px`):** Archived into `ui-ux-discovery/evidence/before/` (`login_desktop.png`, `login_tablet.png`, `login_mobile.png`); verified zero horizontal overflow on `/login`, while `/feedback/<token>` and `/reset-password` redirected to `/login` when unauthenticated (**ISS-01**).
- **Automated UI Guard Scripts (`npm run check:ui`):**
  - `scripts/check-contrast.ts`: **9/12 pairs FAIL** (`4.34:1` muted on subtle, `4.47:1` `#6366F1` button, `2.86:1`–`3.95:1` badges, `2.54:1`/`3.76:1` toast pills, `1.23:1` `#E2E8F0` border)
  - `scripts/check-hardcoded-colors.ts`: **53 files, 656 raw hex occurrences** outside token/print files
  - `scripts/check-touch-targets.ts`: Flagged sub-`44px` interactive targets across Web & Mobile (`h-7`, `h-8 w-8`, `<44dp` RN button/chip styles)

---

## Change Entries

### Phase B — Public Route Whitelisting (`ISS-01`, Critical)
- **Files Changed:** `admin-panel/src/lib/publicRoutes.ts`, `admin-panel/src/lib/publicRoutes.test.ts`, `admin-panel/src/context/AuthContext.tsx`
- **Before / After:** Unauthenticated requests to `/feedback/[token]` and `/reset-password` previously redirected to `/login`. Extracted `isPublicRoute` + `hasRecoveryTokenInUrl` + `shouldRedirectUnauthenticated` helper whitelisting `/login`, `/reset-password`, `/feedback/*`, `/api/*`, and URL recovery callbacks (`?code=`, `#access_token=`, `type=recovery`).
- **Verification:**
  - `npx jest src/lib/publicRoutes.test.ts`: `3/3` passed.
  - `npx tsc --noEmit`: `exit 0`.
  - Live Chrome Playwright (`1440px`, `768px`, `390px`): `/login`, `/feedback/probe-invalid-token`, `/reset-password`, and `/reset-password?code=dummy-token` all remained on their expected paths (`stayedOnRoute: true`) with `overflowX: false`; evidence saved in `ui-ux-discovery/evidence/phase-b/`.

### Phase C — Consolidated Single-Source Gravitas Tokens (`ISS-02`, `ISS-08` groundwork)
- **Files Changed:** `packages/shared/src/tokens/{tokens.json,tokens.ts,index.ts}`, `packages/shared/index.ts`, `RepairShopApp/src/lib/shared/src/tokens/*`, `RepairShopApp/src/lib/shared/index.ts`, `admin-panel/src/app/globals.css`, `RepairShopApp/src/tokens.ts`, `admin-panel/src/lib/tokensSync.test.ts`, `ui-ux-discovery/design-tokens.json`, `scripts/check-contrast.ts`, `scripts/check-hardcoded-colors.ts`
- **Files Deleted:** `admin-panel/src/constants/colors.ts`, `admin-panel/src/lib/tokens.ts`
- **Before / After:** Replaced drifted blues (`#6366F1`, `#5B4FE9`, `#3B6FF0`, `#3B82F6`), unloaded `--font-jetbrains-mono`, weak `#E2E8F0` input boundary (`1.23:1`), and low-contrast badge pairs (`2.86:1`–`3.95:1`) with single Gravitas token source (`#4F46E5` primary `6.29:1`, `#7E8B9E` control border `3.46:1`/`3.16:1`, `#047857/#D1FAE5`, `#B45309/#FEF3C7`, `#0369A1/#E0F2FE`, `#B91C1C/#FEE2E2`, `#334155/#F1F5F9`). Added `@keyframes scan` and `tabular-nums`.
- **Verification:**
  - `node scripts/check-contrast.ts`: **18/18 pairs PASS (`0` failures)**.
  - `npx jest src/lib/tokensSync.test.ts`: **4/4 passed**.
  - `admin-panel` `npx tsc --noEmit`: `exit 0`.
  - `RepairShopApp` `npm run lint` (`eslint src && tsc --noEmit`): `0` errors (`exit 0`).

### Phase D — Shared Web & Mobile Primitives Redesign (`ISS-02`, `ISS-05`, `ISS-06`)
- **Files Changed:**
  - *Shared:* `packages/shared/src/badgeConfig.ts`, `RepairShopApp/src/lib/shared/src/badgeConfig.ts`
  - *Web Common:* `admin-panel/src/components/common/{Button,Input,Select,Textarea,Badge,StatusBadge,PriorityBadge,Card,StatCard,Toast,ToastProvider,EmptyState,ErrorState,Modal,ConfirmationModal,PrintProgressModal,CameraBarcodeScannerModal,DataTable,Tabs,SearchFilterBar}.tsx`, `admin-panel/src/context/AppConfigContext.tsx`
  - *Web Modals Standardized on `<Modal>`:* `ReassignTechnicianModal.tsx`, `EditStaffModal.tsx`, `JobTypeFormModal.tsx`, `AddStaffModal.tsx`, `AddStockModal.tsx`, `InventoryFormModal.tsx`, `PurchaseIntakeModal.tsx`, `PurchaseDetailModal.tsx`, `StockSerialBackfillModal.tsx`
  - *Mobile Primitives:* `RepairShopApp/src/components/common/{Button,BottomSheet,ModalShell,Toast}.tsx`, `RepairShopApp/src/components/jobs/{JobCard,StatusBadge,PriorityBadge}.tsx`, `RepairShopApp/src/components/inventory/InventoryRow.tsx`, `RepairShopApp/src/screens/shared/LoadingScreen.tsx`, `RepairShopApp/src/context/AppConfigContext.tsx`, `RepairShopApp/App.tsx`
- **Before / After:**
  - Standardized all Web buttons (`8px` radius, flat solid fill press, `min-h-[44px]` touch target on coarse/mobile, width-preserving spinner), controls (`40px` desktop / `44px` touch, `#7E8B9E` `3.46:1` borders, inline label/helper/error with `role="alert"`), AA status badges, flat `12px` cards, `tabular-nums` KPIs without hover lift, unblurred `role="status"` toasts, keyboard-accessible `<DataTable>` rows, and `<Modal>` dialog accessibility (`role="dialog"`, Escape, Tab focus trap, focus restoration, `44px` close button) across 9 domain modals (removing dark `#1e2030` blur/glow/pulse and backdrop blur).
  - Removed Mobile infinite Urgent pulse animation on `PriorityBadge`, removed `400ms` color tween on `StatusBadge`, replaced spring scale bounce on Mobile `Button` & `JobCard` with flat press feedback, raised Mobile touch targets (`44dp` close buttons on `BottomSheet`/`ModalShell`/`Toast`, `Mark as Delivered`, `InventoryRow` edit/delete actions), replaced opaque `20%` color tints with `getPriorityCard` AA tokens, and unblocked initial render in `App.tsx` while Inter loads.
- **Verification:**
  - `node scripts/check-contrast.ts`: **18/18 PASS (`0` failures)**.
  - `admin-panel` `npx tsc --noEmit`: `exit 0`; `npx jest src/lib/publicRoutes.test.ts src/lib/tokensSync.test.ts`: **7/7 passed**.
  - `RepairShopApp` `npm run lint` (`eslint src && tsc --noEmit`): **0 errors** (`32` pre-existing exhaustive-deps warnings).

### Phase E — Shell & Navigation (`Sidebar`, `Topbar`, `NotificationsDropdown`, `WhatsAppStatusBanner`, `AdminLayout`, `CustomTabBar`)
- **Files Changed:** `admin-panel/src/components/layout/{Sidebar,Topbar,NotificationsDropdown,WhatsAppStatusBanner,AdminLayout}.tsx`, `RepairShopApp/src/navigation/CustomTabBar.tsx`
- **Before / After:**
  - Grouped Web sidebar links into 4 scannable sections (`Operations`, `Inventory & Catalog`, `Team`, `Finance & Admin`) while keeping receptionist route filtering intact, aligned brand header to `56px`, tightened `2px` active indicator bar with AA text/icon contrast, added `aria-current="page"`, removed blur backdrop, and enforced `44px` mobile close/touch targets.
  - Docked Web `Topbar` cleanly at `56px` full-width with `1px` bottom border (removing floating margins/shadow), removed rounded-xl/blur/scale animations on `NotificationsDropdown`, removed pulsing unread indicator dot (`animate-pulse`) in favor of a calm static dot, and unified notification badge categories onto Gravitas AA status pairs.
  - Fixed critical light-on-light contrast bug on `WhatsAppStatusBanner` (`text-amber-200`/`text-sky-200` on translucent light fills -> `#B45309` on `#FEF3C7` and `#0369A1` on `#E0F2FE`) with AA `#4F46E5` Reconnect CTA and `44px` mobile action targets.
  - Unified `CustomTabBar` active color to single brand `#4F46E5`, fixed safe-area `minHeight: FLAT_TAB_HEIGHT + insets.bottom`, and replaced raw `#000` shadows with token elevation and `1px` top border.
- **Verification:**
  - `admin-panel` `npx tsc --noEmit`: `exit 0`.
  - `RepairShopApp` `npm run lint` (`eslint src && tsc --noEmit`): `0` errors (`exit 0`).


### Phase F (Parts F1–F6) — Auth, Web Routes & Sales Responsive Editor (`ISS-04`, `ISS-05`, `ISS-06`, `ISS-07`, `ISS-08`, `ISS-09`)
- **Files Changed:**
  - *Auth (Web & Mobile):* `admin-panel/src/app/{login,reset-password}/page.tsx`, `RepairShopApp/src/screens/auth/{LoginScreen,ResetPasswordScreen}.tsx`
  - *Web Overview & Charts:* `admin-panel/src/app/(admin)/page.tsx`, `admin-panel/src/components/dashboard/{RevenueChart,TechPerformanceChart,JobsPieChart}.tsx`
  - *Web Jobs:* `admin-panel/src/app/(admin)/jobs/{page,new/page}.tsx`, `admin-panel/src/components/jobs/detail/JobConfigCard.tsx`
  - *Web Sales (`ISS-04`, `ISS-09`):* `admin-panel/src/components/sales/SaleLineEditor.tsx`, `admin-panel/src/app/(admin)/sales/{page,new/page,[id]/page}.tsx`
  - *Web Operations (`ISS-05`, `ISS-06`, `ISS-07`):* `admin-panel/src/app/(admin)/{materials,attendance,inventory,job-types,pending-payments}/page.tsx`, `admin-panel/src/components/attendance/StaffAttendanceDrawer.tsx`, `admin-panel/src/utils/receiptHtml.ts`
  - *Web Team, Finance, Settings & Public:* `admin-panel/src/app/(admin)/staff/{page,leaves/page}.tsx`, `admin-panel/src/app/(admin)/settings/{geofence,whatsapp}/page.tsx`, `admin-panel/src/components/settings/GeofenceMap.tsx`, `admin-panel/src/components/salary/{PayrollRunPanel,SalaryBreakdownCard}.tsx`, `admin-panel/src/styles/{expenditure,salary}.module.css`, `admin-panel/src/app/{error,global-error,feedback/[token]/page}.tsx`
- **Before / After:**
  - Removed auth decorative gradients, circuit SVG overlays, blurred ambient shapes, marketing category chips, shake loops, and dark `#1e2030` reset dialog; standardized solid neutral Gravitas auth cards, `44px`/`44dp` password visibility buttons, and `<Modal>`/`<ModalShell>` reset flows.
  - Replaced Web Overview rainbow KPI boxes with uniform neutral surfaces + `tabular-nums`, updated `RevenueChart`/`TechPerformanceChart`/`JobsPieChart` to `GRAVITAS_CHART_SERIES`, and added `<figure>`/`<figcaption className="sr-only">` summaries.
  - Extracted responsive `SaleLineEditor` (mobile/tablet card editor with catalog search, `SerialSelectionDropdown`, editable Line Total supporting `inclusive`/`exclusive` tax modes) resolving `ISS-04`; added `Export page` + `Export all` and mobile `< md` card rows on Sales (`ISS-09`) plus skeleton loading on sale details.
  - Replaced browser `window.confirm` in `materials/page.tsx` and unaccessible `attendance` selfie preview with `<ConfirmationModal>` and `<Modal>`, added pagination (`PAGE_SIZE = 20`/`15`) to Materials and Pending Payments, fixed nested interactive controls in Pending Payments (`<button aria-expanded>` sibling to `View Ledger`), expanded sub-`44px` action buttons/selfie thumbnails to touch-safe targets, added `<fieldset>`/`role="radiogroup"` presets on Geofence Settings, replaced `window.location.href` with `<Link>` on Staff, and token-aligned CSS modules, public feedback, and error boundaries.
- **Verification:**
  - `admin-panel` `npx tsc --noEmit`: `exit 0`.
  - `node scripts/check-touch-targets.ts` (Web): `0` Web hits.
  - `node scripts/check-hardcoded-colors.ts` (Web): `0` non-print Web hits (only `admin-panel/src/utils/salarySlipHtml.ts` print template).


### Phase F7 — Mobile Touch Targets, Dashboards & Component Tokenization
- **Files Changed:**
  - *Scripts:* `scripts/check-hardcoded-colors.ts` (exclude HTML character entity `&#039;` and allowlist `salarySlipHtml.ts`)
  - *Mobile Components:* `CameraBarcodeScannerModalMobile.tsx`, `ComingSoon.tsx`, `BillingFormCards.tsx`, `ItemizedBillTable.tsx`, `ItemizedBillTotals.tsx`, `PaymentRecordingBox.tsx`, `CustomerLedgerView.tsx`, `PurchaseIntakeModalMobile.tsx`, `SerialSelectionModalMobile.tsx`, `JobList.tsx`, `MaterialCameraView.tsx`, `ProfileInfoCard.tsx`, `LeaveApplicationCard.tsx`, `SalaryHeroCard.tsx`, `SalePaymentForm.tsx`, `LineItemTable.tsx`, `RoleDashboard.tsx`, `SelfieCapture.tsx`, `usePushNotifications.ts`
  - *Mobile Screens:* `OverviewScreen.tsx`, `PurchaseIntakeScreen.tsx`, `ReportsScreen.tsx`, `BillingScreen.tsx`, `DashboardScreen.tsx`, `NewSaleScreen.tsx`, `AttendanceScreen.tsx`, `InventoryScreen.tsx`, `NotificationsScreen.tsx`, `PendingPaymentsScreen.tsx`, `SalaryScreen.tsx`, `SaleDetailScreen.tsx`, `UpdateWorkScreen.tsx`
- **Before / After:**
  - Raised all flagged interactive mobile controls (`manualSubmitBtn`, `cameraBtn`, `JobList` chips, `LineItemTable` action cell, `RoleDashboard` `actionTile` >= 48dp, `PurchaseIntakeScreen` stepper/remove buttons, `ItemizedBillTable` add/delete buttons, `PendingPaymentsScreen` action pills, modal chips/buttons) to >=44dp touch targets.
  - Flattened `OverviewScreen` rainbow KPI fill cards (`colors.success + '10'`, `colors.accentBlue + '10'`) and `RoleDashboard` `KpiCard` colored left stripes + scale-spring bounce onto crisp neutral surface cards with `tabular-nums`.
  - Replaced all raw hex literals across Mobile UI components, screens, and mobile print templates (`printMoneyReceiptMobile`, `generateSlipHtml`) with `tokens.ts` / `GRAVITAS_TOKENS.color` references.
- **Verification:**
  - `node scripts/check-hardcoded-colors.ts`: **0 raw hex literals across Web, Mobile, and Shared**.
  - `node scripts/check-touch-targets.ts`: **0 Web hits, 0 Mobile hits**.
  - `RepairShopApp` `npm run lint` (`eslint src && tsc --noEmit`): **0 errors** (`32` pre-existing warnings), `tsc --noEmit` `exit 0`.


### Phase G — Quiet Motion & Reduced Motion (`ISS-03`)
- **Files Changed:**
  - *New Hook:* `RepairShopApp/src/hooks/useReducedMotion.ts` (combines Reanimated `useReducedMotion` + RN `AccessibilityInfo.isReduceMotionEnabled` listener)
  - *Mobile Primitives & Banners:* `RepairShopApp/src/components/common/{BottomSheet,ModalShell,Toast,PdfProgressModal,SkeletonCard,LoadingState}.tsx`, `RepairShopApp/src/components/jobs/{JobCard,JobDetailShell}.tsx`, `RepairShopApp/src/components/work/{ArrivalSelfieBanner,CompletionSelfieBanner}.tsx`, `RepairShopApp/src/screens/receptionist/JobAssignmentScreen.tsx`
  - *Web Hooks:* `admin-panel/src/hooks/useCountUp.ts`
- **Before / After:**
  - Wired `useReducedMotion()` across Mobile overlays, shimmer skeleton loaders, loading states, staggered job cards, job detail feedback strips, and onsite selfie banners so animations collapse immediately when OS reduced motion is active.
  - Removed remaining `.springify()` / `withSpring` entrance scale bounce on `PdfProgressModal`, `ArrivalSelfieBanner`, and `CompletionSelfieBanner`, replacing them with `120–200ms` timing transitions; removed unused `FadeInUp` import in `JobAssignmentScreen.tsx`.
  - Updated Web `useCountUp` to check `prefers-reduced-motion: reduce` and jump directly to `numericTarget`, complementing `globals.css`'s reduced-motion CSS overrides.
- **Verification:**
  - `admin-panel` `npx tsc --noEmit`: `exit 0`.
  - `RepairShopApp` `npm run lint` (`eslint src && tsc --noEmit`): `0` errors (`32` pre-existing warnings), `tsc --noEmit` `exit 0`.


### Phase H — Final Verification, Discovery Docs Update & Report
- **Files Changed:**
  - *Unit Tests & Helpers:* `admin-panel/src/utils/saleLineTotals.ts`, `admin-panel/src/utils/saleLineTotals.test.ts` (strict types in `SaleLineEditor.tsx`)
  - *Viewport & Portal Hygiene:* `admin-panel/src/app/layout.tsx` (removed `maximumScale: 1`), `admin-panel/src/app/feedback/layout.tsx` (`bg-admin-accent` / Gravitas surface tokens)
  - *Playwright Evidence (`ui-ux-discovery/evidence/after/`):* `login-{desktop-1440,tablet-768,mobile-390,forgot-modal-1440}.png`, `reset-password-{desktop-1440,mobile-390}.png`, `feedback-invalid-{desktop-1440,mobile-390}.png`
  - *Discovery Reconciliation:* Updated `ui-ux-discovery/{02_design_system,03_component_library,05_motion_catalog,07_a11y_responsive_perf,08_findings_and_recommendations}.md` and authored `UI_POLISH_REPORT.md`
- **Verification:**
  - `npm run check:ui`: `18/18` WCAG 2.2 AA contrast PASS (`0` failures), `0` raw hex literals, `0` Web touch target hits, `0` Mobile touch target hits.
  - `admin-panel`: `npx tsc --noEmit` `exit 0`; Jest (`publicRoutes.test.ts`, `tokensSync.test.ts`, `saleLineTotals.test.ts`): `3/3` suites (`10/10` tests) passed; targeted ESLint on Phase H files `0` errors / `0` warnings.
  - `RepairShopApp`: `npm run lint` (`eslint src && tsc --noEmit`): `0` errors (`32` pre-existing exhaustive-deps warnings), `tsc --noEmit` `exit 0`.
  - Live Browser & `axe-core` (`http://localhost:3000`): `0` horizontal overflows, `0` uncaught page errors, `0` `axe-core` (`wcag2a`, `wcag2aa`, `wcag21a`, `wcag21aa`, `wcag22aa`) violations across all 7 tested route/viewport pairs, `<Modal>` `Escape` & focus restoration verified, and `@media (prefers-reduced-motion: reduce)` verified at `1e-05s`.