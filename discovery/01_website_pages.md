# Phase 1 — Website Inventory (`admin-panel/`)

> Read-only factual discovery inventory of `admin-panel/` (Next.js `16.2.9` App Router web application). Every route, layout, component, form, data source, token, stylesheet, hook, lib, utility, and site-wide config is recorded with `file:line` citations.

---

## 1. Site-Wide Architecture & Explicit Absences

| Feature / Mechanism | Status | Evidence (`file:line`) |
|---|---|---|
| Framework & Runtime | Next.js `16.2.9` App Router, React `19.1.0`, Tailwind CSS v4 (`@tailwindcss/postcss`) | `admin-panel/package.json:22-24,31,42`, `admin-panel/src/app/globals.css:1` |
| Rendering Mode | Server root shell (`app/layout.tsx`, `(admin)/layout.tsx`) wrapping Client Components (`"use client"`) on all 23 routes and error boundaries | `admin-panel/src/app/layout.tsx:33-59`, `admin-panel/src/app/(admin)/layout.tsx:1-5` |
| `middleware.ts` / `proxy.ts` | Absent — route authentication and role checks execute client-side via `AuthContext` + `AdminLayout` + Supabase RLS | Verified across `admin-panel/src/`; `AuthContext.tsx:33-179`, `AdminLayout.tsx:11-91` |
| Next.js API Route Handlers (`route.ts`) | Absent — client calls Supabase PostgREST, RPCs, Storage, Realtime, and Edge Functions directly | Verified across `admin-panel/src/app/`; `supabase.ts:1-6`, `invoiceClient.ts:68` |
| `loading.tsx` / `not-found.tsx` / `template.tsx` | Absent — `src/app/` contains `layout.tsx`, `(admin)/layout.tsx`, `error.tsx`, `global-error.tsx`, and page routes only | Verified across `admin-panel/src/app/` |
| Analytics / Error Tracking SDKs | Absent (`gtag`, GA4, Vercel Analytics, PostHog, Mixpanel, Amplitude, Plausible, Umami, Sentry have 0 references) | Verified across `admin-panel/package.json:1-46`, `admin-panel/src/` |
| Internationalization (`i18n`) | Absent — single English UI (`<html lang="en">`) with `en-IN` date/INR formatters and `Asia/Kolkata` helpers | `admin-panel/src/app/layout.tsx:40`, `admin-panel/src/utils/formatDate.ts:1-19`, `@repairshop/shared` |
| Cookie Consent Banner | Absent | Verified across `admin-panel/src/` |
| `sitemap.*` / `robots.txt` | Absent | Verified across `admin-panel/src/app/` & `admin-panel/public/` |
| Deployment / Hosting Config | Repo-root `vercel.json` (`framework: "nextjs"`, `outputDirectory: ".next"`, `buildCommand: "npm run build"`); no local `admin-panel/vercel.json`; no custom HTTP `headers` or `redirects` configured in `vercel.json` or `next.config.ts` | `vercel.json:1-6`, `admin-panel/next.config.ts:1-31` |
| Next.js Config (`next.config.ts`) | `outputFileTracingRoot` & `turbopack.root` = `..`, `allowedDevOrigins: ['10.220.174.10']`, `images.remotePatterns` (`**.supabase.co`, `drive.google.com`, `**.googleusercontent.com`), `optimizePackageImports: ['lucide-react', 'recharts', '@tanstack/react-query']` | `admin-panel/next.config.ts:1-31` |
| Build Bundle Budget | `npm run build` executes `next build && node scripts/check-bundle-budget.mjs` (`1000 KB` raw / `280 KB` gzip per chunk; `4.5 MB` raw / `1.5 MB` gzip total) | `admin-panel/package.json:7`, `admin-panel/scripts/check-bundle-budget.mjs:7-12` |
| PWA Manifest | `"Digital Solution - Service & Repair Admin"`, `start_url: "/"`, `display: "standalone"`, `orientation: "portrait"`, `theme_color: "#2563EB"`, `background_color: "#0B111E"`, icons `/logo.png` (`192x192`, `512x512`). Not linked in `layout.tsx` `metadata.manifest`. | `admin-panel/public/manifest.webmanifest:1-26`, `admin-panel/src/app/layout.tsx:13-21` |
| Service Worker (`sw.js`) | `install` (`skipWaiting`), `activate` (`clients.claim`), `push` (`showNotification` with `/logo.png`), `notificationclick` (routes `/jobs/${jobId}` / `data.url` / `/` or posts `NOTIFICATION_CLICKED`), `pushsubscriptionchange` (posts `PUSH_SUBSCRIPTION_CHANGED`) | `admin-panel/public/sw.js:1-74` |

---

## 2. Website Routes Summary Table (Root App Shell + 23 Page Routes)

| URL Pattern / Scope | File Path (`admin-panel/src/app/...`) | Rendering | Access Control | Primary Purpose |
|---|---|---|---|---|
| Root App Shell | `layout.tsx:1-59` | Server Component | All routes | HTML shell, `Inter` font, global metadata/viewport, `QueryProvider` > `ToastProvider` > `AuthProvider` > `AppConfigProvider` |
| Segment Error Boundary | `error.tsx:1-34` | CSR (`"use client"`) | Error fallback | Logs error, shows `error.message` and `Try again` reset button |
| Global Error Boundary | `global-error.tsx:1-28` | CSR (`"use client"`) | Root error fallback | Full HTML/body error fallback with inline styles and reset button |
| Admin Shell Layout | `(admin)/layout.tsx:1-5` | Server Component | `admin`, `receptionist` (via `AdminLayout.tsx:11-91`) | Wraps all 21 `(admin)` routes in `AdminLayout` (`Sidebar` + `Topbar` + main slot) |
| `/login` | `login/page.tsx:1-542` | CSR (`"use client"`) | Public | Email/password login, Remember Me (`localStorage`), Forgot Password reset email modal |
| `/reset-password` | `reset-password/page.tsx:1-340` | CSR (`"use client"`) | Public (token/session recovery) | PKCE/Implicit recovery link completion & deep-link bridge (`repairshop://`); `AuthContext.tsx:55,98` redirects unauthenticated non-`/login` routes during initial auth check |
| `/` | `(admin)/page.tsx:1-880` | CSR (`"use client"`) | `admin`, `receptionist` (`AdminLayout`) | Operations overview KPIs, action queue, job pipeline, tech workload, business snapshot, revenue chart, stock/material return alerts, recent jobs & activity |
| `/attendance` | `(admin)/attendance/page.tsx:1-473` | CSR (`"use client"`) | `admin`, `receptionist` (`AdminLayout`) | Attendance table, Drive selfie previews, GPS status, Allow/Deny/Re-review, staff drawer, CSV export |
| `/customers` | `(admin)/customers/page.tsx:1-810` | CSR (`"use client"`) | `admin`, `receptionist` (`AdminLayout`) | Searchable CRM table + modal (`Overview & Profile` edit, `Financial Ledger & Wallet`, `Linked Jobs`, `Counter Sales`, `Audit Log`) |
| `/expenditure` | `(admin)/expenditure/page.tsx:1-181` | CSR (`"use client"`) | `admin` only (`page.tsx:78-88`, `Sidebar.tsx:102`) | Monthly shop expenditures (`payments`), summary cards, add trigger, XLSX export |
| `/inventory` | `(admin)/inventory/page.tsx:1-397` | CSR (`"use client"`) | `admin`, `receptionist` (`AdminLayout`) | Stock table + Purchase History tab, product create/edit/delete, stock add, 2-step purchase intake, serial backfill |
| `/job-types` | `(admin)/job-types/page.tsx:1-209` | CSR (`"use client"`) | `admin`, `receptionist` (`AdminLayout`) | Service catalog CRUD (`job_types` charge, technician incentive, active toggle) |
| `/jobs` | `(admin)/jobs/page.tsx:1-581` | CSR (`"use client"`) | `admin`, `receptionist` (`AdminLayout`) | Multi-filter/tabbed job queue (`?status=`, `?technician=`, `?priority=`, `?search=`), technician reassignment, CSV export |
| `/jobs/new` | `(admin)/jobs/new/page.tsx:1-366` (+ `reducer.ts:1-99`) | CSR (`"use client"`) | `admin`, `receptionist` (`AdminLayout`) | New job registration with customer typeahead, service catalog, device/issue, multi-tech assignment, advance amount |
| `/jobs/[id]` | `(admin)/jobs/[id]/page.tsx:1-273` (+ `reducer.ts:1-148`) | CSR (`"use client"`) | `admin`, `receptionist` (`AdminLayout`) | Job detail: info edit, materials + reconciliation modal, onsite details, notes, tech assignment, Job Card print, GST billing & WhatsApp |
| `/materials` | `(admin)/materials/page.tsx:1-642` | CSR (`"use client"`) | `admin`, `receptionist` (`AdminLayout`) | Technician allotted materials & legacy job materials tracker, push reminder, return to stock, CSV export |
| `/pending-payments` | `(admin)/pending-payments/page.tsx:1-993` | CSR (`"use client"`) | `admin`, `receptionist` (`AdminLayout`) | Customer-grouped unpaid/partial invoices, installment modal, money receipt print, WhatsApp reminders, XLSX export |
| `/reports` | `(admin)/reports/page.tsx:1-811` | CSR (`"use client"`) | `admin` only (`page.tsx:414-424`, `Sidebar.tsx:102`) | 4 tabs: Technician productivity chart/table, Customer job history, 30-day Revenue chart/table, Google Drive export runner |
| `/salary` | `(admin)/salary/page.tsx:1-159` | CSR (`"use client"`) | `admin` (full tabs); `receptionist` / `technician` see `<ComingSoon />` (`isSalaryComingSoon(role)`) | 7 payroll tabs: `payroll`, `calculate`, `rates`, `advance`, `bonus`, `leaves`, `holidays` |
| `/sales` | `(admin)/sales/page.tsx:1-351` | CSR (`"use client"`) | `admin`, `receptionist` (`AdminLayout`) | Counter sales & job invoices list (`?status=`, `?search=`, line-item serial search), CSV export |
| `/sales/new` | `(admin)/sales/new/page.tsx:1-1193` | CSR (`"use client"`) | `admin`, `receptionist` (`AdminLayout`) | POS counter sale invoice builder with catalog search, serial picker/scanner, bidirectional GST math, fast cash, print |
| `/sales/[id]` | `(admin)/sales/[id]/page.tsx:1-231` | CSR (`"use client"`) | `admin`, `receptionist` (`AdminLayout`) | Single invoice detail view, line items, installment recording box, invoice PDF print |
| `/settings` | `(admin)/settings/page.tsx:1-393` | CSR (`"use client"`) | Authenticated via `AdminLayout` (no in-page `role !== 'admin'` check; `Sidebar.tsx:102` hides `/settings` link from receptionist) | User profile/password update, `localStorage` shop name/address, env display, Drive setup info, WhatsApp link |
| `/settings/geofence` | `(admin)/settings/geofence/page.tsx:1-223` | CSR (`"use client"`) | `admin` only (`page.tsx:131-141`, `Sidebar.tsx:102`) | Shop geofence center pin (`GeofenceMap`), radius slider (`50`–`2000m`), Maps link |
| `/settings/whatsapp` | `(admin)/settings/whatsapp/page.tsx:1-312` | CSR (`"use client"`) | `admin` only (`page.tsx:151-161`, `Sidebar.tsx:102`) | `whatsapp_settings` event toggles, review link URL, test WhatsApp message trigger, recent `whatsapp_logs` |
| `/staff` | `(admin)/staff/page.tsx:1-407` | CSR (`"use client"`) | `admin` only (`page.tsx:194-204`, `Sidebar.tsx:102`) | Staff directory CRUD, role/active filtering, activate/deactivate/delete, link to attendance & leave requests |
| `/staff/leaves` | `(admin)/staff/leaves/page.tsx:1-181` | CSR (`"use client"`) | `admin` only (`page.tsx:85-95`, `Sidebar.tsx:102`) | Approve or reject `employee_leave` requests |

---

## 3. Root App Shell, Error Boundaries & Layout Components

### 3.1 Root Layout, Segment Error & Global Error
- **`admin-panel/src/app/layout.tsx:1-59`**
  - Exports Server Component `RootLayout` (`:33-59`), loading Google Font `Inter` (`variable: "--font-inter"`, `display: "swap"`, `:7-11`) and `./globals.css` (`:2`).
  - `metadata` (`:13-21`): `title: "Digital Solution Admin"`, `description: "Admin Panel for Digital Solution Service Management System"`, `icons: { icon: "/favicon.ico", shortcut: "/favicon.ico", apple: "/logo.webp" }`. *(No child page sets page-specific `metadata` or `document.title`.)*
  - `viewport` (`:23-28`): `width: 'device-width'`, `initialScale: 1`, `maximumScale: 1`.
  - Wraps `{children}` in `<QueryProvider>` > `<ToastProvider>` > `<AuthProvider>` > `<AppConfigProvider>` (`:47-55`).
- **`admin-panel/src/app/error.tsx:1-34`** (`"use client"`, `:1`): Logs `error` via `useEffect` (`:13-16`), renders `"Something went wrong!"`, optional `error.message` monospace block (`:24-28`), and `<Button variant="primary" onClick={reset}>Try again</Button>` (`:29-31`).
- **`admin-panel/src/app/global-error.tsx:1-28`** (`"use client"`, `:1`): Full `<html lang="en"><body>` fallback with inline styling, `"Critical Error"`, `error.message`, and native `<button onClick={() => reset()}>` (`:18-23`).
- **`admin-panel/src/app/(admin)/layout.tsx:1-5`**: Server wrapper rendering `<AdminLayout>{children}</AdminLayout>`.

### 3.2 Layout Components (`admin-panel/src/components/layout/`)
1. **`AdminLayout`** (`admin-panel/src/components/layout/AdminLayout.tsx:1-91`, `"use client"`):
   - Reads `useAuth()` (`role`, `isActive`, `isLoading`, `sessionUser`, `signOut`, `:12`).
   - Loading state (`:15-45`): `.skeleton-pulse` sidebar + topbar + 4-card + block skeleton.
   - Unauthenticated (`:47-49`): returns `null` (`AuthContext` navigates to `/login`).
   - Role check (`:51-63`): permits `role === 'admin' || role === 'receptionist'`; otherwise renders `"Access Denied"` card with `<Button variant="danger" onClick={signOut}>`.
   - Active check (`:65-77`): if `!isActive`, renders `"Account Inactive"` card with Sign Out button.
   - Shell (`:80-89`): `<Sidebar>`, `<Topbar>`, `<main className="flex-1 overflow-y-auto p-4 sm:p-6 lg:p-8">{children}</main>`.
2. **`Sidebar`** (`admin-panel/src/components/layout/Sidebar.tsx:1-185`):
   - `NAV_ITEMS` (`:9-24`): `Overview` (`/`), `Jobs` (`/jobs`), `Customers` (`/customers`), `Job Types` (`/job-types`), `Sales` (`/sales`), `Pending Payments` (`/pending-payments`), `Allotted Materials` (`/materials`), `Staff` (`/staff`), `Attendance` (`/attendance`), `Inventory` (`/inventory`), `Reports` (`/reports`), `Salary` (`/salary`), `Expenditure` (`/expenditure`), `Settings` (`/settings/geofence` — note sidebar points directly to `/settings/geofence`, while `/settings` and `/settings/whatsapp` have no direct sidebar link).
   - Role filtering (`:100-106`): for `profile?.role === 'receptionist'`, filters out prefixes `['/staff', '/reports', '/expenditure', '/settings']`; `/salary` remains visible in `Sidebar` and displays `<ComingSoon />` on `/salary` (`salary/page.tsx:66-72`).
   - Responsive/a11y (`:38-98,108-183`): mobile slide drawer below `1024px` (`lg:relative lg:translate-x-0`), focus trap, `Escape` close + focus restoration, `role="dialog"`, `aria-modal="true"`, `aria-label="Navigation Sidebar"`, backdrop button `aria-label="Close Sidebar Backdrop"`, close `X` `aria-label="Close Sidebar"`. Footer shows user avatar initial, `profile?.name`, `profile?.role • v1.0.0` (`:173-181`).
3. **`Topbar`** (`admin-panel/src/components/layout/Topbar.tsx:1-341`):
   - Left (`:260-271`): mobile drawer button (`lg:hidden`, `min-w-[44px] min-h-[44px]`, `aria-label="Open navigation menu"`) + dynamic pathname breadcrumbs (UUID segments formatted as `"Details"`, `:230-253`).
   - Notifications (`:82-212,275-296`): requests `Notification.permission` (`:83-87`), queries `.from('notifications').select('*').eq('recipient_user_id', profile.id).order('created_at', { ascending: false }).limit(30)` (`:89-111`), subscribes via Realtime `admin-topbar-notifications` (`INSERT` / `UPDATE` filtered `recipient_user_id=eq.${profile.id}`, `:144-211`) calling `playNotificationChime()`, `showWebNotification()`, and `showToast()` with `"View"`. Bell button (`aria-label="Notifications"`) toggles `<NotificationsDropdown>`; `aria-live="polite"` SR-only announcement (`:336-338`).
   - Profile & Logout (`:300-335`): displays name, role, avatar initial; Logout `<Button aria-label="Logout">` opens confirmation popover calling `signOut`.
4. **`NotificationsDropdown`** (`admin-panel/src/components/layout/NotificationsDropdown.tsx:1-330`):
   - `role="dialog"`, `aria-label="Notifications"` (`:158-159`), filter tabs (`all`, `unread`, `important`, `:44,185-218`), `Mark all read` buttons (`:173,316`), per-tab empty state (`:223-240`), item click routes to `/jobs/${id}`, `/inventory`, `/attendance`, `/staff/leaves`, `/materials`, or `/expenditure` (`Topbar.tsx:31-44`) after marking `is_read = true`.

---

## 4. Public / Auth Routes (`login`, `reset-password`)

### 4.1 `/login`
- **File**: `admin-panel/src/app/login/page.tsx:1-542` (`"use client"`, CSR, `:1`), **Access**: Public.
- **Sections**: Gradient backdrop with blur orbs (`:234-239`), brand header (`/logo.png` `80x80`, `"DIGITAL SOLUTION"`, `"Smart Solution for a Digital Future"`, `:247-299`), card greeting (`Welcome, {firstName}!` from `localStorage` `ds_admin_last_login` else `Welcome Back!`, `:231,304-311`), 5 static service category chips (`SERVICES`, `:27-53,314-331`), conditional error banner with 500ms shake (`:126-130,334-339`), login `<form>` (`:342-442`), `Contact Admin` mailto footer (`mailto:admin@digitalsolution.com?subject=Account%20Inquiry`, `:445-453`), Forgot Password modal (`isForgotModalOpen`, `:458-539`).
- **Buttons / CTAs**: Password visibility toggle (`aria-label`, `:381-388`), `"Forgot Password?"` (`:413-424`), `"LOGIN"` submit (`:428-441`), `"Contact Admin"` anchor (`:447-452`), modal close (`:461-467`), `"Send Reset Link"` (`:521-534`), `"Close"` (`:490-496`).
- **Forms & Data Sources**:
  - Login form (`handleLogin`, `:132-229`): email (`required`), password (`required`), `rememberMe` (`sr-only` checkbox). Calls `supabase.auth.signInWithPassword` (`:145`) -> `.from("users").select("id, name, email, role, is_active").eq("id", data.user.id).single()` (`:169-173`). Inactive users trigger `signOut()` + error (`:181-185`). Updates `last_login_at` via `.rpc("record_user_login")` fallback `.from("users").update(...)` (`:191-195`), stores `ds_admin_last_login`, routes `router.push("/")` + `router.refresh()`.
  - Reset email form (`handleSendResetEmail`, `:78-103`): calls `supabase.auth.resetPasswordForEmail(trimmed, { redirectTo: "${getSiteUrl()}/reset-password" })` (`:88-92`).
- **States / A11y / Responsive**: `loading` (`"LOGGING IN..."`), `forgotLoading` (`"Sending Link..."`), inline `error` / `forgotError` alerts; `sm:` & `md:` spacing breakpoints; `aria-label` on password toggle & modal close.

### 4.2 `/reset-password`
- **File**: `admin-panel/src/app/reset-password/page.tsx:1-340` (`"use client"`, CSR, `:1`), **Access**: Public (token-based recovery; `AuthContext.tsx:55,98` redirects unauthenticated non-`/login` paths to `/login` during initial check).
- **Sections**: Dark ambient card (`max-w-md bg-[#16233F]`, `:160-174`) showing 4 mutually exclusive states: `sessionChecking` spinner (`:176-180`), `success` confirmation + `"Sign In to Web Admin"` (`/login`) + `"Open Mobile App"` (`repairshop://`, `:181-209`), expired/invalid error state with `"Request a New Reset Link"` & `"Return to Login"` (`:210-234`), or password reset `<form>` (`:235-336`) with optional `"Using the phone app? Open in App →"` (`repairshop://reset-password...`, `:245-258`), `password`, `confirmPassword`, `"Save New Password"`, and `"Back to Login"`.
- **Forms & Data Sources**: `handleResetPassword` (`:126-157`) checks `password.length >= 6` and equality -> `supabase.auth.updateUser({ password })` (`:142-144`). Recovery session bootstrapped via `onAuthStateChange` (`:36-42`), `exchangeCodeForSession(code)` (`:65`), `setSession({ access_token, refresh_token })` (`:83`), or `getSession()` (`:101`).
- **States / A11y / Responsive**: `sessionChecking`, `loading`, `error`; `sm:p-8` (`:165`); password show/hide toggle buttons (`:274-280,298-304`) have no `aria-label`.

---

## 5. `(admin)` Authenticated Page Routes (Routes 1–21)

### Route 1: `/` — Overview Dashboard
- **File**: `admin-panel/src/app/(admin)/page.tsx:1-880` (`"use client"`, CSR, dynamic SSR-disabled `RevenueChart` `:39-42`), **Access**: `admin`, `receptionist` (`AdminLayout`).
- **Sections**:
  1. Header bar (`:557-574`): `"Overview"`, date, `"Refreshing"` badge, subtitle, buttons `Create Job` (`/jobs/new`), `Create Sale` (`/sales/new`), `Receive Material` (`/materials`), `Refresh`.
  2. 4 KPI `<KpiCard>` tiles (`:576-581,818-840`): `Open Jobs` (`/jobs?status=active`), `In Progress` (`/jobs?status=In%20Progress`), `Ready for Pickup` (`/jobs?status=Completed`), `Today's Sales` (`/sales?status=paid`).
  3. Action Required (`:381-422,584-609`, max 10 items linking `/jobs/${id}`, `/materials`, `/sales?status=draft`, `/inventory?search=...`) + Job Pipeline (`:611-632`, links `/jobs?status=...`).
  4. Technician Workload (`:636-665`, top 8 vs `MAX_TECH_ACTIVE_JOBS = 5`, links `/jobs?technician=${id}`) + Business Snapshot (`:667-686`, 7 `MoneyCell`s, `"Open Expenditure"` -> `/expenditure`, 7-day `<RevenueChart>`).
  5. Material & Inventory Alerts (`:690-699`, `"Open Inventory"` -> `/inventory`, Critical/Low `<StockPanel>`) + Awaiting Return (`:701-725`, `"Mark returned"` calls `.rpc("return_allocated_material")` `:515` for allotments or navigates `/materials` for `job_materials` `:505-527`).
  6. `Recent Jobs` table (`:728-792`): client filters (`recentSearch`, `recentStatus`, `recentTechnician`), max 10 rows -> `/jobs/${job.id}`.
  7. `Recent Activity` feed (`:794-813`): 8 combined job/invoice/material events -> `/jobs/${id}`, `/sales`, `/materials`.
- **Data & Realtime**: Parallel `.from("material_allotments")`, `.from("job_materials")`, `.from("jobs")` (`limit 250`), `.from("users")`, `.from("invoices")` (`limit 250`), `.from("payments")` (`limit 250`), `.from("inventory")` (`limit 80`), `.rpc("return_allocated_material")`; Realtime `admin-operations-overview-${Date.now()}` on `jobs`, `invoices`, `inventory`, `payments` + window `focus` + 60s `setInterval` (`:301-323`).
- **States / A11y / Responsive**: Skeleton KPIs + `TableSkeleton` (`:529-542`); `<ErrorState>` (`:544-546`); 6 `<EmptyState>` slots; `<th>` cells lack `scope="col"` (`:750-756`); `sm:`, `md:`, `lg:`, `xl:` grids.

### Route 2: `/attendance` — Attendance Monitoring
- **File**: `admin-panel/src/app/(admin)/attendance/page.tsx:1-473` (`"use client"`, dynamic `StaffAttendanceDrawer` `:19-22`), **Access**: `admin`, `receptionist` (`AdminLayout`).
- **Sections**: `<PageHeader>` (`Export Page`, `Export All`, `:233-254`), `<SearchFilterBar>` (name debounced 300ms, status `<Select>`, review_status `<Select>`, clear filters, `:256-294`), 6-column Attendance Table (`PAGE_SIZE = 15`, `<Pagination>`, Drive selfie thumbnails `w400`, Google Maps links, `Allow`/`Deny`/`Re-review` actions, `:296-429`), Image Preview Modal (`w1200`, `:432-462`), `<StaffAttendanceDrawer>` (`:465-470`). *(Note: `getSignedUrlCached` imported `:6` has 0 calls in file.)*
- **Data & States**: `.from('attendance').select('*, users!attendance_user_id_fkey(name, role, id)', { count: 'exact' })`, `.from('users').select('id').ilike('name', ...)`, `.from('attendance').update(...)`, `exportAttendanceToCSV`. `DataTableSkeleton`, `<EmptyState>`, toast errors. `aria-label` on selects (`:272,286`); `<th>` lacks `scope="col"` (`:304-309`); preview close `X` lacks `aria-label` (`:443-448`).

### Route 3: `/customers` — Customers Directory
- **File**: `admin-panel/src/app/(admin)/customers/page.tsx:1-810` (`"use client"`, dynamic `CustomerLedgerTab` `:45-55`), **Access**: `admin`, `receptionist` (`AdminLayout`).
- **Sections**: `<PageHeader>` + `"Refresh"` (`:265-284`), 3 `<StatCard>`s (`:287-309`), `<SearchFilterBar>` (`:312-318`), Customers Table (`pageSize = 20`, `<Pagination>`, `:321-380`), `<Modal size="4xl">` (`:383-726`) with 5 tabs (`Overview & Profile` + Edit form calling `.rpc('update_customer_profile')` `:217-224`, `Financial Ledger & Wallet` `<CustomerLedgerTab>`, `Linked Jobs` -> `/jobs/${id}`, `Counter Sales` querying `.from('sales')` -> `/sales/${id}`, `Audit Log` querying `customer_audit_log`).
- **Data & States**: TanStack Query `['customer-global-stats']` & `['customers', debouncedSearchQuery, currentPage]` (`.rpc('search_customers_v2')`, `.rpc('count_customers_v2')`), Realtime `admin-customers-channel` on `customers` (`:140-156`). `DataTableSkeleton`, `<ErrorState>`, `<EmptyState>`, `loadingDetails` boolean state (`:62,171,201`) has no JSX spinner inside modal tabs. `scope="col"` on headers (`:348-354`).

### Route 4: `/expenditure` — Expenditure Tracking
- **File**: `admin-panel/src/app/(admin)/expenditure/page.tsx:1-181` (`"use client"`), **Access**: **`admin` only** (`role !== 'admin'` renders Access Denied `<EmptyState>`, `:78-88`; filtered in `Sidebar.tsx:102`).
- **Sections**: `<PageHeader>` + `"Export XLSX"` (`xlsx` dynamic import `:103`, `:125-133`), `<ExpenditureSummaryCards>` (`:135`), `<ExpenditureForm>` (`:137-142`; note `ExpenditureForm.tsx:62-75` renders only the `"Add Expenditure"` button while reducer holds `type`, `amount`, `description`, `date`), `<SearchFilterBar>` (search, Month `<Input type="month">`, Type `<Select>`, clear, `:145-174`), `<ExpenditureTable>` (`:176-178`).
- **Data & States**: `.from('payments').select('*').in('type', ['materials_purchase', 'daily_expenditure', 'office_development', 'staff_salary'])` filtered by UTC month (`:48-61`). `DataTableSkeleton`, table loading/empty states, toast errors. `aria-label="Filter Month"` & `"Filter by Type"` (`:161,169`).

### Route 5: `/inventory` — Inventory & Purchases
- **File**: `admin-panel/src/app/(admin)/inventory/page.tsx:1-397` (`"use client"`, 5 dynamic SSR-disabled components `:10-32`), **Access**: `admin`, `receptionist` (`AdminLayout`).
- **Sections**: `<PageHeader>` + `"Log Purchase"` (`:171-186`), `<Tabs>` (`Current Stock & Items` vs `Purchase History`, `:189-193`), `<SearchFilterBar>` (`?search=` param supported + low-stock badge, `:199-213`), 9-col Inventory Table (`PAGE_SIZE = 20`, `<Pagination>`, row actions: Serials `<Tag>`, Add Stock `<PlusCircle>`, Edit `<Edit2>`, Delete `<Trash2>` deleting or soft-deactivating `products` on FK `23503`, `:131-152,215-335`), `<PurchaseHistoryTab>`, modals (`PurchaseIntakeModal`, `InventoryFormModal`, `StockSerialBackfillModal`, `AddStockModal`, `ConfirmationModal`, `:340-394`).
- **Data & States**: `.from('inventory').select('*, products!inner(*)', { count: 'exact' }).eq('products.is_active', true)` (`:75-89`), Realtime `admin-inventory-changes` (`inventory`, `products`, `:116-128`). `DataTableSkeleton`, `<EmptyState>`, toast errors. `scope="col"` on headers (`:223-231`), `aria-label` on row action buttons (`:287,295,303,311`).

### Route 6: `/job-types` — Job Types Catalog
- **File**: `admin-panel/src/app/(admin)/job-types/page.tsx:1-209` (`"use client"`), **Access**: `admin`, `receptionist` (`AdminLayout`).
- **Sections**: `<PageHeader>` + `"Add Job Type"` (`:100-108`), `<SearchFilterBar>` (debounced 300ms, `:110-116`), 5-col `<DataTable>` (`Job Type Title`, `Base Customer Charge`, `Technician Incentive`, clickable active toggle, Edit/Delete actions, `:118-188`), `<JobTypeFormModal>` (`:190-196`), `<ConfirmationModal isDestructive>` (`:198-206`).
- **Data & States**: `.from('job_types').select('*').order('created_at', { ascending: false })`, `.update({ is_active })`, `.delete()`. `<DataTable isLoading skeletonRows={5} skeletonCols={5}>`, `<EmptyState>`, toast errors. `aria-label` on Edit/Delete (`:171,179`); status toggle pill has no `aria-label`.

### Route 7: `/jobs` — Jobs Management
- **File**: `admin-panel/src/app/(admin)/jobs/page.tsx:1-581` (`"use client"`), **Access**: `admin`, `receptionist` (`AdminLayout`).
- **Sections**: `<PageHeader>` + `"Create Job"` (`/jobs/new`) + `"Export CSV"` (`exportJobsToCSV`, `:295-308`), `<Tabs>` (`All`, `active`, `Received`, `In Progress`, `Waiting for Materials`, `Completed`, `Delivered`, `Cancelled`, `:282-291,311-315`), Filter `<Card>` (debounced search, quick presets `Urgent`/`Waiting Parts`, expandable Secondary Filters drawer with Technician `<Select>`, Priority `<Select>`, From/To Date, `<ActiveFiltersBar>`, `:321-473`), 8-col Jobs Table (`PAGE_SIZE = 20`, `<Pagination>`, row click / `View` -> `/jobs/${id}`, inline `Reassign`, `:489-565`), `<ReassignTechnicianModal>` (`:568-578`).
- **Data & States**: `.rpc('get_job_status_counts')` fallback 7 `.from('jobs')` counts (`:66-111`), `.from('jobs')` with `technician` + `job_technicians` (`:119-144`), `.from('users')` active technicians (`:161-165`), Realtime `admin-joblist-changes` on `jobs` (`:193-203`). `DataTableSkeleton`, `<ErrorState>`, `<EmptyState>`; `aria-label` on controls, `aria-expanded`, `scope="col"` on headers.

### Route 8: `/jobs/new` — Create New Repair Job
- **Files**: `admin-panel/src/app/(admin)/jobs/new/page.tsx:1-366` + `admin-panel/src/app/(admin)/jobs/new/reducer.ts:1-99` (`"use client"`), **Access**: `admin`, `receptionist` (`AdminLayout`; `handleSubmit` verifies session/user and routes `/login` if missing `:149-268`).
- **Sections**: Success state renders `<JobSuccessCard>` (`:274-282`); form state renders `<PageHeader>` + Back button (`:286-294`) and 2-column `<form>` containing `<CustomerInfoCard>`, `<ServiceCatalogCard>`, `<DeviceIssueCard>`, `<AssignmentCard>`, and `Payment & Advance` `<Card>` (`advance_amount`, `:296-363`).
- **Validation & Submit**: `validate()` checks required `customer_name`, Indian contact (`validateAndNormalizeIndianPhone`), `reported_issue`, optional GSTIN regex (`:115-147`). Submit calls `.rpc('generate_job_code')`, `.rpc('find_or_create_device_type')`, `.rpc('find_or_create_customer')` (`p_created_via: 'job'`), `.from('jobs').insert(...)`, `.from('job_technicians').insert(...)` (extra techs), `.from('users')` lookup (`:149-268`).
- **Data & States**: Mount loads active `users` (technicians), `job_types`, `ui_device_types` (`:32-45`) + Realtime `new-job-users-realtime` on `users` (`:65-88`). Submit & catalog loading states; `advance_amount` `<label>` (`:351`) has no `htmlFor`/`id`.

### Route 9: `/jobs/[id]` — Job Detail & Billing
- **Files**: `admin-panel/src/app/(admin)/jobs/[id]/page.tsx:1-273` + `admin-panel/src/app/(admin)/jobs/[id]/reducer.ts:1-148` (`"use client"`), **Access**: `admin`, `receptionist` (`AdminLayout`).
- **Sections**: `<PageHeader>` (`"Print Job Card"` via `openJobCardPrint`, `"Back to Jobs"`, `:154-167`), 2-column grid (`:169-245`) with Left Column (`<JobInfoCard>`, `<JobMaterialsCard>`, conditional `<OnsiteDetailsCard>` when `job_type === 'Onsite'`, `<JobNotesCard>`) and Right Sticky Column (`<JobConfigCard>`, `<JobBillingCard>`), plus `<ConfirmationModal>`, `<ReassignTechnicianModal>`, and `<PrintProgressModal>`. *(Unused imports in `page.tsx`: `canCompleteJobMaterials`, `Card`, `EmptyState`.)*
- **Data & States**: Queries `jobs` (with `technician`, `job_technicians`, `job_type_ref`, `receptionist`), `job_materials`, `invoices` (with `invoice_items`), `users`, `.rpc('get_unique_device_types')`, `onsite_visits` (`:54-92`); Realtime `admin-job-detail-${id}` on `jobs` & `job_materials` (`:98-111`). `handleSaveJob` validates `customer_name`/`customer_contact` and sets `completed_at` when status becomes `'Completed'` (`:117-150`). `JobDetailSkeleton`, `<ErrorState>`.

### Route 10: `/materials` — Allocated Materials
- **File**: `admin-panel/src/app/(admin)/materials/page.tsx:1-642` (`"use client"`), **Access**: `admin`, `receptionist` (`AdminLayout`).
- **Sections**: `<PageHeader>` (`Refresh`, `Export CSV` via `exportMaterialsToCSV`, `:368-392`), 3 `<StatCard>`s (`:395-417`), status tabs (`Pending Holdings`, `Returned to Stock`, `All Ledger Records`, `:421-452`), `<SearchFilterBar>` + Technician `<Select>` (`aria-label="Filter by Technician"`, `:454-474`), 8-col `<DataTable>` (`Source Job` -> `/jobs/${id}`, `"Notify"` calling `.rpc('notify_technician_allocated_material')` fallback `.from('notifications').insert`, `"Mark Returned"` calling `window.confirm` + `.rpc('return_allocated_material')` or `.from('job_materials').update`, `:242-303,496-638`).
- **Data & States**: `.from('material_allotments')` + `.from('job_materials')`, Realtime `admin_materials_realtime` (`:70-123,219-239`). Skeleton rows, `<ErrorState>`, `<EmptyState>`, toasts.

### Route 11: `/pending-payments` — Pending Payments
- **File**: `admin-panel/src/app/(admin)/pending-payments/page.tsx:1-993` (`"use client"`), **Access**: `admin`, `receptionist` (`AdminLayout`).
- **Sections**: `<PageHeader>` (`Refresh`, `Export XLSX` via dynamic `xlsx`, `:401-426`), 3 `<StatCard>`s (`:429-451`), `<SearchFilterBar>` + `Expand All` / `Collapse All` (`:454-474`), customer accordion list `<CustomerPendingGroupCard>` (top 3 auto-expanded; links `"View Ledger"` -> `/customers?search=...`, `"Notify"` -> Edge Function `notify-on-finance-event` fallback `buildWhatsAppLink`, `"Record Payment"`, `:287-327,531-673`), `<RecordInstallmentModal>` (calls `.rpc('record_installment_payment')`, optionally renders `#money-receipt-print-frame`, `:685-993`).
- **Data & States**: TanStack Query `['pending-payments-groups']` (`.rpc('get_pending_invoices')` fallback `.from('invoices')`), Realtime `admin-pending-payments-channel` on `invoices` & `invoice_payments` (`:163-235`). `<PendingGroupCardSkeleton />`, `<ErrorState>`, `<EmptyState>`; nested table `<th>` cells lack `scope="col"` (`:605-611`).

### Route 12: `/reports` — Reports & Analytics
- **File**: `admin-panel/src/app/(admin)/reports/page.tsx:1-811` (`"use client"`, dynamic charts `:9-16`), **Access**: **`admin` only** (`role !== 'admin'` Access Denied `<EmptyState>`, `:414-424`).
- **Sections**: `<PageHeader>` (`Export CSV`, `:323-367,428-436`), 4 `<Tabs>` (`tech`, `customer`, `revenue`, `export`, `:405-410`):
  - `tech` (`:442-505`): `<Input type="month">`, `<TechPerformanceChart>`, productivity table (Completed `jobs`).
  - `customer` (`:508-595`): Search bar (debounced 300ms), 5-col table linking `/jobs/${job.id}`, `<Pagination>` (`PAGE_SIZE = 20`).
  - `revenue` (`:598-704`): 3 `<StatCard>`s (label states `"This Month"`, query filters last 30 days on `invoices` + `invoice_items`), `<RevenueChart>`, recent invoices table.
  - `export` (`:707-807`): Target month `<Input type="month">`, triggers Edge Functions `export-monthly-data` and `export-attendance-reports` (`:229-253`), polls `export_jobs_latest` every 3s up to 30 attempts (`:168-216`), shows status `<Badge>` and Google Drive `<a target="_blank">`.
- **States**: `DataTableSkeleton`, per-tab spinners, `<EmptyState>`, toasts.

### Route 13: `/salary` — Salary Management
- **File**: `admin-panel/src/app/(admin)/salary/page.tsx:1-159` (`"use client"`), **Access**: `isSalaryComingSoon(role)` renders `<ComingSoon />` for `'receptionist'`, `'technician'`, `'reception'` (`:66-72`); non-`'admin'` renders Access Denied (`:74-84`); `'admin'` sees 7 payroll tabs.
- **Sections**: `<PageHeader>`, 7 `<Tabs>` (`payroll` -> `<PayrollRunPanel>`, `calculate` -> `<SalaryCalculatorForm>` + `<SalaryBreakdownCard>`, `rates` -> `<StaffRateForm>`, `advance` -> `<AdvanceSalaryForm>`, `bonus` -> `<BonusForm>`, `leaves` -> `<LeaveManagement>`, `holidays` -> `<HolidayCalendarForm>`, `:86-156`).
- **Data & States**: `.from('users').select('*').order('name')` (`:31`) + Realtime `salary-users-realtime` on `users` (`:43-50`). `CardSkeleton` + `TableSkeleton`.

### Route 14: `/sales` — Invoices & Sales List
- **File**: `admin-panel/src/app/(admin)/sales/page.tsx:1-351` (`"use client"`), **Access**: `admin`, `receptionist` (`AdminLayout`).
- **Sections**: `<PageHeader>` (`Create Invoice` -> `/sales/new`, `Export CSV` via `exportSalesToCSV`, `:227-240`), `<Tabs>` (`All`, `Draft`, `Paid`, `Cancelled`, `:218-223,242`), Filter `<Card>` (debounced search, dates, `paymentFilter` `<Select>`, `<ActiveFiltersBar>`, `:244-289`), 8-col Invoices Table (`PAGE_SIZE = 20`, `<Pagination>`, row click -> `/sales/${inv.id}`, `:304-348`).
- **Data & States**: 4 head-count queries on `invoices` (`:53-71`), `.from('invoice_items')` line/serial match (`:80-90`), `.from('invoices')` joined `created_by_user:users(name)` + `getInvoiceSearchPatterns` (`:92-117`), Realtime `admin-invoices-changes` on `invoices` & `invoice_payments` (`:149-162`). `DataTableSkeleton`, `<ErrorState>`, `<EmptyState>`.

### Route 15: `/sales/new` — New Counter Sale
- **File**: `admin-panel/src/app/(admin)/sales/new/page.tsx:1-1193` (`"use client"`), **Access**: `admin`, `receptionist` (`AdminLayout`).
- **Sections**: Success view renders `"Invoice Created!"`, `Back to Invoices` (`/sales`), `Print Invoice` (`openInvoicePrint`), `New Invoice` reset, `<PrintProgressModal>` (`:486-532`). Form view renders Back + `<PageHeader>`, `Customer Details` (`<CustomerTypeahead>`, contact, email, GSTIN, address, `:547-601`), `Itemized Charges` (`tax_regime` `<Select>`, 8-col table with catalog search popover + keyboard nav, HSN, `<SerialSelectionDropdown>`, Qty, Rate, Tax %, editable Line Total via `reverseCalcLineFromTotal`, `:603-974`), `Payment & Notes` (`:978-1012`), `Bill Totals` (subtotal, CGST/SGST or IGST, editable `Grand Total` via `reverseCalcBillFromGrandTotal`, `Amount Paid`, Fast Cash `Exact`/`₹500`/`₹1000`/`₹2000`, `Create Invoice` submit, `:1015-1188`).
- **Data & States**: Catalog search `.from('inventory').select('..., products!inner(*)')` (`:211-216`), `.rpc('preview_invoice')` with client fallback (`:281-329`), submit sequence `.rpc('find_or_create_customer')` -> `.rpc('create_invoice')` -> `.rpc('claim_invoice_serials')` (`:414-467`). Button loading spinner, inline field errors, toasts (`previewLoading` boolean updated in state without visual spinner).

### Route 16: `/sales/[id]` — Sale / Job Invoice Detail
- **File**: `admin-panel/src/app/(admin)/sales/[id]/page.tsx:1-231` (`"use client"`), **Access**: `admin`, `receptionist` (`AdminLayout`).
- **Sections**: Back + `<PageHeader>` + `"Print Invoice"` (`openInvoicePrint`, `:66-100`), 2-col grid (`Customer Information` & `Invoice Summary` on left, `<PaymentRecordingBox>` on right calling `.rpc('record_installment_payment')`, `:102-162`), 7-col `Line Items` table + `<tfoot>` (`:165-226`), `<PrintProgressModal>` (`:228`). *(Unused imports/vars: `CreditCard` `:12`, `balanceDue` `:64`.)*
- **Data & States**: `.from("invoices").select("*, invoice_items(*)").eq("id", id).single()` (`:32-36`). Plain text `"Loading invoice..."` (`:48-50`), `<ErrorState>` (`:52-61`); `scope="col"` on headers (`:173-179`).

### Route 17: `/settings` — Profile & Settings
- **File**: `admin-panel/src/app/(admin)/settings/page.tsx:1-393` (`"use client"`), **Access**: `admin` or `receptionist` via `AdminLayout` (no in-page `role !== 'admin'` check; `Sidebar.tsx:102` excludes `/settings` from receptionist nav links).
- **Sections**: 2-col grid (`:185-390`) with 6 cards: `My Profile` (email disabled, name, password >= 6 chars -> `.from("users").update` + `supabase.auth.updateUser`), `Shop Details` (`localStorage` keys `repairshop_shop_name` / `repairshop_shop_address` only, `:108-115,159-176`), `Environment Config` (`process.env.NODE_ENV`), `Google Drive Integration` (docs & required secret names), `Security Info` (static text), `Notification Preferences` (local-state checkboxes + `"Manage WhatsApp Integration"` -> `/settings/whatsapp`).
- **Additional Non-Rendered Definitions**: Imports `webPushManager` (`:7-12`) and defines `handleToggleWebPush` & `handleSendTestPush` (`supabase.functions.invoke('send-notification')`, `:35-100`) without rendering triggers in JSX (`:180-393`).

### Route 18: `/settings/geofence` — Geofence Settings
- **File**: `admin-panel/src/app/(admin)/settings/geofence/page.tsx:1-223` (`"use client"`, dynamic `GeofenceMap` `:13-16`), **Access**: **`admin` only** (`role !== 'admin'` Access Denied `<EmptyState>`, `:131-141`).
- **Sections**: `<PageHeader>`, Saved Location/Radius card + `"Verify on Google Maps"` link or missing-geofence warning (`:151-179`), Radius slider (`50`–`2000`, step `25`) + `"Save Radius Only"` (`:182-212`; compares `radius === setting.radius` `:206,209`), `<GeofenceMap>` (`:214-220`).
- **Data & States**: `.from('geofence_settings').select('*').limit(1).maybeSingle()` (`:30-34`), `.update` / `.insert` (`:82-113`). Pulse skeleton (`:129,216`), toasts.

### Route 19: `/settings/whatsapp` — WhatsApp Customer Notifications
- **File**: `admin-panel/src/app/(admin)/settings/whatsapp/page.tsx:1-312` (`"use client"`), **Access**: **`admin` only** (`role !== 'admin'` Access Denied `<EmptyState>`, `:151-161`).
- **Sections**: `<PageHeader>` + `"Back to Settings"` (`/settings`, `:181-187`); Left Column (`Google Review Link` with `Save Settings` & `Test Link`, plus 7 event toggles in `Customer Notification Events`, `:192-247`; `notify_device_delivered` in state `:28` has no JSX toggle row); Right Column (`Test WhatsApp Delivery` invoking `notify-on-finance-event` + `Recent Logs` showing latest 25 `whatsapp_logs`, `:251-307`; `testMessage` state `:36` unused in JSX).
- **States**: Two `h-96` skeleton cards (`:136-149`), `"No WhatsApp logs found."` empty state (`:280-281`), toasts.

### Route 20: `/staff` — Staff Management
- **File**: `admin-panel/src/app/(admin)/staff/page.tsx:1-407` (`"use client"`), **Access**: **`admin` only** (`role !== 'admin'` Access Denied `<EmptyState>`, `:194-204`).
- **Sections**: `<PageHeader>` (`"Leave Requests"` -> `/staff/leaves`, `"Add Staff"`, `:209-222`), `<SearchFilterBar>` + Role `<Select>` (`config.roles`) + Status `<Select>` (`:224-261`), `<AddStaffModal>`, `<EditStaffModal>`, `<ConfirmationModal>`, 6-col Staff Table (`PAGE_SIZE = 20`, `<Pagination>`, actions: Edit, `<Link href="/attendance?search=...">`, Activate/Deactivate/Delete via `.rpc('admin_manage_staff_status')` with fallback Edge Function `admin-delete-user`, `:107-178,279-394`).
- **States / A11y**: `DataTableSkeleton`, `<EmptyState>`, `aria-label` on selects & all row action buttons, `scope="col"` on headers.

### Route 21: `/staff/leaves` — Leave Requests
- **File**: `admin-panel/src/app/(admin)/staff/leaves/page.tsx:1-181` (`"use client"`), **Access**: **`admin` only** (`role !== 'admin'` Access Denied `<EmptyState>`, `:85-95`).
- **Sections**: `<PageHeader>`, 5-col `<DataTable>` (`Employee`, `Leave Date`, `Reason`, `Status`, `Actions`: `Approve Leave` & `Reject Leave` opening `<ConfirmationModal>`, `:104-178`).
- **Data & States**: `.from('employee_leave').select('*, user:users!user_id(name)').order('created_at', { ascending: false })` (`:25-31`), `.update({ status, approved_at }).eq('id', id)` (`:66-69`). Skeleton rows, `<EmptyState>`, `aria-label` on action buttons (`:150,158`).

---

## 6. Design Tokens, Stylesheets, Contexts, Components, Hooks, Libs, Utils & Types

### 6.1 Theme Tokens & CSS Files
1. **`admin-panel/src/app/globals.css:1-210`**: Tailwind v4 `@import "tailwindcss"` + `@theme` CSS custom properties (`--color-admin-bg-base: #F8FAFC`, `--color-admin-bg-surface: #FFFFFF`, `--color-admin-accent: #6366F1`, `--color-admin-sidebar-bg: #0F172A`, semantic/status palette, radii `8/12/16/20px`, shadows, keyframes `fade-in`, `scale-in`, `slide-in-right`, `shimmer`, `shake`, `@media (prefers-reduced-motion: reduce)`, `.skeleton-pulse`, `.table-scroll-shadow`, and mobile `@media (max-width: 767px)` `16px` input font-size rule).
2. **`admin-panel/src/styles/expenditure.module.css:1-158`**: CSS module imported only by `ExpenditureForm.tsx:7`.
3. **`admin-panel/src/styles/salary.module.css:1-311`**: CSS module imported by all 8 components in `components/salary/` (`LeaveManagement.tsx:205` references class `styles.btnDestructive`, which is not defined in `salary.module.css`).
4. **`admin-panel/src/constants/colors.ts:1-34`**: Defines `ADMIN_COLORS` and `CHART_STATUS_COLORS` (0 imports in `admin-panel/src/`).
5. **`admin-panel/src/lib/tokens.ts:1-40`**: Defines legacy `ADMIN` palette object (0 imports in `admin-panel/src/`).

### 6.2 Contexts & Providers
1. **`admin-panel/src/context/AuthContext.tsx:1-181`**: Exports `AuthProvider` and `useAuth()`. Manages `supabase.auth.getSession()`, `onAuthStateChange`, `.from('users').select('*')`, window `focus` profile refresh, unauthenticated redirect to `/login`, and 60-minute idle sign-out (`IDLE_TIMEOUT_MS`).
2. **`admin-panel/src/context/AppConfigContext.tsx:1-135`**: Exports `AppConfigProvider` and `useAppConfig()`. Fetches 7 UI lookup tables (`ui_job_statuses`, `ui_priorities`, `ui_service_locations`, `ui_payment_statuses`, `ui_sale_statuses`, `ui_payment_methods`, `ui_roles`) ordered by `sort_order`.
3. **`admin-panel/src/providers/QueryProvider.tsx:1-26`**: Configures `@tanstack/react-query` (`staleTime: 60_000`, `gcTime: 300_000`, `refetchOnWindowFocus: false`, `retry: 1`).
4. **`admin-panel/src/components/common/ToastProvider.tsx:1-72`**: Exports `ToastProvider` and `useToast()` (`fixed bottom-6 right-6 z-50` toast queue).

### 6.3 Shared Components (`admin-panel/src/components/` — All 76 Files)
| Category | Component & File (`admin-panel/src/components/...`) | Primary Purpose / Exports | Referenced By |
|---|---|---|---|
| `layout/` | `AdminLayout.tsx:1-91` | Role + active user gate & shell | `(admin)/layout.tsx` |
| `layout/` | `NotificationsDropdown.tsx:1-330` | Notifications filterable dialog popover | `Topbar.tsx` |
| `layout/` | `Sidebar.tsx:1-185` | Role-filtered 14-item navigation drawer | `AdminLayout.tsx` |
| `layout/` | `Topbar.tsx:1-341` | Breadcrumbs, Realtime notifications bell, logout popover | `AdminLayout.tsx` |
| `attendance/` | `StaffAttendanceDrawer.tsx:1-385` | Slide-over monthly attendance + Drive preview + CSV | `(admin)/attendance/page.tsx` |
| `billing/` | `PaymentRecordingBox.tsx:1-333` | Installment payment recorder (`record_installment_payment`) | `JobBillingCard.tsx`, `sales/[id]/page.tsx` |
| `catalog/` | `JobTypeFormModal.tsx:1-171` | `job_types` create/edit modal | `(admin)/job-types/page.tsx` |
| `common/` | `ActiveFiltersBar.tsx:1-69` | Removable active filter chips | `(admin)/jobs/page.tsx`, `sales/page.tsx` |
| `common/` | `Badge.tsx:1-33` | Semantic pill badge | 20 files |
| `common/` | `Button.tsx:1-51` | Styled button (`forwardRef`, 5 variants × 4 sizes) | 47 files |
| `common/` | `CameraBarcodeScannerModal.tsx:1-278` | `getUserMedia` + `BarcodeDetector` serial scanner | `PurchaseIntakeModal`, `SerialSelectionDropdown`, `StockSerialBackfillModal`, `JobMaterialsCard` |
| `common/` | `Card.tsx:1-46` | `Card`, `CardHeader`, `CardTitle`, `CardContent` | 32 files |
| `common/` | `ComingSoon.tsx:1-28` | Coming-soon placeholder card | `(admin)/salary/page.tsx` |
| `common/` | `ConfirmationModal.tsx:1-97` | Focus-trapped `<dialog>` confirmation prompt | `(admin)/jobs/[id]`, `job-types`, `staff/leaves`, `staff`, `inventory` |
| `common/` | `DataTable.tsx:1-111` | Table primitives with sticky header & skeleton toggle | `job-types`, `staff/leaves`, `materials`, `ExpenditureTable` |
| `common/` | `EmptyState.tsx:1-46` | Empty list/access-denied state | 22 files |
| `common/` | `ErrorState.tsx:1-49` | Error retry card | 8 route pages |
| `common/` | `Input.tsx:1-24` | Styled input (`forwardRef`) | 29 files |
| `common/` | `LoadingState.tsx:1-59` | Exports unused `LoadingState`; re-exports `Skeleton*` aliases | `(admin)/page.tsx`, `salary/page.tsx` (for `Skeleton` aliases) |
| `common/` | `Modal.tsx:1-166` | Focus-trapped modal shell (`sm`..`full`) | `(admin)/customers`, `pending-payments`, `MaterialReconciliationModal`, `CustomerLedgerTab` |
| `common/` | `PageHeader.tsx:1-30` | `<h1>` page header + actions slot | 21 pages |
| `common/` | `Pagination.tsx:1-55` | Paginator with range summary | 9 pages/components |
| `common/` | `PrintProgressModal.tsx:1-93` | PDF/print progress modal | `JobSuccessCard`, `jobs/[id]`, `JobBillingCard`, `sales/[id]`, `sales/new` |
| `common/` | `PriorityBadge.tsx:1-21` | `AppConfigContext` priority pill | `JobConfigCard`, `JobInfoCard`, `(admin)/page.tsx`, `jobs/page.tsx` |
| `common/` | `ProgressBar.tsx:1-56` | Percentage progress bar | *(0 imports in `admin-panel/src/`)* |
| `common/` | `SearchFilterBar.tsx:1-85` | Search input + filter/action slots | 8 pages |
| `common/` | `SectionCard.tsx:1-55` | Section card container | *(0 imports in `admin-panel/src/`)* |
| `common/` | `Select.tsx:1-32` | Styled select (`forwardRef`) | 16 files |
| `common/` | `Skeleton.tsx:1-184` | Skeleton primitive & page skeletons | 13 files |
| `common/` | `StatCard.tsx:1-98` | Animated KPI card (`useCountUp`) | 5 files |
| `common/` | `StatusBadge.tsx:1-21` | `AppConfigContext` job status pill | 5 files |
| `common/` | `Tabs.tsx:1-43` | Accessible tab bar | 7 files |
| `common/` | `Textarea.tsx:1-23` | Styled textarea (`forwardRef`) | 9 files |
| `common/` | `Toast.tsx:1-97` | Toast banner item | `ToastProvider.tsx` |
| `common/` | `ToastProvider.tsx:1-72` | Toast context + stack | `app/layout.tsx` + 28 consumers |
| `customers/` | `CustomerLedgerTab.tsx:1-828` | Customer invoices/payments/wallet ledger & Excel export | `(admin)/customers/page.tsx` |
| `customers/` | `CustomerTypeahead.tsx:1-232` | Debounced `.rpc('search_customers_v2')` dropdown | `CustomerInfoCard.tsx`, `(admin)/sales/new/page.tsx` |
| `dashboard/` | `JobsPieChart.tsx:1-34` | Recharts `<PieChart>` | *(0 imports in `admin-panel/src/`)* |
| `dashboard/` | `RevenueChart.tsx:1-57` | Recharts `<BarChart>` | `(admin)/page.tsx`, `reports/page.tsx` |
| `dashboard/` | `TechPerformanceChart.tsx:1-21` | Recharts technician `<BarChart>` | `(admin)/reports/page.tsx` |
| `expenditure/` | `ExpenditureForm.tsx:1-75` | Inserts `payments` on submit; JSX renders submit button without inputs for reducer fields (`:20-28,62-75`) | `(admin)/expenditure/page.tsx` |
| `expenditure/` | `ExpenditureSummaryCards.tsx:1-53` | 4 expenditure category `<StatCard>`s | `(admin)/expenditure/page.tsx` |
| `expenditure/` | `ExpenditureTable.tsx:1-76` | 4-col payments `<DataTable>` | `(admin)/expenditure/page.tsx` |
| `inventory/` | `AddStockModal.tsx:1-129` | `.rpc('add_stock')` modal | `(admin)/inventory/page.tsx` |
| `inventory/` | `InventoryFormModal.tsx:1-325` | 2-tab product/stock edit or `.rpc('create_product_with_opening_stock')` | `(admin)/inventory/page.tsx` |
| `inventory/` | `ProductTypeahead.tsx:1-254` | `.rpc('search_products_catalog')` dropdown | `PurchaseIntakeModal.tsx` |
| `inventory/` | `PurchaseDetailModal.tsx:1-317` | `.rpc('get_purchase_order_details')` modal | `PurchaseHistoryTab.tsx` |
| `inventory/` | `PurchaseHistoryTab.tsx:1-296` | `.rpc('get_purchase_history')` list | `(admin)/inventory/page.tsx` |
| `inventory/` | `PurchaseIntakeModal.tsx:1-1026` | 2-step PO intake -> `.rpc('log_multi_item_purchase')` + invoice image Storage upload | `(admin)/inventory/page.tsx` |
| `inventory/` | `SerialSelectionDropdown.tsx:1-353` | `.rpc('search_available_serials')` multi-select + camera scanner | `JobBillingCard.tsx`, `(admin)/sales/new/page.tsx` |
| `inventory/` | `StockSerialBackfillModal.tsx:1-406` | Inserts `inventory_unit_serials` & sets `is_serial_tracked` | `(admin)/inventory/page.tsx` |
| `jobs/` | `ReassignTechnicianModal.tsx:1-154` | Multi-tech checklist -> `job_technicians` | `(admin)/jobs/page.tsx`, `jobs/[id]/page.tsx` |
| `jobs/detail/` | `JobBillingCard.tsx:1-744` | Itemized GST editor, serial picker, payment box, print, WhatsApp | `(admin)/jobs/[id]/page.tsx` |
| `jobs/detail/` | `JobConfigCard.tsx:1-170` | Status/priority/type editor & assigned techs | `(admin)/jobs/[id]/page.tsx` |
| `jobs/detail/` | `JobInfoCard.tsx:1-233` | Customer/device edit + material reconciliation trigger | `(admin)/jobs/[id]/page.tsx` |
| `jobs/detail/` | `JobMaterialsCard.tsx:1-230` | Materials list, inline add with scanner, delete | `(admin)/jobs/[id]/page.tsx` |
| `jobs/detail/` | `JobNotesCard.tsx:1-68` | Updates `jobs.work_notes` | `(admin)/jobs/[id]/page.tsx` |
| `jobs/detail/` | `MaterialReconciliationModal.tsx:1-230` | Adjusts `used_qty` & calls `.rpc('complete_job_materials')` | `JobInfoCard.tsx` |
| `jobs/detail/` | `OnsiteDetailsCard.tsx:1-241` | Onsite visit Drive thumbnails & GPS links | `(admin)/jobs/[id]/page.tsx` |
| `jobs/new/` | `AssignmentCard.tsx:1-91` | Job type, priority, multi-tech checkboxes, submit | `(admin)/jobs/new/page.tsx` |
| `jobs/new/` | `CustomerInfoCard.tsx:1-123` | Customer intake + `<CustomerTypeahead>` | `(admin)/jobs/new/page.tsx` |
| `jobs/new/` | `DeviceIssueCard.tsx:1-165` | Device combobox + reported issue + remarks | `(admin)/jobs/new/page.tsx` |
| `jobs/new/` | `JobSuccessCard.tsx:1-91` | Post-create summary, print job card, billing link | `(admin)/jobs/new/page.tsx` |
| `jobs/new/` | `ServiceCatalogCard.tsx:1-63` | Active `job_types` selector | `(admin)/jobs/new/page.tsx` |
| `salary/` | `AdvanceSalaryForm.tsx:1-129` | `.rpc('record_advance_salary')` + DOMPurify receipt print | `(admin)/salary/page.tsx` |
| `salary/` | `BonusForm.tsx:1-130` | `.rpc('record_bonus')` | `(admin)/salary/page.tsx` |
| `salary/` | `HolidayCalendarForm.tsx:1-161` | `holidays` table CRUD | `(admin)/salary/page.tsx` |
| `salary/` | `LeaveManagement.tsx:1-231` | Paginated `employee_leave` CRUD/approvals | `(admin)/salary/page.tsx` |
| `salary/` | `PayrollRunPanel.tsx:1-353` | Batch/single `calculate-monthly-salary` runner | `(admin)/salary/page.tsx` |
| `salary/` | `SalaryBreakdownCard.tsx:1-245` | Payroll breakdown display, HTML slip, mark paid | `(admin)/salary/page.tsx` |
| `salary/` | `SalaryCalculatorForm.tsx:1-102` | Single-staff `calculate-monthly-salary` trigger | `(admin)/salary/page.tsx` |
| `salary/` | `StaffRateForm.tsx:1-209` | `staff_rates` upsert form | `(admin)/salary/page.tsx` |
| `settings/` | `GeofenceMap.tsx:1-377` | React-Leaflet map + OpenStreetMap Nominatim search | `(admin)/settings/geofence/page.tsx` |
| `staff/` | `AddStaffModal.tsx:1-209` | Invokes Edge Function `admin-create-user` | `(admin)/staff/page.tsx` |
| `staff/` | `EditStaffModal.tsx:1-146` | Invokes `.rpc('admin_update_staff_details')` | `(admin)/staff/page.tsx` |
| `suppliers/` | `SupplierTypeahead.tsx:1-248` | Debounced `.rpc('search_suppliers')` dropdown | `PurchaseIntakeModal.tsx` |

### 6.4 Hooks, Libs, Utils & Types
- **Hooks (`admin-panel/src/hooks/`)**: `useCountUp.ts:1-55` (rAF counter used by `StatCard.tsx`), `useHardwareBarcodeScanner.ts:1-81` (HID barcode listener used by `PurchaseIntakeModal.tsx`, `StockSerialBackfillModal.tsx`).
- **Libs (`admin-panel/src/lib/`, non-test)**:
  - `supabase.ts:1-6`, `utils.ts:1-6` (`cn`), `edgeFunctions.ts:1-49` (`parseEdgeFunctionError`), `invoiceClient.ts:1-161` (`openInvoicePrint`, `downloadInvoiceHtml` -> `/functions/v1/generate-invoice`), `jobCardClient.ts:1-234` (`openJobCardPrint`), `customerLedgerExcel.ts:1-441` (`buildCustomerLedgerWorkbook`), `siteUrl.ts:1-42` (`getSiteUrl`), `webNotifications.ts:1-138` (`playNotificationChime`, `requestWebNotificationPermission`, `showWebNotification`), `webPushManager.ts:1-191` (`checkWebPushSupport`, `subscribeToWebPush`, `unsubscribeFromWebPush`; imported only by `settings/page.tsx:7-12` for unrendered handlers), `driveHelpers.ts:1-4` (0 imports in `src/`), `tokens.ts:1-40` (0 imports in `src/`).
- **Utils (`admin-panel/src/utils/`, non-test)**:
  - `csv.ts:1-145` (`exportJobsToCSV`, `exportAttendanceToCSV`), `formatDate.ts:1-19`, `materialsCsv.ts:1-49`, `receiptHtml.ts:1-76`, `salarySlipHtml.ts:1-138`, `salesCsv.ts:1-50`, `salary.ts:1-110` (`calculateNetSalary` — imported only by `salary.test.ts`).
- **Types (`admin-panel/src/types/`)**: `inventory.ts:1-37`, `salary.ts:1-185`, `sales.ts:1-59`.
- **Lint & TypeScript Config**: `admin-panel/eslint.config.mjs:1-23`, `admin-panel/tsconfig.json:1-51` (`@shared/*` -> `./src/shared/*`, directory not present; `@repairshop/shared` -> `../packages/shared/index.ts`).
