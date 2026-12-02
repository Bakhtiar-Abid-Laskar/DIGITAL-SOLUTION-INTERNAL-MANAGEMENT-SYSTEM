# Restore Login & Mobile Brand Color Changelog (`ui/restore-login-color-app`)

### Phase 1 — Restore Original Login & Password Recovery Pages (with Retained Accessibility/Security Fixes)
- **Files Changed:**
  - `admin-panel/src/app/login/page.tsx` (restored from `b9dd4fc~1`)
  - `admin-panel/src/app/reset-password/page.tsx` (restored from `b9dd4fc~1`)
  - `RepairShopApp/src/screens/auth/LoginScreen.tsx` (restored from `b9dd4fc~1`)
  - `RepairShopApp/src/screens/auth/ResetPasswordScreen.tsx` (restored from `b9dd4fc~1`)
  - `RepairShopApp/src/components/jobs/PriorityBadge.tsx` (carried over `lucide-react-native` APK fix)
  - `scripts/check-hardcoded-colors.ts` (exempted restored Web login & reset gradient pages per Section 1 override)
- **Before / After:**
  - Restored Web `/login` navy-to-blue gradient canvas, ambient blurs, `32px` card, circuit-board SVG header overlay, 96px white logo badge, `DIGITAL SOLUTION` wordmark, 5 service category chips, pill inputs, gradient LOGIN CTA, and `#16233F` dark Forgot Password modal.
  - Restored Web `/reset-password` `#0F172A` canvas and `#16233F` dark navy card with 56px lock badge and gradient primary CTA.
  - Restored Mobile `LoginScreen` & `ResetPasswordScreen` with `LinearGradient` header, circuit-board `Svg`, `FadeIn`/`FadeInDown`, 5 service chips, pill inputs, animated focus borders, and gradient LOGIN CTA.
  - **Retained Fixes Applied on Top:**
    - `publicRoutes.ts` (`shouldRedirectUnauthenticated`) untouched (`/login`, `/reset-password`, `/feedback/*` stay unauthenticated).
    - Darkened Web card muted copy/chip captions from `#8A94A6` (`3.05:1` on white) to `#475569` (`>=6.9:1`), and modal/reset labels from `#8A94A6` to `#CBD5E1` (`>10:1` on `#16233F`).
    - Added `44x44` hit targets (`min-h-[44px] min-w-[44px]` / `44dp`) and `aria-label` + `aria-pressed` / `accessibilityState` on all password visibility toggles, checkboxes, links, and close buttons.
    - Wired Forgot Password modal with `role="dialog"`, `aria-modal="true"`, `aria-labelledby`, autofocus, `Tab`/`Shift+Tab` trap, `Escape` dismissal, and trigger focus restoration.
    - Wired `useReducedMotion()` on Mobile `LoginScreen` (`FadeIn`/`FadeInDown`/error shake/modal) and `motion-reduce:animate-none` on Web error shake.
- **Phase 1 Verification:**
  - `npm run check:ui`: `18/18` token contrast PASS, `0` unexempted raw hexes, `0` Web touch hits, `0` Mobile touch hits.
  - `admin-panel`: `npx tsc --noEmit` `exit 0`, `npx jest src/lib/publicRoutes.test.ts` `3/3` PASS.
  - `RepairShopApp`: `npm run lint` `0` errors (`tsc --noEmit` `exit 0`).
  - Live Playwright + `axe-core` (`/login` at `1440px`/`768px`/`390px`, `/reset-password?code=dummy-token` at `1440px`/`390px`): **0** overflows, **0** `pageerror`s, **0** `axe-core` violations, `eyeBtn` `44×44px` (`aria-pressed`), `forgotBtn` `44px` tall, modal autofocus + `Escape` + focus restoration verified (`restore-phase1/*.png`).

### Phase 2 — Digital Solution Brand Color System & Global Mobile Chrome
- **Files Changed:**
  - `packages/shared/src/tokens/tokens.json` (added `"mobile"` palette block; mirrored verbatim to `RepairShopApp/src/lib/shared/src/tokens/tokens.json` & `ui-ux-discovery/design-tokens.json`; Web `color.*` `#4F46E5` untouched)
  - `scripts/check-contrast.ts` (extended audit with all 30 new `mobile.*` pairs; 48 pairs total)
  - `RepairShopApp/src/tokens.ts` (updated mobile `colors`, `brand`, `categories`, `QUICK_ACTION_COLORS`, `radius`, `shadow`, `kpiAccents`, `FAB_OVERHANG = 18`, `STATUS_CARD`, `PRIORITY_CARD`)
  - `RepairShopApp/src/screens/auth/LoginScreen.tsx` (`wordmarkSolution` updated to `colors.brand.sky` `#60A5FA` -> `6.76:1` contrast on `#0A1A3A`)
  - `RepairShopApp/src/components/common/AppHeader.tsx` (navy `#0A1A3A` bar, white title/icons via `renderInverseIcon`, `44dp` targets, badge cut-out border `#0A1A3A`, added `rightLabel` pill support)
  - `RepairShopApp/src/navigation/RootNavigator.tsx` (`StatusBar` `barStyle="light-content"`)
  - `RepairShopApp/src/navigation/CustomTabBar.tsx` (`#1E56CC` active icon/label + `3dp` top indicator bar, `#526073` inactive, `56dp` center `#1E56CC` FAB with `4dp` white ring)
  - `RepairShopApp/src/hooks/useBottomInsetPadding.ts` (added `FAB_OVERHANG` `18dp` clearance so scrolled lists never hide behind center FAB)
  - `RepairShopApp/src/components/common/EmptyState.tsx` (`tintBlue` `#E8F0FE` circle with `#1E56CC` icon)
  - `RepairShopApp/src/components/common/SkeletonCard.tsx` (`#FFFFFF` card surface with `radius.card` `14`, `#E8F0FE` shimmer blocks)
- **Contrast Adjustments Noted:**
  - `mobile.text.muted` darkened from `#64748B` to `#526073` (`5.75:1` on `#EEF3FB` canvas, `6.40:1` on `#FFFFFF` card) and `mobile.text.mutedOnTint` set to `#4A586B` (`6.32:1` on `#E8F0FE`) to satisfy WCAG 2.2 AA (`>= 4.5:1`) everywhere.
  - All 8 `mobile.category` pairs (`4.51:1`–`6.41:1`) and all 6 `mobile.status` pairs including `delivered` (`#1D4ED8` on `#DBEAFE`, `5.49:1`) pass `>= 4.5:1`.
- **Phase 2 Verification:**
  - `npm run check:ui`: **48/48** contrast pairs PASS (`0 failures`), `0` raw hexes, `0` Web/Mobile touch hits.
  - `admin-panel`: `npx jest src/lib/tokensSync.test.ts` -> **4/4** PASS (Web tokens untouched & synced).
  - `RepairShopApp`: `npm run lint` (`eslint src && tsc --noEmit`) -> **0 errors** (32 pre-existing warnings).

### Phase 3C — Inventory & Purchase History
- **Files Changed:**
  - `RepairShopApp/src/components/inventory/InventoryRow.tsx`
  - `RepairShopApp/src/screens/shared/InventoryScreen.tsx`
  - `RepairShopApp/src/components/inventory/PurchaseDetailModalMobile.tsx`
- **Before / After:**
  - **Duplicate FAB Removed:** Removed the bottom-right floating `+` FAB in `InventoryScreen` (keeping the single center `+` tab FAB) and moved `"Log purchase"` to `AppHeader`'s `44dp` `rightLabel` pill action plus the empty-state CTA.
  - **Segmented Control & Pills:** Updated `Stock (N) | Purchase History` track to `colors.tintBlue` (`#E8F0FE`), active segment `#1E56CC`, `44dp` touch height; updated `All / Low Stock / Out of Stock` pills to `#1E56CC` active fill.
  - **Stock Row Polish & Overflow Action Sheet:** Added shared `formatQty` helper (`8 pcs in stock`, `3 pcs left`, `Out of stock` — eliminating `"0 Pcs In Stock"` contradiction), formatted cost with `formatCurrency` + `tabular-nums`, tinted category icons by stock health, and replaced inline Edit/Trash buttons with a single `44dp` `MoreVertical` overflow trigger opening a `BottomSheet` (`Edit item details`, `Add stock`, destructive `Delete item` with product-name confirmation).
  - **Purchase History Unit-Rate Fix:** Root-caused multi-item POs where `get_purchase_history` returns `pu.purchase_rate = NULL` (which rendered as `@ ₹0.00` beside non-zero `total_amount`). List cards now display `purchase_rate` when `> 0`, derived unit/average rate `(subtotal || total_amount) / quantity` when positive, or an amber `"Rate not recorded"` badge when both are unset. Restyled PO badge (`tintBlue`/`#1E56CC`), right-aligned bold `#1E56CC` totals, and `PurchaseDetailModalMobile` `44dp` controls.
- **Phase 3C Verification:**
  - `npm run check:ui`: **48/48** contrast PASS, `0` raw hexes, `0` Web/Mobile touch hits.
  - `RepairShopApp`: `npm run lint` (`eslint src && tsc --noEmit`) -> **0 errors** (warnings down from 32 to 31).

### Phase 3D — Remaining Mobile Screens Sweep
- **Files Changed:**
  - `RepairShopApp/src/screens/technician/UpdateWorkScreen.tsx`
  - `RepairShopApp/src/screens/receptionist/NewSaleScreen.tsx`
  - `RepairShopApp/src/components/inventory/PurchaseIntakeModalMobile.tsx`
  - `RepairShopApp/src/screens/technician/AllottedMaterialsScreen.tsx`
  - `RepairShopApp/src/screens/receptionist/CustomersScreen.tsx`
  - `RepairShopApp/src/screens/shared/PendingPaymentsScreen.tsx`
  - `RepairShopApp/src/screens/shared/NotificationsScreen.tsx`
- **Before / After:**
  - Updated Customer Completion PIN card border in `UpdateWorkScreen` to `colors.primary` (`#1E56CC`).
  - Replaced unformatted `₹...toFixed(2)` displays in `NewSaleScreen` (`Pay Full`) and `PurchaseIntakeModalMobile` (`Subtotal`, `GST`, `Grand Total`) with `@repairshop/shared`'s `formatCurrency` + `tabular-nums`, and replaced raw `rgba(59, 130, 246, ...)` fills with `colors.tintBlue`/`colors.borderBlueTint`.
  - Replaced hex-alpha string concatenations (`+ '15'`, `+ '30'`) in `AllottedMaterialsScreen` with `colors.tintBlue`/`colors.borderBlueTint` and `colors.statusCompletedBg`/`colors.statusCompletedBorder`.
  - Wired `useBottomInsetPadding('nav')` (clearing bottom tab bar + center FAB), `44dp` close/search-clear/filter touch targets, `colors.tintBlue` avatars, and `radius.card` across `AllottedMaterialsScreen`, `CustomersScreen`, `PendingPaymentsScreen`, and `NotificationsScreen`.
- **Phase 3D Verification:**
  - `npm run check:ui`: **48/48** contrast PASS, `0` raw hexes, `0` Web/Mobile touch hits.
  - `RepairShopApp`: `npm run lint` (`eslint src && tsc --noEmit`) -> **0 errors** (`31` pre-existing warnings).

### Phase 3A — Mobile Dashboards (`RoleDashboard`, Admin `OverviewScreen`, Receptionist & Technician Dashboards)
- **Files Changed:**
  - `RepairShopApp/src/components/shared/RoleDashboard.tsx`
  - `RepairShopApp/src/screens/admin/OverviewScreen.tsx`
  - `RepairShopApp/src/screens/receptionist/DashboardScreen.tsx`
  - `RepairShopApp/src/screens/technician/TechnicianDashboardScreen.tsx`
- **Before / After:**
  - Added navy-to-blue (`#0A1A3A -> #1E56CC`) `LinearGradient` hero panel below `AppHeader` with uppercase date, white greeting, avatar/role badge, and tappable red Urgent attention pill (`#FEE2E2` fill, `#B91C1C` text) jumping to Urgent jobs.
  - Reordered Admin Overview so KPI cards (`Today's Revenue`, `Active Jobs`, `Low Stock`, `Staff Present`) render **first** overlapping the hero bottom (`-20dp`), with top category stripe + tinted icon badge + `tabular-nums`, removing duplicate lower KPI cards.
  - Fixed `QuickActionTile` ignoring `action.bgColor`/`action.iconColor` so all role tiles display `44dp` category-colored icon chips (`categories.*`), and made odd trailing Admin tiles (`Expenditure`) full-width (`actionTileFull`) to eliminate the half-empty last-row gap.
  - Fixed unread Bell badge rendering on the dashboard header left icon (`headerLeftBadge`) and white inverse icon colors on navy `AppHeader`.
- **Phase 3A Verification:**
  - `npm run check:ui`: **48/48** contrast PASS, `0` raw hexes, `0` Web/Mobile touch hits.
  - `RepairShopApp`: `npm run lint` -> **0 errors** (`tsc --noEmit` `exit 0`).

### Phase 3B — Mobile Jobs & Sales Lists
- **Files Changed:**
  - `RepairShopApp/src/components/jobs/JobCard.tsx`
  - `RepairShopApp/src/components/jobs/JobList.tsx`
  - `RepairShopApp/src/screens/shared/SalesListScreen.tsx`
- **Before / After:**
  - **Jobs:** Added right-edge `LinearGradient` fade-out masks on horizontal filter chip bars (`#1E56CC` active chips, `44dp` target height), `4dp` status-colored left stripe, `colors.tintBlue` press highlight, separate static `PriorityBadge` (`Urgent`/`High`) + `StatusBadge` (no longer masking `In Progress` as `"Urgent"`), technician tinted avatar-initial badge + relative timestamp in footer, and `44dp` `#047857` `"Mark as Delivered"` CTA.
  - **Sales:** Rewrote `SaleListItem` & `SalesListScreen` with single `40dp` status-tinted receipt icon badge (`categories`/`status` fills) + `4dp` left status stripe, `formatCurrency` + `tabular-nums` (replacing unformatted `₹...toFixed(2)`), explicit invoice status pills (`PAID`, `PARTIAL`, `UNPAID`, `DRAFT`, `CANCELLED` instead of job-status `"Waiting"`/`"Urgent"`), cancelled strikethrough totals, `SectionList` with sticky month headers (`"December 2026"`), horizontal status filter chips (`All`, `Paid`, `Unpaid`, `Draft`), and `useBottomInsetPadding('nav')`.
- **Phase 3B Verification:**
  - `npm run check:ui`: **48/48** contrast PASS, `0` raw hexes, `0` Web/Mobile touch hits.
  - `RepairShopApp`: `npm run lint` (`eslint src && tsc --noEmit`) -> **0 errors** (32 pre-existing warnings).

### Phase 3C — Inventory & Purchase History
- **Files Changed:**
  - `RepairShopApp/src/components/inventory/InventoryRow.tsx`
  - `RepairShopApp/src/screens/shared/InventoryScreen.tsx`
  - `RepairShopApp/src/components/inventory/PurchaseDetailModalMobile.tsx`
- **Before / After:**
  - **Duplicate FAB Removed:** Removed the bottom-right floating `+` FAB in `InventoryScreen` (keeping the single center `+` tab FAB) and moved `"Log purchase"` to `AppHeader`'s `44dp` `rightLabel` pill action plus the empty-state CTA.
  - **Segmented Control & Pills:** Updated `Stock (N) | Purchase History` track to `colors.tintBlue` (`#E8F0FE`), active segment `#1E56CC`, `44dp` touch height; updated `All / Low Stock / Out of Stock` pills to `#1E56CC` active fill.
  - **Stock Row Polish & Overflow Action Sheet:** Added shared `formatQty` helper (`8 pcs in stock`, `3 pcs left`, `Out of stock` — eliminating `"0 Pcs In Stock"` contradiction), formatted cost with `formatCurrency` + `tabular-nums`, tinted category icons by stock health, and replaced inline Edit/Trash buttons with a single `44dp` `MoreVertical` overflow trigger opening a `BottomSheet` (`Edit item details`, `Add stock`, destructive `Delete item` with product-name confirmation).
  - **Purchase History Unit-Rate Fix:** Root-caused multi-item POs where `get_purchase_history` returns `pu.purchase_rate = NULL` (which rendered as `@ ₹0.00` beside non-zero `total_amount`). List cards now display `purchase_rate` when `> 0`, derived unit/average rate `(subtotal || total_amount) / quantity` when positive, or an amber `"Rate not recorded"` badge when both are unset. Restyled PO badge (`tintBlue`/`#1E56CC`), right-aligned bold `#1E56CC` totals, and `PurchaseDetailModalMobile` `44dp` controls.
- **Phase 3C Verification:**
  - `npm run check:ui`: **48/48** contrast PASS, `0` raw hexes, `0` Web/Mobile touch hits.
  - `RepairShopApp`: `npm run lint` (`eslint src && tsc --noEmit`) -> **0 errors** (warnings down from 32 to 31).

### Phase 3D — Remaining Mobile Screens Sweep
- **Files Changed:**
  - `RepairShopApp/src/screens/technician/UpdateWorkScreen.tsx`
  - `RepairShopApp/src/screens/receptionist/NewSaleScreen.tsx`
  - `RepairShopApp/src/components/inventory/PurchaseIntakeModalMobile.tsx`
  - `RepairShopApp/src/screens/technician/AllottedMaterialsScreen.tsx`
  - `RepairShopApp/src/screens/receptionist/CustomersScreen.tsx`
  - `RepairShopApp/src/screens/shared/PendingPaymentsScreen.tsx`
  - `RepairShopApp/src/screens/shared/NotificationsScreen.tsx`
- **Before / After:**
  - Updated Customer Completion PIN card border in `UpdateWorkScreen` to `colors.primary` (`#1E56CC`).
  - Replaced unformatted `₹...toFixed(2)` displays in `NewSaleScreen` (`Pay Full`) and `PurchaseIntakeModalMobile` (`Subtotal`, `GST`, `Grand Total`) with `@repairshop/shared`'s `formatCurrency` + `tabular-nums`, and replaced raw `rgba(59, 130, 246, ...)` fills with `colors.tintBlue`/`colors.borderBlueTint`.
  - Replaced hex-alpha string concatenations (`+ '15'`, `+ '30'`) in `AllottedMaterialsScreen` with `colors.tintBlue`/`colors.borderBlueTint` and `colors.statusCompletedBg`/`colors.statusCompletedBorder`.
  - Wired `useBottomInsetPadding('nav')` (clearing bottom tab bar + center FAB), `44dp` close/search-clear/filter touch targets, `colors.tintBlue` avatars, and `radius.card` across `AllottedMaterialsScreen`, `CustomersScreen`, `PendingPaymentsScreen`, and `NotificationsScreen`.
- **Phase 3D Verification:**
  - `npm run check:ui`: **48/48** contrast PASS, `0` raw hexes, `0` Web/Mobile touch hits.
  - `RepairShopApp`: `npm run lint` (`eslint src && tsc --noEmit`) -> **0 errors** (`31` pre-existing warnings).
