# Phase 4B — Web Pages (Sales, Pending Payments, Materials, Inventory, Attendance)

> **Evidence Rule:** Every file path, line number, component name, query, layout class, and state comes directly from the codebase read in this session. Runtime computed pixel styles require an authenticated browser session and are marked `UNVERIFIED` (code-derived).  
> **Routes Covered:** `W10` (`/sales`), `W11` (`/sales/new`), `W12` (`/sales/[id]`), `W13` (`/pending-payments`), `W14` (`/materials`), `W15` (`/inventory`), `W16` (`/attendance`).

---

## `W10` — `/sales` (Invoices & Sales List)

- **File:** [`d:\Digital Solution\admin-panel\src\app\(admin)\sales\page.tsx`](file:///d:/Digital%20Solution/admin-panel/src/app/%28admin%29/sales/page.tsx) (417 lines)
- **Layout:** `AdminLayout` (`Sidebar` + `Topbar` + `main` container)
- **Auth / Role:** Admin + Receptionist (guarded by `AuthContext` + Supabase RLS on `invoices`)
- **Live Computed Verification:** `UNVERIFIED` (code-derived; authenticated route)

### Structural Wireframe

```text
+--------------------------------------------------------------------------+
| PageHeader: "Invoices & Sales"                                           |
| "Create, search, filter, and export customer invoices."                  |
|                                   [ + Create Invoice ] [ Download CSV ]  |
+--------------------------------------------------------------------------+
| Tabs: [ All (N) ]  [ Draft (N) ]  [ Paid (N) ]  [ Cancelled (N) ]        |
+--------------------------------------------------------------------------+
| Card (p-4, shadow-xs):                                                   |
| [ Search invoice code, name, phone... ] [dateFrom] to [dateTo] [Method▼] |
| ActiveFiltersBar: (chips for active search / date / method / status)     |
+--------------------------------------------------------------------------+
| DataTable (desktop md+) / Mobile Cards (< md):                           |
| Invoice (21%) | Customer (25%) | Payment lg+ (16%) | Tax xl+ (12%) |     |
| Status (12%) | Total right (14%)                                         |
+--------------------------------------------------------------------------+
| Footer: Pagination (20 per page)                                         |
+--------------------------------------------------------------------------+
```

### Data Sources & Queries

1. **Status Tab Counts:** Four parallel `head: true` count queries on `invoices`: total, `ilike('status', 'draft')`, `ilike('status', 'paid')`, `ilike('status', 'cancelled')`.
2. **Search + Paginated List:**
   - Optional pre-lookup on `invoice_items` (`ilike('serial_number', ...)` or `ilike('item_name', ...)`, limit `50`) to match invoices by serial number or item name alongside `invoice_code` (including `getInvoiceSearchPatterns`), `customer_name`, and `customer_contact`.
   - `invoices` `.select('id, invoice_code, customer_name, customer_contact, status, grand_total, amount_paid, payment_method, tax_regime, created_at, created_by, created_by_user:users!invoices_created_by_fkey(name)', { count: 'exact' })`, ordered by `created_at DESC`, `.range(from, to)` (`PAGE_SIZE = 20`).

### Element Inventory & Design Tokens

| Element | Code Classes / Props | Specs & Tokens |
|---|---|---|
| Page Header | `<PageHeader>` (`space-y-5`) | Right actions: `Button size="sm"` primary `"Create Invoice"` (`PlusCircle 15px`) -> `/sales/new`, outline `"Export CSV"` (`Download 15px`) -> `exportSalesToCSV(invoices)` (exports current page only). |
| Status Tabs | `<Tabs items={tabItems} />` | 4 tabs: `All (totalCount)`, `Draft (N)`, `Paid (N)`, `Cancelled (N)`. |
| Filter Card | `<Card noAccentLine className="p-4 flex flex-col gap-3 bg-admin-bg-surface border border-admin-border rounded-lg shadow-xs">` | Search input (`pl-9 h-10 text-sm`, `Search 16px`), date range (`type="date"` `w-36 h-10 text-sm`, `aria-label="Date From"/"Date To"`), Payment Method `<Select className="h-10 text-sm">` (`All`, `Cash`, `Card`, `UPI`, `Bank Transfer`, `Other`), plus `<ActiveFiltersBar>`. |
| Desktop Table | `<DataTable skeletonRows={6} skeletonCols={5}>` | Columns: **Invoice** (`21%`, monospace code via `formatInvoiceCode` + `11px` date), **Customer** (`25%`, `font-semibold` name + `xs` phone), **Payment** (`16%`, `hideBelow: 'lg'`, method + `created_by_user.name`), **Tax Regime** (`12%`, `hideBelow: 'xl'`, `<TaxRegimeBadge>`), **Status** (`12%`, `<InvoiceStatusBadge>`), **Total** (`14%`, right-aligned bold currency + `lg:hidden` inline payment method). |
| Mobile Card | `renderMobileCard` | 2-column flex top (`invoice_code`, `customer_name`, `customer_contact` on left; bold `grand_total` + `<InvoiceStatusBadge>` on right) + muted footer (`method · creator` on left, date on right). |

### States & Interactive Behaviors

- **URL Query Sync:** Reads initial `status` and `search` from `useSearchParams()` (`L45–47`).
- **Debounced Search:** Reset to page 1 when filters/search change.
- **Loading / Error / Empty:** Table skeleton (`6×5`), `<ErrorState onRetry={fetchInvoices} />`, `<EmptyState icon={<Receipt size={40} />} heading="No invoices found" action={<Button>Clear Filters</Button>} />`.
- **Row Navigation:** Clicking any row or mobile card calls `router.push('/sales/' + inv.id)`.

### UX Observations

1. **"Export CSV" only exports the currently visible 20-row page** (`exportSalesToCSV(invoices)` on `L310`), unlike `Attendance` which differentiates "Export Page" vs "Export All".

---

## `W11` — `/sales/new` (New Counter Sale)

- **File:** [`d:\Digital Solution\admin-panel\src\app\(admin)\sales\new\page.tsx`](file:///d:/Digital%20Solution/admin-panel/src/app/%28admin%29/sales/new/page.tsx) (1312 lines)
- **Layout:** `AdminLayout` (`max-w-5xl mx-auto pb-20`)
- **Auth / Role:** Admin + Receptionist
- **Live Computed Verification:** `UNVERIFIED` (code-derived)

### Structural Wireframe

```text
+--------------------------------------------------------------------------+
| [ <- ] PageHeader: "New Counter Sale"                                    |
|        "Create an itemized GST invoice with per-line editable tax..."    |
+--------------------------------------------------------------------------+
| Card 1: Customer Details (grid 1/2/4 cols)                               |
| [ Customer Name * (CustomerTypeahead) ] [ Contact Number * (tel) ]       |
| [ Email (Optional) ]                    [ GSTIN (Optional) ]             |
| [ Billing & Delivery Address (Optional, full width textarea rows=2) ]    |
+--------------------------------------------------------------------------+
| Card 2: Itemized Charges        [ Tax Regime: Intra-State / Inter-State ]|
| Desktop (lg+): 8-col table: Item | HSN | Serial xl+ | Qty | Price | Tax% |
|                | Editable Line Total | Trash                             |
| Mobile (< lg): Stacked per-item cards with 2/4-col mini grid             |
| Footer bar: [ + Add Another Item ]                                       |
+--------------------------------------------------------------------------+
| Bottom Grid (lg:grid-cols-3):                                            |
| Left (col-span-2): Payment & Notes Card   | Right: Bill Totals Card      |
| [ Status: Paid/Draft ] [ Method▼ ]        | Subtotal / CGST+SGST or IGST |
| [ Internal Notes (rows=3) ]               | Total Tax / Round Off        |
|                                           | [ Grand Total (editable ₹) ] |
|                                           | [ Amount Paid ] + Fast Cash  |
|                                           | [    Create Invoice (full) ] |
+--------------------------------------------------------------------------+
```

### Key Elements & Interactive Mechanics

| Section / Control | Specs & Behavior |
|---|---|
| **Customer Directory Integration** | Uses `<CustomerTypeahead>` (`L552–570`) to search existing customers or create on submit via `find_or_create_customer` RPC (`L409`, `p_created_via: 'sale'`). Required: `customer_name`, `customer_contact`. |
| **Inventory Catalog Search Popover** | Desktop table (`L645–779`) searches `inventory_stock_view` (`ilike` on `name` or `sku`, debounced 300ms, limit 15) on focus/type. Full keyboard nav (`ArrowUp`, `ArrowDown`, `Enter`), mouse hover highlight, stock badge (`bg-admin-completed-bg` vs `bg-admin-urgent-bg`), price, plus `"Use custom item ..."` button. Linked catalog lines show green `"Catalog Product Linked"` indicator and auto-populate `hsn_sac`, `tax_percent`, `selling_rate`, `tax_mode`. |
| **Serial Selection** | On `xl+` desktop column (`L795–811`), renders `<SerialSelectionDropdown>` constrained by `item.quantity`. Claims serials atomically post-insert via `claim_invoice_serials` RPC (`L459`). |
| **Bi-Directional Tax & Reverse-Calculation** | Changing `Qty`, `Price`, or `Tax %` calls `forwardCalcLine` (`@repairshop/shared`). Editing **Line Total** directly (`L900–938`) calls `reverseCalcLineFromTotal` and shows pulsing `"Auto-calc"` indigo badge under Price (`L860–864`). Editing **Grand Total** (`L1195–1220`) calls `reverseCalcBillFromGrandTotal` to proportionally back-solve all line unit rates. Server truth is previewed via `preview_invoice` RPC (300ms debounce, client fallback `L283–322`). |
| **Fast Cash & Change Calculation** | Fast Cash chips (`L1250–1278`): `"Exact"`, `"₹500"`, `"₹1000"`, `"₹2000"`. If `amount_paid > grand_total`, displays `"Change to Return"` callout (`bg-admin-accent-dim`); if `< grand_total`, shows `"Balance Remaining"` (`text-admin-urgent-fg`). |
| **Success View** | Replaces form with animated confirmation (`CheckCircle2 40px`, `animate-fade-in`) + `"Back to Invoices"`, `"Print Invoice"` (`openInvoicePrint` + `<PrintProgressModal>`), `"New Invoice"`. |

### UX Observations

1. **Mobile/Tablet Line Editor (< lg) Missing Catalog Autocomplete & Serial Picker (`L965–1086`):** The `< lg` stacked card layout renders a plain `<Input placeholder="Item / Service name *" />` without the catalog search popover, without `SerialSelectionDropdown`, and without an editable Line Total input!
2. **Duplicate Line Calculation Drift:** On lines `635–637`, the row preview uses hardcoded `(qty * price) * (1 + taxRate / 100)` rather than respecting `tax_mode === 'inclusive'`, even though `preview_invoice` RPC handles `tax_mode`.

---

## `W12` — `/sales/[id]` (Invoice / Sale Detail)

- **File:** [`d:\Digital Solution\admin-panel\src\app\(admin)\sales\[id]\page.tsx`](file:///d:/Digital%20Solution/admin-panel/src/app/%28admin%29/sales/%5Bid%5D/page.tsx) (231 lines)
- **Layout:** `AdminLayout`
- **Auth / Role:** Admin + Receptionist
- **Live Computed Verification:** `UNVERIFIED` (code-derived)

### Element Inventory & Structure

- **Data Query:** `supabase.from('invoices').select('*, invoice_items(*)').eq('id', id).single()`.
- **Header (`L83–100`):** Ghost Back `ArrowLeft` button + `<PageHeader title={isJob ? "Job Invoice Detail" : "Sale Detail"} description={invoiceCode} />` + outline `"Print Invoice"` button (`Printer 16px`, triggers `openInvoicePrint({ docType: 'final', invoiceId })` + `<PrintProgressModal>`).
- **2-Column Detail Grid (`grid-cols-1 md:grid-cols-2 gap-6`):**
  - Left column: **Customer Information** card (Name, Contact, Email, GSTIN in `grid-cols-2` key-value rows) + **Invoice Summary** card (Status `<Badge>`, Date, Tax Regime `IGST` vs `CGST+SGST`).
  - Right column: `<PaymentRecordingBox>` (`src/components/billing/PaymentRecordingBox.tsx`) allowing installment collection and live status update.
- **Line Items Card (`L165–226`):** `table-fixed` table with columns `Item (28%)`, `HSN/SAC (13%, hidden below lg)`, `Qty (9%)`, `Price (14%)`, `Tax % (10%, hidden below md)`, `Tax Amt (12%, hidden below xl)`, `Total (14%)`. Footer rows: `Subtotal (Pre-Tax)`, `Total Tax`, `TOTAL` (`text-admin-accent-text text-base font-extrabold`).
- **States:** Plain text loading (`"Loading invoice..."` without skeleton), `<ErrorState>` on missing/error, active detail view, print progress modal.

---

## `W13` — `/pending-payments` (Grouped Receivables)

- **File:** [`d:\Digital Solution\admin-panel\src\app\(admin)\pending-payments\page.tsx`](file:///d:/Digital%20Solution/admin-panel/src/app/%28admin%29/pending-payments/page.tsx) (1073 lines)
- **Layout:** `AdminLayout` (`max-w-7xl mx-auto w-full`)
- **Auth / Role:** Admin + Receptionist
- **Live Computed Verification:** `UNVERIFIED` (code-derived)

### Structural Wireframe

```text
+--------------------------------------------------------------------------+
| PageHeader: "Pending Payments"       [ Refresh ]  [ Export XLSX ]        |
+--------------------------------------------------------------------------+
| StatCards (3 cols): Customers with Dues | Total Pending Invoices | Due ₹ |
+--------------------------------------------------------------------------+
| SearchFilterBar ("customer, phone, ref") | [ Expand All ] [ Collapse All]|
+--------------------------------------------------------------------------+
| CustomerPendingGroupCard (Accordion cards, top 3 expanded initially):    |
| [Avatar Initial] Customer Name [N invoices]  TOTAL OUTSTANDING ₹XX,XXX   |
|                  Phone                       [View Ledger] [Chevron]     |
| +----------------------------------------------------------------------+ |
| | DataTable (or Mobile Cards < md):                                    | |
| | Reference (Job/Sale + date) | Total | Paid xl+ | Balance | Actions   | |
| |                                                 [ Notify ] [ Pay ]   | |
| +----------------------------------------------------------------------+ |
+--------------------------------------------------------------------------+
| Modal (conditional): RecordInstallmentModal + hidden iframe money receipt|
+--------------------------------------------------------------------------+
```

### Data Sources, Realtime & Actions

- **Query (`TanStack Query`, `queryKey: ['pending-payments-groups']`):** Calls `supabase.rpc('get_pending_invoices')` with fallback query on `invoices` (`gt('grand_total', 0)`, `neq('status', 'cancelled')`) + join on `jobs`. Groups invoices by `customer_id` (or `contact`/lowercased name), sorts invoices oldest-first within each group and groups highest-balance-first (`L93–154`).
- **Realtime:** Subscribes to `invoices` and `invoice_payments` changes to invalidate `['pending-payments-groups']`.
- **Actions per Invoice:**
  - `Notify`: Invokes `notify-on-finance-event` Edge Function (`PAYMENT_PENDING`), falling back to `buildWhatsAppLink` (`window.open` `wa.me` draft) if Edge Function fails (`L297–342`).
  - `Pay`: Opens `RecordInstallmentModal` (`L902–1073`) calling `record_installment_payment` RPC, with validation (`0 < amt <= balance`), optional Method (`Cash`, `UPI`, `Card`, `Bank Transfer`), Ref No., Notes, and `"Generate Money Receipt"` checkbox (`default true`), which writes an HTML `MONEY RECEIPT` to a hidden `#money-receipt-print-frame` iframe and triggers `window.print()`.
  - `View Ledger`: Navigates to `/customers?search=<customerName>`.
  - `Export XLSX`: Dynamically imports `xlsx` and generates formatted multi-row workbook (`L348–412`).

---

## `W14` — `/materials` (Allocated Materials Ledger)

- **File:** [`d:\Digital Solution\admin-panel\src\app\(admin)\materials\page.tsx`](file:///d:/Digital%20Solution/admin-panel/src/app/%28admin%29/materials/page.tsx) (700 lines)
- **Layout:** `AdminLayout` (`max-w-7xl mx-auto w-full`)
- **Auth / Role:** Admin
- **Live Computed Verification:** `UNVERIFIED` (code-derived)

### Element Inventory & Behaviors

- **Header Actions:** `Refresh` + `Export CSV` (`exportMaterialsToCSV`).
- **Top Stat Cards (`3 cols`):**
  1. `Active Allocations` (`tone="info"`, count + returned count detail)
  2. `Units Held by Technicians` (`tone="warning"`, sum of active quantities)
  3. `Total Value in Field` (`tone="success"`, sum of `total_cost`)
- **Inline Underline Tabs (`L421–452`):** Custom `<button>` tabs (not `<Tabs>` component) — `Pending Holdings (N)`, `Returned to Stock (N)`, `All Ledger Records (N)`.
- **Filter Bar:** `<SearchFilterBar>` (searches material, job code, customer, technician) + Technician dropdown (`All Technicians` + sorted unique names).
- **Dual Data Source (`L70–206`):** Combines rows from `material_allotments` AND active/unconfirmed `job_materials` (`checkout_status != 'confirmed'`, `status != 'used'`, `usage_confirmed_at IS NULL`, `limit 200`), filtering out completed/delivered/cancelled parent jobs, sorted newest-first, with Realtime subscriptions on both tables.
- **DataTable Columns (`8 cols`, responsive `hideBelow`):** `Material / Part (22%)`, `Technician (16%, avatar initial)`, `Source Job (17%, lg+, clickable chip -> /jobs/[id])`, `Qty (9%, hardcoded amber/blue/emerald pills)`, `Unit Cost (10%, xl+)`, `Value (11%)`, `Status (13%, Badge Holding/Returned/Used + date)`, `Actions (18%: Notify + Return buttons for 'allotted', italicized status for 'returned'/'used')`.
- **Actions:** `Notify` calls `notify_technician_allocated_material` RPC (fallback direct `notifications` insert). `Return` uses native `window.confirm(...)` (`L275` — inconsistent with `<ConfirmationModal>` used elsewhere) and calls `return_allocated_material` RPC (fallback updates `job_materials`).

---

## `W15` — `/inventory` (Inventory & Purchases)

- **Files:**
  - [`d:\Digital Solution\admin-panel\src\app\(admin)\inventory\page.tsx`](file:///d:/Digital%20Solution/admin-panel/src/app/%28admin%29/inventory/page.tsx) (557 lines)
  - [`d:\Digital Solution\admin-panel\src\components\inventory\PurchaseHistoryTab.tsx`](file:///d:/Digital%20Solution/admin-panel/src/components/inventory/PurchaseHistoryTab.tsx) (315 lines)
- **Layout:** `AdminLayout`
- **Auth / Role:** Admin + Receptionist (write/delete gated by Admin/RLS)
- **Live Computed Verification:** `UNVERIFIED` (code-derived)

### Tab 1: Current Stock & Items (`inventory_stock_view` + `get_inventory_summary`)

- **Header Action:** Primary `Button size="sm"` `"Log Purchase"` -> opens `<PurchaseIntakeModal>`.
- **Tabs (`<Tabs>`):** `"Current Stock & Items (N)"` (`Layers 16px`), `"Purchase History"` (`History 16px`).
- **Search & Quick Chips (`L378–423`):**
  - Search input (`"Search by product name or SKU..."`)
  - Chip buttons: `All (summary.total_count)`, `Low Stock (summary.low_stock_count)`, `Out of Stock (summary.out_of_stock_count)` (uses `bg-admin-brand text-white` when active).
  - Right alert pill (when `summary.attention_count > 0`): `AlertTriangle 14px` + `"N item(s) running low"` (`bg-admin-urgent-bg text-admin-urgent-fg`).
- **DataTable (`8 cols`, `PAGE_SIZE = 20`, low-stock rows get `bg-admin-urgent-bg/10` highlight):**
  `Item (28%)`, `SKU xl+ (12%)`, `Qty (12%, badge + xl:hidden Min label)`, `Cost Rate lg+ (12%)`, `Sell Rate (12%)`, `Min xl+ (8%)`, `Updated xl+ (11%)`, `Actions (17%: 4 icon buttons Tag/Serials, PlusCircle/Quick Add Stock, Edit2/Edit Details, Trash2/Delete Item — each 32×32px h-8 w-8)`.
- **Modals Orchestrated:** `<PurchaseIntakeModal>`, `<InventoryFormModal>`, `<StockSerialBackfillModal>`, `<AddStockModal>`, `<ConfirmationModal>` (hard delete `products`, falls back to soft delete `is_active: false` on FK `23503`).
- **Realtime:** Listens to `inventory`, `products`, and `purchases` (also bumps `purchaseRefreshKey`).

### Tab 2: Purchase History (`PurchaseHistoryTab.tsx`)

- **Data Query:** Calls `supabase.rpc('get_purchase_history', { p_search, p_start_date, p_end_date, p_limit: 15, p_offset })` + Realtime subscription on `purchases`.
- **Filter Bar (`L187–238`):** Search input (`po code, supplier, product, invoice ID`), Date range (`startDate` to `endDate` + inline `Clear`), `"Log Purchase"` button.
- **DataTable (`7 cols`, clickable row opens `<PurchaseDetailModal>`):**
  `PO & Date (16%)`, `Supplier (20%)`, `Product (22%)`, `Qty (9%)`, `Cost Rate lg+ (11%)`, `Total (12%)`, `Invoice xl+ (10%, thumbnail via getImageThumbnailUrl + ExternalLink to Drive/Storage)`.
- **Pagination:** Custom `Previous` / `Page N` / `Next` footer shown when `purchases.length >= 15` (`L282–302`) rather than `<Pagination>` component.

---

## `W16` — `/attendance` (Attendance Monitoring)

- **File:** [`d:\Digital Solution\admin-panel\src\app\(admin)\attendance\page.tsx`](file:///d:/Digital%20Solution/admin-panel/src/app/%28admin%29/attendance/page.tsx) (527 lines)
- **Layout:** `AdminLayout`
- **Auth / Role:** Admin
- **Live Computed Verification:** `UNVERIFIED` (code-derived)

### Element Inventory & Behaviors

- **Header Actions (`L362–379`):** `Export Page` (`outline sm`, disabled if empty) and `Export All` (`outline sm`, runs full filtered query without pagination, exports IST-dated CSV).
- **Filter Bar (`<SearchFilterBar>`):**
  - Search (`"Search by staff name..."`) — pre-queries `users` `.ilike('name', ...)` to get IDs.
  - Status select (`All`, `Present`, `Halfday`, `Leave`, `Absent`).
  - Review Status select (`All`, `Pending`, `Approved`, `Rejected`).
- **Signed Selfie URLs:** Uses `getSignedUrlCached('attendance-selfies', ...)` from `@repairshop/shared` when loading `attendance` rows (`PAGE_SIZE = 20` assumed/verified in `L73–139`).
- **DataTable (`6 cols`):**
  1. `Staff (20%)`: Clickable staff name (`text-admin-accent`) opening `<StaffAttendanceDrawer>` + capitalized role.
  2. `Date & Status (18%)`: Formatted date + `<Badge>` (`Present` success, `Halfday` warning, else danger).
  3. `In / Out (16%)`: Monospace `HH:MM` check-in and check-out times.
  4. `Selfies (14%)`: Two `40×40px` (`w-10 h-10`) `<SelfieThumbnail>` buttons (`Check In`, `Check Out`); clicking opens full-screen dark lightbox modal (`z-[9999] bg-black/80`, upgrades `sz=w400` -> `sz=w1200`).
  5. `Location lg+ (18%)`: `At Location` / `Out of Bounds` badge, conditional `Weak GPS` warning badge (`record.low_accuracy`), and external `"Map"` link to Google Maps coordinates.
  6. `Actions (14%)`: When `review_status === 'pending'`, renders `Allow` (`primary h-7`) and `Deny` (`danger h-7`) buttons. Otherwise renders capitalized status `<Badge>` + `"Re-review"` button (`Clock 10px`, resets `review_status` to `'pending'`).

### UX / Accessibility Observations (Batch 4B Cross-Check)

- **Native `window.confirm` in `/materials` (`L275`)** breaks visual consistency with `<ConfirmationModal>` used in `/inventory`, `/jobs`, `/customers`, and `/staff`.
- **Sub-44px Touch Targets:** Icon action buttons in `/inventory` (`h-8 w-8` = `32×32px`), inline table buttons in `/materials` (`h-7` = `28px`), `/pending-payments` (`h-7` = `28px`), and `/attendance` (`h-7` = `28px`, `X` lightbox close button `p-1`) fall below `44×44px`.
- **Selfie Lightbox Modal in `/attendance` (`L486–516`):** Custom overlay lacks `role="dialog"`, `aria-modal="true"`, `Escape` key handler, and focus trapping (unlike `<Modal>`).
