# Phase 4C — Web Pages (Staff, Reports, Salary, Expenditure, Settings, Public Feedback, Error Boundaries)

> **Evidence Rule:** Every file path, line number, component name, query, layout class, and state comes directly from the codebase read in this session or live Chrome inspection (`feedback`, `settings/geofence`? Auth-gated runtime styles marked `UNVERIFIED`).  
> **Routes Covered:** `W17` (`/staff`), `W18` (`/staff/leaves`), `W19` (`/reports`), `W20` (`/reports/technicians/[id]`), `W21` (`/salary`), `W22` (`/expenditure`), `W23` (`/settings`), `W24` (`/settings/geofence`), `W25` (`/settings/whatsapp`), plus public `W3` (`/feedback/[token]`) and `app/error.tsx` & `app/global-error.tsx`.

---

## `W17` — `/staff` (Staff Management)

- **File:** [`d:\Digital Solution\admin-panel\src\app\(admin)\staff\page.tsx`](file:///d:/Digital%20Solution/admin-panel/src/app/%28admin%29/staff/page.tsx) (454 lines)
- **Layout:** `AdminLayout`
- **Auth / Role:** **Admin only** (`if (role !== 'admin')` renders `Lock` Access Denied `<EmptyState>`)
- **Live Computed Verification:** `UNVERIFIED` (code-derived)

### Structural Wireframe & Elements

- **Header (`L262–275`):** `<PageHeader title="Staff Management">` + outline `"Leave Requests"` (`CalendarDays 15px`, navigates via `window.location.href = '/staff/leaves'` rather than `router.push`) + primary `"Add Staff"` (`Plus 15px`, opens `<AddStaffModal>`).
- **Filter Bar (`L277–314`):** `<SearchFilterBar>` (`"Search staff by name or email..."`) + Role `<Select>` populated dynamically from `useAppConfig().roles` (`All Roles`, plus `config.roles`) + Status `<Select>` (`All Statuses`, `Active Staff`, `Inactive Staff`).
- **DataTable (`L329–439`, `PAGE_SIZE = 20`):**
  `Staff (28%: avatar initial + bold name + lg:hidden email)`, `Contact lg+ (24%: email + phone)`, `Role (12%: pill badge)`, `Status (11%: Active/Inactive <Badge>)`, `Joined xl+ (11%)`, `Actions (18%: Pencil Edit -> EditStaffModal, CalendarDays Link -> /attendance?search=..., Check/Ban Activate/Deactivate -> admin_manage_staff_status RPC with ConfirmationModal, Trash2 Delete -> admin-delete-user Edge Function with ConfirmationModal)`.
- **Touch Target Note:** All 4 icon buttons (`L209–255`) are `h-8 w-8` (`32×32px` < `44px`).

---

## `W18` — `/staff/leaves` (Leave Requests)

- **File:** [`d:\Digital Solution\admin-panel\src\app\(admin)\staff\leaves\page.tsx`](file:///d:/Digital%20Solution/admin-panel/src/app/%28admin%29/staff/leaves/page.tsx) (234 lines)
- **Layout:** `AdminLayout`
- **Auth / Role:** **Admin only**
- **Live Computed Verification:** `UNVERIFIED` (code-derived)

### Element Inventory & Behaviors

- **Data Query (`L26`):** Fetches `employee_leave` with joined user name; updates status (`approved` | `rejected`) after confirming via `<ConfirmationModal>`.
- **DataTable (`5 cols`):** `Employee (22%)`, `Leave Date (16%)`, `Reason (34%)`, `Status (14%: Pending warning / Approved success / Rejected danger)`, `Actions (14%: only shown when status === 'pending'; two 32×32px h-8 w-8 buttons Check Approve green-tinted and X Reject amber-tinted)`.
- **UX Observation:** No search/filter bar or pagination, and no "Back to Staff" link in `<PageHeader>` (`L181–184`).

---

## `W19` — `/reports` (Reports & Analytics)

- **File:** [`d:\Digital Solution\admin-panel\src\app\(admin)\reports\page.tsx`](file:///d:/Digital%20Solution/admin-panel/src/app/%28admin%29/reports/page.tsx) (853 lines)
- **Layout:** `AdminLayout`
- **Auth / Role:** **Admin only**
- **Live Computed Verification:** `UNVERIFIED` (code-derived)

### Tabs & Element Inventory

- **Header Action (`L433–437`):** `<Button variant="outline" size="sm" leftIcon={<Download size={14} />}>Export CSV</Button>` (dynamically builds CSV for active tab `tech` / `customer` / `revenue`).
- **Tabs (`<Tabs>`):**
  1. `tech` (**Technician Performance**): Embeds `<TechnicianPerformanceSection />` (leaderboard + ratings table linking to `/reports/technicians/[id]`), plus month filter (`type="month"`), `<TechPerformanceChart>` (dynamic import, `h-96`), and **Technician Productivity** `<DataTable>` (`70%` Technician avatar+name / `30%` monospace Completed count).
  2. `customer` (**Customer Repair History**): Search card (`"Search by customer name or phone..."` + clear `X` button + `"Search"` button) + clickable `<DataTable>` (`Job 18%`, `Customer 30%`, `Device lg+ 28%`, `Status 24%`, 20/page `<Pagination>` -> navigates to `/jobs/[id]`).
  3. `revenue` (**30-Day Revenue**): 3 `<StatCard>`s (`Total Revenue`, `Labour Revenue`, `Parts Revenue`) + `<RevenueChart>` (`h-80` card) + **Recent Invoices** `<DataTable>` (`Job / Invoice 24%`, `Customer 34%`, `Amount 22%`, `Status PAID/UNPAID 20%`).
  4. `export` (**Google Drive Exports**): Target month `<Input type="month">` + 2 action cards (**Monthly Data Export** & **Attendance Reports Export**) showing last export job `<StatusBadge>`, date, Drive `<ExternalLink>` if succeeded, and trigger button.

---

## `W20` — `/reports/technicians/[id]` (Technician Review Detail)

- **File:** [`d:\Digital Solution\admin-panel\src\app\(admin)\reports\technicians\[id]\page.tsx`](file:///d:/Digital%20Solution/admin-panel/src/app/%28admin%29/reports/technicians/%5Bid%5D/page.tsx) (547 lines)
- **Layout:** `AdminLayout` (`max-w-6xl mx-auto w-full`)
- **Auth / Role:** **Admin only**
- **Live Computed Verification:** `UNVERIFIED` (code-derived)

### Element Inventory & Behaviors

- **Top Breadcrumb Row (`L282–295`):** `Back to Reports` (`ArrowLeft 16px` link to `/reports`) + leaderboard qualification `<Badge>` (`Qualified for Leaderboard` if `feedback_count >= MIN_RANKING_REVIEWS`, else `Needs N+ reviews to qualify`).
- **5 Metric Summary Cards (`grid-cols-1 sm:grid-cols-2 lg:grid-cols-5`, `L303–334`):** `Tech Avg Rating` (`★`), `Experience Avg`, `Completed Jobs`, `Feedback Count`, `Performance Score` (`text-admin-accent`).
- **2-Column Breakdown (`grid-cols-1 lg:grid-cols-2`):**
  - Left: **1 to 5 Star Distribution** progress bars (`bg-amber-400` for 3–5★, `bg-red-500` for 1–2★).
  - Right: **Recent Score History** list by month (`month`, review count, `avg_rating ★`, score `<Badge>`).
- **Customer Reviews & Low-Rating Resolution Card (`L408–544`):**
  - Header toggles: `"All (N)"` vs `"Low Ratings (N)"` (<= 2 stars).
  - Per-review block: Clickable `#job_code` link (`/jobs/[id]`), device label, Tech rating badge, Experience badge, `Resolved` / `Needs Follow-up` badge, submission timestamp, sanitized customer comment (`bg-admin-bg-subtle`), `<textarea>` for **Admin Response / Resolution Note**, `"Save Response"` + `"Mark Resolved"` buttons.

---

## `W21` — `/salary` (Payroll & Salary Management)

- **File:** [`d:\Digital Solution\admin-panel\src\app\(admin)\salary\page.tsx`](file:///d:/Digital%20Solution/admin-panel/src/app/%28admin%29/salary/page.tsx) (159 lines)
- **Layout:** `AdminLayout`
- **Auth / Role:** **Admin only** (note: `isSalaryComingSoon(role)` check can also render `<ComingSoon />`)
- **Live Computed Verification:** `UNVERIFIED` (code-derived)

### Structure & Sub-Modules

- **Tabs (`<Tabs>`, 7 tabs):**
  1. `payroll` (`PlayCircle`): `<PayrollRunPanel staff={staff} />`
  2. `calculate` (`Calculator`): `<SalaryCalculatorForm>` + `<SalaryBreakdownCard>`
  3. `rates` (`Settings`): `<StaffRateForm>`
  4. `advance` (`Wallet`): `<AdvanceSalaryForm>`
  5. `bonus` (`Gift`): `<BonusForm>`
  6. `leaves` (`ClipboardList`): `<LeaveManagement>`
  7. `holidays` (`Calendar`): `<HolidayCalendarForm>`
- **Realtime:** Subscribes to `users` table changes to keep `staff` list fresh.

---

## `W22` — `/expenditure` (Expenditure Tracking)

- **File:** [`d:\Digital Solution\admin-panel\src\app\(admin)\expenditure\page.tsx`](file:///d:/Digital%20Solution/admin-panel/src/app/%28admin%29/expenditure/page.tsx) (181 lines)
- **Layout:** `AdminLayout`
- **Auth / Role:** **Admin only**
- **Live Computed Verification:** `UNVERIFIED` (code-derived)

### Structure & Elements

- **Data Query (`L48–58`):** Queries `payments` for selected `month` (`YYYY-MM`) with `type IN ('materials_purchase', 'daily_expenditure', 'office_development', 'staff_salary')`.
- **Top Action:** `"Export XLSX"` (`xlsx` dynamic import -> `expenditure-${month}.xlsx`).
- **Sections Top-to-Bottom:**
  1. `<ExpenditureSummaryCards payments={payments} />`
  2. `<ExpenditureForm currentAdminId={profile.id} />` (inline creation form)
  3. `<SearchFilterBar>` (`"Search expense description..."`) + Month picker (`type="month"`, `w-40`) + Type `<Select>` (`w-48`: `All Types`, `Materials Purchase`, `Daily Expenditure`, `Office Development`, `Staff Salary`)
  4. `<ExpenditureTable payments={filtered} isLoading={loading} />`

---

## `W23` — `/settings` (System Settings Hub)

- **File:** [`d:\Digital Solution\admin-panel\src\app\(admin)\settings\page.tsx`](file:///d:/Digital%20Solution/admin-panel/src/app/%28admin%29/settings/page.tsx) (626 lines)
- **Layout:** `AdminLayout` + `settings/layout.tsx` (`SettingsNav` breadcrumb/pill nav)
- **Auth / Role:** Authenticated staff (`Modules Hub` shown to `role === 'admin'` only)
- **Live Computed Verification:** `UNVERIFIED` (code-derived)

### Sections & Interactive Cards

1. **Dedicated Admin Modules Hub (`L281–355`, `grid-cols-1 md:grid-cols-2`, Admin only):**
   - Card Link `/settings/geofence`: `Geofence & Attendance Location` (`MapPin 20px`), status badge (`{radius} m radius` or `Setup required`), saved lat/lng summary, `ArrowRight` hover micro-shift (`group-hover:translate-x-0.5`).
   - Card Link `/settings/whatsapp`: `WhatsApp Gateway & Alerts` (`MessageCircle 20px` in `bg-emerald-50 text-emerald-700`), live gateway status badge (`Connected`, `{status}`, `Paused`, `Configure`), linked phone preview.
2. **Core Settings 2-Column Grid (`lg:grid-cols-2`, `L358–623`):**
   - **Left Column:**
     - `My Profile` Card: Disabled Email (`bg-admin-bg-subtle`), Editable Full Name, New Password input, `"Save Profile"` button.
     - `Shop Details` Card: Shop Name, Branch Address (`localStorage` preference), `"Save Shop Details"` outline button.
   - **Right Column:**
     - `Browser Push Notifications` Card: Subscription status `<Badge>`, session permission display, `"Enable Push"` / `"Disable Push"` toggle button, `"Refresh"` & `"Send Test Push"` (`send-notification` Edge Function) buttons, diagnostic result banner.
     - `Environment & Security` Card: Supabase DB Connected badge, Runtime Mode (`Development`/`Production`), RLS security notice.
     - `Google Drive Integration` Card: `GOOGLE_CLIENT_ID`, `GOOGLE_CLIENT_SECRET`, `GOOGLE_REFRESH_TOKEN` server secret instructions + docs link.

---

## `W24` — `/settings/geofence` (Geofence Settings)

- **File:** [`d:\Digital Solution\admin-panel\src\app\(admin)\settings\geofence\page.tsx`](file:///d:/Digital%20Solution/admin-panel/src/app/%28admin%29/settings/geofence/page.tsx) (366 lines) + [`GeofenceMap.tsx`](file:///d:/Digital%20Solution/admin-panel/src/components/settings/GeofenceMap.tsx)
- **Layout:** `AdminLayout` + `SettingsNav`
- **Auth / Role:** **Admin only**
- **Live Computed Verification:** `UNVERIFIED` (code-derived; `media_1796168848031_5a07798c.jpg` confirms desktop layout with map, radius slider, saved card)

### Structure & Elements

- **Unconfigured Alert Banner (`L182–189`):** Amber warning banner if no `geofence_settings` row exists yet.
- **2-Column Workspace (`xl:grid-cols-12`):**
  - **Left Column (`xl:col-span-4`, 2 cards):**
    1. **Saved Shop Zone (`L196–264`):** `Active`/`Unset` badge, 2-column Coordinate (`lat`/`lng` 6 decimals) & Saved Radius (`m`) tiles, `"Copy Coords"` button + `"Google Maps"` external link.
    2. **Check-in Radius (`L267–352`):** Range slider (`min=50`, `max=2000`, `step=25`, `accent-admin-accent`), 5 **Quick Presets** (`grid-cols-5`, showing radius + strict/practical/lenient hint; active preset uses `bg-admin-accent text-white`), and dirty-state `"Save Radius"` button (`Save Radius` primary when dirty, `Radius Saved` disabled secondary when synced).
  - **Right Column (`xl:col-span-8`):** `<GeofenceMap>` (`dynamic` Leaflet map + Nominatim search + Current Location button + manual Lat/Lng inputs + interactive pin & purple radius circle).

---

## `W25` — `/settings/whatsapp` (WhatsApp Gateway & Alerts)

- **File:** [`d:\Digital Solution\admin-panel\src\app\(admin)\settings\whatsapp\page.tsx`](file:///d:/Digital%20Solution/admin-panel/src/app/%28admin%29/settings/whatsapp/page.tsx) (1221 lines)
- **Layout:** `AdminLayout` + `SettingsNav`
- **Auth / Role:** **Admin only**
- **Live Computed Verification:** `UNVERIFIED` (code-derived)

### Structure & Elements

- **2-Column Grid (`xl:grid-cols-12`):**
  - **Left (`xl:col-span-5`):**
    1. **Shop WhatsApp Session (Baileys Gateway Card, `L772–978`):** `Live Socket` indicator + state `<Badge>`; when `CONNECTED` shows linked `+phoneNumber`, `"Refresh"`, `"Disconnect (Keep Link)"`, and destructive `"Unlink Device"` (opens `<ConfirmationModal>`); when disconnected offers `"Scan QR Code"` (`img w-52 h-52`) vs `"8-Char Pairing Code"` (`tel` input + monospace 8-char code + `"Copy"`) mode switcher.
    2. **Google Review Link Card (`L981–1029`):** URL input + `"Test Link"` + `"Save URL"` button.
    3. **Test Outbox Delivery Card (`L1032–1062`):** Mobile number input + `"Send Test"` (queues message via `notify-on-finance-event` / `whatsapp_messages`).
  - **Right (`xl:col-span-7`):**
    4. **Customer Notification Triggers (`L1067–1137`):** Master switch (`role="switch"`, `aria-checked`, `bg-emerald-600` vs `bg-admin-border-strong`) + 7 lifecycle `<switch>` toggles (`notify_job_created`, `notify_job_status_changed`, `notify_job_completed`, `notify_review_link`, `notify_sale_created`, `notify_invoice_pdf`, `notify_payment_pending`).
- **Full-Width Bottom Card (`L1142–1207`):** **WhatsApp Outbox & Delivery Log** (`limit 40`), status filter pills (`all`, `queued`, `sending`, `sent`, `delivered`, `read`, `failed`), `"Retry All Failed (N)"`, `"Refresh Log"`, `<DataTable>` (`Customer 24%`, `Event 18%`, `Status 13%`, `Tries lg+ 9%`, `Time xl+ 16%`, `Details / Actions 20%`: stored PDF button + per-row `"Retry"` + inline error text).

---

## `W3` — `/feedback/[token]` (Public Customer Feedback Portal)

- **File:** [`d:\Digital Solution\admin-panel\src\app\feedback\[token]\page.tsx`](file:///d:/Digital%20Solution/admin-panel/src/app/feedback/%5Btoken%5D/page.tsx) (409 lines) + [`feedback/layout.tsx`](file:///d:/Digital%20Solution/admin-panel/src/app/feedback/layout.tsx)
- **Layout:** Public minimal shell (`bg-slate-50`, DS round blue `#2563EB` badge header, `max-w-lg`) — **wrapped inside `AuthProvider` at root!**
- **Auth / Role:** Intended Public (no login required, token-gated via `/api/feedback`)
- **Live Chrome Result (`1440px` / `768px` / `390px`):** **CRITICAL BUG CONFIRMED LIVE** — Unauthenticated visits redirect to `/login`! Root cause in [`AuthContext.tsx:55-57,98-100`](file:///d:/Digital%20Solution/admin-panel/src/context/AuthContext.tsx#L55-L57): `if (window.location.pathname !== '/login') router.push('/login')` intercepts ALL routes except `/login`. Runtime styles of `/feedback/[token]` are therefore `UNVERIFIED` via browser when unauthenticated (UI visible in screenshot `media_1796169286640_a03dd97f.jpg` matches code).

### All Code-Defined UI States & Elements

1. **Loading (`L216–225`):** White `rounded-2xl` card (`border-slate-200`) with `animate-pulse` skeleton bars.
2. **Transient Error (`L227–243`):** `"Unable to load feedback form"` + `"Try Again"` button (`bg-blue-600`).
3. **Invalid / Expired / Used Link (`L245–257`):** Circular `Lock` icon (`48×48px`), `"This link is no longer valid"`, contact copy.
4. **Active Feedback Form (`L295–408`):**
   - Job pill (`bg-blue-50 text-blue-700`, `Job #{job_display_id}`), dynamic `<h1>` (`"Rate your repair & technician"` or `"How was your service experience?"`), Device label.
   - Hidden honeypot input (`left: -9999px`, `tabIndex={-1}`).
   - **Per-Technician `StarPicker` cards + Overall Repair Experience `StarPicker`:** Each star is `44×44px` (`h-11 w-11 rounded-xl`, `role="radio"`, `aria-checked`, `aria-label`), wrapped in `role="radiogroup"`. Selected value displays pill badge (`1/5 · Poor` … `5/5 · Excellent`).
   - **Written Feedback `<textarea>`:** `maxLength={1000}` with live character counter (`0/1000`).
   - Validation error banner (`role="alert"`, `bg-red-50 border-red-200 text-red-700`) + full-width submit CTA (`bg-blue-600 hover:bg-blue-700`).
5. **Thank-You State (`L259–291`):** Green `CheckCircle2` (`56×56px`), thank-you message, optional `"Leave a Google Review"` external CTA button (`bg-blue-600`).

---

## Global & Segment Error Boundaries

| Surface | File | Visuals & Actions |
|---|---|---|
| **App Segment Error** | [`app/error.tsx`](file:///d:/Digital%20Solution/admin-panel/src/app/error.tsx) (34 lines) | Centered Tailwind layout: red `h2` `"Something went wrong!"`, muted explanation, monospace `error.message` card (`bg-gray-100`), `<Button variant="primary" onClick={reset}>Try again</Button>`. |
| **Root Global Error** | [`app/global-error.tsx`](file:///d:/Digital%20Solution/admin-panel/src/app/global-error.tsx) (28 lines) | Standalone `<html><body>` with inline styles (`#dc2626` heading `"Critical Error"`, `#6b7280` subtext, `#2563eb` `"Try again"` button). Note: Drift from `#4338CA` brand token & zero minimum padding on small viewports other than `24px`. |

### UX Observations (Batch 4C)

1. **`AuthContext.tsx` blocks public `/feedback/[token]` & `/reset-password` for unauthenticated visitors** — highest-severity web routing bug found.
2. **Color Token Drift on `/feedback/[token]` & `global-error.tsx`:** Uses Tailwind `bg-blue-600` (`#2563EB`) instead of brand `--color-admin-accent` (`#4F46E5` / `#4338CA`).
3. **Navigation Inconsistency in `/staff` (`L267`):** Uses `window.location.href = '/staff/leaves'` (triggers full page reload) instead of Next.js `Link` or `router.push`.
