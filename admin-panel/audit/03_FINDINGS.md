# Phase 3: Line-by-Line Code Review — Findings

> **Scope**: Critical files reviewed line-by-line. Each finding includes file path, line numbers, evidence snippet, and severity.
> **Confidence Levels**: CONFIRMED (proven by code), LIKELY (strong evidence), NEEDS-VERIFICATION (requires execution).

---

## Critical Findings

### SEC-001: Missing `permissionMatrix.ts` Runtime Implementation
**Severity**: Critical  
**Confidence**: CONFIRMED  
**Category**: Security / Architecture  
**Location**: `src/lib/permissionMatrix.ts` (MISSING — only `permissionMatrix.test.ts` exists)  
**Route/Feature**: All role-based access control  
**Evidence**: 
- `src/lib/permissionMatrix.test.ts:7-82` defines complete matrix for routes, RPCs, Edge Functions
- `src/components/layout/AdminLayout.tsx:50-62` checks `role !== 'admin' && role !== 'receptionist'` inline
- `src/app/(admin)/salary/page.tsx:66-72` uses `isSalaryComingSoon(role)` helper
- No central `permissionMatrix.ts` exports found in codebase
**Problem**: Authorization logic duplicated across components, no single source of truth at runtime. Test matrix cannot be used by application code.
**Reproduction Steps**: 
1. Search for `permissionMatrix.ts` — not found
2. Check `AdminLayout.tsx` — inline role checks
3. Check `salary/page.tsx` — uses `isSalaryComingSoon` from shared
**User/Business Impact**: Inconsistent authorization, risk of privilege escalation if inline checks diverge from test matrix
**Root Cause**: Matrix defined only in test file, never extracted to shared runtime module
**Recommended Fix**: 
```typescript
// Create src/lib/permissionMatrix.ts
export const ROUTE_PERMISSIONS = { ... } // from test
export const RPC_PERMISSIONS = { ... }
export const EDGE_FUNCTION_PERMISSIONS = { ... }
export function canAccessRoute(path: string, role: UserRole): boolean { ... }
export function canCallRpc(rpc: string, role: UserRole): boolean { ... }
```
**Effort**: M  
**How to Verify**: All role checks in UI use `canAccessRoute()`; tests import from same module

---

### SEC-002: Feedback CSRF Protection Bypass via `website` Honeypot Logic
**Severity**: High  
**Confidence**: CONFIRMED  
**Category**: Security / Input Validation  
**Location**: `src/lib/feedbackSecurity.ts:126-138`, `src/app/api/feedback/route.ts:353-366`  
**Route/Feature**: `/api/feedback` POST (public feedback submission)  
**Evidence**:
```typescript
// feedbackSecurity.ts:126-138
if (rawBody.website !== undefined && rawBody.website !== null) {
  if (typeof rawBody.website !== 'string') {
    return { ok: false, status: 400, error: 'Invalid request payload.' };
  }
  if (rawBody.website.trim().length > 0) {
    return { ok: false, status: 404, error: INVALID_FEEDBACK_LINK_MESSAGE, isHoneypot: true };
  }
}
```
**Problem**: Honeypot field `website` only blocks if **non-empty string**. Attacker can omit field entirely or send `website: ""` (empty string) or `website: null` — all pass validation. Standard honeypot should reject if field **exists** (bots fill all fields).
**Reproduction Steps**:
1. POST to `/api/feedback` with valid token, ratings, and `website: ""` (empty string)
2. Request passes validation (line 131: `trim().length > 0` is false for empty string)
3. Feedback submitted successfully
**User/Business Impact**: Reduced bot protection; spam feedback submissions possible
**Root Cause**: Logic checks `trim().length > 0` instead of field presence
**Recommended Fix**:
```typescript
// Reject if field exists at all (bot filled it)
if ('website' in rawBody) {
  return { ok: false, status: 404, error: INVALID_FEEDBACK_LINK_MESSAGE, isHoneypot: true };
}
```
**Effort**: S  
**How to Verify**: Submit feedback with `website: ""` — should return 404

---

### SEC-003: WhatsApp Gateway Secret in Client Bundle Risk
**Severity**: High  
**Confidence**: LIKELY  
**Category**: Secrets Management  
**Location**: `src/lib/waGatewayServer.ts:97`, `next.config.ts:27`  
**Route/Feature**: WhatsApp gateway proxy (`/api/whatsapp/*`)  
**Evidence**:
```typescript
// waGatewayServer.ts:97
const gatewaySecret = (process.env.WA_GATEWAY_SECRET || '').trim();

// next.config.ts:27
experimental: { optimizePackageImports: ['lucide-react', 'recharts', '@tanstack/react-query'] }
```
**Problem**: `WA_GATEWAY_SECRET` used only in server-side `proxyWaGateway()` (API routes), but Next.js `optimizePackageImports` may cause tree-shaking analysis that could theoretically expose server-only imports. More critically, no runtime guard prevents accidental client import.
**Reproduction Steps**: 
1. Check if `waGatewayServer.ts` imported in any client component — currently not
2. But no `server-only` import guard or `"use server"` directive
**User/Business Impact**: If accidentally imported in client component, secret leaks to browser bundle
**Root Cause**: No module-level enforcement of server-only usage
**Recommended Fix**:
```typescript
// Top of waGatewayServer.ts
import 'server-only'; // Next.js 13+ enforcement
// Or add runtime check:
if (typeof window !== 'undefined') throw new Error('waGatewayServer is server-only');
```
**Effort**: S  
**How to Verify**: Build production bundle, search for `WA_GATEWAY_SECRET` — should not appear

---

### SEC-004: Idle Timeout Uses `signOut` Closure Stale Reference
**Severity**: High  
**Confidence**: CONFIRMED  
**Category**: Auth / Async  
**Location**: `src/context/AuthContext.tsx:146-168`  
**Route/Feature**: All protected routes (session management)  
**Evidence**:
```typescript
// Line 146-168
useEffect(() => {
  if (!sessionUser) return;
  let timeoutId: ReturnType<typeof setTimeout>;
  const resetTimer = () => {
    clearTimeout(timeoutId);
    timeoutId = setTimeout(() => {
      console.log('Session idle timeout reached. Logging out.');
      if (typeof signOut === 'function') signOut(); // Line 155
    }, IDLE_TIMEOUT_MS);
  };
  // ...
}, [sessionUser]); // signOut NOT in dependency array
```
**Problem**: `signOut` function (line 21-23) is defined outside component but `useEffect` dependency array only has `[sessionUser]`. If `signOut` implementation changes (unlikely but possible), stale closure could call old version. More critically, `signOut` calls `supabase.auth.signOut()` which may fail silently if session already expired.
**Reproduction Steps**:
1. Wait 1 hour idle (or reduce `IDLE_TIMEOUT_MS` for testing)
2. Observe console log "Session idle timeout reached. Logging out."
3. Check if user actually redirected to `/login`
**User/Business Impact**: User may remain "logged in" UI-wise but API calls fail with 401
**Root Cause**: Missing `signOut` in dependency array; no error handling on signOut failure
**Recommended Fix**:
```typescript
useEffect(() => {
  if (!sessionUser) return;
  let timeoutId: ReturnType<typeof setTimeout>;
  const resetTimer = () => {
    clearTimeout(timeoutId);
    timeoutId = setTimeout(async () => {
      try {
        await signOut(); // signOut is async
        router.push('/login'); // Force redirect
      } catch (e) {
        console.error('Idle signout failed:', e);
      }
    }, IDLE_TIMEOUT_MS);
  };
  // ...
}, [sessionUser, signOut, router]); // Add dependencies
```
**Effort**: S  
**How to Verify**: Reduce timeout to 10s, wait, verify redirect to `/login`

---

### LOGIC-001: Job Creation Wizard — `device_type` vs `device_type_id` Confusion
**Severity**: High  
**Confidence**: CONFIRMED  
**Category**: Logic Error / Data Integrity  
**Location**: `src/app/(admin)/jobs/new/page.tsx:171-183`, `src/app/(admin)/jobs/[id]/page.tsx:71-76`  
**Route/Feature**: `/jobs/new`, `/jobs/{id}`  
**Evidence**:
```typescript
// jobs/new/page.tsx:171-183
const deviceTypeValue = state.form.device_type.trim();
let deviceTypeId: string | null = null;
if (deviceTypeValue) {
  const { data: dtId, error: dtError } = await supabase.rpc('find_or_create_device_type', {
    p_name: deviceTypeValue,
  });
  if (!dtError && dtId) {
    deviceTypeId = dtId;
  } else {
    deviceTypeId = deviceTypeValue; // FALLBACK: uses raw string as ID!
  }
}
```
```typescript
// jobs/[id]/page.tsx:71-76 (normalization)
const normalizedJob = jobRes.data ? {
  ...jobRes.data,
  device_type: jobRes.data.device_type || jobRes.data.device_type_id || '',
  device_type_id: jobRes.data.device_type_id || jobRes.data.device_type || null,
} : jobRes.data;
```
**Problem**: 
1. Fallback at line 181 assigns raw user input string as `deviceTypeId` — this becomes the FK value in `jobs.device_type_id` which references `ui_device_types.id` (text PK like 'Laptop', 'Mobile'). If user types "CustomDevice", it creates invalid FK.
2. Job detail normalizes both ways (`device_type` || `device_type_id`), masking the inconsistency.
3. `find_or_create_device_type` RPC may not exist (not in baseline schema RPC list).
**Reproduction Steps**:
1. Create new job, enter "UnknownDevice" in device type
2. Submit — job created with `device_type_id = "UnknownDevice"`
3. Check DB — FK violation or orphan reference
**User/Business Impact**: Data integrity broken; job detail shows wrong device type; reporting queries fail
**Root Cause**: Optimistic fallback assumes RPC always succeeds; no validation of returned ID
**Recommended Fix**:
```typescript
// Remove fallback, require valid device type
const { data: dtId, error: dtError } = await supabase.rpc('find_or_create_device_type', {
  p_name: deviceTypeValue,
});
if (dtError || !dtId) {
  showToast('Invalid device type. Please select from list.', 'error');
  return;
}
deviceTypeId = dtId;
// Also: add device_type to form as Select from ui_device_types, not free text
```
**Effort**: M  
**How to Verify**: Create job with invalid device type — should show error, not submit

---

### LOGIC-002: Dashboard `fetchDashboardData` — Race Condition on `cancelled` Flag
**Severity**: Medium  
**Confidence**: CONFIRMED  
**Category**: Async / Race Condition  
**Location**: `src/app/(admin)/page.tsx:227-298`  
**Route/Feature**: Dashboard (`/`)  
**Evidence**:
```typescript
// Line 227-298
const fetchDashboardData = useCallback(async (isRefresh = false) => {
  try {
    if (isRefresh) setRefreshing(true);
    else setLoading(true);
    setError(null);

    const [jobsRes, techRes, ...] = await Promise.all([...]);
    // Line 265: blockingError check AFTER all promises resolve
    const blockingError = jobsRes.error || techRes.error;
    if (blockingError) throw blockingError;

    // ... process data ...
    setData({ ... }); // Line 278
  } catch (err: any) {
    // Line 288: isNetworkError check uses navigator.onLine
    const isNetworkError = err?.message?.includes("Failed to fetch") || (typeof navigator !== 'undefined' && !navigator.onLine);
    setError(...);
  } finally {
    setLoading(false);
    setRefreshing(false);
  }
}, [fetchMaterialReturns]);

// Called from useEffect with cleanup:
useEffect(() => {
  fetchDashboardData();
  const onFocus = () => fetchDashboardData(true);
  window.addEventListener("focus", onFocus);
  const interval = window.setInterval(() => fetchDashboardData(true), 60000);
  // Realtime channel with debouncedFetch
  // Cleanup removes listeners but NOT in-flight promises
  return () => { ... };
}, [fetchDashboardData]);
```
**Problem**: 
1. No `cancelled` flag passed to `fetchDashboardData` (unlike `jobs/page.tsx` which uses `cancelled` pattern)
2. `onFocus` and `interval` trigger concurrent fetches; slow request may resolve AFTER fast request, overwriting newer data with stale data
3. Realtime `debouncedFetch` also calls `fetchDashboardData(true)` concurrently
4. `finally` block always runs `setLoading(false)`, potentially hiding loading state for subsequent requests
**Reproduction Steps**:
1. Open dashboard
2. Rapidly switch tabs (trigger `onFocus` multiple times) or wait for interval + realtime event simultaneously
3. Observe flickering data or stale data displayed
**User/Business Impact**: UI shows inconsistent data; loading indicators unreliable
**Root Cause**: Missing request cancellation / deduplication pattern used elsewhere in codebase
**Recommended Fix**: Adopt `cancelled` flag pattern from `jobs/page.tsx:128-172`
```typescript
const fetchDashboardData = useCallback(async (isRefresh = false, cancelled = false) => {
  if (cancelled) return;
  // ... after each await, check cancelled
  if (cancelled) return;
}, [fetchMaterialReturns]);

// In useEffect:
useEffect(() => {
  let cancelled = false;
  fetchDashboardData(false, cancelled);
  const onFocus = () => fetchDashboardData(true, cancelled);
  const interval = setInterval(() => fetchDashboardData(true, cancelled), 60000);
  const channel = supabase.channel(...).on(..., () => fetchDashboardData(true, cancelled));
  return () => { cancelled = true; ... };
}, [fetchDashboardData]);
```
**Effort**: M  
**How to Verify**: Simulate rapid focus/blur + realtime events, verify no data corruption

---

### LOGIC-003: Payroll Engine — `isProrated` Never Set to `true`
**Severity**: Medium  
**Confidence**: CONFIRMED  
**Category**: Logic Error / Business Logic  
**Location**: `packages/shared/src/payrollEngine.ts:110-222`  
**Route/Feature**: Salary calculation (`/salary` → Calculate Salary tab)  
**Evidence**:
```typescript
// Line 114-116
let isProrated = false;
let effectiveWorkingDays = Math.max(0, inputs.working_days || 0);
// ... isProrated never modified ...
return {
  // ...
  is_prorated: isProrated, // Always false
};
```
**Problem**: 
1. Comment at line 114 says "Proration check for mid-month joiner / leaver (SAL-008)" but logic never implemented
2. `hire_date` and `termination_date` accepted in inputs (lines 30-31) but never used
3. `effectiveWorkingDays` just uses `inputs.working_days` directly
**Reproduction Steps**:
1. Calculate salary for employee hired mid-month (e.g., 15th)
2. Result shows full month working days, not prorated
3. `is_prorated: false` in output
**User/Business Impact**: Overpayment for mid-month joiners/leavers; compliance risk
**Root Cause**: Feature flagged (SAL-008) but not implemented
**Recommended Fix**:
```typescript
// Proration logic
if (inputs.hire_date || inputs.termination_date) {
  isProrated = true;
  const periodStart = inputs.period_start || `${year}-${String(month).padStart(2,'0')}-01`;
  const periodEnd = inputs.period_end || `${year}-${String(month).padStart(2,'0')}-${totalDays}`;
  const start = inputs.hire_date && inputs.hire_date > periodStart ? inputs.hire_date : periodStart;
  const end = inputs.termination_date && inputs.termination_date < periodEnd ? inputs.termination_date : periodEnd;
  // Recalculate working_days between start and end (excluding Sundays/holidays)
  effectiveWorkingDays = calculateWorkingDays(year, month, holidayDates, start, end);
}
```
**Effort**: M  
**How to Verify**: Unit test with hire_date mid-month — verify `is_prorated: true` and reduced working_days

---

### LOGIC-004: Job Detail Reducer — `editForm` Initialized from `normalizedJob` but Not Synced on `UPDATE_JOB`
**Severity**: Medium  
**Confidence**: CONFIRMED  
**Category**: State Management  
**Location**: `src/app/(admin)/jobs/[id]/reducer.ts:87-113, 121-122`  
**Route/Feature**: Job detail page (`/jobs/{id}`)  
**Evidence**:
```typescript
// FETCH_SUCCESS (line 87-113)
case 'FETCH_SUCCESS': {
  const normalizedJob = ...;
  return {
    ...state,
    job: normalizedJob,
    editForm: normalizedJob, // Line 96: editForm = normalizedJob
    // ...
  };
}

// UPDATE_JOB (line 121-122)
case 'UPDATE_JOB':
  return { ...state, job: action.job }; // editForm NOT updated!
```
**Problem**: After `UPDATE_JOB` action (dispatched after successful save), `editForm` retains old values. If user clicks "Edit" again, form shows stale data.
**Reproduction Steps**:
1. Open job detail, click Edit
2. Modify customer name, save
3. Click Edit again — form shows old name
**User/Business Impact**: Confusing UX; user may think save failed
**Root Cause**: `UPDATE_JOB` action doesn't sync `editForm`
**Recommended Fix**:
```typescript
case 'UPDATE_JOB':
  return { ...state, job: action.job, editForm: action.job };
```
**Effort**: S  
**How to Verify**: Edit job, save, re-open edit — verify form shows saved values

---

### PERF-001: Dashboard Realtime Channel Name Includes Timestamp — Prevents Deduplication
**Severity**: Medium  
**Confidence**: CONFIRMED  
**Category**: Performance / Realtime  
**Location**: `src/app/(admin)/page.tsx:314`  
**Route/Feature**: Dashboard (`/`)  
**Evidence**:
```typescript
// Line 314
const channel = supabase
  .channel(`admin-operations-overview-${Date.now()}`) // Unique per mount!
  .on("postgres_changes", { event: "*", schema: "public", table: "jobs" }, debouncedFetch)
  // ...
  .subscribe();
```
**Problem**: Channel name includes `Date.now()`, creating new channel on every component mount. If user navigates away and back, old channel may not be cleaned up properly (cleanup uses `supabase.removeChannel(channel)` but channel variable is new each render). Multiple channels listening to same tables = duplicate events.
**Reproduction Steps**:
1. Open dashboard
2. Navigate to Jobs, then back to Dashboard
3. Check Supabase Realtime debug — multiple `admin-operations-overview-*` channels
**User/Business Impact**: Duplicate realtime events → multiple `fetchDashboardData` calls → race conditions (see LOGIC-002)
**Root Cause**: Dynamic channel name for no reason
**Recommended Fix**:
```typescript
// Use stable channel name
const channel = supabase
  .channel('admin-operations-overview') // Static name
  .on(...)
  .subscribe();
```
**Effort**: S  
**How to Verify**: Navigate away/back, check only one channel exists

---

### PERF-002: `fetchMaterialReturns` Called on Every Dashboard Refresh — No Caching
**Severity**: Low  
**Confidence**: CONFIRMED  
**Category**: Performance  
**Location**: `src/app/(admin)/page.tsx:142-225, 262`  
**Route/Feature**: Dashboard (`/`)  
**Evidence**:
```typescript
// fetchMaterialReturns defined with useCallback([], deps) — but called inside fetchDashboardData
const fetchMaterialReturns = useCallback(async (): Promise<MaterialReturn[]> => {
  const [allotments, fallback] = await Promise.all([
    supabase.from("material_allotments").select(...).eq("status", "allotted").gt("quantity", 0).order("allotted_at", { ascending: false }).limit(8),
    supabase.from("job_materials").select(...).neq("checkout_status", "confirmed").neq("status", "used").is("usage_confirmed_at", null).order("created_at", { ascending: false }).limit(8)
  ]);
  // ... combines both ...
}, []);

// Called in fetchDashboardData:
const [jobsRes, techRes, invoicesRes, paymentsRes, inventoryRes, materialReturns] = await Promise.all([
  // ...
  fetchMaterialReturns(), // Line 262
]);
```
**Problem**: Material returns fetched on every dashboard load/refresh (every 60s + focus + realtime). Data changes infrequently. No caching or SWR pattern.
**Reproduction Steps**: 
1. Open dashboard, observe network tab — `material_allotments` + `job_materials` queries on every refresh
**User/Business Impact**: Unnecessary DB load; slower dashboard refresh
**Root Cause**: No TanStack Query caching for this derived data
**Recommended Fix**: Move to TanStack Query with `staleTime: 5 * 60 * 1000` (5 min)
```typescript
const { data: materialReturns } = useQuery({
  queryKey: ['material-returns'],
  queryFn: fetchMaterialReturns,
  staleTime: 5 * 60 * 1000,
});
```
**Effort**: M  
**How to Verify**: Network tab shows queries only on first load, not on subsequent refreshes within 5 min

---

### TYPE-001: `any` Type Used Extensively in Reducers and Components
**Severity**: Low  
**Confidence**: CONFIRMED  
**Category**: Types / Type Safety  
**Location**: Multiple files  
**Evidence**:
- `src/app/(admin)/jobs/[id]/reducer.ts:7`: `billing: any;`
- `src/app/(admin)/jobs/[id]/reducer.ts:18`: `confirmModal: any | null;`
- `src/app/(admin)/jobs/[id]/reducer.ts:35`: `onsiteVisits: any[];`
- `src/app/(admin)/jobs/[id]/page.tsx:62`: `billing: billRes.data` (typed as `any`)
- `src/app/(admin)/page.tsx:387`: `materialReturns: MaterialReturn[]` but `fetchMaterialReturns` returns `MaterialReturn[]` with `source` field not in type
**Problem**: Loss of type safety; refactoring risk; runtime errors from shape mismatch
**Recommended Fix**: Define proper types in `@repairshop/shared` or local `types/` folder
**Effort**: M (cross-file)

---

### TYPE-002: `Job` Type Missing `advance_amount` Field Used in Baseline Schema
**Severity**: Low  
**Confidence**: CONFIRMED  
**Category**: Types / Schema Drift  
**Location**: `packages/shared/src/types.ts:21-61` vs `supabase/migrations/20260819000000_baseline_schema.sql:197`  
**Route/Feature**: All job-related features  
**Evidence**:
```sql
-- Baseline schema line 197
advance_amount numeric default 0
```
```typescript
// shared/types.ts Job interface — NO advance_amount field
export interface Job {
  // ...
  advance_amount?: number; // MISSING
}
```
**Problem**: TypeScript doesn't know about `advance_amount`; direct DB access may include it but type ignores it
**Recommended Fix**: Add `advance_amount: number` to `Job` interface
**Effort**: S

---

### ASYNC-001: `AuthContext` Focus Refetch Has No Deduplication
**Severity**: Low  
**Confidence**: CONFIRMED  
**Category**: Async / Performance  
**Location**: `src/context/AuthContext.tsx:122-142`  
**Route/Feature**: All protected routes  
**Evidence**:
```typescript
useEffect(() => {
  if (!sessionUser) return;
  const handleFocus = async () => {
    try {
      const { data } = await supabase.from('users').select('*').eq('id', sessionUser.id).single();
      if (data) setProfile(data);
    } catch (err) { ... }
  };
  window.addEventListener('focus', handleFocus);
  return () => window.removeEventListener('focus', handleFocus);
}, [sessionUser]);
```
**Problem**: Every tab focus triggers profile refetch, even if focus lost for milliseconds. No debounce or minimum interval.
**Reproduction Steps**: Rapidly switch tabs (Cmd+Tab / Alt+Tab) — multiple profile fetches fire
**Recommended Fix**: Add debounce (e.g., 30s minimum between fetches)
**Effort**: S

---

### RESOURCE-001: Realtime Channels Not Cleaned Up on Error Paths
**Severity**: Low  
**Confidence**: LIKELY  
**Category**: Resource Management  
**Location**: Multiple pages (`jobs/page.tsx`, `page.tsx`, etc.)  
**Route/Feature**: All pages with realtime subscriptions  
**Evidence**: 
```typescript
// jobs/page.tsx:320-326
return () => {
  window.removeEventListener("focus", onFocus);
  window.clearInterval(interval);
  supabase.removeChannel(channel);
};
```
**Problem**: If component unmounts during `fetchJobs` (before channel created), `channel` may be undefined. `supabase.removeChannel(undefined)` may throw or be no-op. Not critical but unclean.
**Recommended Fix**: Guard cleanup: `channel && supabase.removeChannel(channel)`
**Effort**: S

---

## Summary by Severity

| Severity | Count |
|----------|-------|
| Critical | 1 |
| High | 3 |
| Medium | 4 |
| Low | 6 |

## Next Steps

1. **Fix SEC-001** first — extract permission matrix to runtime module
2. **Fix SEC-002** — honeypot logic correction
3. **Fix SEC-003** — add `server-only` guard
4. **Fix SEC-004** — idle timeout stale closure
5. **Fix LOGIC-001** — device type validation
6. **Fix LOGIC-002** — dashboard race condition
7. **Fix LOGIC-003** — payroll proration
8. **Fix PERF-001** — stable realtime channel name

---

*Phase 3 Line-by-Line Review Complete for Critical Files — Ready for Phase 4 Feature Flow Audit*