# Phase 6 — UX Flows, Information Architecture, Forms & Content

> **Evidence Rule:** Every user journey, RPC, Edge Function, form validation rule, empty/error state, and WhatsApp template comes directly from files inspected in `admin-panel/src`, `RepairShopApp/src`, `packages/shared/src`, and `supabase/functions`.

---

## 1. End-to-End Core User Journeys

### 1.1 Repair Job Lifecycle (Intake -> Dispatch -> Field/Shop Work -> Billing -> Delivery -> Feedback)

```mermaid
flowchart LR
  A[Receptionist / Admin: New Job<br/>W6 /jobs/new or M18 CustomerIntake] -->|find_or_create_customer + generate_job_code RPC| B[DB: jobs Received + notify-on-job-created]
  B -->|Optional M19 JobAssignment / Assign Tech| C[Technician: M25 MyJobs / M27 UpdateWork]
  C -->|Visit Type = Onsite| D[M26 OnsiteVisit: Arrival Selfie + High-Acc GPS]
  D -->|record_onsite_arrival_checkin| E[Work Notes + Service Type + AddMaterialModal]
  C -->|Visit Type = In-Shop| E
  E -->|Status -> Completed| F{Is Onsite?}
  F -- Yes --> G[Departure Selfie + Send 6-Digit PIN<br/>onsite-completion-pin Edge Fn -> Customer WA]
  G -->|Customer shares PIN or Admin override| H[Job Completed + completed_at]
  F -- No --> H
  H -->|MaterialReconciliationModal / Return| I[Billing: W7 /jobs/id or M20 BillingScreen]
  I -->|create_invoice RPC| J[PDF Print / WhatsApp Invoice + Installment Pay]
  J -->|Delivered + send-feedback-reminders| K[Public Feedback Portal W3 /feedback/token]
```

### 1.2 Counter POS Sale Flow (`W11 /sales/new` & `M23 NewSaleScreen`)

1. Search or create customer (`CustomerTypeahead` -> `find_or_create_customer` with `p_created_via: 'sale'`).
2. Search `inventory_stock_view` (debounced 300ms on Web) or scan barcode (`CameraBarcodeScannerModal` / manual input) or type custom line item.
3. For serialized products, pick exact serial IDs (`SerialSelectionDropdown` constrained by `quantity`).
4. Adjust quantity, unit rate, tax %, **Line Total** (reverse-calculates rate via `reverseCalcLineFromTotal`), or **Grand Total** (proportionally reverse-calculates all lines via `reverseCalcBillFromGrandTotal`); `preview_invoice` RPC keeps tax regime (`CGST+SGST` vs `IGST`) server-consistent.
5. Submit -> `create_invoice` RPC + `claim_invoice_serials` RPC -> Success view (`Print Invoice` via `generate-invoice` SVG HTML + `PrintProgressModal`, or `New Invoice`).

### 1.3 Attendance Check-In / Check-Out & Geofencing (`M30` -> `W16`)

1. Pre-flight check on `employee_leave` via `check_leave_conflict` RPC (blocks check-in if approved leave exists today).
2. `geofence_settings` read + device high-accuracy GPS (`getDistanceInMeters` Haversine check -> sets `at_location` and `low_accuracy`).
3. Front camera selfie capture via `<SelfieCapture>` -> uploads via `upload-attendance-selfie` Edge Function -> upserts `attendance`.
4. Alternatively, `"Mark Leave"` or `"Mark Half Day"` opens `<BottomSheet>` confirmation -> upserts `employee_leave` + `attendance`.
5. Admin monitors in `W16 /attendance` (`M10 StaffAttendanceOverviewScreen`) with `"Allow"` / `"Deny"` / `"Re-review"` approval controls and Google Maps coordinate links.

### 1.4 Receivables Collection (`W13 /pending-payments` & `M16 PendingPaymentsScreen`)

1. `get_pending_invoices` RPC groups unpaid/partial job & sale invoices by customer (`customer_id` or normalized contact/name), ordered highest-balance-first.
2. Admin/Receptionist expands customer card -> sends `"Notify"` (`notify-on-finance-event` Edge Function with `wa.me` draft fallback) OR opens `"Record Payment"` (`record_installment_payment` RPC, validates `0 < amt <= balance`, prints `"MONEY RECEIPT"` HTML via iframe/`expo-print`).
3. Realtime subscriptions on `invoices` & `invoice_payments` invalidate React Query cache `['pending-payments-groups']`.

---

## 2. Information Architecture & Role Navigation Model

| Role | Web Sidebar (`Sidebar.tsx`) | Mobile Bottom Tabs + Drawer | Restricted Surfaces (Enforced UI + RLS) |
|---|---|---|---|
| **Admin** | 15 primary links: `Overview`, `Jobs`, `Customers`, `Job Types`, `Sales`, `Pending Payments`, `Allotted Materials`, `Staff`, `Attendance`, `Inventory`, `Reports`, `Salary`, `Expenditure`, `Settings` (with `/settings/geofence` & `/settings/whatsapp` sub-nav) | **5 Tabs (`AdminTabs`):** `Dashboard`, `Jobs`, `Quick +` FAB Sheet (`New Job`, `New Sale`), `Sales`, `Inventory` + Header Drawer (`Users`, `Reports`, `Salary`, `Expenditure`, `PendingPayments`, `Attendance`, `StaffAttendanceOverview`, `Customers`, `PurchaseIntake`, `AllottedMaterials`) | None (full shop scope) |
| **Receptionist** | `Overview`, `Jobs`, `Customers`, `Job Types`, `Sales`, `Pending Payments`, `Allotted Materials`, `Attendance`, `Inventory`, `Settings` (only account/push sections shown) | **4 Tabs (`ReceptionistTabs`):** `Dashboard`, `Jobs`, `Quick +` FAB Sheet (`New Job`, `New Sale`), `Attendance` (+ `Salary` conditional on feature flag) + Dashboard Quick Actions (`Billing`, `Inventory`, `Customers`, `Analytics`, `PendingPayments`, `SalesList`, `AllottedMaterials`) | Blocked from `Staff`, `Reports`, `Salary` (admin), `Expenditure`, `Geofence/WA Settings`, `staff_rates`, `payments` |
| **Technician** | Blocked / Desktop Web intended for Admin & Receptionist (`AuthContext` web gate) | **3 Tabs (`TechnicianTabs`):** `Dashboard`, `Jobs` (My Jobs), `Attendance` (+ `Salary` when flag enabled) + `UpdateWork`, `OnsiteVisit`, `TechnicianReports`, `AllottedMaterialsScreen` (scoped) | Sees ONLY assigned jobs (`jobs` filtered by assignment); no billing totals (`hidePricing`), no counter sales, no shop expenditure/salary |

---

## 3. Forms & Validation Rules Matrix

| Form / Screen | Required Fields (`*`) | Format / Range Validation | Submit Locking & Feedback |
|---|---|---|---|
| **Web `/login`** (`login/page.tsx`) | Email, Password | Valid email / non-empty password; invalid triggers `@keyframes shake` (`400ms`) + inline error | Button `isLoading`, disables inputs during sign-in |
| **Mobile `LoginScreen`** (`auth/LoginScreen.tsx`) | Email, Password | Non-empty validation + Reanimated horizontal shake; Forgot Password modal checks email | `ActivityIndicator`, disables CTA |
| **Web & Mobile Password Reset** | New Password, Confirm Password | Min length (`6` chars mobile), equality check before `supabase.auth.updateUser` | Inline red error banner, loading spinner |
| **New Job** (`W6 /jobs/new`, `M18 CustomerIntake`) | Customer Name, Contact (`tel`), Device, Issue | Auto-normalizes phone via `normalizePhone`; prevents empty submission; uses `generate_job_code()` RPC only | Error highlight per field (`errors[key]`) + toast; Web creates customer if new via `find_or_create_customer` |
| **Counter POS Sale** (`W11 /sales/new`, `M23`) | Customer Name, Contact, >=1 Item (Name, Qty `> 0`, Rate/Amount) | `Tax %` clamped `0–100`, `Qty >= 1`, `Amount Paid >= 0`, `SerialSelection` capped at `item.quantity` | Inline field error ring + toast; disables Submit while `loading` |
| **Record Installment** (`W13`, `M16`) | Amount (`₹`), Payment Method | `0 < parseFloat(amount) <= remaining_balance` | Toast validation error (`"cannot exceed remaining balance"`), `isLoading` |
| **Create Staff** (`AddStaffModal`, `M9`) | Full Name, Email, Password, Role | Password min 8 chars (`AdminCreateStaffScreen`); selecting `admin` pops extra confirmation `BottomSheet` | Edge Function error parsed cleanly (`parseEdgeFunctionError`) |
| **Purchase Intake** (`PurchaseIntakeModal`, `M14`) | Supplier Name, Invoice #, Purchase Date, Product Name, Qty, Purchase Rate, Selling Rate | Numeric rates >= 0, Qty >= 1; image compressed prior to upload (`compressImage`) | Step 1 -> Step 2 guard; atomic `log_inventory_purchase` RPC |
| **Geofence Settings** (`W24`) | Coordinates (`lat`, `lng`), Radius (`50–2000 m`) | Slider `step=25`, `min=50`, `max=2000`; dirty detection enables `"Save Radius"` | Toast confirmation; inline banner when unset |
| **Public Feedback** (`W3 /feedback/[token]`) | Technician Rating(s) (`1–5★`), Overall Experience (`1–5★`) | Written feedback optional, `maxLength=1000`; hidden CSRF header + honeypot anti-bot field | Disables submit, shows inline `role="alert"` banner |

---

## 4. System States, Error Handling & Offline Resilience

| State Type | Web Implementation | Mobile Implementation | Observed Gaps |
|---|---|---|---|
| **Loading** | `<Skeleton>` / `<DataTableSkeleton>` shimmer (`1.5s`), `<CardSkeleton>`, dynamic import `animate-pulse` boxes, `"Loading invoice..."` plain text on `/sales/[id]` | `<SkeletonCard>` / `<SkeletonList>` (Reanimated `translateX` shimmer `1500ms`), `<LoadingState>` (`FadeIn 300ms` spinner) | `/sales/[id]` (`L49`) and `/settings/whatsapp` (`L796`) use plain centered text instead of skeletons |
| **Empty** | `<EmptyState>` card with lucide icon (`40–48px`), bold heading, muted subtext, optional recovery button (`Clear Filters`, `Log Purchase`) | `<EmptyState>` (compact & full variants) inside `FlatList.ListEmptyComponent` | Standardized across both platforms |
| **Error** | `<ErrorState message onRetry />`, `<ToastProvider>` dismissible toast notifications, Next.js `error.tsx` & `global-error.tsx` | `<ErrorState>` with Retry CTA, Reanimated top `<Toast>` banner, `mapErrorToUserMessage()` mapper | Mobile offline writes (e.g., check-in with no internet) fail cleanly with error toast rather than queuing offline mutations |
| **Destructive Confirm** | Custom `<ConfirmationModal>` in `/jobs`, `/inventory`, `/staff`, `/staff/leaves`, `/settings/whatsapp` | `<BottomSheet>` confirmation in `ProfileScreen`, `AttendanceScreen`, `AdminCreateStaffScreen` | `/materials` (`L275`) uses native browser `window.confirm()` instead of `<ConfirmationModal>` |

---

## 5. Microcopy, Formatting & WhatsApp / Notification Content Standards

- **Brand & Currency Conventions:** Always brand customer-facing invoices and receipts **Digital Solution** (web/mobile print receipts say `"Digital Solution - Repair & Service"` / `"Service & Repair Management"`, whereas legacy `GEMINI.md` mentions RepairShop — live code consistently renders **Digital Solution**). Currency formatted universally as INR (`₹`) with 2-decimal precision on totals (`formatCurrency` in `@repairshop/shared`). Dates use `formatDate` (`DD MMM YYYY`, `en-IN` IST locale).
- **Voice & Tone:** Operational, concise, imperative action verbs (`Create Invoice`, `Log Purchase`, `Send Completion PIN to Customer`, `Update & Notify`, `Mark Resolved`, `Retry All Failed`). Helper descriptions use plain, reassuring second-person explanations (`"Ask the customer for the 6-digit completion PIN sent to their WhatsApp to unlock job completion."`).
- **WhatsApp Outbox Templates (`packages/shared/src/whatsappTemplates.ts` — 15 Events):**
  1. `JOB_CREATED` — Booking confirmation (`Job Code`, device, issue, items received, advance, tracking URL)
  2. `ESTIMATE_READY` — Repair estimate details & amount
  3. `JOB_APPROVED` — Confirmation of approved estimate
  4. `JOB_IN_PROGRESS` — Technician diagnostics started alert
  5. `JOB_WAITING_MATERIALS` — Waiting for parts delay notice
  6. `READY_FOR_PICKUP` — Completion & total/balance due notification
  7. `DEVICE_DELIVERED` — Delivery confirmation timestamp
  8. `REVIEW_REQUEST` — Google review invitation
  9. `INVOICE_READY` — Itemized GST totals + A4 PDF attachment
  10. `SALE_CREATED` — Counter POS receipt + optional review link
  11. `PAYMENT_PENDING` — Outstanding balance reminder (quiet-hours gated `7 AM–10 PM IST`)
  12. `PAYMENT_RECEIVED` — Installment confirmation & remaining balance
  13. `ONSITE_COMPLETION_PIN` — 6-digit handover OTP (`30` min default expiry)
  14. `FEEDBACK_COMPLETED` — Tokenized `/feedback/[token]` survey invitation after completion
  15. `FEEDBACK_NOT_REPAIRABLE` — Tokenized survey tailored for non-repairable device closure
