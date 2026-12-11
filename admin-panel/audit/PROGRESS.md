# Audit Progress Tracker

## Current Phase: Phase 3 — Line-by-Line Code Review

## Phase Status

| Phase | Status | Started | Completed | Notes |
|-------|--------|---------|-----------|-------|
| Phase 1: Discovery | ✅ Complete | 2026-12-06 | 2026-12-06 | Map created at `audit/01_MAP.md` |
| Phase 2: Inventories | ✅ Complete | 2026-12-06 | 2026-12-06 | Inventories created at `audit/02_INVENTORIES.md` |
| Phase 3: Line-by-Line Code Review | 🔄 In Progress | 2026-12-06 | — | Reviewing critical files: reducers, auth, feedback, payroll, triggers |
| Phase 4: Feature & Flow Audit | ⏳ Pending | — | — | |
| Phase 5: Route-by-Route UI/UX Audit | ⏳ Pending | — | — | |
| Phase 6: Security | ⏳ Pending | — | — | |
| Phase 7: Data, Performance, Reliability | ⏳ Pending | — | — | |
| Phase 8: Self-Verification | ⏳ Pending | — | — | |
| Final Deliverables | ⏳ Pending | — | — | |

---

## Files Read (Phase 1 Discovery)

| File | Lines | Purpose |
|------|-------|---------|
| `package.json` | 47 | Dependencies, scripts |
| `next.config.ts` | 64 | Next.js config, headers, images |
| `tsconfig.json` | 51 | TypeScript config, path aliases |
| `.env.example` | 11 | Environment variable names |
| `AGENTS.md` | 5 | Agent rules |
| `CLAUDE.md` | 1 | References AGENTS.md |
| `src/app/layout.tsx` | 56 | Root layout + providers |
| `src/app/(admin)/layout.tsx` | 5 | Admin route group layout |
| `src/lib/supabase.ts` | 6 | Supabase client |
| `src/context/AuthContext.tsx` | 186 | Auth state, session, idle timeout |
| `src/lib/permissionMatrix.test.ts` | 243 | Role×Action matrix (source of truth) |
| `src/lib/publicRoutes.ts` | 49 | Public route guards |
| `src/components/layout/AdminLayout.tsx` | 91 | Admin layout with role guards |
| `src/context/AppConfigContext.tsx` | 151 | UI config (statuses, priorities, colors) |
| `src/components/layout/Sidebar.tsx` | 325 | Navigation with role-based filtering |
| `src/components/layout/Topbar.tsx` | 344 | Topbar with notifications, realtime |
| `src/components/layout/WhatsAppStatusBanner.tsx` | 126 | WhatsApp gateway status banner |
| `src/app/api/whatsapp/status/route.ts` | 25 | WhatsApp status proxy |
| `src/app/api/whatsapp/connect/route.ts` | 17 | WhatsApp connect proxy |
| `src/app/api/whatsapp/disconnect/route.ts` | 17 | WhatsApp disconnect proxy |
| `src/app/api/whatsapp/pair-code/route.ts` | 21 | WhatsApp pair code proxy |
| `src/app/api/feedback/route.ts` | 477 | Feedback submission + rate limiting |
| `src/lib/waGatewayServer.ts` | 139 | WhatsApp gateway proxy + auth |
| `src/lib/utils.ts` | 6 | `cn()` helper |
| `src/app/(admin)/page.tsx` | 936 | Dashboard with realtime data |
| `src/app/login/page.tsx` | 609 | Login + password reset modal |
| `packages/shared/src/types.ts` | 521 | All domain types |
| `packages/shared/index.ts` | 21 | Barrel exports |
| `packages/shared/package.json` | 12 | Shared package config |
| `packages/shared/src/payrollEngine.ts` | 250 | Pure payroll calculation |
| `supabase/MIGRATIONS_README.md` | 82 | Migration strategy |
| `supabase/config.toml` | 22 | Edge Function config |
| `supabase/migrations/20260819000000_baseline_schema.sql` | 2046 | Full baseline schema (40 tables) |
| `supabase/functions/customer-feedback/index.ts` | 200+ | Feedback Edge Function |
| `packages/shared/src/tokens/tokens.ts` | 25 | Gravitas design tokens |
| `packages/shared/src/shopConfig.ts` | 25 | Company identity config |
| `src/app/(admin)/jobs/page.tsx` | 200+ | Jobs list with filters, pagination |
| `src/app/(admin)/jobs/new/page.tsx` | 200+ | Job creation wizard (reducer) |

**Total files read: 38**  
**Total lines read: ~7,500+**

---

## Files Pending (Phase 2 Inventories)

### Routes/Pages to Inventory
- [ ] `src/app/(admin)/jobs/[id]/page.tsx` — Job detail
- [ ] `src/app/(admin)/jobs/new/reducer.ts` — Job creation state machine
- [ ] `src/app/(admin)/sales/page.tsx` — Sales list
- [ ] `src/app/(admin)/sales/new/page.tsx` — Sale creation
- [ ] `src/app/(admin)/sales/[id]/page.tsx` — Sale detail
- [ ] `src/app/(admin)/customers/page.tsx` — Customers
- [ ] `src/app/(admin)/inventory/page.tsx` — Inventory
- [ ] `src/app/(admin)/materials/page.tsx` — Materials
- [ ] `src/app/(admin)/attendance/page.tsx` — Attendance
- [ ] `src/app/(admin)/salary/page.tsx` — Salary/Payroll
- [ ] `src/app/(admin)/expenditure/page.tsx` — Expenditure
- [ ] `src/app/(admin)/reports/page.tsx` — Reports
- [ ] `src/app/(admin)/reports/technicians/[id]/page.tsx` — Technician performance
- [ ] `src/app/(admin)/staff/page.tsx` — Staff management
- [ ] `src/app/(admin)/staff/leaves/page.tsx` — Leave requests
- [ ] `src/app/(admin)/job-types/page.tsx` — Job types catalog
- [ ] `src/app/(admin)/settings/page.tsx` — Settings
- [ ] `src/app/(admin)/settings/geofence/page.tsx` — Geofence
- [ ] `src/app/(admin)/settings/whatsapp/page.tsx` — WhatsApp settings
- [ ] `src/app/(admin)/pending-payments/page.tsx` — Pending payments
- [ ] `src/app/feedback/[token]/page.tsx` — Public feedback
- [ ] `src/app/reset-password/page.tsx` — Password reset

### API Routes to Inventory
- [ ] All `/api/whatsApp/*` routes (done)
- [ ] `/api/feedback` route (done)

### Components to Inventory
- [ ] All `src/components/common/*` (30+ primitives)
- [ ] All `src/components/jobs/detail/*` (7 cards)
- [ ] All `src/components/jobs/new/*` (5 wizard steps)
- [ ] All `src/components/inventory/*` (8 components)
- [ ] All `src/components/salary/*` (8 components)
- [ ] All `src/components/expenditure/*` (3 components)
- [ ] All `src/components/dashboard/*` (3 charts)
- [ ] All `src/components/customers/*` (2)
- [ ] All `src/components/staff/*` (2)
- [ ] All `src/components/suppliers/*` (1)
- [ ] All `src/components/reports/*` (1)
- [ ] All `src/components/settings/*` (2)
- [ ] All `src/components/billing/*` (1)
- [ ] All `src/components/catalog/*` (1)
- [ ] All `src/components/attendance/*` (1)

### Lib Files to Inventory
- [ ] `src/lib/edgeFunctions.ts` + test
- [ ] `src/lib/jobCardClient.ts`
- [ ] `src/lib/invoiceClient.ts`
- [ ] `src/lib/billing.ts` + test
- [ ] `src/lib/customerLedgerExcel.ts` + test
- [ ] `src/lib/feedbackSecurity.ts` + test
- [ ] `src/lib/siteUrl.ts` + test
- [ ] `src/lib/publicRoutes.ts` + test
- [ ] `src/lib/permissionMatrix.ts` (missing — only test exists)
- [ ] `src/lib/purchaseIntakeFlow.ts` + test
- [ ] `src/lib/jobCreationFlow.ts` + test
- [ ] `src/lib/schemaValidation.ts` + test
- [ ] `src/lib/resendRateLimit.ts` + test
- [ ] `src/lib/serialInventoryTracking.ts` + test
- [ ] `src/lib/tokensSync.ts` + test
- [ ] `src/lib/unifiedPushNotifications.ts` + test
- [ ] `src/lib/authLink.ts` + test
- [ ] `src/lib/driveHelpers.ts`
- [ ] `src/lib/webPushManager.ts`
- [ ] `src/lib/webNotifications.ts`

### Shared Package to Inventory
- [ ] `src/billing.ts` + test
- [ ] `src/phone.ts` + test
- [ ] `src/formatCurrency.ts` + test
- [ ] `src/date.ts` + test
- [ ] `src/hooks/useDebounceValue.ts` + test
- [ ] `src/storageUrlCache.ts` + test
- [ ] `src/badgeConfig.ts` + test
- [ ] `src/imageUtils.ts` + test
- [ ] `src/incentive.ts` + test
- [ ] `src/jobCardTemplate.ts` + test
- [ ] `src/jobMaterials.ts` + test
- [ ] `src/salaryConfig.ts` + test
- [ ] `src/technicianPerformance.ts` + test
- [ ] `src/whatsappTemplates.ts` + test
- [ ] `src/inventoryStock.ts` + test
- [ ] `src/concurrencyStock.ts` + test
- [ ] `src/jobDetailPermissions.ts` + test

### Database / Edge Functions to Inventory
- [ ] All 20 Edge Functions in `supabase/functions/`
- [ ] RLS policies (from baseline schema)
- [ ] Triggers (from baseline schema)
- [ ] RPC functions (from baseline schema)
- [ ] Seed data (UI lookup tables)

---

## Next Action

Continue Phase 2: Build inventory tables for:
1. Routes/screens (path, file, access level, role, guard, data loaded, links)
2. API endpoints (method, path, auth, authz, validation, rate limit, response, callers)
3. Features (name, user goal, screens, endpoints, tables, status)
4. Components (reuse count, props, state)
5. Database (tables, columns, types, relations, indexes, constraints, policies)
6. Role×Action matrix (every role vs every action, expected vs actual)

Flag orphan routes, unused endpoints, dead links, unreachable screens, UI calling missing APIs.