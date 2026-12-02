# Phase 4E — Mobile Screens (Admin, Receptionist & Technician Role Stacks, 25 Screens)

> **Evidence Rule:** Every file path, component name, RPC/table, hardcoded hex, motion call, and style constraint comes directly from [`RepairShopApp/src/screens`](file:///d:/Digital%20Solution/RepairShopApp/src/screens) read and extracted in this session. Runtime pixel measurements on physical devices are `UNVERIFIED` (code-derived).  
> **Screens Covered:** **10 Admin screens** (`M5`–`M14`), **9 Receptionist screens** (`M15`–`M23`), and **6 Technician screens** (`M24`–`M29`), completing all **38 Mobile screens (`M1`–`M38`)**.

---

## 1. Admin Role Screens (`admin/` — 10 Screens)

### `M5` — `admin/OverviewScreen.tsx` (Admin Dashboard)

- **File:** [`d:\Digital Solution\RepairShopApp\src\screens\admin\OverviewScreen.tsx`](file:///d:/Digital%20Solution/RepairShopApp/src/screens/admin/OverviewScreen.tsx) (482 lines)
- **Navigator / Shell:** `AdminTabs` Tab 1 (`Dashboard`), wraps shared `<RoleDashboard>`
- **Data Queries:** `notifications`, `jobs`, `invoices`, `sales`, `attendance`, `get_inventory_summary`, `get_technician_performance_stats`
- **Element Breakdown:**
  - **2×2 KPI Grid (`L210–230`):** Two large accent cards (`Today's Revenue` emerald tint -> `SalesList`, `Active Jobs` blue tint -> `Jobs`) + two compact white cards (`Low Stock` orange count -> `Inventory`, `Staff Present` purple count -> `StaffAttendanceOverview`).
  - **Technician Feedback Card (`L231–263`, conditional):** `Avg Rating ★ (N)`, `Response Rate %`, `Low (1-2★)` alert count, `Top Tech` name, `"View Reports ->"` link -> `Reports`.
  - **Alerts Stack (`L265–293`):** Urgent unassigned jobs banner, low-stock threshold alert, or green `"All systems normal. No pending alerts."` card.
  - **Bottom Sheets (`L297+`):** Notifications quick drawer (`WhatsApp` / `Email` / `Bell` icons + `"See All"` -> `Notifications` + smart deep-link routing) and Menu drawer (`Profile`, `Log Out`).
- **Token Drift:** Hardcoded `#FFF4E5`, `#E65100`.

### `M6` — `admin/AdminJobsScreen.tsx` (All Shop Jobs)

- **File:** [`d:\Digital Solution\RepairShopApp\src\screens\admin\AdminJobsScreen.tsx`](file:///d:/Digital%20Solution/RepairShopApp/src/screens/admin/AdminJobsScreen.tsx) (233 lines)
- **Navigator:** `AdminTabs` Tab 2 (`Jobs`)
- **Structure:** Delegates rendering to `<JobList title="All Jobs" />` backed by `get_job_status_counts` RPC and `jobs` table, search + status filter chips + pull-to-refresh + infinite scroll; card tap navigates to `AdminJobDetail`.

### `M7` — `admin/AdminJobDetailScreen.tsx` (Admin Job Workspace)

- **File:** [`d:\Digital Solution\RepairShopApp\src\screens\admin\AdminJobDetailScreen.tsx`](file:///d:/Digital%20Solution/RepairShopApp/src/screens/admin/AdminJobDetailScreen.tsx) (260 lines)
- **Navigator:** `AdminStack`
- **Structure:** Wraps `<JobDetailShell title="Job Details">`, querying `jobs`, `job_technicians`, `job_materials`, and `invoices`. Renders `LineItemTable` under `"MATERIALS"`, `"ASSIGNED TECHNICIAN"` (`TechnicianPicker` Reassign sheet), and `<JobDetailActions>` (print job card, status updates, onsite PIN override, billing shortcut).

### `M8` — `admin/StaffScreen.tsx` (Staff Management)

- **File:** [`d:\Digital Solution\RepairShopApp\src\screens\admin\StaffScreen.tsx`](file:///d:/Digital%20Solution/RepairShopApp/src/screens/admin/StaffScreen.tsx) (775 lines)
- **Navigator:** `AdminStack` (`Users`)
- **Elements & Flows:** `<AppHeader title="Staff Management" />` with `+` Add button (`AdminCreateStaff`). `FlatList` of `StaffRow` cards (`INACTIVE` pill when disabled, `MoreVertical` menu). Action `<BottomSheet>` offers: `"Edit Staff Details"` (`admin_update_staff_details` RPC + inline `<TextInput>` form), `"View Attendance"` (opens 30-day attendance `<BottomSheet>`), `"Activate / Deactivate Staff"` (`admin_manage_staff_status` RPC), `"Delete Staff"` (`admin-delete-user` Edge Function).

### `M9` — `admin/AdminCreateStaffScreen.tsx` (Create Staff Account)

- **File:** [`d:\Digital Solution\RepairShopApp\src\screens\admin\AdminCreateStaffScreen.tsx`](file:///d:/Digital%20Solution/RepairShopApp/src/screens/admin/AdminCreateStaffScreen.tsx) (386 lines)
- **Navigator:** `AdminStack`
- **Elements:** `<KeyboardAvoidingView>` + `<ScrollView>` form: Full Name*, Email Address*, Password* (min 8 chars), Phone Number (optional), Role* dropdown (`Select Role`), `"Create Staff Member"` CTA calling `admin-create-user` Edge Function. Selecting Admin triggers confirmation `<BottomSheet>` (`ShieldAlert`, `"Confirm Administrator Account"`).

### `M10` — `admin/StaffAttendanceOverviewScreen.tsx` (Team Attendance Monitor)

- **File:** [`d:\Digital Solution\RepairShopApp\src\screens\admin\StaffAttendanceOverviewScreen.tsx`](file:///d:/Digital%20Solution/RepairShopApp/src/screens/admin/StaffAttendanceOverviewScreen.tsx) (810 lines)
- **Navigator:** `AdminStack` (`StaffAttendanceOverview`)
- **Elements:** Summary KPI row (`Total Staff`, `Present`, `Late`, `Absent`), `FlatList` of staff attendance rows showing check-in/out times, GPS `MapPin`, selfie thumbnail (`Maximize2` opens full-screen `<Modal>`), and `"Needs Review"` inline `Allow` / `Deny` approval buttons.

### `M11` — `admin/ReportsScreen.tsx` (Mobile Analytics & Leaderboard)

- **File:** [`d:\Digital Solution\RepairShopApp\src\screens\admin\ReportsScreen.tsx`](file:///d:/Digital%20Solution/RepairShopApp/src/screens/admin/ReportsScreen.tsx) (525 lines)
- **Navigator:** `AdminStack` (`Reports`)
- **Elements:** Period month selector `<BottomSheet>` (`Select Month`), `Jobs Overview` (`Received`, `In Progress`, `Completed` -> navigates to `Jobs`), Revenue metrics, `Customer Feedback & Technician Scores` (`Avg Rating`, `Completion`, `Low 1-2★`, `Top Technicians` trophy list using `#CD7F32` bronze rank tint), and `Alerts`.

### `M12` — `admin/SalaryScreen.tsx` (Admin Payroll Runner)

- **File:** [`d:\Digital Solution\RepairShopApp\src\screens\admin\SalaryScreen.tsx`](file:///d:/Digital%20Solution/RepairShopApp/src/screens/admin/SalaryScreen.tsx) (502 lines)
- **Navigator:** `AdminStack` (`Salary`)
- **Elements:** `<AppHeader title="Salary Management" />`, `Month` selector `<BottomSheet>`, per-staff list with `"Calculate ->"` invoking `calculate-monthly-salary` Edge Function. Detailed breakdown `<BottomSheet>` (`Attendance`: Working Days, Present, Half-days, Leave, Absent; `Earnings`: Base Pay, Incentive Pay, OT Pay, Gross Salary; `Deductions`: Absence Deduction, Advance Deducted; bold `Net Payable`).

### `M13` — `admin/ExpenditureScreen.tsx` (Shop Expenditure Ledger)

- **File:** [`d:\Digital Solution\RepairShopApp\src\screens\admin\ExpenditureScreen.tsx`](file:///d:/Digital%20Solution/RepairShopApp/src/screens/admin/ExpenditureScreen.tsx) (662 lines)
- **Navigator:** `AdminStack` (`Expenditure`)
- **Elements:** `<AppHeader title="Expenditure" />` with `+` add button, month selector sheet, horizontal category filter pills (`Reset to All Categories`), `"Expenditure by Category"` summary breakdown, `FlatList` of `payments` rows. `"Add Expenditure"` `<BottomSheet>` (`Type *` picker, `Amount (₹) *`, `Description (optional)`, `"Add Entry"`).

### `M14` — `admin/PurchaseIntakeScreen.tsx` (2-Step PO Intake)

- **File:** [`d:\Digital Solution\RepairShopApp\src\screens\admin\PurchaseIntakeScreen.tsx`](file:///d:/Digital%20Solution/RepairShopApp/src/screens/admin/PurchaseIntakeScreen.tsx) (1448 lines)
- **Navigator:** `AdminStack` (`PurchaseIntake`)
- **Elements:** Full-screen 2-step form calling `search_suppliers`, `search_products_catalog`, and `log_inventory_purchase` RPCs:
  - Step 1: Supplier autocomplete (`Name`, `Phone`, `GSTIN`, `Address`), Supplier Invoice # & Date, `"Take Photo"` / `"Choose File"` invoice attachment (compress + upload), Product autocomplete (`"Next: Stock & Details"`).
  - Step 2: Specifications (`SKU / Barcode`, `HSN / SAC`, `Unit`, `Quantity Purchased`, `Purchase Rate ₹`, `Selling Rate ₹`, `GST Rate %`, `Min Threshold`, `Bin Location`, Notes) + submit. Note `width: 24, height: 24` small helper icon styles (<44dp).

---

## 2. Receptionist Role Screens (`receptionist/` — 9 Screens)

### `M15` — `receptionist/DashboardScreen.tsx` (Reception Home)

- **File:** [`d:\Digital Solution\RepairShopApp\src\screens\receptionist\DashboardScreen.tsx`](file:///d:/Digital%20Solution/RepairShopApp/src/screens/receptionist/DashboardScreen.tsx) (310 lines)
- **Navigator:** `ReceptionistTabs` Tab 1
- **Structure:** Wraps `<RoleDashboard>` with `Bell` notification modal (`#FFF4E5`/`#E65100` warning tint), `Menu` bottom sheet (`Profile`, `Log Out`), attendance prompt, and quick links to `CustomerIntake`, `NewSaleScreen`, `SalesList`, `PendingPayments`, `AllottedMaterialsScreen`, `Customers`, `AnalyticsScreen`, `InventoryScreen`, `Jobs`.

### `M16` — `receptionist/JobListScreen.tsx` (Reception Jobs Directory)

- **File:** [`d:\Digital Solution\RepairShopApp\src\screens\receptionist\JobListScreen.tsx`](file:///d:/Digital%20Solution/RepairShopApp/src/screens/receptionist/JobListScreen.tsx) (215 lines)
- **Navigator:** `ReceptionistTabs` Tab 2 (`Jobs` -> `ReceptionistJobsStack`)
- **Structure:** Shared `<JobList>` powered by `get_job_status_counts` + `jobs`; tapping opens `JobDetail`.

### `M17` — `receptionist/JobDetailScreen.tsx` (Reception Job Detail)

- **File:** [`d:\Digital Solution\RepairShopApp\src\screens\receptionist\JobDetailScreen.tsx`](file:///d:/Digital%20Solution/RepairShopApp/src/screens/receptionist/JobDetailScreen.tsx) (260 lines)
- **Structure:** Wraps `<JobDetailShell title="Job Details">` with `<LineItemTable>` (`MATERIALS`), `<TechnicianPicker>` (`Reassign`), and `<JobDetailActions>` (print receipt, ready-for-pickup WhatsApp link, open `Billing`).

### `M18` — `receptionist/CustomerIntakeScreen.tsx` (New Job Intake)

- **File:** [`d:\Digital Solution\RepairShopApp\src\screens\receptionist\CustomerIntakeScreen.tsx`](file:///d:/Digital%20Solution/RepairShopApp/src/screens/receptionist/CustomerIntakeScreen.tsx) (466 lines)
- **Navigator:** `AdminStack` / `ReceptionistStack` (`CustomerIntake`)
- **Elements:** `<CustomerTypeaheadMobile>`, Contact Phone (`tel`), Email, Address, `<Dropdown>` Service Catalog (`job_types_staff_catalog` / `job_types`), `<CreatableDropdown>` Device Type (`ui_device_types`), Priority/Visit Type `<SegmentedControl>` (`In-Shop` vs `Onsite`), Issue notes, CTA button advancing to `JobAssignment`.

### `M19` — `receptionist/JobAssignmentScreen.tsx` (Confirm, Print & Assign Tech)

- **File:** [`d:\Digital Solution\RepairShopApp\src\screens\receptionist\JobAssignmentScreen.tsx`](file:///d:/Digital%20Solution/RepairShopApp/src/screens/receptionist/JobAssignmentScreen.tsx) (425 lines)
- **Elements:** First executes `generate_job_code` RPC + `find_or_create_customer` + `find_or_create_device_type` + `jobs` insert; displays `FadeInUp` `"Job Created"` view (`Job ID`, `Priority`, `Job Type`, `Customer`, `Device`, optional `TechnicianPicker` assignment, `"Job Card"` PDF print, `"Generate Bill"` -> `Billing`, `"WhatsApp"` intake link, `"Create Another"`, `"Done"`).

### `M20` — `receptionist/BillingScreen.tsx` (Job Billing & Invoice Finalization)

- **File:** [`d:\Digital Solution\RepairShopApp\src\screens\receptionist\BillingScreen.tsx`](file:///d:/Digital%20Solution/RepairShopApp/src/screens/receptionist/BillingScreen.tsx) (665 lines)
- **Data/RPCs:** `jobs`, `job_materials`, `invoices`, `create_invoice`, `create_revised_invoice`, `update_invoice`, `claim_invoice_serials`, `notify-on-finance-event`
- **Elements:** `"Billable Items Summary"` (materials + service charge), `<ItemizedBillTable>`, `<ItemizedBillTotals>`, `<PaymentRecordingBox>`, and post-save actions (`Print`, `WhatsApp` PDF, `Mail`). Contains hardcoded `#EFF6FF`, `#BFDBFE`, `#1E3A8A`, `#E2E8F0`, `#F1F5F9`.

### `M21` — `receptionist/CustomersScreen.tsx` (Customer Directory & Ledger)

- **File:** [`d:\Digital Solution\RepairShopApp\src\screens\receptionist\CustomersScreen.tsx`](file:///d:/Digital%20Solution/RepairShopApp/src/screens/receptionist/CustomersScreen.tsx) (916 lines)
- **Elements:** Calls `search_customers_v2` RPC, displays searchable customer cards with job/sale badges; tapping opens customer ledger `<Modal>` (`<CustomerLedgerView>`, repair jobs list, counter sales list) and `"Edit"` modal (`update_customer_profile` RPC). Small `38×38` icon helpers noted.

### `M22` — `receptionist/AnalyticsScreen.tsx` (Reception Operational Stats)

- **File:** [`d:\Digital Solution\RepairShopApp\src\screens\receptionist\AnalyticsScreen.tsx`](file:///d:/Digital%20Solution/RepairShopApp/src/screens/receptionist/AnalyticsScreen.tsx) (355 lines)
- **Elements:** Month selector `<BottomSheet>` (`Calendar`), non-financial job throughput counts & breakdowns from `jobs` (intentionally excludes salary/expenditure per role boundaries), tapping links to `Jobs`. Small `width: 24` icon container noted.

### `M23` — `receptionist/NewSaleScreen.tsx` (Mobile Counter POS)

- **File:** [`d:\Digital Solution\RepairShopApp\src\screens\receptionist\NewSaleScreen.tsx`](file:///d:/Digital%20Solution/RepairShopApp/src/screens/receptionist/NewSaleScreen.tsx) (611 lines)
- **Elements:** `<SaleCustomerForm>`, `<SaleItemsList>` (searches `inventory_stock_view`), `<ItemizedBillTable>` + `<ItemizedBillTotals>`, calls `find_or_create_customer`, `create_invoice`, `claim_invoice_serials`, renders `<SaleSuccessCard>` with receipt/PDF actions. Contains 8 hardcoded hex colors (`#FFFFFF`, `#E2E8F0`, `#F8FAFC`, `#CBD5E1`, `#EFF6FF`, `#F1F5F9`, `#16A34A`, `#DC2626`).

---

## 3. Technician Role Screens (`technician/` — 6 Screens)

### `M24` — `technician/TechnicianDashboardScreen.tsx` (Field Tech Home)

- **File:** [`d:\Digital Solution\RepairShopApp\src\screens\technician\TechnicianDashboardScreen.tsx`](file:///d:/Digital%20Solution/RepairShopApp/src/screens/technician/TechnicianDashboardScreen.tsx) (458 lines)
- **Navigator:** `TechnicianTabs` Tab 1 (`Dashboard`)
- **Data/RPCs:** `notifications`, `get_job_status_counts` (scoped to technician), `jobs`, `get_technician_pending_salary`
- **Elements:** `<RoleDashboard>` greeting, notification bell sheet, `"Available"` availability `<Switch>`, assigned active `<JobCard>` priority queue (`tap -> UpdateWork`), pending salary summary chip (`-> Salary`), and quick shortcuts to `Jobs`, `AllottedMaterialsScreen`, `TechnicianReports`, `Attendance`, `ProfileScreen`.

### `M25` — `technician/MyJobsScreen.tsx` (Assigned Jobs Queue)

- **File:** [`d:\Digital Solution\RepairShopApp\src\screens\technician\MyJobsScreen.tsx`](file:///d:/Digital%20Solution/RepairShopApp/src/screens/technician/MyJobsScreen.tsx) (233 lines)
- **Navigator:** `TechnicianTabs` Tab 2 (`Jobs` -> `TechnicianJobsStack`)
- **Security:** Filters `jobs` and notifications strictly to the signed-in technician (`role === 'technician'`), renders `<JobList>` with status chips (`Received`, `In Progress`, `Waiting for Parts`, `Completed`); card tap -> `UpdateWork`.

### `M26` — `technician/OnsiteVisitScreen.tsx` (Arrival & Departure Selfie + GPS Gate)

- **File:** [`d:\Digital Solution\RepairShopApp\src\screens\technician\OnsiteVisitScreen.tsx`](file:///d:/Digital%20Solution/RepairShopApp/src/screens/technician/OnsiteVisitScreen.tsx) (398 lines)
- **Navigator:** `TechnicianJobsStack` (`OnsiteVisit`)
- **Elements:** `<JobDetailShell>`, GPS coordinates banner (`MapPin`), `<SelfieCapture>` step for arrival (`record_onsite_arrival_checkin` RPC) OR completion (`record_onsite_completion_selfie` RPC) on `onsite_visits`, confirmation status card (`CheckCircle2`), and `"Continue to Job"` -> `UpdateWork`.

### `M27` — `technician/UpdateWorkScreen.tsx` (Technician Execution & Completion PIN)

- **File:** [`d:\Digital Solution\RepairShopApp\src\screens\technician\UpdateWorkScreen.tsx`](file:///d:/Digital%20Solution/RepairShopApp/src/screens/technician/UpdateWorkScreen.tsx) (1062 lines) — **Verified against live mobile screenshot `media_1796168278171_e6c4832b.jpg`**
- **Navigator:** `TechnicianJobsStack` (`UpdateWork`)
- **Elements Top-to-Bottom (`L680–860`):**
  1. `<JobDetailShell>`: Header with `job_code`, `<StatusBadge>`, `ONSITE` pill badge.
  2. `<ArrivalSelfieBanner>`: Shown for `Onsite` jobs prior to arrival check-in (`-> OnsiteVisit`).
  3. **Service Type Card (`L682–696`):** `<Dropdown>` or read-only `job_type_ref` (`set_job_service_type` RPC) + customer rate (`₹...`).
  4. **MATERIALS / PARTS USED (`L699–718`):** `"Add Item"` pill chip (`AddMaterialModal`), `<MaterialList hidePricing />` (hides customer pricing/billing totals from technicians per role boundary; supports partial return via `<MaterialUsageModal>` + `complete_job_materials` RPC).
  5. **WORK NOTES (`L721–732`):** Multiline `<TextInput>` (`notesInput`, disabled when `isCompleted`).
  6. `<CompletionSelfieBanner>`: Required before showing PIN/Completed transition on Onsite jobs (`L735–737`).
  7. **CUSTOMER COMPLETION PIN (`L740–833`, Onsite after completion selfie):** Highlighted indigo-bordered card (`styles.cardHighlight`, visible in `media_1796168278171_e6c4832b.jpg`) with:
     - Helper instruction text (`"Ask the customer for the 6-digit completion PIN sent to their WhatsApp to unlock job completion."`)
     - Primary button `"Send Completion PIN to Customer"` (`Resend PIN (Ns)` cooldown) invoking `onsite-completion-pin` Edge Function
     - Centered OTP `<TextInput>` (`placeholder="6-digit PIN"`, `fontSize: 18`, `letterSpacing: 6`, `keyboardType="number-pad"`, `minHeight: 48`) + `"Verify PIN"` button (`minWidth: 112, height: 48`)
     - Verified green state (`Customer Completion PIN Verified` or `Completion PIN Overridden by Admin`).
  8. **STATUS & CTA (`L836–857`):** Status selector `<BottomSheet>` (`statusDropdown` showing current `<StatusBadge>` + `"Tap to change"`), full-width green `<Button label="Update & Notify" />`.

### `M28` — `technician/TechnicianReportsScreen.tsx` (Technician Work Log & Score)

- **File:** [`d:\Digital Solution\RepairShopApp\src\screens\technician\TechnicianReportsScreen.tsx`](file:///d:/Digital%20Solution/RepairShopApp/src/screens/technician/TechnicianReportsScreen.tsx) (610 lines)
- **Elements:** Month selector `<BottomSheet>`, personal scorecard (`Award`, completed count, onsite GPS visits, logged materials), list of completed jobs with `<StatusBadge>` & `<PriorityBadge>` tapping through to `UpdateWork` or `AllottedMaterialsScreen`.

### `M29` — `technician/AllottedMaterialsScreen.tsx` (Technician Scoped Parts Holding)

- **File:** [`d:\Digital Solution\RepairShopApp\src\screens\technician\AllottedMaterialsScreen.tsx`](file:///d:/Digital%20Solution/RepairShopApp/src/screens/technician/AllottedMaterialsScreen.tsx) (308 lines)
- **Elements:** Queries `material_allotments` scoped to current technician; renders material cards, `<ModalShell>` confirmation / usage logging (`use_material_allotment` RPC), `<EmptyState>`, `<ErrorState>`, pull-to-refresh.
