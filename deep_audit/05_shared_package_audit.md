# Phase 4: Shared Package & Cross-App Logic Audit

**Audit Target:** `packages/shared/` and Mobile Mirror `RepairShopApp/src/lib/shared/`  
**Evaluation Date:** 2026-11-30  
**Status:** COMPLETE — CALCULATION DRIFT & TEST SUITE REGRESSIONS IDENTIFIED  

---

## 1. Shared Package Architecture & File Ledger

`packages/shared/` serves as the monorepo core for business logic, formulas, date handling, phone sanitization, and role permissions across the web admin panel and the mobile application.

### 1.1 Module Inventory & Test Coverage

| Module | Purpose | Canonical File | Mobile Mirror | Unit Tests |
| :--- | :--- | :--- | :--- | :--- |
| `badgeConfig.ts` | Status & priority badge styling | `packages/shared/src/badgeConfig.ts` | Identical | `badgeConfig.test.ts` (PASS) |
| `billing.ts` | Invoicing & GST mathematical engine | `packages/shared/src/billing.ts` | **DRIFTED** :warning: | `billing.test.ts` (**FAIL**) |
| `concurrencyStock.ts` | Atomic inventory reservation | `packages/shared/src/concurrencyStock.ts`| Identical | `concurrencyStock.test.ts` (PASS) |
| `date.ts` | Indian timezone (Asia/Kolkata) utils | `packages/shared/src/date.ts` | Identical | `date.test.ts` (PASS) |
| `formatCurrency.ts` | Indian INR number formatting | `packages/shared/src/formatCurrency.ts` | Identical | `formatCurrency.test.ts` (PASS) |
| `imageUtils.ts` | Base64 & WebP photo sanitization | `packages/shared/src/imageUtils.ts` | Identical | `imageUtils.test.ts` (PASS) |
| `incentive.ts` | Commission & technician incentive rates| `packages/shared/src/incentive.ts` | Identical | `incentive.test.ts` (PASS) |
| `jobCardTemplate.ts` | Job intake receipt HTML generator | `packages/shared/src/jobCardTemplate.ts`| **DRIFTED** :warning: | `jobCardTemplate.test.ts` (PASS) |
| `jobDetailPermissions.ts`| Role-based button & tab gating | `packages/shared/src/jobDetailPermissions.ts`| Identical | `jobDetailPermissions.test.ts` (PASS) |
| `jobMaterials.ts` | Material line item arithmetic | `packages/shared/src/jobMaterials.ts` | Identical | `jobMaterials.test.ts` (PASS) |
| `payrollEngine.ts` | Monthly payroll, attendance, OT math | `packages/shared/src/payrollEngine.ts` | Identical | `payroll.test.ts` (PASS) |
| `phone.ts` | Indian 10-digit mobile & WhatsApp E.164 | `packages/shared/src/phone.ts` | Identical | `phone.test.ts` (PASS) |
| `salaryConfig.ts` | Thresholds & shift boundaries | `packages/shared/src/salaryConfig.ts` | Identical | `salaryConfig.test.ts` (PASS) |
| `shopConfig.ts` | Shop GSTIN, contact & bank details | `packages/shared/src/shopConfig.ts` | Identical | None |
| `storageUrlCache.ts` | Signed storage URL memory cache | `packages/shared/src/storageUrlCache.ts`| Identical | `storageUrlCache.test.ts` (PASS) |
| `types.ts` | Shared domain TypeScript interfaces | `packages/shared/src/types.ts` | Identical | N/A |
| `whatsappTemplates.ts`| Single source of truth WhatsApp copy | `packages/shared/src/whatsappTemplates.ts`| Identical | `whatsappTemplates.test.ts` (**FAIL**) |

---

## 2. Findings & Logic Flaws

### Finding AUD-BUS-001 (CRITICAL — Premature Rounding Injects ₹4 Mathematical Error in Grand Total)
- **ID:** `AUD-BUS-001`
- **Severity:** CRITICAL
- **Category:** Logic / Financial Discrepancy
- **Location:** `packages/shared/src/billing.ts:48`
- **Evidence:**
  ```typescript
  export function calculateGrandTotal(
    partsTotal: number, labourCharge: number, taxPercent: number, discount: number
  ): number {
    const p = Number(partsTotal) || 0;
    const l = Number(labourCharge) || 0;
    const t = Number(taxPercent) || 0;
    const d = Number(discount) || 0;
    const base = p + l;
    const withTax = base * (1 + t / 100);
    const exact = roundMoney(Math.max(0, withTax - d));
    return roundToNearestTen(exact).grandTotal;
  }
  ```
- **What is wrong:** `calculateGrandTotal` wraps its return value in `roundToNearestTen(exact).grandTotal`. For inputs `parts = 500, labour = 300, tax = 18%, discount = 50`:
  - `base = 500 + 300 = 800`
  - `withTax = 800 * 1.18 = 944`
  - `exact = 944 - 50 = 894`
  - `roundToNearestTen(894)` rounds 894 down to **₹890**.
- **Impact:** 
  1. Directly contradicts the mandatory formula in `GEMINI.md:377-385`:
     `grand_total = (parts_total + labour_charge) * (1 + tax_percent / 100) - discount`
     `parts = 500, labour = 300, tax = 18%, discount = 50, expected = 894`.
  2. Breaks automated test suites in both `packages/shared/src/billing.test.ts` and `admin-panel/src/lib/billing.test.ts`.
  3. Causes an unrecorded ₹4 cash/ledger discrepancy on customer bills.
- **How to reproduce / verify:**
  Run `npx jest packages/shared/src/billing.test.ts`. Test fails with:
  `Expected: 894`
  `Received: 890`.
- **Recommendation:** Return `exact` from `calculateGrandTotal`. Separate exact billing from cash tender rounding (`calculateBillingSummary` or explicit cash rounding toggle).
- **Confidence:** 1.0 (verified in code).

---

### Finding AUD-PKG-001 (HIGH — Code Drift Between Canonical Package & Mobile Mirror Breaks CI)
- **ID:** `AUD-PKG-001`
- **Severity:** HIGH
- **Category:** Drift / Build Health
- **Location:** `packages/shared/src/` vs `RepairShopApp/src/lib/shared/src/`
- **Evidence:**
  In `scripts/run_all_tests.js:14-25`:
  `Files drifted: billing.ts, billing.test.ts, jobCardTemplate.ts`
  `FAILED: Monorepo shared package integrity check failed.`
- **What is wrong:** Because React Native / Expo Metro bundler historically had issues resolving symlinks outside the project root, `RepairShopApp/src/lib/shared/src` was copied as a duplicate tree. Developers made updates directly to `packages/shared/src` without syncing the mobile copy, causing divergence in line items, tests, and formatting.
- **Impact:** `scripts/run_all_tests.js` fails immediately on execution. If a developer fixes a billing calculation or layout bug in `packages/shared`, the mobile app does not receive the fix and continues running stale logic.
- **How to reproduce / verify:**
  Run `node scripts/run_all_tests.js`. Observe failure due to file drift.
- **Recommendation:** Re-synchronize `RepairShopApp/src/lib/shared/src/` from `packages/shared/src/` or configure Metro monorepo symlink resolution via `metro.config.js` (`watchFolders`).
- **Confidence:** 1.0 (verified in code).

---

### Finding AUD-PKG-002 (HIGH — Divergent Absence & Leave Formula Between Admin Web & Shared Engine)
- **ID:** `AUD-PKG-002`
- **Severity:** HIGH
- **Category:** Logic / Business Drift
- **Location:** `admin-panel/src/utils/salary.ts:74` vs `packages/shared/src/payrollEngine.ts:119-122`
- **Evidence:**
  In `admin-panel/src/utils/salary.ts:74`:
  ```typescript
  const chargeable_absent = Math.max(0, full_absent_days - Math.max(0, allowed_leave_days - leave_count));
  const absence_deduction = chargeable_absent * Math.max(0, inputs.absent_day_deduction || 0);
  ```
  In `packages/shared/src/payrollEngine.ts:119-122`:
  ```typescript
  const absent_count = Math.max(0, effectiveWorkingDays - accounted_days);
  const chargeable_leave_days = Math.max(0, leave_count - allowed_leave_days);
  const absence_deduction = roundCurrency(absent_count * absent_day_deduction);
  const leave_deduction = roundCurrency(chargeable_leave_days * absent_day_deduction);
  ```
- **What is wrong:** 
  In the web admin panel (`admin-panel/src/utils/salary.ts`), unused allowed leaves offset unapproved absences (`full_absent_days - (allowed_leave_days - leave_count)`). If a technician has 2 allowed leaves, takes 0 leaves, and skips 2 days unapproved, the web admin calculates `chargeable_absent = 0` (zero deduction).
  In contrast, the canonical shared engine (`payrollEngine.ts`) and the backend Edge Function (`calculate-monthly-salary`) treat unapproved absence as strictly chargeable (`absent_count * rate`) and only use `allowed_leave_days` to forgive formally approved leaves (`leave_count`).
- **Impact:** An administrator previewing staff salary in the web admin panel UI sees a higher take-home pay than what the Edge Function actually calculates, approves, and records to the database. Staff dispute their pay slips because the preview showed a different net salary.
- **How to reproduce / verify:**
  Calculate salary for staff with `working_days = 26, present = 24, halfday = 0, leave = 0, full_absent = 2, allowed_leave = 2`. Web admin computes deduction = ₹0. Canonical engine computes deduction = 2 days of base daily pay.
- **Recommendation:** Deprecate the duplicated calculation in `admin-panel/src/utils/salary.ts` and call `calculateStaffSalary` from `@repairshop/shared` directly.
- **Confidence:** 1.0 (verified in code).
