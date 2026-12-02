# Phase 2: Global Design System Extraction

> Sources: [`admin-panel/src/app/globals.css`](file:///d:/Digital%20Solution/admin-panel/src/app/globals.css), [`admin-panel/src/constants/colors.ts`](file:///d:/Digital%20Solution/admin-panel/src/constants/colors.ts), [`admin-panel/src/app/layout.tsx`](file:///d:/Digital%20Solution/admin-panel/src/app/layout.tsx), [`RepairShopApp/src/tokens.ts`](file:///d:/Digital%20Solution/RepairShopApp/src/tokens.ts), [`RepairShopApp/App.tsx`](file:///d:/Digital%20Solution/RepairShopApp/App.tsx), [`packages/shared/src/badgeConfig.ts`](file:///d:/Digital%20Solution/packages/shared/src/badgeConfig.ts).

---

## 4.1 Color System

### 4.1.1 Web Admin (`globals.css` `@theme`) & Mobile (`tokens.ts`) Core Palette

| Token (Web CSS `@theme` / Mobile `tokens.ts`) | HEX | RGB | HSL | Role / Usage | Defined In |
|---|---|---|---|---|---|
| `--color-admin-bg-base` / `colors.background`, `bgBase` | `#F8FAFC` | `rgb(248, 250, 252)` | `hsl(210, 40%, 98%)` | Primary app canvas | `globals.css:8`, `tokens.ts:19,27` |
| `--color-admin-bg-surface` / `colors.surface`, `bgSurface`, `surfaceCard` | `#FFFFFF` | `rgb(255, 255, 255)` | `hsl(0, 0%, 100%)` | Cards, topbar, modals, sheets | `globals.css:9`, `tokens.ts:21,28,77` |
| `--color-admin-bg-subtle` / `colors.surfaceSubtle`, `backgroundAlt`, `surfaceInputBg` | `#F1F5F9` | `rgb(241, 245, 249)` | `hsl(210, 40%, 96%)` | Table headers, modal strips, subtle wells | `globals.css:10`, `tokens.ts:20,22,78` |
| `--color-admin-bg-hover` / `colors.surfaceHover`, `bgHover` | `#E2E8F0` | `rgb(226, 232, 240)` | `hsl(214, 32%, 91%)` | Interactive hover surfaces | `globals.css:11`, `tokens.ts:23,30` |
| `--color-admin-bg-dark` / `colors.surfaceDark`, `navBackground` | `#0F172A` | `rgb(15, 23, 42)` | `hsl(222, 47%, 11%)` | Sidebar chrome, mobile nav dark surface, modal backdrop base | `globals.css:12,31`, `tokens.ts:24,84` |
| `--color-admin-text-primary` / `colors.textPrimary` | `#0F172A` | `rgb(15, 23, 42)` | `hsl(222, 47%, 11%)` | Headings, table body text, strong labels | `globals.css:22`, `tokens.ts:34` |
| `--color-admin-text-secondary` / `colors.textSecondary`, `brandTextSecondary` | `#475569` | `rgb(71, 85, 105)` | `hsl(215, 19%, 35%)` | Descriptions, secondary table lines, form labels | `globals.css:23`, `tokens.ts:35,81` |
| `--color-admin-text-muted` / `colors.textMuted` | `#64748B` | `rgb(100, 116, 139)` | `hsl(215, 16%, 47%)` | Timestamps, table column headers, helper copy, icons | `globals.css:24`, `tokens.ts:36` |
| `--color-admin-border` / `colors.border`, `borderSubtle` | `#E2E8F0` | `rgb(226, 232, 240)` | `hsl(214, 32%, 91%)` | 1px card/table/input dividers | `globals.css:27`, `tokens.ts:80,90` |
| `--color-admin-border-strong` / `colors.borderStrong` | `#CBD5E1` | `rgb(203, 213, 225)` | `hsl(213, 27%, 84%)` | Switch off-track, stronger control outlines | `globals.css:28`, `tokens.ts:91` |
| `--color-admin-accent` / `colors.accent` | `#6366F1` | `rgb(99, 102, 241)` | `hsl(239, 84%, 67%)` | Web primary CTA fill, active sidebar border, focus ring | `globals.css:15,35`, `tokens.ts:61` |
| `--color-admin-accent-dim` | `rgba(99, 102, 241, 0.10)` | `rgba(99, 102, 241, 0.10)` | — | Soft accent chip/icon container fill | `globals.css:16` |
| `--color-admin-accent-dark`, `--color-admin-accent-text` / `colors.primary`, `navActive` | `#4F46E5` | `rgb(79, 70, 229)` | `hsl(243, 75%, 59%)` | Web button hover & accessible link ink; Mobile primary brand CTA & active tab | `globals.css:17-18`, `tokens.ts:60,85` |
| `--color-admin-accent-text-hover` / `colors.accentDark` | `#4338CA` | `rgb(67, 56, 202)` | `hsl(245, 58%, 51%)` | Hover text accent, dark indigo pill ink | `globals.css:19`, `tokens.ts:62` |
| `--color-admin-sidebar-text` / `colors.navInactive` | `#94A3B8` | `rgb(148, 163, 184)` | `hsl(215, 20%, 65%)` | Inactive dark-rail text & icons | `globals.css:32`, `tokens.ts:86` |
| `--color-admin-sidebar-active-bg` | `rgba(99, 102, 241, 0.18)` | `rgba(99, 102, 241, 0.18)` | — | Active dark sidebar item highlight | `globals.css:34` |
| `colors.accentBlue`, `statusReceivedFg` (Mobile) | `#3B5BFF` | `rgb(59, 91, 255)` | `hsl(230, 100%, 62%)` | Mobile Admin active tab, `Received` badge ink | `tokens.ts:41,63` |
| `colors.statusReceivedBg`, `surfaceIconChip` (Mobile) | `#E0ECFF` | `rgb(224, 236, 255)` | `hsl(217, 100%, 94%)` | Mobile `Received` badge fill, icon tile fill | `tokens.ts:40,79` |

### 4.1.2 Semantic & Status Colors

| Token | HEX | RGB | HSL | Usage | Defined In |
|---|---|---|---|---|---|
| `--color-admin-danger` / `colors.error`, `accentRed` | `#EF4444` | `rgb(239, 68, 68)` | `hsl(0, 84%, 60%)` | Destructive accents, error borders/icons | `globals.css:38`, `tokens.ts:65,95` |
| `--color-admin-urgent-bg`, `--color-admin-danger-dim` / `statusUrgentBg` | `#FEE2E2` | `rgb(254, 226, 226)` | `hsl(0, 93%, 94%)` | Urgent / Not Repairable / Cancelled / High badge fill | `globals.css:39,51`, `tokens.ts:50,227,231` |
| `--color-admin-urgent-fg` / `statusUrgentFg` | `#DC2626` | `rgb(220, 38, 38)` | `hsl(0, 72%, 51%)` | Danger badge ink, high-priority ink | `globals.css:52`, `tokens.ts:51` |
| `--color-admin-success` / `colors.success`, `accentGreen` | `#10B981` | `rgb(16, 185, 129)` | `hsl(160, 84%, 39%)` | Success icon/toast fill, technician active tab | `globals.css:40`, `tokens.ts:64,94` |
| `--color-admin-completed-bg`, `--color-admin-success-dim` / `statusCompletedBg` | `#D1FAE5` | `rgb(209, 250, 229)` | `hsl(149, 80%, 90%)` | Completed / Low priority badge fill | `globals.css:41,49`, `tokens.ts:44` |
| `--color-admin-completed-fg` / `statusCompletedFg` | `#059669` | `rgb(5, 150, 105)` | `hsl(161, 94%, 30%)` | Completed badge ink | `globals.css:50`, `tokens.ts:45` |
| `--color-admin-warning` / `colors.warning`, `accentOrange` | `#F59E0B` | `rgb(245, 158, 11)` | `hsl(38, 92%, 50%)` | Warning accent, chart bar `Waiting for Materials` | `globals.css:42`, `tokens.ts:66,96` |
| `--color-admin-pending-bg`, `--color-admin-warning-dim` / `statusWaitingBg`, `statusHighBg`, `warningAmberBg` | `#FEF3C7` | `rgb(254, 243, 199)` | `hsl(48, 96%, 89%)` | Waiting / Pending / Medium-High warning pill fill | `globals.css:43,45`, `tokens.ts:46,52,100` |
| `--color-admin-pending-fg` / `statusWaitingFg`, `statusHighFg`, `warningAmber` | `#D97706` | `rgb(217, 119, 6)` | `hsl(32, 95%, 44%)` | Warning pill ink | `globals.css:46`, `tokens.ts:47,53,99` |
| `--color-admin-progress-bg` / `statusInProgressBg` | `#E0F2FE` | `rgb(224, 242, 254)` | `hsl(204, 94%, 94%)` | `In Progress` / `Delivered` fill | `globals.css:47`, `tokens.ts:42,230` |
| `--color-admin-progress-fg` / `statusInProgressFg` | `#0284C7` | `rgb(2, 132, 199)` | `hsl(200, 98%, 39%)` | `In Progress` badge ink | `globals.css:48`, `tokens.ts:43` |
| `Delivered` ink (`tokens.ts:230`, `colors.ts:20`) | `#0369A1` | `rgb(3, 105, 161)` | `hsl(201, 96%, 32%)` | `Delivered` job status badge/chart ink | `tokens.ts:230`, `colors.ts:20` |
| `accentTeal` / `accentTealDim` (Mobile) | `#0D9488` / `#CCFBF1` | `rgb(13,148,136)` / `rgb(204,251,241)` | `hsl(175,84%,32%)` / `hsl(167,85%,89%)` | Mobile quick-action teal tile | `tokens.ts:102-103` |
| `accentLightPurple` / `accentLightPurpleDim` (Mobile) | `#A855F7` / `#F3E8FF` | `rgb(168,85,247)` / `rgb(243,232,255)` | `hsl(271,91%,65%)` / `hsl(270,100%,95%)` | Mobile quick-action purple tile | `tokens.ts:104-105` |

### 4.1.3 Digital Solution Brand & Gradients
- **Brand Navy Palette (`tokens.ts:69-76`, Web Login `login/page.tsx`):**
  - `brand.navyDark`: `#0A1A3A` (`rgb(10, 26, 58)`, `hsl(220, 71%, 13%)`)
  - `brand.blueDeep`: `#16233F` (`rgb(22, 35, 63)`, `hsl(221, 48%, 17%)`)
  - `brand.blueBright` / `blueAccent`: `#1E56CC` (`rgb(30, 86, 204)`, `hsl(221, 74%, 46%)`)
  - Button / Brand Gradient: `linear-gradient` `#14337A` (`rgb(20, 51, 122)`) → `#1E70E0` (`rgb(30, 112, 224)`) (`tokens.ts:74-75`, `login/page.tsx`).
- **Light/Dark Mode:**
  - **Light-mode-first across both apps.** Neither `admin-panel` nor `RepairShopApp` implements a user-facing dark-mode toggle or `prefers-color-scheme: dark` theme override; dark surfaces (`#0F172A`, `#0A1A3A`) are structural chrome regions only (sidebar, login brand panel, mobile floating accents).

### 4.1.4 Contrast Audit (WCAG 2.2 AA / AAA — Computed)

| Foreground → Background | Ratio | WCAG AA Normal (`>=4.5:1`) | WCAG AA Large / UI (`>=3.0:1`) | WCAG AAA (`>=7.0:1`) | Where Used |
|---|---|---|---|---|---|
| `#0F172A` on `#FFFFFF` | **17.85:1** | PASS | PASS | PASS | Primary headings/copy on cards |
| `#475569` on `#FFFFFF` | **7.58:1** | PASS | PASS | PASS | Secondary text on cards |
| `#64748B` on `#FFFFFF` | **4.76:1** | PASS | PASS | FAIL | Muted text on white surface |
| `#64748B` on `#F1F5F9` | **4.34:1** | **FAIL** | PASS | FAIL | Muted labels on table headers / subtle wells |
| `#4F46E5` on `#FFFFFF` | **6.29:1** | PASS | PASS | FAIL | Accent links (`text-admin-accent-text`), Mobile primary CTA bg |
| `#4338CA` on `#FFFFFF` | **7.90:1** | PASS | PASS | PASS | Hover accent links |
| `#FFFFFF` on `#6366F1` | **4.47:1** | **FAIL** (by `0.03`) | PASS | FAIL | Web `Button variant="primary"` normal text (`12–14px`) |
| `#FFFFFF` on `#4F46E5` | **6.29:1** | PASS | PASS | FAIL | Web primary button hover; Mobile `Button` primary fill |
| `#FFFFFF` on `#0F172A` | **17.85:1** | PASS | PASS | PASS | Web Sidebar active/logo text |
| `#94A3B8` on `#0F172A` | **6.96:1** | PASS | PASS | FAIL | Web Sidebar role subtitle; Mobile inactive tab |
| `#D97706` on `#FEF3C7` | **2.86:1** | **FAIL** | **FAIL** | FAIL | `warning` Badge (`Waiting for Materials`, `Medium`/`High` priority) |
| `#0284C7` on `#E0F2FE` | **3.57:1** | **FAIL** | PASS | FAIL | `accent` Badge (`In Progress`) |
| `#059669` on `#D1FAE5` | **3.32:1** | **FAIL** | PASS | FAIL | `success` Badge (`Completed`, `Active`) |
| `#DC2626` on `#FEE2E2` | **3.95:1** | **FAIL** | PASS | FAIL | `danger` Badge & Danger Button (`Not Repairable`, `Urgent`) |
| `#3B5BFF` on `#E0ECFF` | **4.27:1** | **FAIL** | PASS | FAIL | Mobile `Received` badge |
| `#FFFFFF` on `#10B981` | **2.54:1** | **FAIL** | **FAIL** | FAIL | White text on solid `#10B981` success toast/pill |
| `#FFFFFF` on `#EF4444` | **3.76:1** | **FAIL** | PASS | FAIL | White text on solid `#EF4444` error toast/pill |
| `#E2E8F0` on `#FFFFFF` | **1.23:1** | **FAIL** | **FAIL** | — | Input/Card borders (`border-admin-border`) |

### 4.1.5 Rogue / Drifted Colors Outside Main `@theme` / `tokens.ts`
1. **Duplicate Web Constant File (`admin-panel/src/constants/colors.ts`):** Uses Tailwind Gray scale (`#111827`, `#4B5563`, `#9CA3AF`, `#E5E7EB`, `#F9FAFB`) and `#5B4FE9` / `#3B82F6` instead of the Slate/Indigo `globals.css` palette (`#0F172A`, `#475569`, `#64748B`, `#E2E8F0`, `#F8FAFC`, `#6366F1`).
2. **Feedback Portal (`admin-panel/src/app/feedback/**`):** Uses Tailwind `blue-600` (`#2563EB`) instead of `#6366F1` / `#4F46E5`.
3. **Web Job Print & Intake Legacy Accents:** `22` occurrences of `#8A94A6`, plus `#3B6FF0`, `#2D5FD4`, `#F1F3F7`, `#F3F5F9`, `#F8F9FB` hardcoded across print/intake/SVG helpers.
4. **Mobile Inline Hardcoded Hexes:** `#FFFFFF` (75×), `#E2E8F0` (24×), `#CBD5E1` (23×), `#4338CA` (14×), `#047857` (13×), `#B91C1C` (9×), `#25D366` (WhatsApp green 1×), `#CD7F32` (Bronze rank 1×), `#FFF1F2` / `#FECDD3` (1×).

---

## 4.2 Typography

### 4.2.1 Font Loading & Fallbacks
- **Web (`layout.tsx:3-11`, `globals.css:4-5`):**
  - Display / Body: `Inter` via `next/font/google` (`subsets: ['latin']`, `variable: '--font-inter'`, `display: 'swap'`), mapped to `--font-sans`.
  - Mono: `--font-mono: var(--font-jetbrains-mono)` declared in `@theme` (`globals.css:5`), **note:** `--font-jetbrains-mono` is never loaded in `layout.tsx`, so `font-mono` falls back to system monospace (`ui-monospace, SFMono-Regular, Menlo, Monaco, Consolas`).
- **Mobile (`App.tsx:13-19,57`, `tokens.ts:6-11`):**
  - `Inter` via `@expo-google-fonts/inter` (`Inter_400Regular`, `Inter_500Medium`, `Inter_600SemiBold`, `Inter_700Bold`), blocking initial render until fonts resolve or fail (`App.tsx:57`).

### 4.2.2 Type Scale (Exact Source Values)

| Role | Platform | Font Size | Line Height | Weight | Letter Spacing / Transform | Source |
|---|---|---|---|---|---|---|
| Page Title / `display` | Mobile | `28px` | `34px` | `700` (`Inter_700Bold`) | `0` | `tokens.ts:141` |
| Page Title (`h1`) | Web | `20px` (`text-xl`) → `24px` (`sm:text-2xl`) | `28px` → `32px` | `700` | `-0.025em` (`tracking-tight`) | `PageHeader.tsx:14` |
| Section Heading (`h1` mobile) | Mobile | `22px` | `28px` | `700` (`Inter_700Bold`) | `0` | `tokens.ts:142` |
| Card Title / `h2` | Web / Mobile | `18px` (`text-lg` / `h2`) | `28px` web / `24px` mobile | `700` | Web `-0.025em` / Mobile `0` | `Card.tsx:34`, `tokens.ts:143` |
| Sub-heading (`h3`) | Mobile | `16px` | `22px` | `600` (`Inter_600SemiBold`) | `0` | `tokens.ts:144` |
| Body / Input | Web / Mobile | `14px` (`text-sm` / `body`) | `20px` | `400` / `500` / `600` | `0` (`16px !important` on Web `@media (max-width: 768px)` & Mobile Web inputs to prevent iOS zoom!) | `globals.css:205-208`, `App.tsx:28`, `tokens.ts:145-147` |
| Caption / Small UI | Web / Mobile | `12px` (`text-xs` / `caption`) | `16px` | `400` / `500` | `tracking-wide` on `Badge` | `Badge.tsx:24`, `tokens.ts:148` |
| Table Header / Micro Label | Web / Mobile | `11px` (`text-[11px]` / `label`) | `16px` | `600`–`700` | `+0.5px` (`tracking-wider`), `uppercase` | `tokens.ts:149`, `DataTable.tsx` |
| Tiny Caption (`micro`) | Mobile | `10px` | `14px` | `400` | `0` | `tokens.ts:150` |
| KPI Figure (`stat`) | Web / Mobile | `24px`–`30px` (`text-2xl`/`text-3xl`) / `24px` | `30px` | `700` | `tabular-nums` on monetary & metric readouts | `tokens.ts:151`, `StatCard.tsx` |

---

## 4.3 Spacing, Layout & Grid

### 4.3.1 Spacing Scale & Containers
- **Web (`Tailwind v4 4px base`):**
  - Shell content padding: `p-4 lg:p-6` (`16px` mobile/tablet, `24px` desktop `>=1024px`) — `AdminLayout.tsx:85`.
  - Card header/content padding: `p-4` (`16px`), page max-width: `w-full max-w-full` (or `max-w-7xl mx-auto` in `settings/layout.tsx`, `max-w-xl mx-auto` in `feedback/layout.tsx`).
  - Layout breakpoints: `sm: 640px`, `md: 768px`, `lg: 1024px`, `xl: 1280px`, `2xl: 1536px` (standard Tailwind v4).
  - Shell adaptation across breakpoints (`Sidebar.tsx:143-147`):
    - `<768px` (`<md`): Off-canvas slide drawer (`w-60` = `240px`) behind backdrop.
    - `768px–1279px` (`md..lg`, including `1280px @ 125%` zoom = `1024px`): Collapses automatically to **`64px` (`w-16`) icon rail**.
    - `>=1280px` (`xl+`): Expanded **`240px` (`w-60`)** sidebar with user-toggleable collapse to `w-16`.
- **Mobile (`tokens.ts:119-129, 202-205`):**
  - `spacing`: `xxs: 2`, `xs: 4`, `sm: 8`, `md: 12`, `lg: 16`, `xl: 20`, `xxl: 24`, `xxxl: 32`, `base: 16` (unit: px/dp).
  - Bottom tab bar height: `FLAT_TAB_HEIGHT = 60` + `insets.bottom` safe area (`CustomTabBar.tsx:48-63`), scroll clearance constant `NAV_CLEARANCE = 120`.

### 4.3.2 Z-Index Scale (Web)
| Value | Layer | Where Used |
|---|---|---|
| `z-0` | Map tiles / base canvas | `GeofenceMap` container |
| `z-10` | Sticky table headers | `globals.css:150`, `DataTable` |
| `z-20`–`z-30` | Topbar & inline dropdowns | `Topbar.tsx:259` (`z-30`) |
| `z-40` | Mobile sidebar backdrop | `Sidebar.tsx:130` |
| `z-50` | Sidebar drawer, Modals, Confirmation dialogs, Toasts | `Sidebar.tsx:142`, `Modal.tsx` |
| `z-[400]` | Leaflet map floating helper pill | `GeofenceMap.tsx` |
| `z-[9999]` | Address autocomplete dropdown above Leaflet (`400`+) | `GeofenceMap.tsx` |

---

## 4.4 Shape, Depth & Surface
- **Border Radius:**
  - **Web (`globals.css:55-58`):** `--radius-sm: 8px` (buttons `rounded-lg`), `--radius-md: 12px` (cards `rounded-xl`), `--radius-lg: 16px`, `--radius-xl: 20px`, plus `rounded-full` pills (`Badge`), `rounded-md` (`6px`, inputs).
  - **Mobile (`tokens.ts:131-138`):** `sm: 8`, `md: 10`, `card: 12`, `lg: 14`, `sheet: 20`, `pill: 999`.
- **Elevation / Shadows:**
  - **Web (`globals.css:61-63`):**
    - `--shadow-subtle`: `0 1px 3px 0 rgba(0, 0, 0, 0.05)`
    - `--shadow-card`: `0 4px 6px -1px rgba(0, 0, 0, 0.05), 0 2px 4px -2px rgba(0, 0, 0, 0.05)`
    - `--shadow-modal`: `0 20px 25px -5px rgba(0, 0, 0, 0.1), 0 8px 10px -6px rgba(0, 0, 0, 0.1)`
  - **Mobile (`tokens.ts:154-183`):** `card` (`y:2, opacity:0.06, radius:6, elevation:2`), `medium` (`y:4, opacity:0.10, radius:10, elevation:4`), `fab` (`y:3, opacity:0.15, radius:8, elevation:6`), `nav` (`y:4, opacity:0.20, radius:10, elevation:8`), all using `#000000` shadow color.
- **Backdrop Blur:** `backdrop-blur-sm` on mobile drawer backdrop (`Sidebar.tsx:130`) and `backdrop-blur-xs` on map caption pill (`GeofenceMap.tsx`).

---

## 4.5 Iconography & Imagery
- **Icons:** Web uses `lucide-react` `^0.344.0` (standard stroke icons `14px`–`20px`); Mobile uses `lucide-react-native` `^1.23.0` (`14px`–`24px`, `CustomTabBar` `20px–24px`).
- **Brand Assets (`admin-panel/public/`):** `logo.webp`, `logo.png`, `ds-8.webp`, `favicon.ico`, `favicon.png`, `apple-icon.png`, `icon.png`, `letterhead-a4.png` (invoice branding SVG/HTML), `upi-qr.png` (payment QR).
- **Camera / Storage Imagery:** Selfies & job/material photos stored in private buckets/Google Drive and rendered via cached signed URLs (`storageUrlCache.ts`, `expo-image` on mobile).

---

## 4.6 Motion Foundations
- **Web (`globals.css:67-145`):**
  - Utility classes: `.animate-fade-in` (`150ms cubic-bezier(0.16, 1, 0.3, 1)`), `.animate-scale-in` (`150ms cubic-bezier(0.16, 1, 0.3, 1)`), `.animate-slide-in-right` (`250ms cubic-bezier(0.16, 1, 0.3, 1)`), `.skeleton-pulse::after` shimmer (`1.5s infinite linear`).
  - Reduced motion (`globals.css:94-118`): Full `@media (prefers-reduced-motion: reduce)` override forcing `0.01ms` duration/transition, halting `.skeleton-pulse::after`, `.animate-*`, `animate-pulse`, `animate-spin`, and `animate-ping`.
- **Mobile (`tokens.ts:192-197, 207-212`):**
  - `SPRING`: `{ damping: 16, stiffness: 160, mass: 1.0, overshootClamping: true }`.
  - `ANIM`: `duration_fast: 150`, `duration_standard: 250`, `duration_slow: 400`.
  - Reduced-motion compliance on Mobile native `Animated` API needs individual inspection (documented in Phase 5).

---

## 4.7 Other Global Rules
- **Cursors & Scrollbars:** Interactive Web buttons explicitly apply `cursor-pointer` and `active:scale-[0.98]`; `.custom-scrollbar` uses `6px` `#CBD5E1` (hover `#94A3B8`) rounded thumb; number input spinners globally hidden (`globals.css:194-202`).
- **Focus Ring (Web):** `focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-admin-accent focus-visible:ring-offset-2` (`Button.tsx:36`, `Input.tsx:15`).
- **Formatting Conventions:** Currency is strictly Indian Rupee (`₹`, `INR`, 2 decimal places via shared `formatCurrency`), dates/quiet hours strictly `Asia/Kolkata` (`IST`), phone numbers normalized for Indian `+91` / 10-digit mobile.

---

## 4.8 Post-Polish Reconciliation (`ui-polish/gravitas`, `02 Dec 2026`)
- **Single Source of Truth (`packages/shared/src/tokens/tokens.json`):** Mirrored to `RepairShopApp/src/lib/shared/src/tokens/tokens.json`, `ui-ux-discovery/design-tokens.json`, `admin-panel/src/app/globals.css`, and `RepairShopApp/src/tokens.ts`. Deprecated `admin-panel/src/constants/colors.ts` and `admin-panel/src/lib/tokens.ts` deleted (`f9011b8`, `tokensSync.test.ts` PASS).
- **WCAG 2.2 AA Contrast Pairs (`scripts/check-contrast.ts`):** All **18/18** token pairs PASS (`>=4.5:1` text, `>=3.0:1` interactive control borders `#7E8B9E` `3.46:1` / `#4F46E5` accent `6.29:1` with white, `#B45309` warning `4.51:1`, `#15803D` success `4.84:1`, `#0369A1` info `5.17:1`, `#B91C1C` danger `5.30:1`).
- **Zero Raw Hex Literals (`scripts/check-hardcoded-colors.ts`):** `0` hardcoded UI hex literals remain across Web, Mobile, and Shared source (`b9dd4fc`, `12d0134`).
- **Viewport & Font Fixes:** Removed `maximumScale: 1` from `admin-panel/src/app/layout.tsx` (allowing pinch-to-zoom while keeping `16px` mobile inputs to avoid iOS Safari auto-zoom), removed `--font-jetbrains-mono` dead mapping from `globals.css`, and unblocked initial render in `RepairShopApp/App.tsx` while `Inter` loads (`6ee074b`).
