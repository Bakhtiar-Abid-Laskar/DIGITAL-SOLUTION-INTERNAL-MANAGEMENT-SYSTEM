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
