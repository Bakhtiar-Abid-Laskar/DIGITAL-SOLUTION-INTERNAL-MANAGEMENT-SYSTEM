# Phase 1: Discovery — Project Map

## 1. Stack & Versions

| Category | Technology | Version | Evidence |
|----------|------------|---------|----------|
| **Framework** | Next.js (App Router) | 16.2.9 | `package.json:22` |
| **React** | React | 19.1.0 | `package.json:23-24` |
| **Language** | TypeScript | ^5 | `package.json:45` |
| **Package Manager** | npm (lockfile present) | — | `package-lock.json` |
| **Styling** | Tailwind CSS v4 | ^4 | `package.json:32,43` |
| **Database** | Supabase (PostgreSQL) | — | `supabase/config.toml`, migrations |
| **Auth** | Supabase Auth (JWT, email/password, magic links) | — | `src/lib/supabase.ts`, `src/app/login/page.tsx` |
| **State/Data** | TanStack Query (React Query) | ^5.102.8 | `package.json:15`, `src/providers/QueryProvider.tsx` |
| **Charts** | Recharts | ^3.9.1 | `package.json:26` |
| **Maps** | Leaflet + React Leaflet | ^1.9.4 / ^5.0.0 | `package.json:20,25` |
| **Icons** | Lucide React | ^0.344.0 | `package.json:21` |
| **Forms** | Native React (reducers for complex flows) | — | `src/app/(admin)/jobs/new/reducer.ts` |
| **Validation** | Zod (via shared types) | — | `src/lib/schemaValidation.test.ts` |
| **Testing** | Jest + ts-jest + Playwright | ^30.4.2 / ^1.62.1 | `package.json:41-42` |
| **Linting** | ESLint 9 + Next.js config | ^9 | `package.json:39-40`, `eslint.config.mjs` |
| **Build** | Turbopack (Next.js 15) | — | `next.config.ts:6-8` |
| **Mobile** | Expo (config present) | — | `.expo/` folder |
| **WhatsApp** | Baileys Gateway (external server) | — | `src/lib/waGatewayServer.ts`, `src/app/api/whatsapp/*` |

---

## 2. Entry Points & Commands

| Command | Script | Purpose |
|---------|--------|---------|
| `npm run dev` | `next dev` | Development server (Turbopack) |
| `npm run build` | `next build && node scripts/check-bundle-budget.mjs` | Production build + bundle budget check |
| `npm run start` | `next start` | Production server |
| `npm run lint` | `eslint` | Linting |
| `npm run check:budget` | `node scripts/check-bundle-budget.mjs` | Bundle size guard |

**Root Layout**: `src/app/layout.tsx` → providers → `AuthProvider` → `AppConfigProvider` → `ToastProvider` → `QueryProvider`

**Admin Route Group**: `src/app/(admin)/layout.tsx` → `AdminLayout` (Sidebar + Topbar + WhatsAppStatusBanner)

---

## 3. Folder Tree & Module Purpose

```
admin-panel/
├── .expo/                          # Expo config for mobile app
├── .next/                          # Build output (gitignored)
├── public/                         # Static assets (logo, favicon, manifest, SW)
├── scripts/
│   └── check-bundle-budget.mjs     # Bundle size guard
├── src/
│   ├── app/                        # Next.js App Router pages
│   │   ├── (admin)/                # Protected admin routes (role: admin/receptionist)
│   │   │   ├── layout.tsx          # AdminLayout wrapper
│   │   │   ├── page.tsx            # Dashboard (Overview)
│   │   │   ├── attendance/         # Staff attendance (selfie + GPS)
│   │   │   ├── customers/          # Customer directory
│   │   │   ├── expenditure/        # Expense tracking (admin only)
│   │   │   ├── inventory/          # Stock management
│   │   │   ├── job-types/          # Service catalog (admin only)
│   │   │   ├── jobs/               # Job intake & tracking
│   │   │   │   ├── new/            # Multi-step wizard (reducer)
│   │   │   │   └── [id]/           # Job detail (reducer)
│   │   │   ├── materials/          # Allotted materials tracking
│   │   │   ├── pending-payments/   # Outstanding invoices
│   │   │   ├── reports/            # Analytics (admin only)
│   │   │   │   └── technicians/[id]/
│   │   │   ├── salary/             # Payroll (admin only)
│   │   │   ├── sales/              # POS / counter sales
│   │   │   │   ├── new/            # Sale creation flow
│   │   │   │   └── [id]/           # Sale detail
│   │   │   ├── settings/           # App configuration
│   │   │   │   ├── geofence/       # GPS boundary (admin only)
│   │   │   │   └── whatsapp/       # WhatsApp gateway (admin only)
│   │   │   └── staff/              # Staff management (admin only)
│   │   │       └── leaves/         # Leave requests
│   │   ├── api/                    # API Routes (serverless)
│   │   │   ├── feedback/           # Customer feedback submission
│   │   │   └── whatsapp/           # WhatsApp proxy (status, connect, disconnect, pair-code)
│   │   ├── feedback/[token]/       # Public feedback page (token-based)
│   │   ├── login/                  # Authentication
│   │   ├── reset-password/         # Password recovery
│   │   ├── layout.tsx              # Root layout + providers
│   │   ├── globals.css             # Global styles (Tailwind v4)
│   │   └── error.tsx / global-error.tsx
│   ├── components/                 # React components (domain-organized)
│   │   ├── layout/                 # AdminLayout, Sidebar, Topbar, NotificationsDropdown, WhatsAppStatusBanner
│   │   ├── common/                 # 30+ reusable primitives (Button, Input, Modal, DataTable, Toast, etc.)
│   │   ├── jobs/                   # Job-specific (detail cards, wizard steps, ReassignTechnicianModal)
│   │   ├── inventory/              # Purchase intake, stock modals, serial selection
│   │   ├── salary/                 # Payroll forms (PayrollRunPanel, LeaveManagement, etc.)
│   │   ├── expenditure/            # ExpenditureTable, ExpenditureForm, SummaryCards
│   │   ├── dashboard/              # Charts (RevenueChart, JobsPieChart, TechPerformanceChart)
│   │   ├── customers/, staff/, suppliers/, sales/, settings/, reports/, billing/, catalog/, attendance/
│   ├── context/                    # React Context providers
│   │   ├── AuthContext.tsx         # Supabase auth + profile + role + idle timeout (1hr)
│   │   └── AppConfigContext.tsx    # UI lookup tables (statuses, priorities, roles, colors)
│   ├── hooks/                      # Custom hooks
│   │   ├── useHardwareBarcodeScanner.ts
│   │   └── useCountUp.ts
│   ├── lib/                        # Business logic, integrations, utilities (40+ files)
│   │   ├── supabase.ts             # Supabase client (anon key)
│   │   ├── waGatewayServer.ts      # WhatsApp gateway proxy + auth verification
│   │   ├── webPushManager.ts / webNotifications.ts  # Push notifications
│   │   ├── edgeFunctions.ts        # Edge Function helpers
│   │   ├── jobCardClient.ts / invoiceClient.ts       # API clients
│   │   ├── billing.ts / customerLedgerExcel.ts       # Billing & export
│   │   ├── feedbackSecurity.ts     # Feedback token validation, rate limiting, CSRF
│   │   ├── permissionMatrix.test.ts # Role×Action matrix (tests as source of truth)
│   │   ├── publicRoutes.ts         # Public route guards
│   │   ├── siteUrl.ts              # Site URL resolution
│   │   ├── schemaValidation.test.ts
│   │   ├── purchaseIntakeFlow.test.ts / jobCreationFlow.test.ts
│   │   ├── payrollEngine.ts (in shared)              # Pure payroll calculation
│   │   └── utils.ts                # `cn()` classname helper
│   ├── providers/                  # App-level providers
│   │   └── QueryProvider.tsx       # TanStack Query
│   ├── styles/                     # CSS Modules
│   │   ├── salary.module.css
│   │   └── expenditure.module.css
│   ├── types/                      # TypeScript types (domain-specific)
│   │   ├── inventory.ts / salary.ts / sales.ts
│   └── utils/                      # Pure utilities
│       ├── csv.ts / formatDate.ts / receiptHtml.ts / salary.ts / saleLineTotals.ts / salesCsv.ts / materialsCsv.ts
├── packages/
│   └── shared/                     # Shared package (@repairshop/shared)
│       ├── src/types.ts            # All domain types (User, Job, Inventory, Invoice, etc.)
│       ├── src/payrollEngine.ts    # Pure payroll calculation (single source of truth)
│       ├── src/tokens/             # Gravitas design tokens (colors, spacing, status mapping)
│       ├── src/shopConfig.ts       # Company identity (name, address, GST, review URL)
│       ├── src/billing.ts / jobMaterials.ts / incentive.ts / etc.
│       └── index.ts                # Barrel exports
└── supabase/
    ├── config.toml                 # Edge Function config
    ├── functions/                  # 20+ Deno Edge Functions
    │   ├── customer-feedback/      # Public feedback submission (rate-limited, CSRF-protected)
    │   ├── generate-invoice/       # PDF invoice generation (SVG)
    │   ├── send-notification/      # Push/WhatsApp/email notifications
    │   ├── notify-on-*             # Event-driven webhooks
    │   ├── upload-*                # File uploads (Drive, selfies, photos)
    │   ├── onsite-completion-pin/  # Onsite PIN verification
    │   ├── export-monthly-data/    # Scheduled exports
    │   └── process-pending-uploads/ # Background sync
    ├── migrations/
    │   ├── 20260819000000_baseline_schema.sql  # Single squashed baseline (40 tables, RLS, triggers, RPCs)
    │   └── _archive/               # 65 historical migrations
    └── tests/                      # SQL security tests (RLS, RPC grants)
```

---

## 4. Environment Variables

| Variable | Scope | Used In | Description |
|----------|-------|---------|-------------|
| `NEXT_PUBLIC_SUPABASE_URL` | Client + Server | `src/lib/supabase.ts`, `src/lib/waGatewayServer.ts`, `src/app/api/feedback/route.ts`, Edge Functions | Supabase project URL |
| `NEXT_PUBLIC_SUPABASE_ANON_KEY` | Client + Server | Same as above | Supabase anon key (RLS enforced) |
| `NEXT_PUBLIC_SITE_URL` | Client + Server | `src/lib/siteUrl.ts`, `src/app/login/page.tsx:138`, `src/app/api/feedback/route.ts:358` | Production domain for password reset links, CSRF origin check |
| `SUPABASE_SERVICE_ROLE_KEY` | Server only | `src/app/api/feedback/route.ts:52`, Edge Functions | Service role for admin operations (bypass RLS) |
| `WA_GATEWAY_URL` | Server only | `src/lib/waGatewayServer.ts:90-96` | Baileys WhatsApp gateway server URL |
| `WA_GATEWAY_SECRET` | Server only | `src/lib/waGatewayServer.ts:97` | Shared secret for gateway authentication |
| `NEXT_PUBLIC_WA_GATEWAY_URL` | Client | `src/components/layout/WhatsAppStatusBanner.tsx:35-36` | Gateway URL for live Socket.IO updates (optional) |
| `GOOGLE_REVIEW_URL` | Server | `src/app/api/feedback/route.ts:142` | Fallback Google review link |
| `FEEDBACK_RATE_LIMIT_SALT` | Server (Edge) | `supabase/functions/customer-feedback/index.ts:87` | Rate limit bucket salt |

**Excluded from audit**: `.env.local` (contains actual secrets — not read per rules)

---

## 5. External Services & Integrations

| Service | Purpose | Integration Point |
|---------|---------|-------------------|
| **Supabase** | Auth, Database (PostgreSQL), Realtime, Storage, Edge Functions | `src/lib/supabase.ts`, all data fetching, `supabase/functions/*` |
| **WhatsApp Baileys Gateway** | Customer notifications, job updates, invoice delivery | `src/lib/waGatewayServer.ts`, `/api/whatsapp/*`, `supabase/functions/_shared/whatsappOutbox.ts` |
| **Google Drive** | File storage (attendance selfies, onsite photos, invoices, exports) | `src/lib/driveHelpers.ts`, `supabase/functions/_shared/driveUpload.ts`, `driveFolders.ts` |
| **Google Maps / Leaflet** | Geofence configuration (admin) | `src/components/settings/GeofenceMap.tsx`, `react-leaflet` |
| **Expo Push Notifications** | Mobile push for technicians | `src/lib/webPushManager.ts`, `supabase/functions/_shared/notifications.ts` |
| **Resend (via Edge)** | Invoice email delivery | `supabase/functions/send-invoice-email/index.ts` |
| **pg_cron / pg_net** | Scheduled jobs, HTTP webhooks from DB | `supabase/migrations/...baseline_schema.sql:29-30`, `invoke_whatsapp_webhook()` trigger |

---

## 6. Scheduled Jobs & Queues

| Job | Schedule | Mechanism | Purpose |
|-----|----------|-----------|---------|
| **Feedback Reminders** | Every 6 hours | `pg_cron` → `send-feedback-reminders` Edge Function | Nudge customers for pending feedback |
| **Pending Uploads Sync** | Every 5 min | `pg_cron` → `process-pending-uploads` Edge Function | Retry failed Drive uploads (selfies, photos, invoices) |
| **Monthly Data Export** | 1st of month | `pg_cron` → `export-monthly-data` Edge Function | Generate Excel reports, upload to Drive |
| **Attendance Auto-close** | Daily | `pg_cron` → SQL function | Auto-close unattended check-ins |
| **WhatsApp Webhooks** | Event-driven | DB triggers (`invoke_whatsapp_webhook`) | Fire HTTP webhooks on job/sale/invoice events |

---

## 7. User Roles & Permission Model

**Roles** (from `packages/shared/src/types.ts:1`):
- `admin` — Full access
- `receptionist` — Operational access (jobs, customers, sales, inventory, attendance)
- `technician` — Limited access (own jobs, attendance, materials, onsite visits)

**Route Access Matrix** (from `src/lib/permissionMatrix.test.ts:50-65`):

| Route | Admin | Receptionist | Technician |
|-------|-------|--------------|------------|
| `/` (Dashboard) | ✅ | ✅ | ❌ |
| `/jobs` | ✅ | ✅ | ❌ |
| `/customers` | ✅ | ✅ | ❌ |
| `/sales` | ✅ | ✅ | ❌ |
| `/pending-payments` | ✅ | ✅ | ❌ |
| `/materials` | ✅ | ✅ | ❌ |
| `/inventory` | ✅ | ✅ | ❌ |
| `/attendance` | ✅ | ✅ | ❌ |
| `/reports` | ✅ | ❌ | ❌ |
| `/salary` | ✅ | ❌ | ❌ |
| `/expenditure` | ✅ | ❌ | ❌ |
| `/staff` | ✅ | ❌ | ❌ |
| `/staff/leaves` | ✅ | ❌ | ❌ |
| `/settings/geofence` | ✅ | ❌ | ❌ |
| `/settings/whatsapp` | ✅ | ❌ | ❌ |
| `/job-types` | ✅ | ❌ | ❌ |

**RPC Permissions** (from `src/lib/permissionMatrix.test.ts:20-43`):
- Admin-only: `add_stock`, `create_product_with_opening_stock`, `record_advance_salary`, `record_bonus`
- Admin + Receptionist: `generate_job_code`, `generate_sale_code`, `preview_invoice`, `create_invoice`, `log_inventory_purchase`, `log_multi_item_purchase`, `search_suppliers`, `find_or_create_supplier`, `search_products_catalog`, `claim_invoice_serials`, `release_invoice_serials`
- Admin + Receptionist + Technician: `update_my_push_token`, `get_unique_device_types`, `count_low_stock_items`, `is_admin`, `use_material_allotment`, `return_material_allotment`, `get_low_stock_items` (receptionist only)

**Edge Function Permissions** (from `src/lib/permissionMatrix.test.ts:68-82`):
- Admin-only: `admin-create-user`, `admin-delete-user`, `calculate-monthly-salary`, `notify-on-job-created`, `notify-on-status-change`, `export-monthly-data`, `export-attendance-reports`, `process-pending-uploads`, `test-drive-auth`
- Admin + Receptionist: `generate-invoice`, `send-invoice-email`
- All staff: `upload-attendance-selfie`
- Admin + Technician: `upload-job-photo`

**RLS Enforcement**: All 40 tables have RLS enabled. Policies use `security definer` helper functions (`is_admin()`, `is_receptionist()`, `is_technician()`, `is_staff()`) to prevent recursion.

---

## 8. Architecture & Data Flow Diagram

```mermaid
graph TB
    subgraph Client["Next.js App (Browser)"]
        direction TB
        Pages["Pages (App Router)"]
        Components["Components"]
        Context["Context Providers"]
        Hooks["Custom Hooks"]
        Lib["Client Lib (Supabase, Utils)"]
    end

    subgraph Server["Next.js Server (Vercel/Node)"]
        API["API Routes (/api/*)"]
        EdgeProxy["Edge Function Proxies"]
    end

    subgraph Supabase["Supabase Platform"]
        Auth["Supabase Auth"]
        DB[(PostgreSQL Database)]
        Realtime["Realtime Subscriptions"]
        Storage["Storage Buckets"]
        EdgeFns["Edge Functions (Deno)"]
        Cron["pg_cron Scheduler"]
    end

    subgraph External["External Services"]
        WAGateway["WhatsApp Baileys Gateway"]
        GDrive["Google Drive API"]
        ExpoPush["Expo Push Service"]
        Resend["Resend Email"]
    end

    %% Client → Server
    Pages --> Components
    Pages --> Context
    Components --> Hooks
    Components --> Lib
    Context --> Lib
    Hooks --> Lib

    %% Client → Supabase (Direct)
    Lib -->|anon key + JWT| Auth
    Lib -->|RLS queries| DB
    Lib -->|subscribe| Realtime
    Lib -->|upload| Storage

    %% Server → Supabase
    API -->|service role| DB
    API -->|verify JWT| Auth
    EdgeProxy -->|anon key| EdgeFns

    %% Supabase Internal
    DB -->|triggers| EdgeFns
    Cron -->|schedule| EdgeFns
    Auth -->|JWT| DB

    %% Edge Functions → External
    EdgeFns -->|HTTP| WAGateway
    EdgeFns -->|HTTP| GDrive
    EdgeFns -->|HTTP| ExpoPush
    EdgeFns -->|HTTP| Resend

    %% Client → External (via Server Proxy)
    API -->|proxy + secret| WAGateway
```

---

## 9. Key Data Entities (from `packages/shared/src/types.ts` & Baseline Schema)

| Entity | Table | Key Fields | Relations |
|--------|-------|------------|-----------|
| **User** | `users` | id, name, email, role, is_active, expo_push_token | 1→N jobs (technician_id, receptionist_id), 1→N attendance, 1→N salary |
| **Job** | `jobs` | id, job_code, customer_name, contact, device_type_id, reported_issue, job_type, priority, status, technician_id, receptionist_id, job_type_ref_id, snap_technician_incentive | N→1 user (tech), N→1 user (receptionist), N→1 job_types, 1→N job_technicians, 1→N job_materials, 1→N onsite_visits, 1→N invoices |
| **JobTechnician** | `job_technicians` | job_id, technician_id, assigned_at, removed_at | N→1 job, N→1 user |
| **JobMaterial** | `job_materials` | job_id, material_name, quantity, unit_cost, technician_id, product_id, inventory_id, checkout_status, usage_confirmed_at | N→1 job, N→1 user, N→1 product, N→1 inventory |
| **MaterialAllotment** | `material_allotments` | job_id, inventory_id, allotted_by, quantity, status | N→1 job, N→1 inventory, N→1 user |
| **Inventory** | `inventory` | item_name, quantity, quantity_cached, unit, low_stock_threshold, cost_price, selling_rate, purchase_rate, product_id | N→1 product, 1→N inventory_transactions |
| **Product** | `products` | name, sku, hsn_sac, unit, cgst_rate, sgst_rate, igst_rate, tax_mode, is_active | 1→N inventory |
| **Invoice** | `invoices` | invoice_code, job_id, customer_name, tax_regime, subtotal, total_cgst, total_sgst, total_igst, discount, round_off, grand_total, payment_method, status | N→1 job, N→1 user (created_by), 1→N invoice_items |
| **InvoiceItem** | `invoice_items` | invoice_id, product_id, item_name, quantity, selling_rate, serial_number, cgst_rate, sgst_rate, igst_rate, taxable_amount, line_total | N→1 invoice, N→1 product |
| **Sale** | `sales` | sale_code, invoice_number, customer_name, subtotal, tax_percent, discount, grand_total, payment_mode, status, snap_receptionist_incentive, sale_type_id, created_by | N→1 user, N→1 sale_types, 1→N sale_items |
| **SaleItem** | `sale_items` | sale_id, inventory_id, item_name, quantity, unit_price, serial_number | N→1 sale, N→1 inventory |
| **Attendance** | `attendance` | user_id, date, check_in_time, check_out_time, gps_lat/lng, ot_hours, early_hours, late_in_minutes, early_in_minutes, late_out_minutes, status, approved_by, review_status, at_location, low_accuracy | N→1 user |
| **Salary** | `salary` | user_id, month, base_daily_rate, working_days, present_days, halfday_count, leave_count, ot_hours, advance_deducted, gross_salary, net_salary, status | N→1 user, unique(user_id, month) |
| **Payment** | `payments` | type (advance_salary/materials_purchase/daily_expenditure/office_development), amount, description, user_id, created_by | N→1 user (two FKs) |
| **Notification** | `notifications` | recipient_user_id, job_id, channel, title, message, sent_at, status, type, is_read | N→1 user, N→1 job |

---

## 10. Exclusions (Not Audited)

| Path | Reason |
|------|--------|
| `.next/` | Build output (gitignored) |
| `node_modules/` | Third-party dependencies |
| `.env.local` | Contains actual secrets |
| `supabase/migrations/_archive/` | Historical migrations (65 files), superseded by baseline |
| `supabase/functions/*/deno.json` | Lockfiles for Edge Functions |
| `*.test.ts` / `*.test.tsx` | Test files (read for permission matrix, but not line-by-line logic audit in Phase 1) |
| `public/` | Static assets only |
| `.expo/` | Expo config only |

---

## 11. Next Steps (Phase 2+)

1. **Phase 2: Inventories** — Build complete tables for routes, API endpoints, features, components, database, role×action matrix
2. **Phase 3: Line-by-Line Code Review** — Logic errors, async issues, error handling, types, resources, hardcoded values
3. **Phase 4: Feature & Flow Audit** — End-to-end traces for each feature
4. **Phase 5: Route-by-Route UI/UX Audit** — Loading states, forms, accessibility, responsiveness
5. **Phase 6: Security** — Auth, authz, injection, XSS, CSRF, SSRF, secrets, RLS
6. **Phase 7: Data, Performance, Reliability** — N+1, indexes, bundle size, Core Web Vitals, CI/CD
7. **Phase 8: Self-Verification** — Re-verify Critical/High findings
8. **Final Deliverables** — Executive summary, findings, fix roadmap, test plan

---
*Generated by Deep Audit — Phase 1 Complete*