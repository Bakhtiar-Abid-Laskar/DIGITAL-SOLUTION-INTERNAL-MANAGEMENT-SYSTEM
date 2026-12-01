# Phase 5: Web Admin Panel Audit

**Audit Target:** Next.js 14 App Router Admin Application (`admin-panel/`)  
**Evaluation Date:** 2026-11-30  
**Status:** COMPLETE — ROLE GATING GAPS & CODE QUALITY DEFECTS IDENTIFIED  

---

## 1. Web Admin Architecture & Route Inventory

The Web Admin panel is built with **Next.js 14 (App Router)** and TypeScript, deployed to Vercel, providing administrative oversight and receptionist workflows.

### 1.1 Complete Route Gating & Protection Matrix

All internal pages are grouped under the `src/app/(admin)` route group, which inherits `AdminLayout.tsx` as its root layout wrapper.

| Route | Page File | Intended Roles | Enforced Guard Level | Access by Receptionist |
| :--- | :--- | :--- | :--- | :---: |
| `/` | `src/app/(admin)/page.tsx` | Admin, Receptionist | `AdminLayout` | ALLOWED |
| `/attendance` | `src/app/(admin)/attendance/page.tsx` | Admin, Receptionist | `AdminLayout` | ALLOWED |
| `/customers` | `src/app/(admin)/customers/page.tsx` | Admin, Receptionist | `AdminLayout` | ALLOWED |
| `/expenditure` | `src/app/(admin)/expenditure/page.tsx` | Admin only | Page guard `role === 'admin'` | BLOCKED |
| `/inventory` | `src/app/(admin)/inventory/page.tsx` | Admin, Receptionist | `AdminLayout` | ALLOWED |
| `/job-types` | `src/app/(admin)/job-types/page.tsx` | Admin only | Page guard `role === 'admin'` | BLOCKED |
| `/jobs` | `src/app/(admin)/jobs/page.tsx` | Admin, Receptionist | `AdminLayout` | ALLOWED |
| `/jobs/new` | `src/app/(admin)/jobs/new/page.tsx` | Admin, Receptionist | `AdminLayout` | ALLOWED |
| `/jobs/[id]` | `src/app/(admin)/jobs/[id]/page.tsx` | Admin, Receptionist | `AdminLayout` | ALLOWED |
| `/purchases` | `src/app/(admin)/purchases/page.tsx` | Admin, Receptionist | `AdminLayout` | ALLOWED |
| `/purchases/new` | `src/app/(admin)/purchases/new/page.tsx` | Admin, Receptionist | `AdminLayout` | ALLOWED |
| `/reports` | `src/app/(admin)/reports/page.tsx` | Admin only | Page guard `role === 'admin'` | BLOCKED |
| `/salary` | `src/app/(admin)/salary/page.tsx` | Admin only | Page guard `role !== 'admin'` | BLOCKED |
| `/sales` | `src/app/(admin)/sales/page.tsx` | Admin, Receptionist | `AdminLayout` | ALLOWED |
| `/sales/new` | `src/app/(admin)/sales/new/page.tsx` | Admin, Receptionist | `AdminLayout` | ALLOWED |
| `/sales/[id]` | `src/app/(admin)/sales/[id]/page.tsx` | Admin, Receptionist | `AdminLayout` | ALLOWED |
| `/settings` | `src/app/(admin)/settings/page.tsx` | Admin only | **NO PAGE GUARD** :warning: | **ALLOWED** :warning: |
| `/settings/geofence` | `src/app/(admin)/settings/geofence/page.tsx`| Admin only | Page guard `role !== 'admin'` | BLOCKED |
| `/settings/whatsapp` | `src/app/(admin)/settings/whatsapp/page.tsx`| Admin only | Page guard `role !== 'admin'` | BLOCKED |
| `/staff` | `src/app/(admin)/staff/page.tsx` | Admin only | Page guard `role !== 'admin'` | BLOCKED |
| `/staff/leaves` | `src/app/(admin)/staff/leaves/page.tsx` | Admin only | Page guard `role !== 'admin'` | BLOCKED |
| `/suppliers` | `src/app/(admin)/suppliers/page.tsx` | Admin, Receptionist | `AdminLayout` | ALLOWED |
| `/suppliers/[id]` | `src/app/(admin)/suppliers/[id]/page.tsx` | Admin, Receptionist | `AdminLayout` | ALLOWED |
| `/login` | `src/app/login/page.tsx` | Public | None | ALLOWED |
| `/reset-password` | `src/app/reset-password/page.tsx` | Public | None | ALLOWED |

---

## 2. Findings & Architectural Issues

### Finding AUD-WEB-001 (MEDIUM — Missing Page-Level Role Guard on `/settings`)
- **ID:** `AUD-WEB-001`
- **Severity:** MEDIUM
- **Category:** Auth / Gating
- **Location:** `admin-panel/src/app/(admin)/settings/page.tsx:25-35`
- **Evidence:**
  In `admin-panel/src/app/(admin)/settings/page.tsx`:
  ```typescript
  export default function SettingsPage() {
    const { profile } = useAuth();
    const { showToast } = useToast();
    const [profileName, setProfileName] = useState(profile?.name || "");
  ```
- **What is wrong:** The parent layout `AdminLayout.tsx:55` allows both `admin` and `receptionist` into the `(admin)` route group. While sensitive administrative sub-pages (`/salary`, `/staff`, `/reports`, `/expenditure`, `/settings/geofence`, `/settings/whatsapp`) implement explicit `if (role !== 'admin') return <EmptyState heading="Access Denied" />` guards, the primary `/settings` page contains no role check.
- **Impact:** A receptionist who navigates to `https://<site>/settings` can view and edit shop profile details and toggle web push configurations intended solely for administrators.
- **How to reproduce / verify:**
  Log in as a receptionist account and navigate to `/settings`. The settings page renders completely without an access denial card.
- **Recommendation:** Add `if (role !== 'admin') return <EmptyState heading="Access Denied" subtext="Settings are restricted to administrators." />` at the top of `SettingsPage`.
- **Confidence:** 1.0 (verified in code).

---

### Finding AUD-WEB-002 (MEDIUM — Pervasive ESLint Failure: 313 Errors & 129 Warnings)
- **ID:** `AUD-WEB-002`
- **Severity:** MEDIUM
- **Category:** Code Quality / Type Safety
- **Location:** `admin-panel/` (across 34 source files)
- **Evidence:**
  Executing `npm run lint` in `admin-panel/` fails with:
  `✖ 442 problems (313 errors, 129 warnings)`
  Top offending files:
  - `src/app/(admin)/sales/new/page.tsx`: 57 errors (`@typescript-eslint/no-explicit-any`, `react-hooks/set-state-in-effect`)
  - `src/app/(admin)/jobs/[id]/page.tsx`: 38 errors (`@typescript-eslint/no-explicit-any`)
  - `src/app/(admin)/customers/page.tsx`: 32 errors (`@typescript-eslint/no-explicit-any`)
- **What is wrong:** Extensive use of `any` bypasses TypeScript compile-time safety on customer records, invoice items, and payment transactions. Furthermore, state mutations inside `useEffect` bodies trigger unnecessary re-render cycles and potential state tearing.
- **Impact:** Critical business fields (such as GST rate calculations, payment reconciliation, and customer phone numbers) are unvalidated by the TypeScript compiler in the admin panel UI, leading to latent runtime bugs.
- **How to reproduce / verify:**
  Run `npm run lint` in `admin-panel/`.
- **Recommendation:** Replace `any` casts with shared interfaces from `@repairshop/shared` and refactor effect hooks to avoid synchronous `setState` loops.
- **Confidence:** 1.0 (verified in code).

---

### Finding AUD-WEB-003 (LOW — Shop Profile Details Stored in Browser `localStorage` Instead of Database)
- **ID:** `AUD-WEB-003`
- **Severity:** LOW
- **Category:** Architecture
- **Location:** `admin-panel/src/app/(admin)/settings/page.tsx:109-114`
- **Evidence:**
  ```typescript
  const savedName = localStorage.getItem("repairshop_shop_name");
  const savedAddr = localStorage.getItem("repairshop_shop_address");
  if (savedName) setShopName(savedName);
  if (savedAddr) setShopAddress(savedAddr);
  ```
- **What is wrong:** When an administrator edits the shop name or address on the Settings page, the form saves the values to the browser's local storage (`localStorage.setItem`) instead of persisting them to a database configuration table or calling a backend API.
- **Impact:** Changes made by an administrator on one machine or browser are not shared with any other staff members, the mobile app, or printed invoice headers.
- **How to reproduce / verify:**
  Change shop name in Settings on Chrome, open the admin panel in Firefox or mobile; the shop name remains unchanged.
- **Recommendation:** Persist shop profile configurations to the database (e.g. table `shop_settings` or Supabase config) and read dynamically across all apps.
- **Confidence:** 1.0 (verified in code).

---

## 3. Realtime Performance & Memory Safety

- **Realtime Channels:**
  The web admin subscribes to Supabase Realtime across 3 pages:
  1. `admin-inventory-changes` on `inventory/page.tsx`
  2. `admin-joblist-changes` on `jobs/page.tsx`
  3. `admin-invoices-changes` on `sales/page.tsx`
- **Cleanup Verification:**
  All three pages properly return a cleanup function in their `useEffect` hooks:
  `return () => { supabase.removeChannel(channel); };`
  There are no lingering orphan subscriptions or channel name leakages on route changes.
- **Query Pagination:**
  All tabular views (`jobs`, `sales`, `staff`, `customers`, `inventory`) correctly utilize `.range(from, to)` with fixed page sizes (20–25 rows per page), preventing memory spikes when dataset sizes grow.
