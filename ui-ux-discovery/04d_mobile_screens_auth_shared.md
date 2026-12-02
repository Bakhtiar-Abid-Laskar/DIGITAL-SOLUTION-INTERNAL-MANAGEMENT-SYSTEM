# Phase 4D — Mobile Screens (Auth & Shared, 13 Screens)

> **Evidence Rule:** Every file path, line range, component name, token reference, query/RPC, style rule, and interactive state comes directly from [`RepairShopApp/src/screens`](file:///d:/Digital%20Solution/RepairShopApp/src/screens) read in this session. Mobile runtime rendered pixel bounds on physical iOS/Android hardware are `UNVERIFIED` (code-derived from React Native StyleSheet definitions and `tokens.ts`).  
> **Screens Covered:** `M1`–`M4` (Boot, Login, Reset Password, Inactive Gate) and Shared Screens (`AttendanceScreen`, `InventoryScreen`, `SalesListScreen`, `SaleDetailScreen`, `PendingPaymentsScreen`, `AllottedMaterialsScreen`, `NotificationsScreen`, `ProfileScreen`, `SalaryScreen`).

---

## `M1` — `shared/LoadingScreen.tsx` (Boot & Session Hydration)

- **File:** [`d:\Digital Solution\RepairShopApp\src\screens\shared\LoadingScreen.tsx`](file:///d:/Digital%20Solution/RepairShopApp/src/screens/shared/LoadingScreen.tsx) (23 lines)
- **Navigator / Role:** Conditional root while `AuthContext.loading === true`
- **Live Device Verification:** `UNVERIFIED` (code-derived)

### Structure & Tokens

- Full-bleed container (`flex: 1`, `backgroundColor: colors.background` `#F5F6FA`).
- Top `100dp` `headerSpacer` matching `<AppHeader>` height, followed by `<SkeletonList count={5} />` (`src/components/common/SkeletonCard.tsx`).
- **UX Observation:** Displays neutral list skeletons even before knowing whether the user will land on the branded `LoginScreen` or a dashboard; no branded splash/spinner copy.

---

## `M2` — `auth/LoginScreen.tsx` (Staff Sign In)

- **File:** [`d:\Digital Solution\RepairShopApp\src\screens\auth\LoginScreen.tsx`](file:///d:/Digital%20Solution/RepairShopApp/src/screens/auth/LoginScreen.tsx) (1009 lines)
- **Navigator / Role:** Unauthenticated root stack
- **Live Device Verification:** `UNVERIFIED` (code-derived)

### Structural Wireframe

```text
+------------------------------------------+
| LinearGradient (#0F172A -> #2563EB)      |
| [Translucent Circuit Board SVG Pattern]  |
|   [Logo Badge] DIGITAL SOLUTION          |
|   ── SMART SOLUTION FOR A DIGITAL FUTURE |
+------------------------------------------+
| Animated White Card (rounded top)        |
| Welcome Back! / Welcome, {firstName}!    |
| Login to continue to your account        |
| [5 Service Icon Chips: PC, Laptop, etc.] |
| [Optional Error Banner + Shake Anim]     |
| [ User Icon | Username / Email         ] |
| [ Lock Icon | Password        | Eye    ] |
| [x] Remember me         Forgot Password? |
| [ Gradient Pill CTA:       LOGIN       ] |
| Don't have an account? Contact Admin     |
+------------------------------------------+
| Conditional Modal: Reset Password Flow   |
+------------------------------------------+
```

### Key Elements, Motion & Styles

| Element | Implementation / Style | Behavior & Notes |
|---|---|---|
| **Hero Header** | `<LinearGradient colors={[colors.brand.navyDark, colors.brand.blueBright]}>` (`start={0,0} end={1,1}`) + full-bleed `react-native-svg` decorative circuit traces (`stroke="rgba(255,255,255,0.12)"`, nodes `0.25`) + `FadeIn.duration(500)` logo lockup (`logo.png`) | Adapts top padding via `Math.max(insets.top + 16, 44)`. |
| **Card Panel** | `<Animated.View entering={FadeInDown.duration(450)} style={[styles.cardPanel, cardShakeStyle]}>` | Horizontal shake (`shakeTranslateX`) triggered on validation/auth error. Personalized headline (`Welcome, ${firstName}!`) read from `rememberMe` local storage (`getLastLoginInfo()`). |
| **Service Showcase Row** | 5 static horizontal icon chips (`SERVICES.map`, `20px` icon in `colors.brand.blueAccent`) | Decorative category strip; not interactive. |
| **Animated Pill Inputs** | Reanimated `emailBorder` & `passBorder` `withTiming(..., { duration: 150 })` between `colors.borderSubtle` and `colors.brand.blueAccent` | Left icon (`User 18px`, `Lock 18px`), right `Eye`/`EyeOff` toggle button (`accessibilityLabel="Show password"/"Hide password"`). Note `width: 36, height: 36` helper touch area in styles (<44dp). |
| **Actions** | Remember Me checkbox (`accessibilityRole="checkbox"`, `accessibilityState={{ checked }}`), `"Forgot Password?"` link (opens `<Modal>` calling `supabase.auth.resetPasswordForEmail` with `https://internalmanagement.digitalsolution.cc/reset-password` fallback), Gradient `"LOGIN"` CTA (`colors.brand.buttonGradientStart` -> `buttonGradientEnd`), `"Contact Admin"` `mailto:admin@digitalsolution.com`. | Login records audit via `supabase.rpc('record_user_login')` + updates `users.last_login_at`. |
| **Forgot Password Modal** | Transparent fade `<Modal>` (`L482`) with `Reset Password`, `Enter your registered email`, `Send Reset Link`, `Cancel`, and `Reset Link Sent!` success view (`CheckCircle2 40px`). | — |

---

## `M3` — `auth/ResetPasswordScreen.tsx` (Recovery Password Completion)

- **File:** [`d:\Digital Solution\RepairShopApp\src\screens\auth\ResetPasswordScreen.tsx`](file:///d:/Digital%20Solution/RepairShopApp/src/screens/auth/ResetPasswordScreen.tsx) (320 lines)
- **Navigator / Role:** Deep-linked recovery mode (`AuthContext.isPasswordRecovery === true`)
- **Live Device Verification:** `UNVERIFIED` (code-derived)

### Elements & States

- Centered elevated card (`radius.card`, `padding: spacing.xxl`, `shadow.card`) inside `<KeyboardAvoidingView>` + `<ScrollView>`.
- Header badge (`56×56`, `radius.lg`, `colors.statusReceivedBg`) + `Lock` icon + `<h1>` `"Set New Password"`.
- Inline `errorBanner` (`colors.statusUrgentBg`, `colors.accentRed` border & text), two password inputs (`NEW PASSWORD` `"At least 6 characters"`, `CONFIRM NEW PASSWORD` `"Re-enter password"`) with individual `Eye`/`EyeOff` toggles (`eyeButton`, `padding: spacing.xs` — potentially <44dp touch area).
- Primary `<Button label="Save New Password" loading={loading} />`, secondary `"Back to Sign In"` (`ArrowLeft 16px`, calls `setIsPasswordRecovery(false)`).
- Success state swaps card body to green `CheckCircle2` (`64×64` pill in `colors.statusCompletedBg`), `"Password Changed"` heading, and `"Proceed to Login"` action.

---

## `M4` — `shared/InactiveUserScreen.tsx` (Account Pending Approval Gate)

- **File:** [`d:\Digital Solution\RepairShopApp\src\screens\shared\InactiveUserScreen.tsx`](file:///d:/Digital%20Solution/RepairShopApp/src/screens/shared/InactiveUserScreen.tsx) (137 lines)
- **Navigator / Role:** Authenticated user with `is_active === false`
- **Live Device Verification:** `UNVERIFIED` (code-derived)

### Elements & States

- Centered single card (`maxWidth: 400`, `radius.lg`, `shadow.card`) respecting `insets.top` / `insets.bottom`.
- Circular `64×64` amber badge (`colors.statusWaitingBg`) with `ShieldAlert 36px` (`colors.statusWaitingFg`).
- Copy: `"Account Pending Approval"` + `"Your account has been registered but is awaiting administrator activation..."`.
- Dynamic status feedback box (`statusMessage` with `Clock 16px`) updated after pressing `"Check Approval Status"` (`refreshProfile()`).
- Two full-width `<Button>`s: Primary `"Check Approval Status"` (loading spinner state) and Secondary `"Sign Out"`.

---

## `M23` / `M27` — `shared/AttendanceScreen.tsx` (Selfie + GPS Attendance)

- **File:** [`d:\Digital Solution\RepairShopApp\src\screens\shared\AttendanceScreen.tsx`](file:///d:/Digital%20Solution/RepairShopApp/src/screens/shared/AttendanceScreen.tsx) (1261 lines)
- **Navigator / Role:** Admin (via Stack), Receptionist Tab (`Attendance`), Technician Tab (`Attendance`)
- **Live Device Verification:** `UNVERIFIED` (code-derived; camera/GPS hardware rules in `GEMINI.md` require real-device verification)

### Structural Wireframe

```text
+------------------------------------------+
| AppHeader: "Attendance"   [ <- Back ]    |
+------------------------------------------+
| FlatList (Pull-to-Refresh, 15->100 rows):|
|  1. Date Strip (horizontal date selector)|
|  2. Today Status Banner / Leave Conflict |
|  3. Today Action Card:                   |
|     - Not checked in: [SelfieCapture]    |
|       [ Mark Leave ]  [ Mark Half Day ]  |
|     - Checked in: Check-in SelfieCard +  |
|       Checkout SelfieCapture             |
|     - Checked out: 2 side-by-side Cards  |
|  4. SectionLabel "ATTENDANCE HISTORY"    |
|     [ View All -> / Showing 100 ]        |
|  5. AttendanceHistoryRow items (tap ->   |
|     full-screen Selfie Modal w/ GPS)     |
+------------------------------------------+
| Modals: Full-Screen Selfie Lightbox |    |
|         Leave/Half-Day Confirm Sheet     |
+------------------------------------------+
```

### Data, Security & Interactive Rules

- **Geofence + Leave Pre-Checks:** Reads `geofence_settings` (`L264`), computes Haversine `getDistanceInMeters()`, calls `check_leave_conflict` RPC (`L285`) before allowing selfie check-in. When an approved leave exists (`leaveConflict`), renders `"Approved Leave Today"` block preventing check-in (`L615–627`).
- **Selfie Capture:** `<SelfieCapture>` uploads to `'upload-attendance-selfie'` Edge Function and upserts `attendance` row (`L346`).
- **History & Lightbox Modal (`L717–775`):** Tapping `SelfieCard` or history row opens full-screen `<Modal animationType="fade">` using `expo-image` (`cachePolicy="disk"`), loading spinner `"Loading high-res selfie..."`, GPS coordinates footer (`MapPin 14px`), and `"Close Preview"`.
- **Confirmation BottomSheet (`L778`):** Confirms `"Mark Leave"` or `"Mark Half Day"` (both primary buttons `height: 48` >=44dp), updating `employee_leave` and `attendance`.
- **Token Drift:** Contains hardcoded amber hexes (`#f59e0b`, `#fef9c3`, `#ca8a04`, `#92400e`).

---

## `M15` — `shared/InventoryScreen.tsx` (Inventory & Purchases)

- **File:** [`d:\Digital Solution\RepairShopApp\src\screens\shared\InventoryScreen.tsx`](file:///d:/Digital%20Solution/RepairShopApp/src/screens/shared/InventoryScreen.tsx) (718 lines)
- **Navigator / Role:** Admin Stack (`Inventory`), Receptionist Stack (`InventoryScreen`)
- **Live Device Verification:** `UNVERIFIED` (code-derived)

### Structure & Interactive Elements

- **Header (`L403`):** `<AppHeader title="Inventory & Purchases" showBack={false} />`.
- **Main Section Switcher (`L406–426`):** Two-segment pill tab bar — `Stock ({counts.All})` (`Layers 15px`) vs `Purchase History` (`History 15px`). Note: active tab uses hardcoded `#ffffff` text/icon on `colors.primary` fill.
- **Stock Sub-Filters & Search (`L429–454`):** Search input (`"Search products..."` / `"Search POs, suppliers..."`), plus 3 filter chips synced to `get_inventory_summary` RPC: `All (N)`, `Low Stock (N)`, `Out of Stock (N)`. Reads paginated rows from `inventory_stock_view` (matching Web `W15` single source of truth).
- **Purchase History Cards (`L350–399`):** Displays `purchase_code` badge, `purchase_date`, `product_name`, `supplier_name`, `"Qty: N unit @ ₹rate"`, optional invoice thumbnail (`getImageThumbnailUrl`), and footer `"Total Amount: ₹..."`; tap opens `<PurchaseDetailModalMobile>`.
- **Admin-Only Actions (`L505–539`):** Circular FAB (`Plus 24px`, `#ffffff`) navigates to `PurchaseIntake`; tapping/editing items opens `<InventoryFormSheet>`.
- **Empty & Loading States:** `<SkeletonList count={4} />`, infinite scroll `<ActivityIndicator>` footer, `<EmptyState>`.

---

## `M17` & `M18` — `shared/SalesListScreen.tsx` & `shared/SaleDetailScreen.tsx`

- **Files:**
  - [`d:\Digital Solution\RepairShopApp\src\screens\shared\SalesListScreen.tsx`](file:///d:/Digital%20Solution/RepairShopApp/src/screens/shared/SalesListScreen.tsx) (282 lines)
  - [`d:\Digital Solution\RepairShopApp\src\screens\shared\SaleDetailScreen.tsx`](file:///d:/Digital%20Solution/RepairShopApp/src/screens/shared/SaleDetailScreen.tsx) (255 lines)
- **Navigator / Role:** Admin & Receptionist (`SalesList` -> `SaleDetail`)
- **Live Device Verification:** `UNVERIFIED` (code-derived)

### Element Breakdown

- **`SalesListScreen`:** `<AppHeader title="Sales" />` -> Search box (`"Search by code, customer, product, serial no..."`, joins `invoice_items` & `invoices`) -> `FlatList` of `SaleListItem` cards (invoice/receipt icon, code, customer name, grand total, `<StatusBadge>`, date) -> `SkeletonList`, `EmptyState`, pull-to-refresh -> navigates to `SaleDetail`.
- **`SaleDetailScreen`:** `<AppHeader title="Details" />` -> `ScrollView` with:
  1. `<StatusBadge>` & invoice header (`#B27600` hardcoded warning/draft hex noted in scan)
  2. `<SectionLabel title="CUSTOMER INFORMATION" />` + `<DetailRow>` fields (`Name`, `Contact`, `Email`, `GSTIN`)
  3. `<ItemizedBillTable>` & `<ItemizedBillTotals>`
  4. `<PaymentRecordingBox>` (installment payment recording)
  5. Bottom quick action buttons: `"Print"` (`Printer` icon) and `"WhatsApp"` (`MessageCircle` icon).

---

## `M16` — `shared/PendingPaymentsScreen.tsx` (Grouped Pending Collections)

- **File:** [`d:\Digital Solution\RepairShopApp\src\screens\shared\PendingPaymentsScreen.tsx`](file:///d:/Digital%20Solution/RepairShopApp/src/screens/shared/PendingPaymentsScreen.tsx) (1255 lines)
- **Navigator / Role:** Admin & Receptionist (`PendingPayments`)
- **Live Device Verification:** `UNVERIFIED` (code-derived)

### Structure & Features

- **Query (`TanStack Query` + Realtime):** Uses `get_pending_invoices` RPC (with fallback `invoices` query) and subscribes to `invoices` changes.
- **Top Summary Strip:** 3 metric pills (`Customers Due`, `Total Invoices`, `Total Outstanding`) + search bar (`"Search by customer name, phone, or invoice..."` with clear `X`).
- **Accordion Customer Cards:** Expandable customer groups (`ChevronUp`/`ChevronDown`, tap `"View Customer Ledger"` -> `Customers` screen) showing each pending Job/Sale invoice with `Total`, `Paid`, `Balance Due`, `"WhatsApp"` (`notify-on-finance-event` Edge Function / `wa.me` fallback), and `"Record Payment"` buttons.
- **Payment Modal (`<Modal>` + `<KeyboardAvoidingView>`):** Installment amount input, method selector (`Cash`, `UPI`, `Card`, `Bank Transfer`), Ref No., Notes, print checkbox, `"Cancel"` / `"Confirm Payment"` (`record_installment_payment` RPC), and built-in HTML `"MONEY RECEIPT"` print via `expo-print` (`printHtmlOnWeb` on web target).
- **Token Drift & Touch Targets:** Contains **29 hardcoded hex literals** (duplicate palette colors instead of `tokens.ts`) and `width: 38, height: 38` action icon buttons (<44dp).

---

## `M19` — `shared/AllottedMaterialsScreen.tsx` (Allocated Materials Ledger)

- **File:** [`d:\Digital Solution\RepairShopApp\src\screens\shared\AllottedMaterialsScreen.tsx`](file:///d:/Digital%20Solution/RepairShopApp/src/screens/shared/AllottedMaterialsScreen.tsx) (298 lines)
- **Navigator / Role:** Admin (`mode: 'all'`), Receptionist (`mode: 'all'`), Technician (`mode: 'scoped'`)
- **Live Device Verification:** `UNVERIFIED` (code-derived)

### Elements & Behaviors

- Queries `material_allotments` (scoped by technician when `mode === 'scoped'`).
- Renders `<AppHeader>`, search bar (`TextInput`), `FlatList` of `<AllottedMaterialsCard>` items, pull-to-refresh, `<SkeletonList>`, `<ErrorState>`, and `<EmptyState>`.
- Card actions invoke `return_allocated_material` RPC, `notify_technician_allocated_material` RPC, or navigate to `AdminJobDetail` / `JobDetail` / `UpdateWork`.

---

## `M21` — `shared/NotificationsScreen.tsx` (Staff Notification Inbox)

- **File:** [`d:\Digital Solution\RepairShopApp\src\screens\shared\NotificationsScreen.tsx`](file:///d:/Digital%20Solution/RepairShopApp/src/screens/shared/NotificationsScreen.tsx) (489 lines)
- **Navigator / Role:** All Roles (via Header Bell button / Role Root stacks)
- **Live Device Verification:** `UNVERIFIED` (code-derived)

### Elements & Deep-Link Routing

- Header (`"Notifications"`) with `"Mark all as read"` action (`BellDot`) + tabs (`All` / `Unread`, etc.).
- Realtime subscription scoped strictly to `recipient_user_id=eq.${user.id}`, paginated `FlatList` of `NotificationRow`s (unread background uses hardcoded `#F1F5F9` instead of `colors.backgroundAlt`).
- Tapping a row marks `is_read: true` and routes by role + notification type:
  - Material return reminders -> `AllottedMaterialsScreen` (`all` or `scoped`)
  - Job alerts (`job_id`) -> `AdminJobDetail` / `JobDetail` / `UpdateWork`
  - Salary / payroll / leave alerts -> `Salary` / `Attendance` / `StaffAttendanceOverview`
  - Inventory / purchase / sales alerts -> `Inventory` / `SalesList`.

---

## `M22` — `shared/ProfileScreen.tsx` (Staff Profile, Stats & Logout)

- **File:** [`d:\Digital Solution\RepairShopApp\src\screens\shared\ProfileScreen.tsx`](file:///d:/Digital%20Solution/RepairShopApp/src/screens/shared/ProfileScreen.tsx) (325 lines)
- **Navigator / Role:** All authenticated staff
- **Live Device Verification:** `UNVERIFIED` (code-derived)

### Sections & Modals

1. `<ProfileInfoCard>`: Signed avatar thumbnail (`PhotoPickerModal` -> camera/compression -> Supabase Storage upload), name, role, inline editable phone & email.
2. **Technician-Only Performance Card (`role === 'technician'`, `L228–261`):** 2×2 tile grid (`Avg Rating ★`, `Score %`, `Feedback Count`, `Completed Jobs`) from `get_technician_performance_stats` RPC + hint on `MIN_RANKING_REVIEWS` threshold.
3. `<ProfilePasswordCard>`: Old/new/confirm password fields with visibility toggles.
4. Destructive `"Log Out"` `<Button variant="destructive">` opening confirmation `<BottomSheet>` (`Cancel` vs red `Log Out`).

---

## `M20` — `shared/SalaryScreen.tsx` (Staff Self-Service Payslip & Leave)

- **File:** [`d:\Digital Solution\RepairShopApp\src\screens\shared\SalaryScreen.tsx`](file:///d:/Digital%20Solution/RepairShopApp/src/screens/shared/SalaryScreen.tsx) (518 lines)
- **Navigator / Role:** Receptionist & Technician (when feature flag `isSalaryComingSoonFor(role)` is `false`; otherwise renders `<ComingSoon onBackToDashboard />`)
- **Live Device Verification:** `UNVERIFIED` (code-derived)

### Sections & Interactive Elements

- Month stepper header (`ChevronLeft` / formatted Month / `ChevronRight`) switching active pay period.
- Composes 7 dedicated sub-components from `src/components/salary/`:
  `<SalaryRatesCard>` (`staff_rates`), `<SalaryHeroCard>` (net salary & status), `<SalaryBreakdownCard>` (`calculate-monthly-salary` live preview fallback or finalized `salary` row), `<SalaryAttendanceSummary>` (links to `Attendance`), `<LeaveApplicationCard>` (submits `employee_leave`), `<LeaveHistoryList>`, `<SalaryHistoryList>`, plus HTML payslip PDF generation/share via `expo-print` + `expo-sharing`.
- **Token Drift:** Contains 12 hardcoded hex strings (`#039`, `#f9fafb`, `#111827`, etc.) inside HTML export/styles.
