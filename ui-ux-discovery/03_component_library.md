# Phase 3: Global Component Library (Web & Mobile)

> Sources: [`admin-panel/src/components/`](file:///d:/Digital%20Solution/admin-panel/src/components/) (`79` TSX files) and [`RepairShopApp/src/components/`](file:///d:/Digital%20Solution/RepairShopApp/src/components/) (`65` TSX files). Domain-specific card/form components used strictly by one page (`jobs/new/*`, `jobs/detail/*`, `expenditure/*`, `salary/*`, `sales/*`, `reports/*`) are cross-referenced here and detailed in full within their respective Phase 4 page entries.

---

## 5.1 Web Core UI Primitives (`admin-panel/src/components/common/*` & `layout/*`)

### W-C01 `Button` — [`Button.tsx`](file:///d:/Digital%20Solution/admin-panel/src/components/common/Button.tsx)
- **Props & Defaults:** `variant`: `'primary' | 'secondary' | 'outline' | 'ghost' | 'danger'` (`'primary'`), `size`: `'sm' | 'md' | 'lg' | 'icon'` (`'md'`), `isLoading?: boolean`, `leftIcon?`, `rightIcon?` (`:5-11, :29`).
- **Dimensions & Spacing:** `sm`: `h-8 px-3 rounded-lg gap-1.5` (`32px`); `md`: `h-10 px-4 rounded-lg gap-2` (`40px`); `lg`: `h-12 px-6 rounded-xl gap-2.5` (`48px`); `icon`: `h-10 w-10 p-0 rounded-lg` (`40×40px`) (`:21-26`).
- **Typography:** `font-medium`, `sm: 12px`, `md: 14px`, `lg: 16px` (`:22-24, :36`).
- **Variants & Colors (`:13-19`):**
  - `primary`: `#6366F1` fill (`bg-admin-accent`), `#FFFFFF` ink, hover `#4F46E5` (`bg-admin-accent-dark`), `shadow-xs`. *(Contrast note: `#FFFFFF` on `#6366F1` is `4.47:1`, just shy of `4.50:1` AA normal text.)*
  - `secondary`: `#F1F5F9` fill, `#0F172A` ink, `1px solid #E2E8F0`, hover `#E2E8F0`.
  - `outline`: `#FFFFFF` fill, `#0F172A` ink, `1px solid #E2E8F0`, hover `#F1F5F9`.
  - `ghost`: transparent fill, `#475569` ink, hover `#F1F5F9` & `#0F172A`.
  - `danger`: `#FEE2E2` fill, `#DC2626` ink, `1px solid rgba(220,38,38,0.2)`.
- **State Matrix:**
  - `default` → `hover` (color shift) → `focus-visible` (`ring-2 ring-admin-accent ring-offset-2`) → `active` (`scale-[0.98]`, `150ms ease-out`) → `disabled` (`opacity-50 pointer-events-none active:scale-100`) → `loading` (`<Loader2 className="h-3.5 w-3.5 animate-spin" />`, `disabled=true`).
- **A11y:** Native `<button>` forwarding refs; used across 21 pages & 22 components.

### W-C02 `Input` — [`Input.tsx`](file:///d:/Digital%20Solution/admin-panel/src/components/common/Input.tsx)
- **Props:** `React.InputHTMLAttributes<HTMLInputElement>` + `error?: boolean` (`:4-6`).
- **Dimensions / Typography:** `h-12 w-full rounded-md px-3 py-2 text-sm` (`48px` height, `6px` radius; forced `16px !important` at `<=768px` via `globals.css:205-208`).
- **Colors / States:** `#FFFFFF` bg, `#0F172A` text, `#64748B` placeholder, `1px solid #E2E8F0` (`border-admin-danger` when `error=true`), focus-visible `ring-2 ring-admin-accent ring-offset-2`, disabled `opacity-50 cursor-not-allowed`, `transition-colors` (`:15-18`).
- **A11y:** Fallback `aria-label` from placeholder/name (`:13`).

### W-C03 `Select` — [`Select.tsx`](file:///d:/Digital%20Solution/admin-panel/src/components/common/Select.tsx)
- **Props:** `React.SelectHTMLAttributes<HTMLSelectElement>` + `error?: boolean` (`:5-7`).
- **Dimensions / Box / Typography:** `h-12 w-full appearance-none rounded-md border bg-white px-3 py-2 pr-10 text-sm text-admin-text-primary`, trailing `<ChevronDown className="h-4 w-4 text-admin-text-muted" />` (`:17-26`).
- **States & A11y:** Same border/focus-visible/error/disabled matrix as `Input`; fallback `aria-label` (`:15`).

### W-C04 `Textarea` — [`Textarea.tsx`](file:///d:/Digital%20Solution/admin-panel/src/components/common/Textarea.tsx)
- **Props:** `React.TextareaHTMLAttributes<HTMLTextAreaElement>` + `error?: boolean` (`:4-6`).
- **Dimensions / States:** `min-h-[80px] w-full rounded-md border bg-white px-3 py-2 text-sm` (`:14`), identical focus-visible/error/disabled states to `Input`.

### W-C05 `Badge`, `StatusBadge`, `PriorityBadge`
- **`Badge`** ([`Badge.tsx`](file:///d:/Digital%20Solution/admin-panel/src/components/common/Badge.tsx)): `inline-flex items-center px-2.5 py-0.5 rounded-full text-xs font-medium tracking-wide transition-colors duration-150`. Variants: `default`/`neutral` (`#F1F5F9`/`#475569`/`#E2E8F0`), `accent` (`#E0F2FE`/`#0284C7`), `success` (`#D1FAE5`/`#059669`), `warning` (`#FEF3C7`/`#D97706`), `danger` (`#FEE2E2`/`#DC2626`).
- **`StatusBadge`** ([`StatusBadge.tsx`](file:///d:/Digital%20Solution/admin-panel/src/components/common/StatusBadge.tsx)) & **`PriorityBadge`** ([`PriorityBadge.tsx`](file:///d:/Digital%20Solution/admin-panel/src/components/common/PriorityBadge.tsx)): Dynamically inject inline `${color}20` fill, `${color}` ink, `${color}40` border from `useAppConfig()` (`:10-19`).

### W-C06 `Card`, `CardHeader`, `CardTitle`, `CardContent`, `SectionCard`, `StatCard`
- **`Card` primitives** ([`Card.tsx`](file:///d:/Digital%20Solution/admin-panel/src/components/common/Card.tsx)): `bg-admin-bg-surface border border-admin-border rounded-lg relative overflow-hidden`; header `p-4 border-b border-admin-border`; title `text-lg font-bold tracking-tight`; content `p-4`.
- **`SectionCard`** ([`SectionCard.tsx`](file:///d:/Digital%20Solution/admin-panel/src/components/common/SectionCard.tsx)): Header title `text-base font-bold`, optional `badge`/`action`, `noPadding` toggle. *(Currently unused in favor of `Card` directly.)*
- **`StatCard`** ([`StatCard.tsx`](file:///d:/Digital%20Solution/admin-panel/src/components/common/StatCard.tsx)): `p-4 border border-admin-border bg-admin-bg-surface`; uppercase label `text-xs font-semibold tracking-wider text-admin-text-muted`, animated count-up `useCountUp(350ms)` value `text-2xl font-bold`, icon chip `h-10 w-10 rounded-lg border` with 7 tones (`primary`, `info`, `success`, `warning`, `danger`, `money`, `neutral`). Interactive (`href` or `onClick`) adds `hover:bg-admin-bg-subtle hover:border-admin-border-strong shadow-xs hover:shadow-card group-hover:scale-105` (`150ms ease-out`).

### W-C07 `DataTable` & `Pagination`
- **`DataTable`** ([`DataTable.tsx`](file:///d:/Digital%20Solution/admin-panel/src/components/common/DataTable.tsx)):
  - States: `isLoading` → `<DataTableSkeleton>`; `isEmpty` → centered `emptyState` (`p-6 sm:p-8`); populated → dual responsive view.
  - `md+`: `<table className="w-full table-fixed text-left text-sm">` (`px-3 py-2.5` cells, `<th scope="col">` uppercase `12px` `#475569` on `#F1F5F9` header, percentage `col.width`, `hideBelow: 'lg' | 'xl'`).
  - `<md`: Stacked card list (`md:hidden divide-y divide-admin-border p-3.5`) via custom `renderMobileCard` or automatic key-value card pairs (`hideOnMobile` filter).
  - Issue: Clickable rows apply `hover:bg-admin-bg-hover cursor-pointer` without `role="button"` or keyboard `Enter`/`Space` handling.
- **`Pagination`** ([`Pagination.tsx`](file:///d:/Digital%20Solution/admin-panel/src/components/common/Pagination.tsx)): `flex-wrap justify-between px-4 py-3 border-t border-admin-border bg-admin-bg-base`; `"Showing X–Y of Z items (Page A of B)"` + `Previous` / `Next` `Button size="sm" variant="outline"`. Returns `null` if `totalPages <= 1 && !totalItems`.

### W-C08 `SearchFilterBar`, `ActiveFiltersBar`, `Tabs`, `PageHeader`
- **`PageHeader`** ([`PageHeader.tsx`](file:///d:/Digital%20Solution/admin-panel/src/components/common/PageHeader.tsx)): `flex-col sm:flex-row justify-between gap-3`, `h1` `text-xl sm:text-2xl font-bold`, `text-sm text-admin-text-secondary` description, wrapping `actions`.
- **`SearchFilterBar`** ([`SearchFilterBar.tsx`](file:///d:/Digital%20Solution/admin-panel/src/components/common/SearchFilterBar.tsx)): `Card` (`p-4 flex-wrap gap-3`), left `<Search size={16} />`, `Input className="pl-9 pr-8 h-10 text-sm"`, clear search `X` (`aria-label="Clear search"`), slot for `<Select>` filters, `Clear Filters` ghost button.
- **`ActiveFiltersBar`** ([`ActiveFiltersBar.tsx`](file:///d:/Digital%20Solution/admin-panel/src/components/common/ActiveFiltersBar.tsx)): `role="region" aria-label="Active filters summary"`, accent count pill (`Filter size={11}`), removable filter chips (`X size={12}`), `Clear all` reset.
- **`Tabs`** ([`Tabs.tsx`](file:///d:/Digital%20Solution/admin-panel/src/components/common/Tabs.tsx)): Renders `<select aria-label="Select tab">` (`h-10`) below `md`, wrapping bottom-bordered tab strip (`border-b-2`, `aria-current="page"`) on `md+`.

### W-C09 Feedback, Empty, Error, Loading & Skeleton Primitives
- **`Toast` & `ToastProvider`** ([`Toast.tsx`](file:///d:/Digital%20Solution/admin-panel/src/components/common/Toast.tsx), [`ToastProvider.tsx`](file:///d:/Digital%20Solution/admin-panel/src/components/common/ToastProvider.tsx)): Fixed bottom-right stack (`bottom-6 right-6 z-50`), `rounded-2xl border backdrop-blur-md shadow-modal animate-scale-in`, auto-dismiss `4500ms` (`7000ms` with action).
- **`EmptyState`** ([`EmptyState.tsx`](file:///d:/Digital%20Solution/admin-panel/src/components/common/EmptyState.tsx)): Centered `py-12`, `48×48px` muted icon, `text-lg font-medium` heading, `text-sm` subtext, optional `action` CTA.
- **`ErrorState`** ([`ErrorState.tsx`](file:///d:/Digital%20Solution/admin-panel/src/components/common/ErrorState.tsx)): `48×48px` `#FEE2E2` circle + `#EF4444` `AlertCircle`, message, `Try Again` outline button.
- **`Skeleton` & `LoadingState`** ([`Skeleton.tsx`](file:///d:/Digital%20Solution/admin-panel/src/components/common/Skeleton.tsx), [`LoadingState.tsx`](file:///d:/Digital%20Solution/admin-panel/src/components/common/LoadingState.tsx)): CSS `.skeleton-pulse` (`1.5s infinite linear` shimmer) with domain skeletons (`StatCardSkeleton`, `StatCardGridSkeleton`, `PageHeaderSkeleton`, `SectionCardSkeleton`, `DataTableSkeleton`, `JobDetailSkeleton`).
- **`ComingSoon`** ([`ComingSoon.tsx`](file:///d:/Digital%20Solution/admin-panel/src/components/common/ComingSoon.tsx)) & **`ProgressBar`** ([`ProgressBar.tsx`](file:///d:/Digital%20Solution/admin-panel/src/components/common/ProgressBar.tsx)): Used in legacy placeholder contexts; `ProgressBar` is currently unimported (`300ms ease-out`).

### W-C10 Modals, Scanners & Progress Dialogs
- **`Modal`** ([`Modal.tsx`](file:///d:/Digital%20Solution/admin-panel/src/components/common/Modal.tsx)): `z-50` `bg-admin-bg-dark/80 backdrop-blur-sm animate-fade-in`; mobile bottom-sheet `rounded-t-2xl` → `sm:rounded-xl` centered (`sm` `max-w-sm` to `full` `max-w-[95vw]`, `max-h-[90vh]`), `animate-scale-in`. Full `role="dialog" aria-modal="true"`, `Escape` close, `Tab` trap, initial autofocus on form field.
- **`ConfirmationModal`** ([`ConfirmationModal.tsx`](file:///d:/Digital%20Solution/admin-panel/src/components/common/ConfirmationModal.tsx)): Native `<dialog open aria-labelledby="modal-title">` `max-w-sm`, `44px` min-height buttons, `Escape` & `Tab` trap, focuses confirm action on open.
- **`PrintProgressModal`** ([`PrintProgressModal.tsx`](file:///d:/Digital%20Solution/admin-panel/src/components/common/PrintProgressModal.tsx)): Dark overlay modal (`z-[9999]`, `rgba(0,0,0,0.72) blur(6px)`, `#1e2030` surface, `#10b981→#22c55e` / `#6366f1→#8b5cf6` glowing bar). Note: no `role="dialog"` or `aria-*`.
- **`CameraBarcodeScannerModal`** ([`CameraBarcodeScannerModal.tsx`](file:///d:/Digital%20Solution/admin-panel/src/components/common/CameraBarcodeScannerModal.tsx)): `4:3` black viewfinder, dashed target reticle, animated laser `scan 2s ease-in-out infinite`, flip camera & error fallback. Missing `role="dialog"`/`Escape` trap.

### W-C11 Web Layout Chrome (`AdminLayout`, `Sidebar`, `Topbar`, `NotificationsDropdown`, `WhatsAppStatusBanner`)
- **`AdminLayout`** ([`AdminLayout.tsx`](file:///d:/Digital%20Solution/admin-panel/src/components/layout/AdminLayout.tsx)): Full-viewport flex row; renders full-shell shimmer during auth load, `Access Denied` / `Account Inactive` centered danger-top-border cards (`border-t-[3px] border-t-admin-danger`), and `p-4 lg:p-6` `<main>`.
- **`Sidebar`** ([`Sidebar.tsx`](file:///d:/Digital%20Solution/admin-panel/src/components/layout/Sidebar.tsx)): `#0F172A` fixed/sticky rail; `w-60` (`240px`) on `xl+` (collapsible to `w-16` / `64px`), auto-rail `w-16` on `md..lg` (`768px–1279px`), off-canvas focus-trapped `role="dialog"` drawer on `<md`. Hides `/staff`, `/reports`, `/expenditure`, `/settings` for receptionists; Settings links to `/settings`.
- **`Topbar`** ([`Topbar.tsx`](file:///d:/Digital%20Solution/admin-panel/src/components/layout/Topbar.tsx)): Floating `h-14` (`56px`) surface bar (`mt-3 mx-4 lg:mx-6 rounded-xl`), mobile menu trigger (`40×40px`), dynamic pathname breadcrumbs, notification bell (`44×44px` + unread red counter), user avatar (`36×36px`) + logout button (`44×44px`) & confirmation popover (`w-56`), polite `sr-only` live region.
- **`NotificationsDropdown`** ([`NotificationsDropdown.tsx`](file:///d:/Digital%20Solution/admin-panel/src/components/layout/NotificationsDropdown.tsx)): `role="dialog"`, `340px`/`420px` popover, `All` / `Unread` / `Important` tabs, 10 category icon schemes, pulsing unread indicator dot.
- **`WhatsAppStatusBanner`** ([`WhatsAppStatusBanner.tsx`](file:///d:/Digital%20Solution/admin-panel/src/components/layout/WhatsAppStatusBanner.tsx)): `role="alert"` bar polling `/api/whatsapp/status` every `45s` (`text-amber-200` / `text-sky-200` on translucent dark tint — contrast issue on light mode!).

### W-C12 Web Domain Modals, Drawers & Charts
| Component | File | Trigger / Usage | Key Anatomy & A11y Note |
|---|---|---|---|
| `PaymentRecordingBox` | [`PaymentRecordingBox.tsx`](file:///d:/Digital%20Solution/admin-panel/src/components/billing/PaymentRecordingBox.tsx) | `JobBillingCard`, `sales/[id]` | `#F1F5F9` container, quick-amount chips (`Exact`, `₹500`, `₹1000`, `₹2000`), settled banner, method `<select>` |
| `StaffAttendanceDrawer` | [`StaffAttendanceDrawer.tsx`](file:///d:/Digital%20Solution/admin-panel/src/components/attendance/StaffAttendanceDrawer.tsx) | `/attendance` | Right slide-over (`max-w-xl animate-slide-in-right`), month pager, 4-tile summary, nested `z-[9999]` selfie preview modal, `Esc` handler |
| `ReassignTechnicianModal` | [`ReassignTechnicianModal.tsx`](file:///d:/Digital%20Solution/admin-panel/src/components/jobs/ReassignTechnicianModal.tsx) | `/jobs`, `/jobs/[id]` | Multi-select tech checklist, locks already-assigned techs if job `Completed`; missing `role="dialog"` |
| `AddStockModal`, `InventoryFormModal`, `PurchaseDetailModal`, `PurchaseIntakeModal`, `StockSerialBackfillModal` | `components/inventory/*` | `/inventory` | Modal sheets (`max-w-md` to `max-w-4xl`), `animate-fade-in`/`scale-in`, 2-step PO intake + hardware/camera barcode scan; `PurchaseDetailModal`/`IntakeModal`/`Backfill` handle `Escape` but lack `role="dialog"` |
| `AddStaffModal`, `EditStaffModal`, `JobTypeFormModal` | `staff/*`, `catalog/*` | `/staff`, `/job-types` | `AddStaffModal` uses accessible `<dialog open>` + Tab trap; `EditStaffModal` & `JobTypeFormModal` use overlay divs |
| `RevenueChart`, `TechPerformanceChart`, `JobsPieChart` | `components/dashboard/*` | `/`, `/reports` | Recharts (`ResponsiveContainer` 100%, `Tooltip`, `Bar` with `radius={[4,4,0,0]}` / `[0,4,4,0]`, `Pie` `innerRadius=60 outerRadius=80`); `JobsPieChart` currently unused |
| `SettingsNav` | [`SettingsNav.tsx`](file:///d:/Digital%20Solution/admin-panel/src/components/settings/SettingsNav.tsx) | `settings/layout.tsx` | Responsive tab bar linking `/settings`, `/settings/geofence`, `/settings/whatsapp` |

---

## 5.2 Mobile Core & Shared Components (`RepairShopApp/src/components/*`)

### M-C01 `AppHeader` — [`AppHeader.tsx`](file:///d:/Digital%20Solution/RepairShopApp/src/components/common/AppHeader.tsx)
- **Layout & Dimensions:** `paddingTop: insets.top`, inner content `height: 56dp`, `paddingHorizontal: 16dp` (`spacing.base`), `1dp` bottom border (`#E2E8F0`), `#FFFFFF` fill + `shadow.card` (`elevation: 2`). Left/Right/Back slots are `44×44dp` (`iconButton`).
- **Typography & Badge:** Centered `h2` (`18px` bold `#0F172A`, or `26×26` logo + title when `isDashboard`), notification red badge (`#EF4444`, `minWidth: 18`, `height: 18`, white `1.5dp` ring, shows `>9 ? '9+' : count` only when `unreadCount > 1`, dot-only for `1`).
- **A11y:** All interactive header buttons set `accessible`, `accessibilityRole="button"`, explicit `accessibilityLabel`.

### M-C02 `Button` & `AppPressable`
- **`Button`** ([`Button.tsx`](file:///d:/Digital%20Solution/RepairShopApp/src/components/common/Button.tsx)): `height: 52dp`, `borderRadius: 10dp` (`radius.md`), `paddingHorizontal: 20dp`; variants: `primary` (`#4F46E5`, white text, `6.29:1`), `secondary` (`transparent`, `1.5dp solid #E2E8F0`, `#0F172A` text), `destructive` (`#EF4444`, white text). Reanimated `withSpring(0.96, SPRING)` on press-in, `withSpring(1, SPRING)` on press-out; `disabled`/`loading` dims to `opacity: 0.5` and swaps text for `<ActivityIndicator size="small" />`. `accessibilityRole="button"`.
- **`AppPressable`** ([`AppPressable.tsx`](file:///d:/Digital%20Solution/RepairShopApp/src/components/common/AppPressable.tsx)): Wrapper applying `opacity: pressed ? activeOpacity (0.7) : 1`.

### M-C03 `BottomSheet`, `ModalShell`, `PdfProgressModal`, `Toast`
- **`BottomSheet`** ([`BottomSheet.tsx`](file:///d:/Digital%20Solution/RepairShopApp/src/components/common/BottomSheet.tsx)): `maxHeight: '80%'`, `borderTopLeft/RightRadius: 14dp`, `48×5dp` drag handle supporting PanResponder swipe-down dismiss (`dy > 100 || vy > 500ms⁻¹`), Reanimated spring (`damping: 26, stiffness: 400`) + backdrop opacity `0.4`.
- **`ModalShell`** ([`ModalShell.tsx`](file:///d:/Digital%20Solution/RepairShopApp/src/components/common/ModalShell.tsx)): `maxHeight: '85%'`, `minHeight: 180dp`, `#F8FAFC` bg, `KeyboardAvoidingView`, Reanimated `SPRING` translateY.
- **`PdfProgressModal`** ([`PdfProgressModal.tsx`](file:///d:/Digital%20Solution/RepairShopApp/src/components/common/PdfProgressModal.tsx)): `maxWidth: 360dp` centered card, `52×52dp` status icon chip, animated width bar (`withTiming 250ms`), error dismiss action.
- **`Toast`** ([`Toast.tsx`](file:///d:/Digital%20Solution/RepairShopApp/src/components/common/Toast.tsx)): Floating top banner (`zIndex: 999999`), slides from `-120` to `insets.top + 12` via Reanimated `SPRING`, auto-hides at `4000ms`. *(Issue: close icon button is `26×26dp` `< 44dp`.)*

### M-C04 Pickers, Forms & Layout Helpers
- **`Dropdown`** ([`Dropdown.tsx`](file:///d:/Digital%20Solution/RepairShopApp/src/components/shared/Dropdown.tsx)) & **`CreatableDropdown`** ([`CreatableDropdown.tsx`](file:///d:/Digital%20Solution/RepairShopApp/src/components/shared/CreatableDropdown.tsx)): `52dp` high `#F1F5F9` trigger box opening modal bottom picker (`52dp` option rows, `44dp` search input).
- **`SegmentedControl`** ([`SegmentedControl.tsx`](file:///d:/Digital%20Solution/RepairShopApp/src/components/shared/SegmentedControl.tsx)): Pill container (`borderRadius: 999`, `#F1F5F9`), `44dp` segments with `accessibilityRole="radio"`.
- **`ScreenScrollView`** ([`ScreenScrollView.tsx`](file:///d:/Digital%20Solution/RepairShopApp/src/components/common/ScreenScrollView.tsx)), **`SectionLabel`**, **`DetailRow`**, **`LineItemTable`**: Standardized scrolling/safe-area inset padding (`useBottomInsetPadding`), uppercase section dividers, key-value rows.

### M-C05 Mobile Dashboards, Job Cards, Badges & Skeletons
- **`RoleDashboard` & `KpiCard`** ([`RoleDashboard.tsx`](file:///d:/Digital%20Solution/RepairShopApp/src/components/shared/RoleDashboard.tsx)): Greeting header + date + workload pill + `54×54dp` avatar; 2-col (`47.5%`) Quick Actions & KPI grid (`3dp` left accent border, `withSpring(0.97)` press feedback).
- **`JobList`** ([`JobList.tsx`](file:///d:/Digital%20Solution/RepairShopApp/src/components/jobs/JobList.tsx)): `44dp` search input + `34dp` height horizontal filter chips (`< 44dp` target height!), pull-to-refresh, Load More pagination, Delivery confirmation `BottomSheet` checking pending payment/invoice state.
- **`JobCard`** ([`JobCard.tsx`](file:///d:/Digital%20Solution/RepairShopApp/src/components/jobs/JobCard.tsx)): `#FFFFFF` card (`3dp` left status stripe, `1.5dp` `#DC2626` border + red dot when Urgent), `FadeInDown.delay(index * 50)` entry + `withSpring(0.97)` press, optional `Mark Delivered` button (`32dp` height `< 44dp`).
- **`JobDetailShell`** ([`JobDetailShell.tsx`](file:///d:/Digital%20Solution/RepairShopApp/src/components/jobs/JobDetailShell.tsx)) & **`JobDetailActions`** ([`JobDetailActions.tsx`](file:///d:/Digital%20Solution/RepairShopApp/src/components/jobs/JobDetailActions.tsx)): Pastel status header (`STATUS_CARD`), inline Visit Type editor (`SegmentedControl`), Onsite PIN status + Admin Override `BottomSheet`, `52dp` Print/WhatsApp/Billing CTAs.
- **`StatusBadge`** ([`StatusBadge.tsx`](file:///d:/Digital%20Solution/RepairShopApp/src/components/jobs/StatusBadge.tsx)) & **`PriorityBadge`** ([`PriorityBadge.tsx`](file:///d:/Digital%20Solution/RepairShopApp/src/components/jobs/PriorityBadge.tsx)): Animated color transition (`400ms` on `StatusBadge`) and infinite `1.0 → 1.06` pulse (`1400ms` cycle) on `Urgent` priority!
- **`SkeletonCard` & `SkeletonList`** ([`SkeletonCard.tsx`](file:///d:/Digital%20Solution/RepairShopApp/src/components/common/SkeletonCard.tsx)): Linear-gradient horizontal shimmer (`1500ms infinite`).
- **`EmptyState`, `ErrorState`, `ErrorBoundary`, `LoadingState`, `ComingSoon`**: Standardized fallback views (`44–52dp` primary recovery buttons).

### M-C06 Hardware, Inventory, Materials, Profile, Billing, Salary & Sales Components
- **Selfie & Scanner:** `SelfieCapture.tsx` (fullscreen front/back camera modal, compression, high-accuracy GPS gate, preview retake/submit), `ArrivalSelfieBanner.tsx` & `CompletionSelfieBanner.tsx` (`FadeInUp.springify()`, `44–48dp` pill buttons), `CameraBarcodeScannerModalMobile.tsx`, `MaterialCameraView.tsx` *(unused)*.
- **Inventory & Materials:** `InventoryRow.tsx` (note: references `shadow.sm` which does not exist in `tokens.ts`, and `26dp` icon buttons), `InventoryFormSheet.tsx` (2-tab bottom sheet), `ProductTypeaheadMobile.tsx`, `SupplierTypeaheadMobile.tsx`, `PurchaseDetailModalMobile.tsx`, `PurchaseIntakeModalMobile.tsx`, `SerialSelectionModalMobile.tsx`, `AddMaterialModal.tsx`, `AllottedMaterialsCard.tsx`, `MaterialList.tsx` (`36dp` delete icon), `MaterialUsageModal.tsx`, `TechnicianPicker.tsx`.
- **Profile:** `ProfileInfoCard.tsx` (`96×96dp` avatar + `30×30dp` pencil badge `< 44dp`), `ProfilePasswordCard.tsx`, `PhotoPickerModal.tsx`.
- **Domain Feature Component Groups:**
  - `components/billing/`: `BillingFormCards.tsx`, `ItemizedBillTable.tsx`, `ItemizedBillTotals.tsx`, `PaymentRecordingBox.tsx` (mirroring Web's quick-cash pills & balance math).
  - `components/customers/`: `CustomerLedgerView.tsx` (`1,241L`), `CustomerTypeaheadMobile.tsx`.
  - `components/salary/`: `SalaryHeroCard.tsx`, `SalaryBreakdownCard.tsx`, `SalaryRatesCard.tsx`, `SalaryAttendanceSummary.tsx`, `SalaryHistoryList.tsx`, `LeaveApplicationCard.tsx`, `LeaveHistoryList.tsx`.
  - `components/sales/`: `SaleCustomerForm.tsx`, `SaleItemsList.tsx`, `SalePaymentForm.tsx`, `SaleSuccessCard.tsx`.


---

## 5.3 Post-Polish Component Updates (`ui-polish/gravitas`, `02 Dec 2026`)
- **Web Primitives & Modals (`6ee074b`, `91486af`, `b9dd4fc`):**
  - Standardized `Button` (`#4F46E5` primary, `8px` radius, flat press, `min-h-[44px]` mobile touch target), `Input`/`Select`/`Textarea` (`40px` desktop / `44px` touch, `3.46:1` borders, inline label/helper/error with `role="alert"`), AA `Badge`/`StatusBadge`/`PriorityBadge`, flat `12px` `Card`/`StatCard`, unblurred `Toast` (`role="status"`), keyboard-accessible `<DataTable>`, and **9 domain modals** migrated to `<Modal>` (`role="dialog"`, `aria-modal`, Escape, Tab focus trap, focus restoration).
  - Extracted responsive `<SaleLineEditor>` (`admin-panel/src/components/sales/SaleLineEditor.tsx`) sharing catalog typeahead, `SerialSelectionDropdown`, inclusive/exclusive `computeSaleLineTotals` (`admin-panel/src/utils/saleLineTotals.ts`), and editable Line Total across mobile/tablet and desktop (`ISS-04`).
  - Grouped `Sidebar` into 4 sections with `56px` docked `Topbar`, static notification indicator dot, and AA `WhatsAppStatusBanner`.
- **Mobile Primitives (`6ee074b`, `91486af`, `12d0134`, `f22cc80`):**
  - Replaced scale-spring bounce on `Button`, `JobCard`, `RoleDashboard` `QuickActionTile`/`KpiCard`, `PdfProgressModal`, and onsite selfie banners with flat opacity feedback and `120–200ms` timing; removed infinite Urgent pulse on `PriorityBadge`; replaced broken `(shadow as any).sm` in `InventoryRow.tsx` with `...shadow.card`; standardized `>=44dp` close/action/chip targets and unified `CustomTabBar` to `#4F46E5`.