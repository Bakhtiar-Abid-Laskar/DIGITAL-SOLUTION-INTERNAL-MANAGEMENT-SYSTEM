# Phase 1: Product Recon & Route Inventory

---

## 1. Sources, Method & Limitations

### Available Sources
1. **Complete Codebase (`d:\Digital Solution`):**
   - **Web App (`admin-panel/`):** Next.js App Router source (`src/app/**`, `src/components/**`, `src/app/globals.css`, `package.json`, `next.config.ts`).
   - **Mobile App (`RepairShopApp/`):** Expo React Native source (`src/screens/**`, `src/components/**`, `src/navigation/**`, `src/tokens.ts`, `App.tsx`, `app.json`, `package.json`).
   - **Shared Design & Domain Package (`packages/shared/` & `RepairShopApp/src/lib/shared/`):** `badgeConfig.ts`, `jobDetailPermissions.ts`, `jobCardTemplate.ts`, `formatCurrency.ts`, `whatsappTemplates.ts`.
   - **Backend Printable Templates (`supabase/functions/generate-invoice/`):** `index.ts` and `svgTemplate.ts` rendering SVG-in-HTML invoices/receipts/sales slips.
2. **Live Local Server (`http://localhost:3000`):**
   - Running Next.js `16.2.12` dev server (`HTTP 200` confirmed on `/login` and `/api/feedback`). Used for unauthenticated public routes (`/login`, `/reset-password`, `/feedback/[token]`).
3. **Production URL Reference:** `https://internalmanagement.digitalsolution.cc`.

### Scope & Verification Constraints
- **No Figma file** exists in the workspace; design tokens and measurements are extracted directly from CSS/Tailwind v4 theme variables (`globals.css`), mobile `tokens.ts`, component TSX styles, and live DOM/computed checks where accessible without auth.
- **No unauthenticated access to `(admin)` routes or Mobile runtime:** Auth-gated routes (`/` dashboard, `/jobs`, `/inventory`, etc.) and native device runtime (Android APK UI) are documented from exact source TSX/StyleSheet/CSS declarations; runtime browser computed pixel values on auth-gated web screens and live Expo mobile renders are marked `UNVERIFIED` (code-derived).
- **Read-only discovery:** No product source files are modified during this audit.

---

## 2. Product Summary & Tech Stack

### 2.1 Product Summary
- **Product Name:** Digital Solution — RepairShop Service Management System.
- **Purpose:** End-to-end operations platform for an electronics/IT repair shop and counter POS business, handling customer repair intake, technician dispatch, onsite check-in/out selfies + completion PIN verification, spare-parts inventory & purchase orders, GST invoicing & PDF/print delivery, staff attendance with GPS geofencing, monthly payroll, expenditure ledger, and WhatsApp/push notifications + customer feedback ratings.
- **Audience & Roles:**
  1. **Admin:** Full financial, operational, payroll, inventory, reports, staff, geofence, and WhatsApp gateway control (Web + Mobile).
  2. **Receptionist:** Customer intake, job creation/assignment, counter POS sales, billing/invoicing, self-attendance (Web operational subset + Mobile).
  3. **Technician:** Field & bench repair execution, assigned jobs, onsite arrival/completion selfies, customer completion PIN verification, material logging, self-attendance, personal rating metrics (Mobile).
  4. **Customer (External Public):** Tokenized feedback/star-rating portal (`/feedback/[token]`) and WhatsApp notifications.
- **UI Personality & Tone:** Functional, utilitarian operational SaaS. Light-mode high-clarity slate/indigo enterprise aesthetic with crisp 1px `#E2E8F0` borders, dark `#0F172A` navigation chrome (sidebar on web, deep navy header/accent accents on mobile), tabular monetary figures (`₹` INR), semantic status pills, and direct action-first microcopy.

### 2.2 Tech & Styling Stack (Verified from Package & Config Files)

| Layer | Web (`admin-panel/`) | Mobile (`RepairShopApp/`) |
|---|---|---|
| **Framework** | Next.js `^16.2.9` (`App Router`), React `19.1.0` (`package.json:22-24`) | Expo `~54.0.0`, React Native `0.81.6`, React `19.1.4` (`package.json:16,35-37`) |
| **Navigation** | Next.js App Router (`src/app/(admin)/**`, nested `settings/layout.tsx`) | React Navigation v7 (`native-stack`, `stack`, `bottom-tabs`) with custom `CustomTabBar` (`src/navigation/*`) |
| **Styling** | Tailwind CSS v4 (`@tailwindcss/postcss`, `@import "tailwindcss";` + `@theme` CSS variables in `src/app/globals.css:1-64`), `clsx` + `tailwind-merge` (`src/lib/utils.ts`) | React Native `StyleSheet` + centralized JS design token module `src/tokens.ts` + `expo-linear-gradient` + web focus CSS injection in `App.tsx:21-44` |
| **Component System** | Custom in-house primitives (`src/components/common/*`: `Card`, `Button`, `DataTable`, `Modal`, `Badge`, `Input`, `Select`, `Tabs`, `Toast`, `Pagination`, `Skeleton`, `EmptyState`, etc.) — **no third-party UI kit** | Custom in-house primitives (`src/components/common/*`: `BottomSheet`, `Button`, `Badge`, `ModalShell`, `AppPressable`, `FloatingLabelInput`, `Toast`, `SkeletonCard`, etc.) + native `@react-native-community/datetimepicker` |
| **Animation** | Pure CSS transitions & CSS `@keyframes` (`fade-in`, `scale-in`, `slide-in-right`, `shimmer`, `shake` in `globals.css:67-91`) + `transition-*` utility classes | React Native `Animated` API (`Toast`, `BottomSheet`, `SplashOverlay` / `LoadingScreen`), `react-native-reanimated` `~4.1.1` installed (`package.json:39`) |
| **Icons & Charts** | `lucide-react` `^0.344.0`, `recharts` `^3.9.1` | `lucide-react-native` `^1.23.0`, `react-native-svg` `15.15.5` |
| **Maps / Hardware** | `leaflet` `^1.9.4` + `react-leaflet` `^5.0.0` (OpenStreetMap + Nominatim search) | `expo-camera`, `expo-image-picker`, `expo-location`, `expo-print`, `expo-sharing`, `expo-notifications`, `expo-image` |
| **Fonts** | Google Fonts `Inter` (`next/font/google`, `--font-inter`, `display: "swap"`) + `--font-mono: var(--font-jetbrains-mono)` (`layout.tsx:3-11`, `globals.css:4-5`) | `@expo-google-fonts/inter` (`400Regular`, `500Medium`, `600SemiBold`, `700Bold` preloaded in `App.tsx:13-57`) + system `monospace`/`Menlo` fallback |
| **Data / Realtime** | `@supabase/supabase-js` `^2.45.4`, `@tanstack/react-query` `^5.102.8`, `socket.io-client` `^4.8.4` | `@supabase/supabase-js` `^2.45.4`, `@tanstack/react-query` `^5.101.3`, `expo-secure-store` |

---

## 3. Complete Route, Screen & Surface Inventory

### 3.1 Web Routes (`admin-panel/src/app` — 25 Routes)

| # | Route / URL | Page Name | Purpose | Auth Required | Layout Used | Key Components | Linked From | Links To | Status |
|---|---|---|---|---|---|---|---|---|---|
| W1 | `/login` | Staff Sign In | Email/password authentication for Admin & Receptionist | No (redirects if signed in) | Root `layout.tsx` | `AuthContext`, `Input`, `Button`, branded card | Unauthenticated redirect, Topbar sign-out | `/`, `/reset-password` | done |
| W2 | `/reset-password` | Password Recovery | Set new password from Supabase recovery token link | No (recovery session) | Root `layout.tsx` | `Input`, `Button`, password strength cues | `/login` / recovery email | `/login` | done |
| W3 | `/feedback/[token]` | Customer Service Feedback | Public single-use star ratings for technician(s) & repair + optional review & Google link | No (tokenized 256-bit SHA-256 link) | `feedback/layout.tsx` | `StarPicker`, honeypot input, `api/feedback` | WhatsApp feedback message | Google Review URL | done |
| W4 | `/` | Overview Dashboard | KPI metrics, 7-day revenue bar chart, job status pie chart, top technician leaderboard & quick stats | Admin, Receptionist | `AdminLayout` | `PageHeader`, `StatCard`, `RevenueChart`, `JobsPieChart`, `TechPerformanceChart`, `DataTable` | Sidebar `Overview` | `/jobs`, `/jobs/new`, `/sales/new`, `/pending-payments`, `/inventory` | done |
| W5 | `/jobs` | Jobs Directory | Searchable, filterable repair jobs list with status tabs, priority badges, assignee & actions | Admin, Receptionist | `AdminLayout` | `PageHeader`, `SearchFilterBar`, `DataTable`, `StatusBadge`, `PriorityBadge`, `ReassignTechnicianModal`, `Pagination` | Sidebar `Jobs`, Overview | `/jobs/new`, `/jobs/[id]` | done |
| W6 | `/jobs/new` | Create New Job | Multi-card repair intake form with customer typeahead, device/issue specs, service catalog, technician assignment & job card print | Admin, Receptionist | `AdminLayout` | `CustomerInfoCard`, `DeviceIssueCard`, `ServiceCatalogCard`, `AssignmentCard`, `JobSuccessCard`, `CameraBarcodeScannerModal` | Sidebar/Jobs `+ New Job`, Overview | `/jobs/[id]`, `/jobs` | done |
| W7 | `/jobs/[id]` | Job Detail & Billing | Complete job workspace: metadata, notes, materials allotment/reconciliation, onsite selfies/PIN override, billing/invoice, print job card | Admin, Receptionist | `AdminLayout` | `JobInfoCard`, `JobConfigCard`, `JobNotesCard`, `JobMaterialsCard`, `OnsiteDetailsCard`, `JobBillingCard`, `MaterialReconciliationModal`, `PrintProgressModal` | `/jobs`, Topbar notifications | `/jobs`, `/pending-payments`, `/sales` | done |
| W8 | `/customers` | Customers & Ledger | Customer directory, edit details, per-customer repair/sales history & outstanding ledger export | Admin, Receptionist | `AdminLayout` | `DataTable`, `CustomerLedgerTab`, `Modal`, `SearchFilterBar` | Sidebar `Customers` | `/jobs/[id]`, `/sales/[id]` | done |
| W9 | `/job-types` | Service & Job Types Catalog | Manage repair service catalog categories, default charges & active status | Admin, Receptionist (read/admin edits) | `AdminLayout` | `DataTable`, `JobTypeFormModal`, `ConfirmationModal` | Sidebar `Job Types` | — | done |
| W10 | `/sales` | Counter Sales History | POS direct sales directory with payment status, search & invoice generation | Admin, Receptionist | `AdminLayout` | `DataTable`, `Badge`, `SearchFilterBar`, `Pagination` | Sidebar `Sales` | `/sales/new`, `/sales/[id]` | done |
| W11 | `/sales/new` | New Counter POS Sale | Barcode/product typeahead, serial selection, cart builder, GST breakdown & instant WhatsApp/print receipt | Admin, Receptionist | `AdminLayout` | `ProductTypeahead`, `SerialSelectionDropdown`, `CustomerTypeahead`, `CameraBarcodeScannerModal`, `PrintProgressModal` | Sidebar/Sales `+ New Sale` | `/sales/[id]`, `/sales` | done |
| W12 | `/sales/[id]` | Counter Sale Detail | Line items, payment history/installments, PDF invoice generation & WhatsApp resend | Admin, Receptionist | `AdminLayout` | `Card`, `DataTable`, `PaymentRecordingBox`, `PrintProgressModal` | `/sales`, `/pending-payments` | `/sales`, `/pending-payments` | done |
| W13 | `/pending-payments` | Pending Payments & Collections | Unpaid/partial invoices across jobs & sales, installment recording, bulk/individual WhatsApp reminders | Admin, Receptionist | `AdminLayout` | `StatCard`, `DataTable`, `PaymentRecordingBox`, `SearchFilterBar` | Sidebar `Pending Payments`, Overview | `/jobs/[id]`, `/sales/[id]` | done |
| W14 | `/materials` | Allotted Materials | Audit trail of spare parts allotted to jobs/technicians, reconciliation status & inventory deductions | Admin, Receptionist | `AdminLayout` | `DataTable`, `SearchFilterBar`, `StatusBadge`, `Pagination` | Sidebar `Allotted Materials` | `/jobs/[id]`, `/inventory` | done |
| W15 | `/inventory` | Inventory & Purchase History | Unified stock view (`inventory_stock_view`), low-stock alert banner, serial backfill, Purchase History tab & PO intake | Admin, Receptionist | `AdminLayout` | `Tabs`, `DataTable`, `InventoryFormModal`, `AddStockModal`, `PurchaseIntakeModal`, `PurchaseDetailModal`, `StockSerialBackfillModal`, `PurchaseHistoryTab` | Sidebar `Inventory`, Overview | `/materials` | done |
| W16 | `/attendance` | Staff Attendance Log | Daily check-in/out logs, GPS/geofence verification status, selfie viewer, anomaly flags & per-staff drawer | Admin, Receptionist | `AdminLayout` | `DataTable`, `StaffAttendanceDrawer`, `Badge`, `SearchFilterBar` | Sidebar `Attendance`, Notifications | `/staff` | done |
| W17 | `/staff` | Staff Directory | Staff accounts list, role assignment, approve/block toggle, create/edit staff & leave shortcut | Admin | `AdminLayout` | `DataTable`, `AddStaffModal`, `EditStaffModal`, `ConfirmationModal` | Sidebar `Staff` | `/staff/leaves` | done |
| W18 | `/staff/leaves` | Leave Requests Management | Approve/reject staff leave applications with status filters & audit notes | Admin | `AdminLayout` | `LeaveManagement`, `DataTable`, `Tabs`, `ConfirmationModal` | `/staff`, Notifications | `/staff` | done |
| W19 | `/reports` | Reports & Technician Performance | Operational/financial reports, CSV exports, technician performance leaderboard & star breakdown | Admin | `AdminLayout` | `TechnicianPerformanceSection`, `StatCard`, `DataTable`, Recharts charts | Sidebar `Reports` | `/reports/technicians/[id]` | done |
| W20 | `/reports/technicians/[id]` | Technician Performance Detail | Single technician scorecard, 6-month trend, review log, low-rating resolution & admin response drawer/modal | Admin | `AdminLayout` | `TechnicianPerformanceSection` detail views, trend chart, `Modal`, `Badge` | `/reports` | `/reports`, `/jobs/[id]` | done |
| W21 | `/salary` | Payroll & Salary Management | Staff daily/OT rates, bonuses, advance salary recording, holiday calendar & monthly payroll runs | Admin | `AdminLayout` | `PayrollRunPanel`, `SalaryCalculatorForm`, `SalaryBreakdownCard`, `StaffRateForm`, `AdvanceSalaryForm`, `BonusForm`, `HolidayCalendarForm` | Sidebar `Salary` | `/expenditure` | done |
| W22 | `/expenditure` | Shop Expenditure Ledger | Expense categories, entry creation, summary metrics & searchable ledger table | Admin | `AdminLayout` | `ExpenditureSummaryCards`, `ExpenditureForm`, `ExpenditureTable`, `ConfirmationModal` | Sidebar `Expenditure`, Notifications | `/salary` | done |
| W23 | `/settings` | System Settings Hub | Settings modules launcher (`Geofence`, `WhatsApp`), profile/password update, shop preferences, web push test, env/Drive info | Admin (layout nav), Receptionist (`UNVERIFIED` role guard) | `AdminLayout` + `settings/layout.tsx` (`SettingsNav`) | `SettingsNav`, module cards, `Card`, `Input`, `Button`, `Badge` | Sidebar `Settings` | `/settings/geofence`, `/settings/whatsapp` | done |
| W24 | `/settings/geofence` | Geofence & Attendance Zone | Interactive Leaflet OSM map pin, address search, browser GPS, manual lat/lng, radius slider + presets | Admin | `AdminLayout` + `settings/layout.tsx` (`SettingsNav`) | `SettingsNav`, `GeofenceMap`, `PageHeader`, `Badge`, `Button` | `SettingsNav`, `/settings` | `/settings`, `/settings/whatsapp` | done |
| W25 | `/settings/whatsapp` | WhatsApp Gateway & Outbox | Baileys QR/8-char pairing session, master/per-event notification toggles, Google review URL, test send & outbox log | Admin | `AdminLayout` + `settings/layout.tsx` (`SettingsNav`) | `SettingsNav`, `DataTable`, role="switch" toggles, `ConfirmationModal` | `SettingsNav`, `/settings`, `WhatsAppStatusBanner` | `/settings`, `/settings/geofence` | done |

### 3.2 Mobile App Screens (`RepairShopApp/src/screens` — 38 Files)

| # | Navigator Route Name(s) | Screen File | Role / Access | Purpose | Layout / Shell | Key Components | Linked From | Links To | Status |
|---|---|---|---|---|---|---|---|---|---|
| M1 | `Loading` (conditional root) | `shared/LoadingScreen.tsx` | All | Branded animated boot & session hydration screen | Fullscreen gradient/surface | `Image`, `ActivityIndicator` / Animated pulse | App launch | `Auth`, `Inactive`, role root | done |
| M2 | `Auth` | `auth/LoginScreen.tsx` | Unauthenticated | Staff mobile login with email/password & recovery link | `SafeAreaView` scroll | `FloatingLabelInput`, `Button`, branding header | Root / Sign out | Role root, `ResetPassword` | done |
| M3 | `ResetPassword` | `auth/ResetPasswordScreen.tsx` | Recovery deep link | Password reset completion on mobile | `SafeAreaView` scroll | `FloatingLabelInput`, `Button` | Deep link / Login | `Auth` | done |
| M4 | `Inactive` | `shared/InactiveUserScreen.tsx` | Blocked / Pending Approval | Holds inactive/pending accounts with refresh & sign-out | Centered card | `ErrorState`, `Button` | Root auth gate | `Auth` | done |
| M5 | `Dashboard` (`Overview`) | `admin/OverviewScreen.tsx` | Admin | Revenue, active jobs, low stock, attendance summary & quick links to modules | `AdminTabs` + `SafeAreaView` | `ScreenHeader`, `KpiCard`, `MetricStrip`, quick-nav grid | `AdminTabs` tab 1 | `Reports`, `Users`, `Salary`, `Expenditure`, `PendingPayments`, `Attendance`, `StaffAttendanceOverview`, `AllottedMaterialsScreen`, `PurchaseIntake`, `Customers`, `Notifications`, `Profile` | done |
| M6 | `Jobs` | `admin/AdminJobsScreen.tsx` | Admin | All jobs list with search, status chips & tap to detail | `AdminTabs` | `ScreenHeader`, `JobList`, `SearchBar`, `FilterChips` | `AdminTabs` tab 2 | `AdminJobDetail` | done |
| M7 | `AdminJobDetail` / `JobDetail` | `admin/AdminJobDetailScreen.tsx` | Admin | Full job view + billing, reassign tech, visit type edit, PIN override, PDF share | `AdminStack` | `JobDetailShell` | `AdminJobsScreen`, Notifications | `Billing`, `JobAssignment` | done |
| M8 | `Users` | `admin/StaffScreen.tsx` | Admin | Staff list, active/block approval toggles | `AdminStack` | `ScreenHeader`, staff cards, `Badge` | `OverviewScreen` | `AdminCreateStaff` | done |
| M9 | `AdminCreateStaff` | `admin/AdminCreateStaffScreen.tsx` | Admin | Create new staff auth user & role | `AdminStack` | `ScreenHeader`, `FloatingLabelInput`, `Dropdown`, `Button` | `StaffScreen` | `Users` | done |
| M10 | `StaffAttendanceOverview` | `admin/StaffAttendanceOverviewScreen.tsx` | Admin | Team attendance overview by date, selfie preview & geofence indicators | `AdminStack` | `ScreenHeader`, attendance list, `Image` modal | `OverviewScreen` | — | done |
| M11 | `Reports` | `admin/ReportsScreen.tsx` | Admin | Financial & operational analytics + technician rating leaderboard | `AdminStack` | `ScreenHeader`, `KpiCard`, leaderboard bars | `OverviewScreen` | — | done |
| M12 | `Salary` | `admin/SalaryScreen.tsx` | Admin | Admin payroll summary & payouts overview | `AdminStack` | `ScreenHeader`, `Card`, `Badge` | `OverviewScreen` | — | done |
| M13 | `Expenditure` | `admin/ExpenditureScreen.tsx` | Admin | Log & review shop expenses on mobile | `AdminStack` | `ScreenHeader`, expense form/list, `BottomSheet` | `OverviewScreen` | — | done |
| M14 | `PurchaseIntake` | `admin/PurchaseIntakeScreen.tsx` | Admin | Full-screen PO intake workflow (`PurchaseIntakeModalMobile` wrapper) | `AdminStack` | `PurchaseIntakeModalMobile` | `OverviewScreen`, `InventoryScreen` | `Inventory` | done |
| M15 | `Dashboard` | `receptionist/DashboardScreen.tsx` | Receptionist | Today's intake summary, quick actions, active jobs, pending payments & attendance prompt | `ReceptionistTabs` | `ScreenHeader`, `KpiCard`, quick action cards | `ReceptionistTabs` tab 1 | `CustomerIntake`, `NewSaleScreen`, `Billing`, `InventoryScreen`, `Customers`, `AnalyticsScreen`, `PendingPayments`, `AllottedMaterialsScreen`, `Notifications`, `Profile` | done |
| M16 | `JobList` (`Jobs` tab) | `receptionist/JobListScreen.tsx` | Receptionist | Job directory with status filters & search | `ReceptionistTabs` > `ReceptionistJobsStack` | `ScreenHeader`, `JobList` | `ReceptionistTabs` tab 2 | `JobDetail`, `CustomerIntake` | done |
| M17 | `JobDetail` | `receptionist/JobDetailScreen.tsx` | Receptionist | View job, assign tech, print receipt, WhatsApp ready link, navigate to billing | `ReceptionistStack` / `JobsStack` | `JobDetailShell` | `JobListScreen`, Dashboard | `Billing`, `JobAssignment` | done |
| M18 | `CustomerIntake` | `receptionist/CustomerIntakeScreen.tsx` | Admin, Receptionist | Multi-section new repair intake with customer typeahead, service type, tech assignment & thermal/A4 receipt print | `AdminStack` / `ReceptionistStack` | `ScreenHeader`, `FloatingLabelInput`, `CreatableDropdown`, `BarcodeScanner` | Quick Actions FAB, Dashboard | `JobDetail` | done |
| M19 | `JobAssignment` | `receptionist/JobAssignmentScreen.tsx` | Admin, Receptionist | Assign or reassign primary/secondary technicians to a job | `AdminStack` / `ReceptionistStack` | `ScreenHeader`, tech selection cards, `Button` | `JobDetail` | Back | done |
| M20 | `Billing` | `receptionist/BillingScreen.tsx` | Admin, Receptionist | Calculate `(parts + labour) * (1 + tax/100) - discount`, finalize invoice, collect payment, generate PDF | `AdminStack` / `ReceptionistStack` | `ScreenHeader`, `Card`, `FloatingLabelInput`, `PdfProgressModal` | `JobDetail`, Dashboard | `PendingPayments` | done |
| M21 | `Customers` | `receptionist/CustomersScreen.tsx` | Admin, Receptionist | Searchable customer directory & job/sale counts | `AdminStack` / `ReceptionistStack` | `ScreenHeader`, `SearchBar`, customer cards | Dashboard / Overview | — | done |
| M22 | `AnalyticsScreen` | `receptionist/AnalyticsScreen.tsx` | Receptionist | Operational summary cards (non-salary) for reception | `ReceptionistStack` | `ScreenHeader`, `KpiCard` | `DashboardScreen` | — | done |
| M23 | `NewSaleScreen` | `receptionist/NewSaleScreen.tsx` | Admin, Receptionist | Mobile POS sale with product search, barcode scan, serial picking & instant invoice PDF | `AdminStack` / `ReceptionistStack` | `ScreenHeader`, `CameraBarcodeScannerModalMobile`, `SerialSelectionModalMobile`, `PdfProgressModal` | Quick Actions FAB, Dashboard | `SaleDetail` | done |
| M24 | `Dashboard` | `technician/TechnicianDashboardScreen.tsx` | Technician | Active queue counts, performance score card, attendance status & urgent jobs | `TechnicianTabs` tab 1 | `ScreenHeader`, `KpiCard`, urgency banner | `TechnicianTabs` | `MyJobs`, `UpdateWork`, `TechnicianReports`, `Notifications`, `Profile`, `AllottedMaterialsScreen` | done |
| M25 | `MyJobsList` (`Jobs` tab) | `technician/MyJobsScreen.tsx` | Technician | Technician's assigned jobs ONLY with status filter chips | `TechnicianTabs` > `TechnicianJobsStack` | `ScreenHeader`, `JobList` | `TechnicianTabs` tab 2 | `UpdateWork`, `OnsiteVisit` | done |
| M26 | `OnsiteVisit` | `technician/OnsiteVisitScreen.tsx` | Technician | Onsite arrival / departure camera selfie + high-accuracy GPS capture + Drive/Storage upload | `TechnicianStack` / `JobsStack` | `ScreenHeader`, camera preview, GPS card | `MyJobsScreen`, `UpdateWorkScreen` auto-redirect | `UpdateWork` | done |
| M27 | `UpdateWork` | `technician/UpdateWorkScreen.tsx` | Technician | Job execution: arrival/completion selfie banners, work notes, materials, customer 6-digit completion PIN send/verify, status update | `TechnicianStack` / `JobsStack` | `JobDetailShell`, `ArrivalSelfieBanner`, `CompletionSelfieBanner`, `MaterialUsageModal`, `AddMaterialModal`, `Dropdown` | `MyJobsScreen`, Notifications | `OnsiteVisit` | done |
| M28 | `TechnicianReports` | `technician/TechnicianReportsScreen.tsx` | Technician | Personal customer ratings summary & monthly score history via `get_technician_performance_stats` | `TechnicianStack` | `ScreenHeader`, rating breakdown bars | `TechnicianDashboardScreen` | — | done |
| M29 | `AllottedMaterials` | `technician/AllottedMaterialsScreen.tsx` | Technician | View parts allotted to technician's own assigned jobs | `TechnicianJobsStack` | `ScreenHeader`, material cards | `TechnicianDashboardScreen` | `UpdateWork` | done |
| M30 | `Attendance` | `shared/AttendanceScreen.tsx` | Admin, Receptionist, Technician | Front-camera selfie + high-accuracy GPS check-in/out + 30-day history & leave request sheet | Tabs & Stacks | `ScreenHeader`, camera flow, `BottomSheet`, attendance list | Bottom tabs / Overview | — | done |
| M31 | `Inventory` / `InventoryScreen` | `shared/InventoryScreen.tsx` | Admin, Receptionist | Unified Stock & Purchase History tabs powered by `inventory_stock_view`, low stock badges, serial backfill | `AdminTabs` / Stacks | `ScreenHeader`, `InventoryFormSheet`, `PurchaseIntakeModalMobile`, `PurchaseDetailModalMobile`, `SerialSelectionModalMobile` | `AdminTabs` tab 5, Dashboards | `PurchaseIntake` | done |
| M32 | `Sales` / `SalesList` | `shared/SalesListScreen.tsx` | Admin, Receptionist | Counter POS sales list with status chips & search | `AdminTabs` / Stacks | `ScreenHeader`, `SearchBar`, sales cards | `AdminTabs` tab 4, Dashboards | `SaleDetail`, `NewSaleScreen` | done |
| M33 | `SaleDetail` | `shared/SaleDetailScreen.tsx` | Admin, Receptionist | Counter sale line items, payments, WhatsApp/PDF invoice share | `AdminStack` / `ReceptionistStack` | `ScreenHeader`, `Card`, `PdfProgressModal` | `SalesListScreen`, `NewSaleScreen` | — | done |
| M34 | `PendingPayments` | `shared/PendingPaymentsScreen.tsx` | Admin, Receptionist | Unpaid/partial jobs & sales collection screen with WhatsApp reminder trigger | `AdminStack` / `ReceptionistStack` | `ScreenHeader`, `Card`, payment sheet | Overview, Dashboards | `Billing`, `SaleDetail` | done |
| M35 | `AllottedMaterialsScreen` | `shared/AllottedMaterialsScreen.tsx` | Admin, Receptionist | Shop-wide allotted materials tracker | `AdminStack` / `ReceptionistStack` | `ScreenHeader`, material cards | Overview, Dashboards | `JobDetail` | done |
| M36 | `Notifications` | `shared/NotificationsScreen.tsx` | All | In-app notification inbox with unread indicator & deep navigation | All Stacks | `ScreenHeader`, list items | Header bell icon | Job/Payment screens | done |
| M37 | `Profile` / `ProfileScreen` | `shared/ProfileScreen.tsx` | All | User profile, avatar upload (`PhotoPickerModal`), password/device push status, sign-out | All Stacks | `ScreenHeader`, `PhotoPickerModal`, `Button` | Header avatar | `Auth` | done |
| M38 | `Salary` (`shared`) | `shared/SalaryScreen.tsx` | Receptionist, Technician | Staff member's own salary & pending estimate view | `ReceptionistTabs` / `TechnicianTabs` tab 4 | `ScreenHeader`, `Card`, `Badge`, estimate disclaimer | Bottom Tabs | — | done |

---

### 3.3 Non-Route Surfaces Inventory

#### Web (`admin-panel/` & Edge Templates)
- **Navigation Shell Overlays:**
  - Mobile off-canvas `Sidebar` drawer (`md:hidden`, focus-trapped `role="dialog"`, backdrop `bg-admin-bg-dark/80 backdrop-blur-sm`) — `Sidebar.tsx:127-210`.
  - `NotificationsDropdown` popover (top-right bell trigger, `animate-fade-in`) — `NotificationsDropdown.tsx`.
  - Sign-out confirmation popover — `Topbar.tsx`.
  - `WhatsAppStatusBanner` global alert bar (shown below Topbar when WA gateway is disconnected/failed on non-`/settings/whatsapp` routes) — `WhatsAppStatusBanner.tsx`.
- **Toasts:** Global `ToastProvider` stacking fixed notifications (`Toast.tsx`, slide/fade).
- **Modals & Drawers (`admin-panel/src/components`):**
  - `Modal.tsx` (base portal/overlay dialog), `ConfirmationModal.tsx` (destructive/important confirms)
  - `StaffAttendanceDrawer.tsx` (slide-over right drawer for single staff attendance calendar/logs)
  - `ReassignTechnicianModal.tsx`, `MaterialReconciliationModal.tsx`
  - `JobTypeFormModal.tsx`, `AddStaffModal.tsx`, `EditStaffModal.tsx`
  - `AddStockModal.tsx`, `InventoryFormModal.tsx`, `PurchaseIntakeModal.tsx`, `PurchaseDetailModal.tsx`, `SerialSelectionDropdown.tsx`, `StockSerialBackfillModal.tsx`
  - `CameraBarcodeScannerModal.tsx` (live camera barcode reader overlay)
  - `PrintProgressModal.tsx` (invoice/job card SVG/HTML generation progress dialog)
- **Error Boundaries & PWA Shell:**
  - `error.tsx` (segment boundary inside app shell) & `global-error.tsx` (fullscreen fallback HTML)
  - `public/manifest.webmanifest` + `public/sw.js` (PWA install & Web Push service worker)
- **Print / SVG / Email / HTML Outputs:**
  - `supabase/functions/generate-invoice/svgTemplate.ts` (A4 SVG invoice/receipt/counter-sale HTML for `window.print()` / PDF / Google Drive archive)
  - `packages/shared/src/jobCardTemplate.ts` (standalone zero-financial printable A4/thermal Job Card HTML)

#### Mobile (`RepairShopApp/`)
- **Tab Bar Quick Actions Sheet:** `BottomSheet` triggered by center `+` FAB on `AdminTabs` (`New Job` / `New Sale`) and `ReceptionistTabs` (`New Job` / `New Sale` + quick actions).
- **Modals & Bottom Sheets (`RepairShopApp/src/components`):**
  - `BottomSheet.tsx` & `ModalShell.tsx` (animated native modal containers)
  - `PdfProgressModal.tsx` (global context-driven PDF/print loader)
  - `CameraBarcodeScannerModalMobile.tsx`
  - `InventoryFormSheet.tsx`, `PurchaseIntakeModalMobile.tsx`, `PurchaseDetailModalMobile.tsx`, `SerialSelectionModalMobile.tsx`
  - `AddMaterialModal.tsx`, `MaterialUsageModal.tsx`
  - `PhotoPickerModal.tsx` (camera/library chooser for profile photo)
  - `Dropdown.tsx` & `CreatableDropdown.tsx` (modal/sheet searchable pickers)
  - Inline action banners: `ArrivalSelfieBanner.tsx`, `CompletionSelfieBanner.tsx`
- **Toasts & Crash Boundary:** `Toast.tsx` (`ToastContext` animated banner), `ErrorBoundary.tsx` (React class error boundary with recovery reset).

---

## 4. Site Map & Navigation Graph

### 4.1 Web App (`admin-panel`) Navigation Architecture

```mermaid
flowchart LR
    Login["/login"] -->|Valid Admin/Recept| Shell["AdminLayout (Sidebar + Topbar + WA Banner)"]
    Login --> Reset["/reset-password"]
    PublicWA["WhatsApp Link"] --> Feedback["/feedback/[token]"]

    Shell --> Overview["/ (Overview)"]
    Shell --> Jobs["/jobs"]
    Jobs --> JobNew["/jobs/new"]
    Jobs --> JobDetail["/jobs/[id]"]
    Shell --> Customers["/customers"]
    Shell --> JobTypes["/job-types"]
    Shell --> Sales["/sales"]
    Sales --> SaleNew["/sales/new"]
    Sales --> SaleDetail["/sales/[id]"]
    Shell --> Pending["/pending-payments"]
    Shell --> Materials["/materials"]
    Shell --> Inventory["/inventory"]
    Shell --> Attendance["/attendance"]

    Shell -->|Admin Only| Staff["/staff"]
    Staff --> Leaves["/staff/leaves"]
    Shell -->|Admin Only| Reports["/reports"]
    Reports --> TechReport["/reports/technicians/[id]"]
    Shell -->|Admin Only| Salary["/salary"]
    Shell -->|Admin Only| Expenditure["/expenditure"]
    Shell -->|Admin Only| SettingsHub["/settings (SettingsNav)"]
    SettingsHub --> SettingsGeo["/settings/geofence"]
    SettingsHub --> SettingsWA["/settings/whatsapp"]
```

### 4.2 Mobile App (`RepairShopApp`) Navigation Architecture

```mermaid
flowchart TD
    Root["RootNavigator (AuthContext)"] --> Loading["LoadingScreen"]
    Root -->|Unauthenticated| Auth["LoginScreen"] --> Reset["ResetPasswordScreen"]
    Root -->|is_active = false| Inactive["InactiveUserScreen"]

    Root -->|role = admin| AdminStack
    AdminStack --> AdminTabs["AdminTabs: Overview | Jobs | (+) FAB Sheet | Sales | Inventory"]
    AdminTabs --> FAB1["BottomSheet: New Job / New Sale"]
    AdminStack --> AdminModals["Pushed Screens: AdminJobDetail, Billing, CustomerIntake, JobAssignment, Users, AdminCreateStaff, StaffAttendanceOverview, Reports, Salary, Expenditure, PurchaseIntake, Attendance, Customers, AllottedMaterials, PendingPayments, SaleDetail, Notifications, Profile"]

    Root -->|role = receptionist| ReceptionistStack
    ReceptionistStack --> ReceptionistTabs["ReceptionistTabs: Dashboard | Jobs Stack | (+) FAB Sheet | Attendance | Salary"]
    ReceptionistTabs --> RecJobs["ReceptionistJobsStack: JobList -> JobDetail -> Billing"]
    ReceptionistStack --> RecModals["Pushed Screens: CustomerIntake, JobAssignment, NewSaleScreen, InventoryScreen, Customers, AnalyticsScreen, SalesList, SaleDetail, PendingPayments, AllottedMaterials, Notifications, Profile"]

    Root -->|role = technician| TechnicianStack
    TechnicianStack --> TechnicianTabs["TechnicianTabs: Dashboard | Jobs Stack | Attendance | Salary"]
    TechnicianTabs --> TechJobs["TechnicianJobsStack: MyJobsList -> OnsiteVisit / UpdateWork"]
    TechnicianStack --> TechModals["Pushed Screens: TechnicianReports, AllottedMaterials, Notifications, Profile"]
```
