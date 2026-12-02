# Phase 4A: Web Pages Discovery — Auth & Core Operations

> Routes covered: `W1` (`/login`), `W2` (`/reset-password`), `W4` (`/`), `W5` (`/jobs`), `W6` (`/jobs/new`), `W7` (`/jobs/[id]`), `W8` (`/customers`), `W9` (`/job-types`). Note: `W3` (`/feedback/[token]`) is grouped in [`04c_web_pages_admin.md`](file:///d:/Digital%20Solution/ui-ux-discovery/04c_web_pages_admin.md).

---

## W1. `/login` — Staff Sign In
**Source:** [`admin-panel/src/app/login/page.tsx`](file:///d:/Digital%20Solution/admin-panel/src/app/login/page.tsx) (`542L`) · **Live Chrome Screenshots:** `scratch/login_desktop.png`, `scratch/login_tablet.png`, `scratch/login_mobile.png` (`1440px`, `768px`, `390px`, `overflowX: false` on all 3).

### 7.1 Page Header Block
- **Route / Purpose:** `/login` (`Digital Solution Admin`), staff email/password login + Forgot Password recovery modal. Entry: direct, sign-out, or `AuthContext` unauthenticated redirect. Exit: `/` (Admin/Receptionist) or `/reset-password` (via modal email).

```text
+-------------------------------------------------------+
|  Dark Navy Gradient Canvas (#07132B -> #164194)       |
|  +-------------------------------------------------+  |
|  | [Header Card: #0A1A3A -> #1E56CC + Circuit SVG] |  |
|  |         [96px Logo]  DIGITAL SOLUTION           |  |
|  +-------------------------------------------------+  |
|  | [White Sheet: -mt-7 rounded-t-[32px]]           |  |
|  |        Welcome Back! / Login to continue        |  |
|  |  [Comp] [CCTV] [Net] [Bio] [IT] (5-col chips)   |  |
|  |  [ User Icon | Username / Email               ] |  |
|  |  [ Lock Icon | Password              [Eye] ]    |  |
|  |  [x] Remember me              Forgot Password?  |  |
|  |  [                 LOGIN (Gradient)           ] |  |
|  |       Don't have an account? Contact Admin      |  |
|  +-------------------------------------------------+  |
+-------------------------------------------------------+
```

### 7.2 Section-by-Section Elements
1. **Viewport Canvas (`login/page.tsx:234-239`):** Fullscreen `min-h-screen flex items-center justify-center bg-gradient-to-br from-[#07132B] via-[#0A1A3A] to-[#164194] p-4 sm:p-8`, 3 blurred ambient circles (`500px–800px`, `blur-[120px–180px]`).
2. **Card Container (`:241-245`):** `max-w-[460px] w-full bg-white rounded-[32px] shadow-[0_25px_70px_rgba(7,19,43,0.45)]`; applies `animate-[shake_0.4s_ease-in-out]` on failed login (`:243`).
3. **Branded Header Panel (`:247-299`):** `bg-gradient-to-br from-[#0A1A3A] via-[#0E265C] to-[#1E56CC] pt-10 pb-12 px-6 sm:px-8`; white circuit SVG overlay (`opacity-20`); `96×96px` (`sm:w-26`) white badge (`rounded-[24px] hover:scale-105`) with `/logo.png`; wordmark `24px`/`26px` `font-black tracking-[0.09em]` (`DIGITAL` `#FFF` + `SOLUTION` `#60A5FA`); tagline `10px–10.5px` uppercase (`tracking-[0.15em]`).
4. **Form Sheet (`:302-454`):** `-mt-7 rounded-t-[32px] bg-white px-7 sm:px-9 pt-7 pb-8`.
   - **Heading `h1` (`:305`):** `"Welcome Back!"` (or `"Welcome, {firstName}!"` from `localStorage` `ds_admin_last_login`). **Live Chrome (`1440px`/`768px`):** `26px / 34.67px`, weight `700`, `rgb(22, 35, 63)` (`#16233F`); **`390px`:** `24px / 32px`.
   - **Service Category Chips (`:314-331`):** 5-col grid (`w-11 h-11 rounded-2xl bg-[#EAF1FF] text-[#1E56CC]`), `9px` caption labels (`Computer`, `CCTV`, `Networking`, `Biometric`, `IT Products`). Hover lift `-translate-y-0.5 150ms`.
   - **Email Input (`:344-362`):** `rounded-full bg-[#F3F5F9] border-[#E7EAF0] focus:border-[#1E56CC] focus:bg-white pl-12 pr-4 py-3.5`. **Live Chrome:** `50px` tall (`386px` wide at `1440px`, `14px/20px`); `52.8px` tall (`300px` wide at `390px`, `16px/22.86px`). `autoFocus`, `required`.
   - **Password Input + Eye Toggle (`:365-390`):** Same pill geometry (`pr-12`); `<button aria-label="Show/Hide password">` **Live Chrome:** `27×27px` (`< 44px` touch target!).
   - **Remember Me + Forgot Password (`:393-425`):** Custom `18×18px` (`w-4.5 h-4.5`) `#1E56CC` checkbox + `"Forgot Password?"` (`13px` `#1E56CC`).
   - **Submit Button (`:428-441`):** Gradient `#14337A → #1A4BB5 → #1E70E0`, `py-4 rounded-2xl font-bold tracking-[0.1em] text-sm`, `active:scale-[0.99]`. Loading: `<Loader2 className="animate-spin" />` + `"LOGGING IN..."`.
   - **Forgot Password Modal (`:458-539`):** Dark navy dialog (`bg-[#16233F] border-[#24355A] rounded-3xl p-6 md:p-8`) with email field, gradient `"Send Reset Link"` CTA, and `"Check Your Inbox"` confirmation state (`#10B981`). *(Issue: lacks `role="dialog"`, `Escape`, and focus trap.)*

### 7.3–7.4 Behavior & UX Evaluation
- **Checks role cleanly post-auth:** Blocks `technician` or inactive users before allowing `/` entry (`triggerErrorShake`).
- **Issues Observed:** Password visibility button (`27×27px`), custom checkbox (`18×18px`), and `Contact Admin` link (`12px`) fall below 44px tap height; dark Forgot Password modal clashes stylistically with the light form sheet and has no keyboard focus trap; 5 service chips use `text-[9px]` (`#8A94A6` on `#FFFFFF` = low contrast `3.05:1`).

---

## W2. `/reset-password` — Password Recovery
**Source:** [`admin-panel/src/app/reset-password/page.tsx`](file:///d:/Digital%20Solution/admin-panel/src/app/reset-password/page.tsx) (`340L`).

### 7.1 Page Header Block & Layout
- **Route / Purpose:** `/reset-password`. Parses PKCE `?code=` or hash `#access_token=` recovery tokens, offers deep-link handoff `"Open in App ->"` (`repairshop://reset-password...`), updates Supabase Auth password.
- **Layout:** Fullscreen dark slate `#0F172A` with centered dark navy card `max-w-md bg-[#16233F] border-[#24355A] rounded-3xl p-6 sm:p-8` (`:160-165`), gradient Lock badge (`56×56px` `from-[#14337A] to-[#1E70E0]`), `"Set New Password"` (`24px` bold `#FFF`).

### 7.2–7.4 States, Elements & **CRITICAL LIVE BUG**
- **States:**
  1. `sessionChecking`: Spinner + `"Verifying security tokens..."` (`:176-180`).
  2. `!isRecoveryReady && error`: Red AlertCircle icon + `"Link Expired or Invalid"` + `"Request a New Reset Link"` CTA (`:210-234`).
  3. Form Ready: New Password (`minLength=6`), Confirm Password, visibility toggles, gradient `"Save New Password"` CTA (`:236-336`).
  4. `success`: `#10B981` CheckCircle + `"Sign In to Web Admin"` (`/login`) + optional `"Open Mobile App"` (`repairshop://`).
- **CRITICAL BUG VERIFIED LIVE (`AuthContext.tsx:55-57, 98-100` + Chrome probe `task-10062`):** `AuthProvider` runs `if (window.location.pathname !== '/login') router.push('/login')` when unauthenticated — redirecting `/reset-password` to `/login` before unauthenticated PKCE/token recovery completes! Password eye buttons (`~16×16px`) also lack `aria-label`.

---

## W4. `/` — Overview Dashboard
**Source:** [`admin-panel/src/app/(admin)/page.tsx`](file:///d:/Digital%20Solution/admin-panel/src/app/%28admin%29/page.tsx) (`941L`). **Layout:** `AdminLayout`.

### 7.1 Page Header Block
```text
+----------------------------------------------------------------------+
| Overview  · Tue, 02 Dec 2026      [+ Create Job][New Sale][Mat][Refr] |
+----------------------------------------------------------------------+
| [KPI: Open Jobs] [KPI: In Progress] [KPI: Ready Pickup] [KPI: Sales] |
+----------------------------------+-----------------------------------+
| Action Required (alert links)    | Job Pipeline (progress bars)      |
+----------------------------------+-----------------------------------+
| Technician Workload (bars/badges)| Business Snapshot + RevenueChart  |
+----------------------------------+-------------------+---------------+
| Material & Inventory Alerts (Critical / Low 2-col)   | Awaiting Ret. |
+------------------------------------------------------+---------------+
| Recent Jobs (Search + Status + Tech filters + DataTable)             |
+----------------------------------------------------------------------+
| TechnicianPerformanceSection (compact leaderboard & reviews summary)   |
+----------------------------------------------------------------------+
| Recent Activity (2-col feed links)                                   |
+----------------------------------------------------------------------+
```

### 7.2 Elements & Behavior
- **Header (`:631-648`):** `h1` `24px` bold `"Overview"`, today IST label (`text-sm text-admin-text-muted`), 4 action `<Button size="sm">`: `Create Job` (primary `/jobs/new`), `Create Sale` (outline `/sales/new`), `Receive Material` (outline `/materials`), `Refresh` (ghost).
- **KPI Strip (`:650-655`):** `grid-cols-1 sm:grid-cols-2 xl:grid-cols-4 gap-4`, local `<KpiCard>` wrapping `<Card className="p-4 hover:bg-admin-bg-subtle">`: `Open Jobs`, `In Progress`, `Ready for Pickup`, `Today's Sales` (`formatCurrency`).
- **Mid Panels (`:657-761`):** `Action Required` alert links, `Job Pipeline` stage bars (`Received`, `In Progress`, `Waiting for Materials`, `Completed`), `Technician Workload` (`Active / 5` bars), `Business Snapshot` (7 `MoneyCell` tiles + `RevenueChart` `h-[220px]`).
- **Alerts & Returns (`:763-800`):** 2-col `Critical Stock` / `Low Stock` lists linking to `/inventory?search=...`, plus `Awaiting Return` card with inline `"Mark returned"` `<Button size="sm">`.
- **Recent Jobs (`:802-851`):** `CardHeader` search (`w-full sm:w-64 h-10`) + 2 `<Select>`s (`All Statuses`, `All Technicians`), `<DataTable>` with `6` percentage columns (`16%` Job, `24%` Customer, `16%` Device `hideBelow: 'lg'`, `20%` Tech, `14%` Status + `<md PriorityBadge>`, `10%` Priority `hideBelow: 'xl'`) + `renderMobileCard`.
- **Loading / UX:** Uses `TableSkeleton` + `CardSkeleton`; parallel Supabase queries (`limit(250)` on jobs/invoices). High information density (`9` major stacked sections) cleanly gated behind `xl:` 2-column grids.

---

## W5. `/jobs` — Jobs Management
**Source:** [`admin-panel/src/app/(admin)/jobs/page.tsx`](file:///d:/Digital%20Solution/admin-panel/src/app/%28admin%29/jobs/page.tsx) (`778L`). **Layout:** `AdminLayout`.

### 7.1 Page Header & Structure
```text
[PageHeader: "Jobs Management" | [+ Create Job] [Export CSV]]
[Tabs: All | Open | Received | In Progress | Waiting | Completed | Not Repairable | Delivered | Cancelled]
[Card: Search | Presets (Urgent, Waiting Parts) | Filters v] -> [Optional Secondary Drawer] -> [ActiveFiltersBar]
[DataTable: Job(15%) | Customer(22%) | Device(15%,lg+) | Technician(19%) | Status(16%) | Priority(11%,xl+) | Actions(14%)]
[Pagination]
```

### 7.2 Elements, States & Modals
- **Status Tabs (`:348-358`):** 9 tabs with live counts rendered via responsive `<Tabs>` (`<select>` below `md`, wrapping bottom-bordered tabs on `md+`).
- **Filter Card (`:512-668`):** Search (`h-10 max-w-md`) with clear `X`, toggleable preset chips (`Urgent`, `Waiting Parts`), expandable Secondary Filters (`aria-expanded`) with `Technician`, `Priority`, `From Date`, `To Date` (`h-9` grid `sm:grid-cols-2 lg:grid-cols-4`), and `ActiveFiltersBar`.
- **Table & Actions (`:369-485`):** Clickable rows (`openJobDetail`), inline `"Reassign"` link opening `ReassignTechnicianModal`, emerald `"Deliver"` button (`canMarkJobDelivered`) opening `ConfirmationModal` with live pending balance / missing invoice warning (`:758-775`).
- **Mobile Cards (`:691-732`):** Monospace `job_code`, `StatusBadge`, `PriorityBadge`, date, customer name/phone, tech + device, `"Reassign"` + `"Mark as Delivered"` button (`h-8`).

---

## W6. `/jobs/new` — Create New Repair Job
**Source:** [`admin-panel/src/app/(admin)/jobs/new/page.tsx`](file:///d:/Digital%20Solution/admin-panel/src/app/%28admin%29/jobs/new/page.tsx) (`366L`) + [`components/jobs/new/*`](file:///d:/Digital%20Solution/admin-panel/src/components/jobs/new/).

### 7.1–7.4 Structure, Elements & Behavior
- **Container (`:285`):** `max-w-5xl mx-auto pb-12`. Header `"Create New Repair Job"` + ghost `"Back to Jobs"` button.
- **2-Column Grid (`grid-cols-1 md:grid-cols-2 gap-4`, `:297-362`):**
  1. `CustomerInfoCard` (`124L`): `CustomerTypeahead` (auto-fills existing customer + clear button), `customer_contact` (`tel`), `customer_email`, `customer_gstin`, `customer_address` (`Textarea rows=2`).
  2. `ServiceCatalogCard` (`64L`): Optional service catalog `<Select>` auto-populating `snap_technician_incentive`.
  3. `DeviceIssueCard` (`166L`): Device typeahead/input (`deviceTypes` suggestions), `reported_issue` (`Textarea`), `remarks` (`Textarea`).
  4. `AssignmentCard` (`92L`): Visit Type (`In-Shop`/`Onsite`), Priority (`Normal`/`High`/`Urgent`), multi-select technician checkboxes, primary `<Button type="submit">` `"Create Job"` (`PlusCircle`).
  5. `Payment & Advance` card (`col-span-1 md:col-span-2`, `:344-361`): `advance_amount` numeric `<Input placeholder="0.00">`.
- **Submit & Success (`JobSuccessCard`, `92L`):** Uses server-side `generate_job_code()` RPC (`:180+`), inserts primary + `job_technicians`, then replaces form with `JobSuccessCard` (`"Print Job Card"` via `PrintProgressModal`, `"View Job Details"`, `"Create Another"`).

---

## W7. `/jobs/[id]` — Job Detail & Billing
**Source:** [`admin-panel/src/app/(admin)/jobs/[id]/page.tsx`](file:///d:/Digital%20Solution/admin-panel/src/app/%28admin%29/jobs/%5Bid%5D/page.tsx) (`304L`) + [`components/jobs/detail/*`](file:///d:/Digital%20Solution/admin-panel/src/components/jobs/detail/).

### 7.1–7.4 Structure, Elements & Behavior
- **Header (`:181-194`):** `title="Job {job.job_code}"`, `"Print Job Card"` (outline + `<PrintProgressModal>`), `"Back to Jobs"` (ghost).
- **Asymmetric 2-Column Layout (`grid-cols-1 lg:grid-cols-[minmax(0,1fr)_400px] xl:grid-cols-[minmax(0,1fr)_440px] gap-6`, `:196`):**
  - **Left Column:** `JobInfoCard` (`231L`, customer/device/issue details + inline edit toggle), `JobMaterialsCard` (`230L`, add/remove spare parts, optional serial + barcode scanner), `OnsiteDetailsCard` (`464L`, shown only when `job_type === 'Onsite'` — arrival/completion selfies, GPS links, customer 6-digit completion PIN banner, `Resend PIN` / `Admin Override PIN` modal), `JobNotesCard` (`69L`, work notes `Textarea` + Save).
  - **Right Sticky Column (`sticky top-6`, `:246`):** `JobConfigCard` (`190L`, status/priority/visit type `<Select>`s + `Manage Technicians` triggering `ReassignTechnicianModal`), `JobBillingCard` (`745L`, itemized parts + labour + per-line GST + discount + total preview/override + `<PaymentRecordingBox>` + final invoice SVG/PDF `"Print Invoice"`).
- **Loading/Error:** Uses `<JobDetailSkeleton>` / `<ErrorState>`; Realtime listeners keep materials/status synced.

---

## W8. `/customers` — Customers Directory
**Source:** [`admin-panel/src/app/(admin)/customers/page.tsx`](file:///d:/Digital%20Solution/admin-panel/src/app/%28admin%29/customers/page.tsx) (`856L`) + [`CustomerLedgerTab.tsx`](file:///d:/Digital%20Solution/admin-panel/src/components/customers/CustomerLedgerTab.tsx).

### 7.1–7.4 Elements & Behavior
- **Top Summary (`grid-cols-1 md:grid-cols-3 gap-4`, `:389-411`):** 3 `<StatCard>`s (`Total Customers` / `Matching Clients`, `Linked Repair Jobs`, `Linked Counter Sales`).
- **Search & Table (`:414-506`):** `<SearchFilterBar>` + `<DataTable>` with `Customer`, `Email`, `GSTIN (xl+)`, `Address (xl+)`, `Activity` badges (`N Jobs`, `N Sales`), `Actions` (`View`), plus mobile stacked card (`renderMobileCard`) & `<Pagination>`.
- **Detail Modal (`Modal size="4xl"`, `:511-853`):** Header avatar initial + metadata + `"Edit Profile"` toggle; 5-tab bar (`Overview & Profile`, `Financial Ledger & Wallet` rendering `CustomerLedgerTab`, `Linked Jobs`, `Counter Sales`, `Audit Log`). *(Issue: Modal tabs row uses `flex` without `flex-wrap` at `:565`, risking wrap tightness on narrow screens.)*

---

## W9. `/job-types` — Job Types & Rates Catalog
**Source:** [`admin-panel/src/app/(admin)/job-types/page.tsx`](file:///d:/Digital%20Solution/admin-panel/src/app/%28admin%29/job-types/page.tsx) (`261L`).

### 7.1–7.4 Elements & Behavior
- **Header & Search (`:180-196`):** `"Job Types & Rates"` + primary `"Add Job Type"` button (`JobTypeFormModal`); `<SearchFilterBar>`.
- **Table Columns (`5` cols):** Title, Customer Charge (`currency.format`, `text-admin-accent`), Tech Incentive (`+₹`, `text-admin-success`), interactive `Active` / `Inactive` toggle pill (`px-2 py-0.5 rounded-full`), and `32×32px` (`h-8 w-8`) `Edit` / `Delete` icon buttons + `<ConfirmationModal>` + mobile card view.
