# Phase 1 — Baseline Health Checks & Tooling Verification

> **Audit Baseline Execution**: Read-only execution of all build, typecheck, lint, test, and bundle analysis tools across the monorepo. Every failure classified as Real Defect, Environment Issue, or Test-Harness Defect.

---

## 1. Summary of Baseline Execution Results

| Check / Tool | Target | Result | Failure Count | Classification |
|---|---|---|---|---|
| `npx tsc --noEmit` | `admin-panel` | **PASS** | 0 errors | Clean TypeScript compilation |
| `npx tsc --noEmit` | `RepairShopApp` | **PASS** | 0 errors | Clean TypeScript compilation |
| `npm run lint` (ESLint) | `admin-panel` | **FAIL** | 313 errors, 129 warnings | **Real Defect / Lint Debt** (`@typescript-eslint/no-explicit-any`, `react-hooks/set-state-in-effect`, `no-require-imports`) |
| `npm run lint` (ESLint + TS) | `RepairShopApp` | **PASS** | 0 errors, 33 warnings | Minor hook dependency warnings only |
| `node scripts/check-bundle-budget.mjs` | `admin-panel` | **PASS** | 0 errors | Total gzip 1098.9 KB (budget <= 1.5 MB) |
| `npx jest --rootDir ..` | `admin-panel` (CI root) | **FAIL** | 15 tests failed, 3 suites failed | **Real Defect / Test-Harness Defect** (paise rounding drift in `billing.ts` + missing `esModuleInterop` in `whatsappTemplates.test.ts`) |
| `node scripts/run_all_tests.js` | Root script | **FAIL** | 3 files drifted | **Real Defect** (Drift between canonical `packages/shared/src` and mobile `RepairShopApp/src/lib/shared/src`) |

---

## 2. Command-by-Command Detailed Output & Defect Classifications

### 2.1 TypeScript Compilation (`tsc --noEmit`)

#### A. Web Admin Panel (`admin-panel`)
- **Command**: `cd "d:\Digital Solution\admin-panel" && npx tsc --noEmit`
- **Exit Code**: `0`
- **Output**: Clean. No compilation errors detected.
- **Classification**: **PASS**.

#### B. Mobile Application (`RepairShopApp`)
- **Command**: `cd "d:\Digital Solution\RepairShopApp" && npx tsc --noEmit`
- **Exit Code**: `0`
- **Output**: Clean. No compilation errors detected.
- **Classification**: **PASS**.

---

### 2.2 ESLint Static Analysis

#### A. Web Admin Panel (`admin-panel`)
- **Command**: `cd "d:\Digital Solution\admin-panel" && npm run lint`
- **Exit Code**: `1`
- **Problem Count**: `✖ 442 problems (313 errors, 129 warnings)`
- **Core Error Breakdown**:
  1. `D:\Digital Solution\admin-panel\jest.config.js:1:33`: `A 'require()' style import is forbidden (@typescript-eslint/no-require-imports)`.
  2. `D:\Digital Solution\admin-panel\src\app\(admin)\attendance\page.tsx:132:5`: Calling `setState` synchronously within `useEffect` triggers cascading re-renders (`react-hooks/set-state-in-effect`).
  3. Over 280 occurrences of `@typescript-eslint/no-explicit-any` across:
     - `src/lib/customerLedgerExcel.ts:22,80`
     - `src/lib/jobCardClient.ts:12,13,116,133,168,231`
     - `src/lib/webPushManager.ts:51,129,160`
     - `src/utils/csv.ts:48,49`
     - `src/utils/salesCsv.ts:21`
- **Classification**: **REAL DEFECT / CODE QUALITY DEBT**. The repository codebase was authored with loose types (`any`) that conflict with the newly configured strict `@typescript-eslint/recommended` rule set.

#### B. Mobile Application (`RepairShopApp`)
- **Command**: `cd "d:\Digital Solution\RepairShopApp" && npm run lint`
- **Exit Code**: `0`
- **Problem Count**: `✖ 33 problems (0 errors, 33 warnings)`
- **Breakdown**: Warnings only, primarily `react-hooks/exhaustive-deps` in:
  - `BottomSheet.tsx:67`
  - `CameraBarcodeScannerModalMobile.tsx:93`
  - `ModalShell.tsx:34`
  - `TechnicianDashboardScreen.tsx:211,226`
  - `UpdateWorkScreen.tsx:256`
- **Classification**: **PASS (with non-blocking warnings)**.

---

### 2.3 Client Bundle Budget Verification

- **Command**: `cd "d:\Digital Solution\admin-panel" && node scripts/check-bundle-budget.mjs`
- **Exit Code**: `0`
- **Output**:
  ```text
  Total Chunks Analyzed: 56
  Total JS Raw:          3.72 MB (Budget: <= 4.5 MB)
  Total JS Gzip:         1098.9 KB / 1.07 MB (Budget: <= 1.5 MB)
  Top Largest Chunks:
   1. 26r8v7woircwv.js Raw: 909.1 KB | Gzip: 249.6 KB
   2. 18pwvf7q-zx0b.js Raw: 402.0 KB | Gzip: 136.6 KB
   3. 23llyxk0xezhd.js Raw: 341.0 KB | Gzip:  97.1 KB
  [PASSED] All client bundle budgets are respected! No chunk or total exceeded limits.
  ```
- **Classification**: **PASS**.

---

### 2.4 Jest Unit Test Suite (`npx jest --rootDir ..`)

- **Command**: `cd "d:\Digital Solution\admin-panel" && npx jest --rootDir ..`
- **Exit Code**: `1`
- **Results**: `Test Suites: 3 failed, 29 passed, 32 total`; `Tests: 15 failed, 299 passed, 314 total`
- **Failure Analysis**:
  1. **`packages/shared/src/whatsappTemplates.test.ts` (Test Harness Defect)**:
     - Error: `TS1192: Module '"node:fs"' has no default export`, `TS1259: Module '"node:path"' can only be default-imported using the 'esModuleInterop' flag`.
     - Cause: `admin-panel/tsconfig.json` or Jest ts-jest preset lacks `esModuleInterop: true` when compiling root shared test files.
  2. **`packages/shared/src/billing.test.ts` (Real Calculation Defect)**:
     - Failure in `calculateGrandTotal(500, 300, 18, 50)`: Expected `894`, Received `890`.
     - Failure in intra-state GST calculation: Expected `944`, Received `940`.
     - Failure in inter-state GST calculation: Expected `944`, Received `940`.
     - Failure in `recalcBill`: Expected `1628`, Received `1630`.
     - Cause: `packages/shared/src/billing.ts:48` was modified to execute `return roundToNearestTen(exact).grandTotal;`, which forces rounding to the nearest ₹10. This directly contradicts `GEMINI.md:377-385` (`expected = 894`) and breaks unrounded paise invoice calculations.
  3. **`admin-panel/src/lib/billing.test.ts` (Real Calculation Defect)**:
     - Failure in `validate standard project billing formula (500 + 300 @ 18% - 50 = 894.00)`: Expected `894`, Received `890`.

---

### 2.5 Monorepo Parity Script (`scripts/run_all_tests.js`)

- **Command**: `node scripts/run_all_tests.js`
- **Exit Code**: `1`
- **Output**:
  ```text
  ❌ DRIFT: Content mismatch between packages/shared/src/billing.test.ts and mobile copy
  ❌ DRIFT: Content mismatch between packages/shared/src/billing.ts and mobile copy
  ❌ DRIFT: Content mismatch between packages/shared/src/jobCardTemplate.ts and mobile copy
  ❌ Shared package drift detected (3 files). Run sync before tests.
  ```
- **Classification**: **REAL DEFECT**. The repository relies on an inlined copy of `@repairshop/shared` inside `RepairShopApp/src/lib/shared/src/` instead of an npm workspace package link. Manual edits in one package cause immediate drift and halt validation scripts.

---

## 3. GitHub Actions CI (`.github/workflows/ci.yml`) Audit

### 3.1 What CI Currently Executes
1. `npm install --no-audit --prefer-offline`
2. `cd admin-panel && npx tsc --noEmit`
3. `cd admin-panel && npx jest --rootDir .. --coverage --coverageThreshold=...`
4. `cd RepairShopApp && npm install ...`
5. `cd RepairShopApp && npx tsc --noEmit`

### 3.2 Critical CI Gaps & Vulnerabilities
1. **CI Currently Fails on Master**: Because `npx jest --rootDir ..` is run in Step 3, the 15 test failures in `billing.test.ts` and `whatsappTemplates.test.ts` cause CI to fail on every push.
2. **Missing Lint Gate**: CI does not run `npm run lint` for either `admin-panel` or `RepairShopApp`. If added, `admin-panel` fails immediately with 313 errors.
3. **No Mobile Unit Testing**: CI never executes Jest inside `RepairShopApp`. 17 mobile test files are completely ignored in CI.
4. **No Bundle Budget Enforcement**: `scripts/check-bundle-budget.mjs` is never executed in CI, allowing bundle bloat past thresholds.
5. **No Parity Gate**: `scripts/run_all_tests.js` or drift checks are never run, allowing silent desynchronization between web and mobile shared libraries.
6. **No Maestro E2E Execution**: The 13 mobile UI Maestro flows in `RepairShopApp/.maestro/` are never triggered in CI.
