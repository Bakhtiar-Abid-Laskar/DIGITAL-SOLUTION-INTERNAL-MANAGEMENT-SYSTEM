# Inventory & Purchase History Sync — Phase 1 Investigation Findings

> **Scope & Status:** Phase 1 Read-Only Investigation (no code or database mutations performed).  
> **Live Database Inspected:** Supabase project `sssdjuxbelektszepikt` (`https://sssdjuxbelektszepikt.supabase.co`).

---

## 1. Executive Summary

Both Web Admin (`/inventory`) and Mobile (`InventoryScreen`) read from the **exact same live Supabase database (`sssdjuxbelektszepikt`)** and RLS policies grant identical row visibility to `admin` and `receptionist` sessions. They do **not** read from different databases or stale offline caches.

Instead, every observed discrepancy comes from **query, join, filter, and RPC bugs**:

1. **Why Mobile lists 5 items while its header/chips say `Stock (2)` / `All (2) / Low Stock (2) / Out of Stock (0)` (and why Web shows only 2 items):**  
   - **3 of the 5 products** in `public.products` are **soft-deleted (`is_active = false`)**: `8gb ram` (qty `0`), `WD Blue 128gb` (qty `8`), and `cpu` (qty `1`).  
   - **Web (`/inventory`)** and **Mobile's tab counter query (`fetchTabCounts`)** use `products!inner(...)` (`INNER JOIN`) with `.eq('products.is_active', true)`, returning only the **2 active items** (`ram 16gb`, `QA Test Thermal Interface Pad`).  
   - **Mobile's stock list query (`fetchInventory`)** omits `!inner` (`products(...)` = **LEFT JOIN**). In PostgREST, `.eq('products.is_active', true)` on a LEFT JOIN only sets `row.products = null` for inactive products—it does **not** exclude the `inventory` row. Mobile then falls back to `row.item_name`, displaying all 3 soft-deleted products (`8gb ram`, `WD Blue 128gb`, `cpu`) underneath counters calculated from only the 2 active ones.
2. **Why `ram 16gb` showed `qty 0` on 01 Dec and `qty 3` on 02 Dec:**  
   - Real stock transactions occurred on `sssdjuxbelektszepikt` between `21:17 IST` (`01 Dec`) and `02:17 IST` (`02 Dec`): sold `1` (`1 → 0` at `15:47 UTC` on `01 Dec`), purchased `+5` (`PO-2026-0035` at `20:36 UTC`), took `-3` for Job `DS-2026-0018` (`20:36 UTC`), and returned `+1` leftover (`20:47 UTC`), ending at **`3`**.
3. **Why Purchase History shows `Qty: N Pcs @ ₹0.00` while PO totals are non-zero (`32,450`, `5,374.90`, `6,490`, `10,620`, `141.60`):**  
   - `log_multi_item_purchase` (used by Web Purchase Intake) inserts PO header totals (`subtotal`, `tax_amount`, `total_amount`) on `public.purchases`, leaving `purchases.purchase_rate = 0`, `purchases.quantity = NULL`, and `purchases.product_id = NULL`, while writing unit `purchase_rate` into `public.purchase_items`.  
   - `public.get_purchase_history()` falls back to `purchase_items` for `quantity` and `product_name`, **but reads `pu.purchase_rate` directly without falling back to `purchase_items.purchase_rate`**. Both Mobile PO cards (`InventoryScreen.tsx`) and `PurchaseDetailModalMobile.tsx` render this `0`, showing `@ ₹0.00`. (Web's detail modal works because `PurchaseDetailModal.tsx` makes a second RPC call to `get_purchase_order_details`, though Web's Purchase History table `Cost Rate` column on `lg+` screens also shows `₹0.00`).
4. **Additional sync gaps uncovered:** Divergent `Low Stock` rules (`qty <= threshold` on Web `/inventory` + Overview vs `0 < qty <= threshold` on Mobile Stock tabs), client-side post-pagination filtering on Mobile `Low Stock`, Overview low-stock widgets counting soft-deleted items, and missing Realtime subscriptions for `products` (on Mobile) and `purchases` (on both).

---

## 2. Step 1 — Environment & Data Source Mapping

| Client / Config Source | Target Origin | `SUPABASE_URL` / Project Ref | Masked Anon Key (`sha256[:8]`) | Verdict |
|---|---|---|---|---|
| **Web Local (`admin-panel/.env.local`)** | `http://localhost:3000` (`NEXT_PUBLIC_SITE_URL`: `https://internalmanagement.digitalsolution.cc`) | `https://sssdjuxbelektszepikt.supabase.co` (`sssdjuxbelektszepikt`) | `eyJhbGciOi..._1bNg4` (`len=208`, `5f05fbe6`) | Same project |
| **Web Env Example (`admin-panel/.env.example`)** | Template | `https://sssdjuxbelektszepikt.supabase.co` (`sssdjuxbelektszepikt`) | `eyJhbGciOi..._1bNg4` (`len=208`, `5f05fbe6`) | Same project |
| **Mobile Env (`RepairShopApp/.env`)** | Native APK / Expo | `https://sssdjuxbelektszepikt.supabase.co` (`sssdjuxbelektszepikt`) | `eyJhbGciOi..._1bNg4` (`len=208`, `5f05fbe6`) | Same project |
| **Mobile Fallback (`RepairShopApp/src/lib/supabase.ts:55-56`)** | Native / Expo fallback when env unset | `https://sssdjuxbelektszepikt.supabase.co` (`sssdjuxbelektszepikt`) | `eyJhbGciOi..._1bNg4` (`len=208`, `5f05fbe6`) | Same project |
| **Supabase CLI Linked Project (`supabase/.temp/project-ref`)** | Linked DB & Migrations | `sssdjuxbelektszepikt` | CLI Management API | Same project |
| **Production Web (`internalmanagement.digitalsolution.cc`)** | Vercel deployment | *Not stored on local disk (no `.vercel/` dir; CLI unauthenticated)* | *Unverified remotely — see note* | Must verify in Vercel Dashboard |

> **Note on `internalmanagement.digitalsolution.cc`:** Local disk does not hold Vercel's server-side dashboard env vars, so confirm in Vercel Project Settings -> Environment Variables that `NEXT_PUBLIC_SUPABASE_URL` is `https://sssdjuxbelektszepikt.supabase.co` and `NEXT_PUBLIC_SUPABASE_ANON_KEY` matches `5f05fbe6`. However, the Dec 01 (`qty: 0`) → Dec 02 (`qty: 3`) transition on `ram 16gb` matches real ledger timestamps on `sssdjuxbelektszepikt` down to the second, proving both clients were hitting `sssdjuxbelektszepikt`.

---

## 3. Step 2 & 3 — Side-by-Side Query, Field & Logic Comparison

| Feature / Surface | Web (`admin-panel`) | Mobile (`RepairShopApp`) | Root Divergence |
|---|---|---|---|
| **Current Stock List** | `inventory/page.tsx:75-89`<br>`from('inventory').select('*, products!inner(*)', { count: 'exact' }).eq('products.is_active', true)` | `InventoryScreen.tsx:100-108`<br>`from('inventory').select('..., products(...)').eq('products.is_active', true)` | **INNER vs LEFT JOIN:** Mobile omits `!inner`, so inactive products return `products: null` instead of dropping the row. |
| **Sort Order & Page Size** | `.order('name', { referencedTable: 'products', ascending: true })`, `range(0, 19)` (`PAGE_SIZE=20`) | `.order('last_updated', { ascending: false })`, `range(0, 19)` (`PAGE_SIZE=20`) | Different sort order; with `PAGE_SIZE=20`, different subsets appear on page 1 once catalog exceeds 20 items. |
| **Item Name Resolution** | `item.products?.name \|\| 'Unknown Product'` (`inventory/page.tsx:176`) | `row.item_name \|\| row.products?.name \|\| 'Unknown'` (`InventoryScreen.tsx:113`) | Mobile prefers legacy `inventory.item_name`; Web edits in `InventoryFormModal.tsx:74-94` update `products.name` only, leaving `inventory.item_name` stale and letting soft-deleted rows still display their old name. |
| **Stock Filter Tabs & Counts** | No Out-of-Stock tab. Banner & tab label at `inventory/page.tsx:154,159`: `inventory.filter(i => i.quantity_cached <= i.low_stock_threshold).length` and `Current Stock & Items (${inventory.length})` | `fetchTabCounts()` (`InventoryScreen.tsx:85-92`) uses `products!inner(id)` + `.eq('products.is_active', true)` -> `All=2`, `Low Stock` (`0 < qty <= threshold`)=`2`, `Out of Stock` (`qty <= 0`)=`0`. `Low Stock` list filtered client-side *after* `range(0, 19)` (`InventoryScreen.tsx:124-126`). | 1) Mobile `fetchTabCounts` uses `!inner` while `fetchInventory` uses LEFT join.<br>2) Web counts `0` as Low Stock; Mobile excludes `0` from Low Stock.<br>3) Web banner/count only reflect current page (`<=20`).<br>4) Mobile `Low Stock` filter runs post-pagination. |
| **Overview Low-Stock Widget** | `admin-panel/src/app/(admin)/page.tsx:256-276`<br>`from('inventory').select('id, quantity_cached, low_stock_threshold, products(name, sku, unit)').order('quantity_cached').limit(80)` | `OverviewScreen.tsx:109-111,130-132`<br>`from('inventory').select('id, quantity_cached, low_stock_threshold')` | **Both** Overview screens omit `products!inner` and `.eq('products.is_active', true)`, counting soft-deleted items (`8gb ram`, `cpu`) as active low-stock alerts (`4` instead of `2`). |
| **New Sale / Add Material Pickers** | `sales/new/page.tsx:211-216`<br>Uses `products!inner(...)` + `.eq('products.is_active', true)` | `NewSaleScreen.tsx:152-156` & `AddMaterialModal.tsx:78-80`<br>Uses `products!inner(...)` **without** `.eq('products.is_active', true)` | Mobile Sale and Job Material typeaheads can select soft-deleted products (`is_active = false`). *(Note: `ProductTypeaheadMobile.tsx:65` uses `search_products_catalog` RPC, which correctly filters `p.is_active = true`.)* |
| **Purchase History List** | `PurchaseHistoryTab.tsx:40-46`<br>Calls `rpc('get_purchase_history', ...)` (`PAGE_SIZE=15`). Hides `Cost Rate` column below `lg` (`hideBelow: 'lg'`). | `InventoryScreen.tsx:146-150`<br>Calls `rpc('get_purchase_history', ...)` (`p_limit: 30`). Renders `@ {formatCurrency(item.purchase_rate)}` on every card (`L328`). | `get_purchase_history` reads `pu.purchase_rate` (`0` on multi-item POs) instead of `purchase_items.purchase_rate`. |
| **Purchase Detail Modal** | `PurchaseDetailModal.tsx:49-51`<br>Calls `rpc('get_purchase_order_details', { p_purchase_id })` -> reads `purchase_items.purchase_rate` (shows `₹5,500`, `₹4,555`, etc.). | `PurchaseDetailModalMobile.tsx:32-36,124`<br>Does **not** call `get_purchase_order_details`; displays `purchase.purchase_rate` from `get_purchase_history` (`₹0.00`). | Mobile PO Detail modal also shows `₹0.00` rate and cannot display multi-item line arrays or serial numbers. |
| **Purchase Logging RPC** | `PurchaseIntakeModal.tsx:358`<br>Calls `log_multi_item_purchase` (writes `purchase_items`, `inventory_unit_serials`, header totals; leaves `purchases.purchase_rate = 0`). | `PurchaseIntakeScreen.tsx:387` & `PurchaseIntakeModalMobile.tsx:246`<br>Calls legacy single-item `log_inventory_purchase` (writes `purchases` header columns directly, no `purchase_items` row, no serial tracking). | Two incompatible PO write schemas/paths (`purchases` columns vs `purchase_items` child rows). |
| **Caching & Realtime** | `QueryProvider.tsx:12` has `staleTime: 60s`, `inventory/page.tsx` uses direct React state (`no QueryClient`) and subscribes to `inventory` + `products`. `PurchaseHistoryTab.tsx` has no Realtime & isn't refetched on `PurchaseIntakeModal` `onSuccess` (`inventory/page.tsx:445-448`). | `App.tsx:46` has default `QueryClient()`, `InventoryScreen.tsx` uses direct React state + `useFocusEffect` and subscribes **only** to `inventory` (`L166-171`), not `products` or `purchases`. | Soft-deleting or editing a product on Web (`products` update only) never notifies Mobile via Realtime. Logging a PO on Web doesn't auto-refresh `PurchaseHistoryTab` if already open. |

### Quantity Storage vs Derivation (`public.inventory`)
- **Schema:** `public.inventory` has three parallel stock columns (`quantity`, `quantity_cached`, `stock_quantity`) kept synchronized by `BEFORE INSERT OR UPDATE` triggers `trg_sync_quantity_cached` (`sync_inventory_quantity_cached`) and `trg_sync_stock_columns` (`sync_inventory_stock_columns`, `20260918000002_consolidate_stock_columns.sql:67-71`).
- **Live check:** All 5 rows have identical values across `quantity === quantity_cached === stock_quantity` (zero column drift). Quantity is stored on `inventory` and updated transactionally by `log_multi_item_purchase`, `log_inventory_purchase`, `add_stock`, `create_invoice`, `update_invoice`, `process_inventory_stock_change` (trigger on `job_materials`), and `return_allocated_material`.

---

## 4. Step 4 — RLS Policies & Role Visibility Check

Live query on `pg_policies` confirms RLS does **not** filter rows differently by client or role for `inventory` and `products`:

- `public.inventory`:
  - `inventory_select_staff` (`SELECT`, `authenticated`): `qual = true`
  - `inventory_write_admin_receptionist` (`ALL`, `authenticated`): `is_admin() OR is_receptionist()`
- `public.products`:
  - `products_select_authenticated` (`SELECT`, `authenticated`): `qual = true`
  - `products_write_admin` (`ALL`, `authenticated`): `is_admin()`
- `public.purchases` & `public.purchase_items`:
  - Restricted to `is_admin() OR is_receptionist()` (`SELECT`/`INSERT` on `purchases`, `ALL` on `purchase_items`). `get_purchase_history` and `get_purchase_order_details` are `SECURITY DEFINER` and enforce `is_admin() OR is_receptionist()`.
- **Multi-tenant / soft-delete columns:** `products` and `inventory` have **no** `shop_id`, `branch_id`, `org_id`, or `deleted_at` columns (`information_schema.columns` verified). Soft-deletion uses `products.is_active = false`.

---

## 5. Step 5 — Live Database Truth & Reconciliation

### A. All 5 Rows in `public.inventory` JOIN `public.products` (Direct SQL)

| Item Name (`inventory.item_name`) | `products.name` | `products.is_active` | `qty` / `cached` / `stock_qty` | `purchase_rate` | `selling_rate` | `low_stock_threshold` | `inventory.last_updated` (UTC) | `products.updated_at` (UTC) | Web `/inventory` | Mobile List | Mobile Counts |
|---|---|---:|---:|---:|---:|---:|---|---|---|---|---|
| `ram 16gb` | `ram 16gb` | `true` | `3` | `5500` | `8500` | `5` | `2026-12-01 20:47:50` | `2026-11-05 22:16:53` | **Shown** | **Shown** | **Counted** (All, Low) |
| `QA Test Thermal Interface Pad` | `QA Test Thermal Interface Pad` | `true` | `1` | `120.00` | `200.00` | `5` | `2026-11-28 06:01:36` | `2026-11-05 22:01:02` | **Shown** | **Shown** | **Counted** (All, Low) |
| `8gb ram` | `8gb ram` | `false` | `0` | `4500` | `5500` | `5` | `2026-11-29 09:47:49` | `2026-11-29 12:03:10` | Hidden | **Shown** (`products: null`) | Excluded |
| `WD Blue 128gb` | `WD Blue 128gb` | `false` | `8` | `3200` | `5000` | `5` | `2026-11-28 06:01:36` | `2026-11-04 13:42:56` | Hidden | **Shown** (`products: null`) | Excluded |
| `cpu` | `cpu` | `false` | `1` | `4555` | `5353` | `5` | `2026-11-28 06:01:36` | `2026-11-13 05:22:18` | Hidden | **Shown** (`products: null`) | Excluded |

*Check for orphaned `products` (no `inventory` row) or duplicate product names (`lower(trim(name))`):* **0** orphaned products, **0** duplicates.

### B. Exact Quantity Reconciliation for `ram 16gb` (`inventory.id = 643d9eae-501d-48ee-b375-1a7c8833f58a`)

| Timestamp (UTC) | Timestamp (IST) | Source / Event | Delta | Resulting Qty | Evidence Table |
|---|---|---|---:|---:|---|
| `2026-11-05 22:16:53` | `2026-11-06 03:46` | `PO-2026-0031` Purchase Intake (serial `ram1`, ₹5,500) | `+1` | `1` | `inventory_transactions` (`IN`), `purchase_items`, `inventory_audit_log` |
| `2026-12-01 15:47:54` | `2026-12-01 21:17` | Sold via paid invoice `DS/2026-27/0080` | `-1` | **`0`** | `inventory_transactions` (`OUT`), `invoice_items`, `inventory_audit_log` (**Dec 01 `0` screenshot**) |
| `2026-12-01 20:36:01` | `2026-12-02 02:06` | `PO-2026-0035` Purchase Intake (5 pcs, serials `rq1`–`rq5`, ₹32,450 total) | `+5` | `5` | `inventory_transactions` (`IN`), `purchase_items`, `inventory_audit_log` |
| `2026-12-01 20:36:14` | `2026-12-02 02:06` | Allotted to Job `DS-2026-0018` (`job_materials.added_qty = 3`, trigger deducts `3`) | `-3` | `2` | `job_materials` (`8b8ca709-...`), `inventory_audit_log` |
| `2026-12-01 20:37:37` | `2026-12-02 02:07` | Job `DS-2026-0018` completed (`used_qty = 2`, leftover `remaining_qty = 1` moved to `material_allotments`) | `0` | `2` | `job_materials` (`checkout_status='confirmed'`), `material_allotments` (`27404324-...`) |
| `2026-12-01 20:47:50` | `2026-12-02 02:17` | Technician `umme` returned 1 leftover pc (`return_allocated_material`) | `+1` | **`3`** | `inventory_transactions` (`RETURN`), `material_allotments` (`status='returned'`), `inventory_audit_log` (**Dec 02 `3` screenshot**) |

*(Minor secondary observation outside scope of stock count: `PO-2026-0035` added serials `rq1`–`rq5`, leaving all 6 `ram 16gb` serials `available` in `inventory_unit_serials` because invoice `DS/2026-27/0080` and Job `DS-2026-0018` had `serial_number = null`.)*

---

## 6. Step 8 — Live Purchase History (`@ ₹0.00` Rate) Investigation

Direct query on `public.purchases` + `public.purchase_items`:

| `purchase_code` | `purchase_date` | `product_name` | Header `pu.quantity` | Item `pi.quantity` | Header `pu.purchase_rate` (`get_purchase_history` returns this!) | Item `pi.purchase_rate` (`get_purchase_order_details` returns this!) | `total_amount` | Origin RPC |
|---|---|---|---:|---:|---:|---:|---:|---|
| `PO-2026-0035` | `2026-12-01` | `ram 16gb` | `NULL` | `5` | **`0`** | **`5500`** | `32450.00` | `log_multi_item_purchase` |
| `PO-2026-0032` | `2026-11-05` | `cpu` | `NULL` | `1` | **`0`** | **`4555`** | `5374.90` | `log_multi_item_purchase` |
| `PO-2026-0031` | `2026-11-05` | `ram 16gb` | `NULL` | `1` | **`0`** | **`5500`** | `6490.00` | `log_multi_item_purchase` |
| `PO-2026-0027` | `2026-11-05` | `8gb ram` | `NULL` | `2` | **`0`** | **`4500`** | `10620.00` | `log_multi_item_purchase` |
| `PO-2026-0022` | `2026-11-05` | `QA Test Thermal Interface Pad` | `NULL` | `1` | **`0`** | **`120.00`** | `141.60` | `log_multi_item_purchase` |
| `PO-2026-0010` | `2026-10-31` | `WD Blue 128gb` | `10` | *(no row)* | `3200` | `NULL` | `37760.00` | `log_inventory_purchase` (legacy) |

### Root Cause (`supabase/migrations/20261026050000_full_audit_remediation.sql:799-833` & `20261106034500_fix_purchase_intake_serials_key_mapping.sql:102-110,181-188,258-263`)
1. `log_multi_item_purchase` creates a `purchases` header row where `purchase_rate` defaults to **`0`**, `quantity = NULL`, and `product_id = NULL`, inserts per-line rates into `purchase_items`, and updates only `subtotal`, `tax_amount`, and `total_amount` on `purchases`.
2. `get_purchase_history()` adds a subquery fallback for `quantity` (`coalesce(pu.quantity, sum(pi.quantity), 0)`) and `product_name` (`string_agg`), **but fails to fall back to `purchase_items` for `purchase_rate`, `selling_rate`, `product_id`, `product_sku`, or `product_unit`**.
3. On Mobile, both `InventoryScreen.tsx:328` and `PurchaseDetailModalMobile.tsx:124` render `item.purchase_rate` directly from `get_purchase_history()`, showing **`@ ₹0.00`** for every PO created on Web. On Web, `PurchaseHistoryTab.tsx:127-128` renders `Cost Rate` as `₹0.00` on `lg+` screens (hidden `< lg`), while clicking the row masks it because `PurchaseDetailModal.tsx:49` calls `get_purchase_order_details`.

---

## 7. Step 9 — QA / Test Data & Production Hygiene Flags

Found and **left untouched** (flagged for business owner decision, e.g., archive/deactivate via `is_active = false`):
- `public.products`: `5ed7541b-e799-418b-a26d-0b8900c7e81f` — **`QA Test Thermal Interface Pad`** (`is_active = true`, `qty = 1`, `purchase_rate = 120.00`, `selling_rate = 200.00`, created `2026-11-05 22:01:02 UTC`).
- `public.inventory`: `85779f0c-c5bd-42a4-9725-894ef98837ba` — linked to `QA Test Thermal Interface Pad`.
- `public.suppliers`: `9707abf4-5f8c-430f-ab8c-bac3a452a864` — **`QA Test Hardware Supplier`** (`is_active = true`).
- `public.purchases` / `purchase_items`: `82335da4-de19-4281-a5bd-8f355769c67c` — **`PO-2026-0022`** (`total_amount = 141.60`).

---

## 8. Discrepancy Summary & Proposed Phase 2 Fix Plan

| # | Discrepancy | Primary Root Cause (File:Line / SQL) | Proposed Phase 2 Fix |
|---|---|---|---|
| **D1** | Web shows 2 items, Mobile list shows 5 items (`8gb ram`, `WD Blue 128gb`, `cpu` appear on Mobile only) | `RepairShopApp/src/screens/shared/InventoryScreen.tsx:100-103` uses LEFT join `products(...)` instead of `products!inner(...)` | Create a single canonical DB view `public.inventory_stock_view` (JOIN `inventory` + `products`, `WHERE p.is_active = true`, exposing `is_out_of_stock`, `is_low_stock`, `name`, `sku`, `unit`, `quantity`, etc.) OR matching RPC, and have **both Web and Mobile query it**. |
| **D2** | Mobile counters say `Stock (2)` / `All (2) / Low Stock (2) / Out of Stock (0)` while list shows 5 items incl. `0 pcs` and `8 pcs` | `InventoryScreen.tsx:85-87` (`fetchTabCounts`) uses `products!inner`, while `fetchInventory` (`L100-103`) uses LEFT join `products(...)` | Derive counters + filtered list from the same `inventory_stock_view` (or single RPC `get_inventory_summary` + server-filtered list) so counts and rows can never disagree. |
| **D3** | `Low Stock` definition disagrees (`0` is Low on Web; `0` is only Out-of-Stock on Mobile tabs) & Mobile filters `Low Stock` post-pagination | `inventory/page.tsx:154` vs `InventoryScreen.tsx:89-91,124-126` & `InventoryRow.tsx:48-49` | Standardize threshold columns in `inventory_stock_view`: e.g. `stock_status`: `'out_of_stock'` (`qty <= 0`), `'low_stock'` (`qty > 0 AND qty <= threshold`), `'in_stock'`, and define whether banners/alerts report **"needs attention" (`qty <= threshold`, splitting Out vs Low)** identically on both Web and Mobile. Filter `Low Stock` & `Out of Stock` on the server before `.range()`. |
| **D4** | Web `/inventory` banner & tab label count only page 1 (`<= 20` items) | `inventory/page.tsx:154,159` counts `inventory.length` (current page) instead of total DB count | Compute tab count (`All (N)`) and alert banner counts from the DB total (via `count: 'exact'` / shared summary query) rather than `inventory.length`. |
| **D5** | Web & Mobile Overview low-stock widgets count soft-deleted products | `admin-panel/src/app/(admin)/page.tsx:257-260` and `OverviewScreen.tsx:110-111` omit `products!inner` + `is_active = true` | Point both Overview alerts at `inventory_stock_view` (`WHERE is_active = true`). |
| **D6** | Mobile Sale / Job Material autocomplete can suggest inactive (`is_active = false`) products | `NewSaleScreen.tsx:153-155` & `AddMaterialModal.tsx:78-80` use `products!inner` without `.eq('products.is_active', true)` | Query `inventory_stock_view` (or `search_products_catalog` RPC) so inactive products never appear in pickers. |
| **D7** | Purchase History shows `@ ₹0.00` rate on Mobile (list & modal) and `₹0.00` on Web desktop table | `get_purchase_history()` (`20261026050000_full_audit_remediation.sql:804-805`) reads `pu.purchase_rate` (`0` for multi-item POs) instead of `purchase_items`; `PurchaseDetailModalMobile.tsx` lacks `get_purchase_order_details` | 1) Update `get_purchase_history()` to derive unit `purchase_rate` (and `selling_rate`, `product_unit`, `product_sku`, `item_count`) from `purchase_items` when `pu.purchase_rate = 0` / multi-item (returning exact rate for 1-line POs, weighted/indicative rate + `item_count` for multi-line POs).<br>2) Update `log_multi_item_purchase()` to set `purchases.purchase_rate`/`quantity` when `items_count = 1` (plus optional one-time backfill SQL for existing 1-item `purchases` rows).<br>3) Upgrade `PurchaseDetailModalMobile.tsx` to call `get_purchase_order_details` (matching Web `PurchaseDetailModal.tsx`) so multi-item POs and serials render cleanly on Mobile too. |
| **D8** | Realtime / UI refresh gaps on `products`, `purchases`, and `inventory.item_name` | `InventoryScreen.tsx:166-171` ignores `products`/`purchases`; `inventory/page.tsx:445-448` doesn't reload `PurchaseHistoryTab`; `InventoryFormModal.tsx:74-94` skips `inventory.item_name` | Subscribe to `inventory`, `products`, and `purchases` on both clients; trigger `PurchaseHistoryTab` refetch after logging a PO on Web; keep `inventory.item_name` synced with `products.name` in edit modal / DB trigger. |
| **D9** | QA test items present in active catalog | `products` (`QA Test Thermal Interface Pad`), `suppliers` (`QA Test Hardware Supplier`), `PO-2026-0022` | Recommend flagging/marking `QA Test Thermal Interface Pad` & supplier `is_active = false` if not needed in production (or keep tagged only in staging). |

---

*Awaiting confirmation before starting Phase 2 implementation.*
