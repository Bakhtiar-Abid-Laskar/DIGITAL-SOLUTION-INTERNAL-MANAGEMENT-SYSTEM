# UI Polish & Gravitas Standardization Changelog

Branch: `ui-polish/gravitas`  
Base Reference: `ui-ux-discovery/01–09` & `ui-ux-discovery/design-tokens.json`

---

## Baseline Snapshot (Phase A — Pre-Fix)

- **Branch:** `ui-polish/gravitas` (branched from `master`)
- **Web TypeScript (`admin-panel` `npx tsc --noEmit`):** PASS (`exit 0`)
- **Web ESLint (`admin-panel` `npm run lint`):** FAIL pre-existing (`429` problems: `311` errors, `118` warnings — primarily `@typescript-eslint/no-explicit-any` and `react-hooks/set-state-in-effect` across existing modules)
- **Web Jest (`admin-panel` `npx jest`):** `15/16` suites passed (`130/131` tests passed; pre-existing failure in `src/lib/billing.test.ts` expected `894`, received `890`)
- **Mobile Lint + TypeScript (`RepairShopApp` `npm run lint`):** PASS (`0` errors, `33` pre-existing exhaustive-deps warnings)
- **Live `/login` Screenshots (`1440px`, `768px`, `390px`):** Archived into `ui-ux-discovery/evidence/before/` (`login_desktop.png`, `login_tablet.png`, `login_mobile.png`); verified zero horizontal overflow on `/login`, while `/feedback/<token>` and `/reset-password` redirected to `/login` when unauthenticated (**ISS-01**).
- **Automated UI Guard Scripts (`npm run check:ui`):**
  - `scripts/check-contrast.ts`: **9/12 pairs FAIL** (`4.34:1` muted on subtle, `4.47:1` `#6366F1` button, `2.86:1`–`3.95:1` badges, `2.54:1`/`3.76:1` toast pills, `1.23:1` `#E2E8F0` border)
  - `scripts/check-hardcoded-colors.ts`: **53 files, 656 raw hex occurrences** outside token/print files
  - `scripts/check-touch-targets.ts`: Flagged sub-`44px` interactive targets across Web & Mobile (`h-7`, `h-8 w-8`, `<44dp` RN button/chip styles)

---

## Change Entries

### Phase B — Public Route Whitelisting (`ISS-01`, Critical)
- **Files Changed:** `admin-panel/src/lib/publicRoutes.ts`, `admin-panel/src/lib/publicRoutes.test.ts`, `admin-panel/src/context/AuthContext.tsx`
- **Before / After:** Unauthenticated requests to `/feedback/[token]` and `/reset-password` previously redirected to `/login`. Extracted `isPublicRoute` + `hasRecoveryTokenInUrl` + `shouldRedirectUnauthenticated` helper whitelisting `/login`, `/reset-password`, `/feedback/*`, `/api/*`, and URL recovery callbacks (`?code=`, `#access_token=`, `type=recovery`).
- **Verification:**
  - `npx jest src/lib/publicRoutes.test.ts`: `3/3` passed.
  - `npx tsc --noEmit`: `exit 0`.
  - Live Chrome Playwright (`1440px`, `768px`, `390px`): `/login`, `/feedback/probe-invalid-token`, `/reset-password`, and `/reset-password?code=dummy-token` all remained on their expected paths (`stayedOnRoute: true`) with `overflowX: false`; evidence saved in `ui-ux-discovery/evidence/phase-b/`.
