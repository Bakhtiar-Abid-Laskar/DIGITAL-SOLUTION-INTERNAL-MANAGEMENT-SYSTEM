# Phase 7 — Accessibility, Responsive Breakpoints & Performance Audit

> **Evidence Rule:** Every ratio, class, pixel dimension, and runtime observation comes from code inspected in `admin-panel/src` & `RepairShopApp/src` or live Chrome Playwright probes (`1440×900`, `768×1024`, `390×844`) saved in `live_public_metrics.json`. Auth-protected web screens and native iOS/Android binaries are marked `UNVERIFIED` (code-derived).

---

## 1. Accessibility Audit (WCAG 2.2 AA & Mobile Touch Targets)

### 1.1 Contrast & Visual Clarity (Computed in Phase 2 `02_design_system.md`)

| Element / Pair | Ratio | WCAG 2.2 Level AA Status | Impact & Scope |
|---|---|---|---|
| Web primary copy (`#0F172A` on `#FFFFFF`) | `17.85:1` | **PASS** (AAA) | Body, headings, table cells |
| Web secondary copy (`#475569` on `#FFFFFF`) | `7.58:1` | **PASS** (AAA) | Descriptions, subtext |
| Muted label on subtle surface (`#64748B` on `#F1F5F9`) | `4.34:1` | **FAIL** (needs `>=4.5:1`) | Table headers (`thead`), secondary chip labels |
| Web `Button variant="primary"` (`#FFFFFF` on `#6366F1`) | `4.47:1` | **FAIL** (by `0.03`) | Every default web primary CTA at `12–14px` |
| Status Badges (`warning` `#D97706/#FEF3C7` = `2.86:1`; `success` `#059669/#D1FAE5` = `3.32:1`; `accent` `#0284C7/#E0F2FE` = `3.57:1`; `danger` `#DC2626/#FEE2E2` = `3.95:1`) | `2.86:1–3.95:1` | **FAIL** (AA normal text) | All status/priority badges on both Web & Mobile (`Badge.tsx`, `StatusBadge.tsx`, `tokens.ts`) |
| Solid Toast pills (`#FFFFFF` on `#10B981` = `2.54:1`; `#FFFFFF` on `#EF4444` = `3.76:1`) | `2.54:1–3.76:1` | **FAIL** (AA) | Success & error toast banners |
| Borders (`#E2E8F0` on `#FFFFFF`) | `1.23:1` | **FAIL** (`1.4.11 Non-text Contrast`, needs `>=3.0:1` if border is sole input boundary) | `<Input>`, `<Select>`, `<Card>` default borders |

### 1.2 Keyboard Navigation, Semantics & Focus Management (Web `admin-panel/src` — 162 TSX files)

- **Strengths:**
  - `Modal.tsx` (`L124–125, L56–104`): Full `role="dialog"`, `aria-modal="true"`, `Escape` handler, initial focus placement, and `Tab`/`Shift+Tab` focus trap.
  - `Sidebar.tsx` (`L127–210`): Mobile drawer uses `aria-modal="true"` and `Escape` dismissal.
  - `ConfirmationModal.tsx`: Wraps `<dialog open aria-labelledby="modal-title">` with `Escape` + `Tab` focus loop and `min-h-[44px]` buttons.
  - `/feedback/[token]/page.tsx` (`L43–64`): Uses proper `role="radiogroup"`, `aria-checked`, `role="radio"`, `h-11 w-11` (`44×44px`) star buttons, and `role="alert"` error container.
  - `/sales/new/page.tsx` (`L658–677`): Keyboard `ArrowUp`/`ArrowDown`/`Enter` catalog autocomplete navigation.
- **Gaps Found:**
  - **Custom Unmanaged Lightboxes:** `attendance/page.tsx:486–516` renders a `fixed inset-0 z-[9999]` selfie overlay without `role="dialog"`, `aria-modal`, `Escape` dismissal, or focus trap (contrast with `StaffAttendanceDrawer.tsx` which implements `Escape`).
  - **Click-Handler `<div>`s:** `pending-payments/page.tsx:557` (`<div onClick={() => onToggleExpand(group.key)}>`) makes the entire customer accordion header clickable as a `<div>` instead of a native `<button>`, inaccessible via keyboard `Enter`/`Space` unless pressing the separate chevron icon button (`L602`).
  - **Raw `focus:outline-none` without `focus-visible:ring`:** Grep detected `9` instances (`h11MissingFocus: 9`) suppressing focus outlines without a replacement ring (e.g., `/reports/technicians/[id]/page.tsx:516` textarea).
  - **Modals across custom files (`InventoryFormModal`, `PurchaseIntakeModal`, `AddStaffModal`, etc.):** Only **2** files (`Modal.tsx`, `NotificationsDropdown.tsx`) declare `role="dialog"`, and **2** (`Modal.tsx`, `Sidebar.tsx`) declare `aria-modal="true"` — custom standalone overlays skip dialog ARIA roles even when wiring `Escape`.

### 1.3 Touch Targets (`44×44px` / `44dp` Check)

- **Live Chrome Verified on `/login` (`1440px`, `768px`, `390px`):**
  - Password visibility toggle `<button>` (`live_public_metrics.json`): measured **`27 × 27 px`** (`width: 27`, `height: 27`) — fails WCAG 2.2 `2.5.8 Target Size (Minimum)` (`24px` passes AA only marginally; fails `44×44px` comfortable touch target on mobile/tablet).
  - Email `<input>`: measured `50px` tall on desktop, `52.8px` tall on tablet/mobile (passes `>=44px`).
- **Web Table Action Buttons (`admin-panel/src` scan):**
  - `41` occurrences of `h-8 w-8` (`32 × 32 px`) icon action buttons (`/inventory`, `/staff`, `/staff/leaves`, `/customers`, `/jobs`).
  - `22` occurrences of `h-7` (`28 px` tall) compact action buttons (`/materials`, `/pending-payments`, `/attendance`, `/jobs/[id]`).
- **Mobile Touch Targets (`RepairShopApp/src` scan):**
  - **16 files** contain named button/chip styles explicitly sized `<44dp` (e.g., `LoginScreen.tsx` eye/modal icon wrappers `36×36`, `PendingPaymentsScreen.tsx` icon buttons `38×38`, `CustomersScreen.tsx` `38×38`, `JobList.tsx` filter chips, `CameraBarcodeScannerModalMobile.tsx` `manualSubmitBtn`, `SerialSelectionModalMobile.tsx` `cameraBtn`, `PurchaseIntakeScreen.tsx` `stepperBtn` `<24dp`).

### 1.4 Screen Reader & Reduced Motion

- **Mobile `accessibilityLabel` Coverage:** Strong on `LoginScreen`, `UpdateWorkScreen`, and `AppPressable` controls, sparse on icon-only `<AppPressable>` table/card buttons in `Admin`/`Receptionist` secondary screens.
- **Reduced Motion:**
  - **Web:** Excellent global CSS `@media (prefers-reduced-motion: reduce)` reset (`globals.css:94–118`), except `useCountUp` (`requestAnimationFrame` counter in `StatCard`).
  - **Mobile:** **Missing (`0` `useReducedMotion` / `AccessibilityInfo` listeners)** across Reanimated looping animations (`PriorityBadge`, `SkeletonCard`, `JobCard` stagger).

---

## 2. Responsive & Viewport Behavior Matrix

### 2.1 Live Chrome Public Probe (`http://localhost:3000`, Verified `02 Dec 2026`)

| Viewport | Route Tested | Actual Rendered Route | Horizontal Overflow? (`scrollW > clientW`) | `h1` Computed Size / Color | Input Size (`fontSize` / `height`) |
|---|---|---|---|---|---|
| Desktop (`1440×900`) | `/login` | `/login` | `false` (`1440 / 1440`) | `26px / 34.67px`, `Inter`, `rgb(22, 35, 63)` | `14px` / `50px` |
| Tablet (`768×1024`) | `/login` | `/login` | `false` (`768 / 768`) | `26px / 34.67px`, `Inter`, `rgb(22, 35, 63)` | `16px` / `52.8px` |
| Mobile (`390×844`) | `/login` | `/login` | `false` (`390 / 390`) | `24px / 32px`, `Inter`, `rgb(22, 35, 63)` | `16px` / `52.8px` |
| All 3 viewports | `/feedback/probe-invalid-token` | **Redirected to `/login`** | `false` | (Rendered `/login` instead of `/feedback`) | **BUG:** `AuthContext.tsx:55-57` |
| All 3 viewports | `/reset-password` | **Redirected to `/login`** | `false` | (Rendered `/login` instead of `/reset-password`) | **BUG:** `AuthContext.tsx:55-57` |

- **iOS Safari Zoom Prevention Verified (`globals.css:205–208`):** Live computed styles confirm `@media (max-width: 768px)` bumps input `font-size` from `14px` (desktop `1440px`) to **`16px`** (tablet `768px` & mobile `390px`), matching `App.tsx` web input rules.

### 2.2 Code-Derived Breakpoint Behavior (`admin-panel`)

| Breakpoint | Shell Layout | Tables (`DataTable`) | Form Editors (`/sales/new`, `/settings/geofence`) |
|---|---|---|---|
| `< 640px` (`xs` mobile) | Single-column stack, off-canvas `Sidebar` drawer (`w-64`), bottom-aligned mobile modals (`items-end`, `rounded-t-2xl`) | Switches to custom `renderMobileCard` card stack where provided (`jobs`, `sales`, `inventory`, `materials`, `attendance`, `staff`, `staff/leaves`, `pending-payments`) | `/sales/new` switches to stacked card lines (`< lg`), losing catalog autocomplete & serial dropdown; `/settings/geofence` stacks controls above map |
| `640px–767px` (`sm`) | Mobile drawer remains; 2-column form sub-grids activate | Mobile card list (`md:hidden`) | Dialogs center (`sm:items-center sm:rounded-xl`) |
| `768px–1023px` (`md` tablet) | Persistent left `Sidebar` (`w-64` expanded or `w-16` collapsed) | Desktop `<table className="table-fixed">` activates (`md:block`), hiding `lg:` & `xl:` columns | 2-column billing/settings cards |
| `1024px–1279px` (`lg` laptop) | Full `AdminLayout` + `Topbar` | `hideBelow: 'lg'` columns appear (`Payment`, `Cost Rate`, `Source Job`, `Location`) | `/sales/new` switches from stacked mobile editor to `8-col` desktop table |
| `>= 1280px` (`xl` desktop) | Full unclipped workspace | `hideBelow: 'xl'` columns appear (`SKU`, `Min`, `Updated`, `Tax Amt`, `Serial No.`, `Tries`, `Time`) | 12-col split workspace (`5/7` on `/settings/whatsapp`, `4/8` on `/settings/geofence`) |

---

## 3. Perceived & Runtime Performance Notes

- **Optimizations Already Present:**
  1. **Dynamic Code-Splitting (`next/dynamic`, `ssr: false`):** Heavy Recharts (`RevenueChart`, `JobsPieChart`, `TechPerformanceChart`), Leaflet (`GeofenceMap`), and XLSX (`PendingPayments`, `Expenditure`) bundles load lazily with sized skeleton/pulse fallbacks (`h-[280px]`, `h-[580px]`).
  2. **Database-Side Aggregation:** High-volume lists (`inventory_stock_view` + `get_inventory_summary`, `get_purchase_history`, `get_pending_invoices`, `get_job_status_counts`) push filtering & counting to PostgreSQL RPCs/views rather than shipping raw tables to clients.
  3. **Image Caching & Compression:** Web uses `getSignedUrlCached` & `getImageThumbnailUrl` (`sz=w400` thumbnail vs `sz=w1200` zoom); Mobile uses `expo-image` `cachePolicy="disk"`, `compressImage` pre-upload, and tuned `FlatList` windowing (`initialNumToRender: 10–15`, `removeClippedSubviews={true}`).
- **Observed Bottlenecks / Risks:**
  1. **Blocking Font Load on Mobile (`App.tsx:57`):** Mobile delays rendering until all 4 `Inter` weights load; slow cold starts block first paint (`LoadingScreen` doesn't show until root mounts).
  2. **Unpaginated Initial Queries on Some Screens:** `/materials` (`L123`) fetches up to `200` `job_materials` + all `material_allotments` without pagination; `pending-payments` renders all groups at once (`filteredGroups.map`, only auto-collapsing after top 3).
  3. **Export Page vs Full Dataset (`W10 /sales`):** `"Export CSV"` exports only current `20` paginated rows rather than all matching filter rows.

---

## 4. Post-Polish Verification (`02 Dec 2026`, `ui-polish/gravitas`)

- **WCAG 2.2 AA Contrast (`scripts/check-contrast.ts`):** `18/18` token pairs **PASS** (`0` failures).
- **Live Browser & `axe-core` Audit (`http://localhost:3000`, `02 Dec 2026`):**
  - Audited `/login` (`1440×900`, `768×1024`, `390×844`), `/reset-password?code=dummy-token` (`1440×900`, `390×844`), and `/feedback/probe-invalid-token` (`1440×900`, `390×844`) — public routes render directly without redirect (`ISS-01`), **0** horizontal overflow across all viewports, and **0** `axe-core` (`wcag2a`, `wcag2aa`, `wcag21a`, `wcag21aa`, `wcag22aa`) violations.
  - Verified Reset Password `<Modal>` keyboard interaction (`Enter` opens dialog at `opacity: 1`, `Escape` closes dialog and restores focus to `"Forgot password?"`).
- **Touch Targets (`scripts/check-touch-targets.ts`):** `0` Web hits, `0` Mobile hits (`ISS-05`).
- **Reduced Motion & Dialog Accessibility (`ISS-03`, `ISS-06`):** Wrapped attendance selfie lightbox in `<Modal>`, converted Pending Payments accordion header to native `<button aria-expanded>` sibling of `View Ledger`, migrated 9 custom dialogs onto `<Modal>`, wired `useReducedMotion()` on Mobile and `prefers-reduced-motion` on Web `useCountUp`.
- **Parity, Pagination & Loaders (`ISS-04`, `ISS-07`, `ISS-09`):** Extracted responsive `<SaleLineEditor>` with inclusive/exclusive tax parity, added `Export Page` + `Export All` on `/sales`, replaced `window.confirm` on `/materials` with `<ConfirmationModal>`, added pagination on `/materials` (`20`) and `/pending-payments` (`15`), replaced `window.location.href` on `/staff` with `<Link>`, unblocked Mobile font load (`App.tsx`), and replaced plain text loading states on `/sales/[id]` & `/settings/whatsapp` with skeletons.
