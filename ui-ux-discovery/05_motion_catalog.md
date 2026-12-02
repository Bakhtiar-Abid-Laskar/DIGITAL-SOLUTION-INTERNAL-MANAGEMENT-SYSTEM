# Phase 5 — Animation & Motion Catalog (Web & Mobile)

> **Evidence Rule:** Every keyframe, utility class, easing curve, spring constant, and file path below was verified by full grep (`transition|animation|@keyframes|animate-|Animated.|withSpring|withTiming|withRepeat|FadeIn|LayoutAnimation|IntersectionObserver|gsap|lottie|prefers-reduced-motion|ReducedMotion`) and targeted file reads in this session. Zero third-party motion libraries (`gsap`, `lottie`, `framer-motion`, `IntersectionObserver`) are used in either app.

---

## 1. Web Motion Inventory (`admin-panel/src`)

### 1.1 Global CSS Keyframes & Utilities (`globals.css`)

Source: [`admin-panel/src/app/globals.css:67-145`](file:///d:/Digital%20Solution/admin-panel/src/app/globals.css#L67-L145)

| Utility / Keyframe | Definition (`From -> To`) | Duration | Easing | Fill Mode / Loop | Compositor Safe? | Where Used |
|---|---|---|---|---|---|---|
| `.animate-fade-in` / `@keyframes fade-in` | `opacity: 0` -> `opacity: 1` | `150ms` | `cubic-bezier(0.16, 1, 0.3, 1)` | `both` (once) | Yes (`opacity`) | `ConfirmationModal` backdrop, `StaffAttendanceDrawer` backdrop (`L108`) & lightbox (`L353`), `CameraBarcodeScannerModal` (`L183`), `LoadingState` (`L27`), `/jobs` active filter bar (`L588`), `/sales/new` completion screen (`L483`) & search popover (`L703`) |
| `.animate-scale-in` / `@keyframes scale-in` | `opacity: 0; transform: scale(0.96)` -> `opacity: 1; transform: scale(1)` | `150ms` | `cubic-bezier(0.16, 1, 0.3, 1)` | `both` (once) | Yes (`opacity`, `transform`) | `Modal`, `ConfirmationModal`, `PrintProgressModal` (`L30`), `Toast` (`L52`), `InventoryFormModal` (`L137`) |
| `.animate-slide-in-right` / `@keyframes slide-in-right` | `transform: translateX(100%)` -> `transform: translateX(0)` | `250ms` | `cubic-bezier(0.16, 1, 0.3, 1)` | `both` (once) | Yes (`transform`) | `StaffAttendanceDrawer` right panel, mobile drawer patterns |
| `.skeleton-pulse::after` / `@keyframes shimmer` | `transform: translateX(-100%)` -> `translateX(100%)` | `1500ms` (`1.5s`) | `linear` | `infinite` | Yes (`transform`) | `Skeleton.tsx` (`TableSkeleton`, `DataTableSkeleton`, `CardSkeleton`), `/reports` (`L450, L627, L630`), `/salary` (`L60`) |
| `@keyframes shake` (`animate-[shake_0.4s_ease-in-out]`) | `0%/100%: 0`, `20%/60%: -8px`, `40%/80%: +8px` | `400ms` (`0.4s`) | `ease-in-out` | `1` (on invalid submit) | Yes (`transform`) | `/login` auth card shake (`login/page.tsx:243`) |
| `animate-[scan_2s_ease-in-out_infinite]` | Scanner laser horizontal line sweep | `2000ms` (`2s`) | `ease-in-out` | `infinite` | Code-defined (`CameraBarcodeScannerModal.tsx:244`) | Barcode laser beam (`h-0.5 bg-admin-brand shadow-[0_0_8px_#3b82f6]`) inside scanner viewfinder |
| Tailwind `animate-pulse` | Built-in `opacity: 1 -> 0.5 -> 1` | `2000ms` | `cubic-bezier(0.4, 0, 0.6, 1)` | `infinite` | Yes (`opacity`) | Dynamic chart placeholders (`/`, `/reports`, `/customers`, `/settings/geofence`), `/feedback/[token]` loading card (`L218`), `/sales/new` `"Auto-calc"` dot (`L862`), `PrintProgressModal` printer icon (`L48`) |
| Tailwind `animate-spin` | Built-in `rotate(0deg -> 360deg)` | `1000ms` | `linear` | `infinite` | Yes (`transform`) | `Button` (`isLoading` `Loader2`), `/reset-password` (`L178, L315`), `CustomerLedgerTab` (`L629`), `CustomerTypeahead` (`L157`) |

### 1.2 Web JS & Micro-Interaction Transitions

- **`useCountUp` Hook ([`admin-panel/src/hooks/useCountUp.ts`](file:///d:/Digital%20Solution/admin-panel/src/hooks/useCountUp.ts)):**
  - Trigger: Numeric value change in `StatCard`.
  - Engine: `requestAnimationFrame`, default `duration = 350ms`.
  - Easing: Cubic ease-out `1 - Math.pow(1 - progress, 3)` rounding via `Math.round`.
  - **Reduced-Motion Gap:** Does **not** inspect `window.matchMedia('(prefers-reduced-motion: reduce)').matches` before animating numbers in JS.
- **Hover / Focus Micro-Transitions (Tailwind CSS):**
  - `/login` service chips (`login/page.tsx:320`): `transition-transform hover:-translate-y...`
  - `/settings` module cards (`settings/page.tsx:311, 351`): Arrow icon `group-hover:translate-x-0.5 transition-all`
  - `/settings/whatsapp` switches (`settings/whatsapp/page.tsx:630, 636, 1086, 1092`): Track `transition-colors duration-200`, Thumb `transform rounded-full ... transition duration-200` sliding `translate-x-0` <-> `translate-x-5` (`20px`).

### 1.3 Web Reduced Motion Compliance (`globals.css:93-118`)

- Strong global safeguard declared inside `@media (prefers-reduced-motion: reduce)`:
  - Sets `animation-duration: 0.01ms !important`, `animation-iteration-count: 1 !important`, `transition-duration: 0.01ms !important`, `scroll-behavior: auto !important` on `*, *::before, *::after`.
  - Hides `.skeleton-pulse::after` shimmer overlay.
  - Disables `.animate-fade-in`, `.animate-scale-in`, `.animate-slide-in-right`, `.animate-pulse`, `.animate-spin`, `.animate-ping` (`animation: none !important; transform: none !important; opacity: 1 !important`).
  - Only gap: JS-driven `useCountUp` (`requestAnimationFrame`) in `StatCard`.

---

## 2. Mobile Motion Inventory (`RepairShopApp/src`)

### 2.1 Motion Foundations (`tokens.ts:192-212`)

- **Shared `SPRING` Config (`tokens.ts:192-197`):**
  - `damping: 16`, `stiffness: 160`, `mass: 1.0`, `overshootClamping: true` (snappy zero-bounce spring).
- **Duration Constants (`tokens.ts:207-212`, `ANIM`):**
  - `duration_fast: 150`ms, `duration_standard: 250`ms, `duration_slow: 400`ms.

### 2.2 Reanimated (`react-native-reanimated`) & RN `Animated` Catalog

| Component / Screen | Trigger | Animated Properties | Timing / Spring Config | UI-Thread / Worklet? | File Reference |
|---|---|---|---|---|---|
| **`BottomSheet`** | `visible` prop + swipe drag | `translateY` (`screenHeight -> 0`), backdrop `opacity` (`0 -> 0.4`), plus live `PanResponder` `dragY` | **Sheet:** `withSpring(..., { damping: 26, stiffness: 400, overshootClamping: true })` **Backdrop:** `withTiming(0.4, 300ms)` open / `withTiming(0, 250ms)` close + `RNAnimated.spring(dragY, { useNativeDriver: true, damping: 26, stiffness: 400 })` on cancelled drag (`>= 100px` or `vy > 500` dismisses) | Reanimated worklet + RN `useNativeDriver: true` | [`BottomSheet.tsx:44-95`](file:///d:/Digital%20Solution/RepairShopApp/src/components/common/BottomSheet.tsx#L44-L95) |
| **`ModalShell`** | `visible` prop | Backdrop `opacity` (`0 -> 1`), Sheet `translateY` (`height -> 0`) | `translateY`: `withSpring(..., SPRING)`; `opacity`: `withSpring(1, { damping: 20, stiffness: 150, overshootClamping: true })` | Yes (Reanimated worklet) | [`ModalShell.tsx:24-38`](file:///d:/Digital%20Solution/RepairShopApp/src/components/common/ModalShell.tsx#L24-L38) |
| **`Button`** | `onPressIn` / `onPressOut` | `transform: [{ scale }]` (`1 <-> 0.96`) | `withSpring(0.96, SPRING)` -> `withSpring(1, SPRING)` | Yes (Reanimated worklet) | [`Button.tsx:30-40`](file:///d:/Digital%20Solution/RepairShopApp/src/components/common/Button.tsx#L30-L40) |
| **`JobCard` & `RoleDashboard` Tiles** | Mount + `onPressIn`/`onPressOut` | List stagger `FadeInDown`, press `scale` (`1 <-> 0.97`) | `entering={FadeInDown.delay(index * 50).duration(250)}`; press `withSpring(0.97, SPRING)` | Yes (Reanimated layout + worklet) | [`JobCard.tsx:52-61,142`](file:///d:/Digital%20Solution/RepairShopApp/src/components/jobs/JobCard.tsx#L52-L61), [`RoleDashboard.tsx:56-64`](file:///d:/Digital%20Solution/RepairShopApp/src/components/shared/RoleDashboard.tsx#L56-L64) |
| **`PriorityBadge` (`Urgent`)** | Continuous loop when Urgent | `transform: [{ scale }]` (`1 <-> 1.06`) | `withRepeat(withSequence(withTiming(1.06, 700ms ease-in-out), withTiming(1, 700ms ease-in-out)), -1)` | Yes | [`PriorityBadge.tsx:36-50`](file:///d:/Digital%20Solution/RepairShopApp/src/components/jobs/PriorityBadge.tsx#L36-L50) |
| **`StatusBadge`** | `status` color change | `backgroundColor` | `withTiming(bg, { duration: 400 })` (note: color interpolation runs via Reanimated style) | Reanimated worklet (color prop) | [`StatusBadge.tsx:50`](file:///d:/Digital%20Solution/RepairShopApp/src/components/jobs/StatusBadge.tsx#L50) |
| **`SkeletonCard`** | Loading shimmer | `translateX` (`0 -> screenWidth`) | `withRepeat(withTiming(screenWidth, { duration: 1500, easing: Easing.linear }), -1)` | Yes | [`SkeletonCard.tsx:19-27`](file:///d:/Digital%20Solution/RepairShopApp/src/components/common/SkeletonCard.tsx#L19-L27) |
| **`Toast`** | Show / Auto-dismiss | `translateY` (`-120 -> insets.top + 12`), `opacity` (`0 <-> 1`) | Enter: `withSpring(insets.top + spacing.md, SPRING)` + `withTiming(1, 200ms)`; Exit: `withTiming(-120, 250ms)` + `withTiming(0, 200ms)` | Yes | [`Toast.tsx:36-60`](file:///d:/Digital%20Solution/RepairShopApp/src/components/common/Toast.tsx#L36-L60) |
| **`PdfProgressModal`** | Visible + progress % | Card `scale` (`0.92 -> 1`), card `opacity`, progress bar width/value | Open: `withSpring(1, SPRING)` + `withTiming(1, 200ms)`; Close: `withTiming(0.92, 150ms)` + `withTiming(0, 150ms)`; progress bar animated via `animatedPercent` | Yes | [`PdfProgressModal.tsx:36-53`](file:///d:/Digital%20Solution/RepairShopApp/src/components/common/PdfProgressModal.tsx#L36-L53) |
| **`LoadingState`** | Mount | Container fade-in | `FadeIn.duration(300)` | Yes | [`LoadingState.tsx:12`](file:///d:/Digital%20Solution/RepairShopApp/src/components/common/LoadingState.tsx#L12) |
| **Workflow Banners & Success** | Mount | Slide-up fade (`ArrivalSelfieBanner`, `CompletionSelfieBanner`, `JobDetailShell`, `JobAssignmentScreen`) | `FadeInUp.springify()` (`Banners`), `FadeInUp.duration(300)` (`JobDetailShell` feedbackStrip) | Yes | [`ArrivalSelfieBanner.tsx:14`](file:///d:/Digital%20Solution/RepairShopApp/src/components/work/ArrivalSelfieBanner.tsx#L14) |
| **`LoginScreen`** | Mount, focus, error | Logo `FadeIn(500ms)`, Card `FadeInDown(450ms)`, Input focus `borderColor` (`withTiming(..., 150ms)`), Invalid error horizontal shake | Shake: `withTiming(-10, 60ms)` -> `withRepeat(withTiming(10, 80ms), 3, true)` -> `withTiming(0, 60ms)` | `FadeInDown`, `translateX` on UI thread (`borderColor` updates color) | [`LoginScreen.tsx:128-130,258,304,329`](file:///d:/Digital%20Solution/RepairShopApp/src/screens/auth/LoginScreen.tsx#L128-L130) |
| **Expo Image Crossfades** | Image load | Image opacity fade | `transition={200}` (`PurchaseDetailModalMobile:277`, `PurchaseIntakeModalMobile:538`, `ProfileInfoCard:54`, `RoleDashboard:186`) | Native image view | Multiple components |
| **Native RN `Modal` Transitions** | Modal presentation | `animationType="slide"` (pickers/forms: `PurchaseIntake`, `PurchaseDetail`, `SerialSelection`, `TechnicianPicker`, `SelfieCapture`, `CameraBarcode`, `Customers`, `PendingPayments`) / `animationType="fade"` (`Attendance`, `Dropdown`, `PhotoPicker`, `ToastContext`) / `animationType="none"` (`BottomSheet`, `ModalShell`) | OS-native sheet/fade timing | Native platform modal driver | Screens & modals |

### 2.3 Mobile Reduced Motion Audit

- **Original Finding (`MOD-01`, Fixed in `f22cc80`):** `RepairShopApp/src` previously had zero reduced-motion listeners.

---

## 3. Post-Polish Motion & Reduced-Motion Reconciliation (`02 Dec 2026`, `6ee074b`, `12d0134`, `f22cc80`)

- **Web (`useCountUp.ts`, `globals.css`, `login/page.tsx`, `NotificationsDropdown.tsx`, POS `"Auto-calc"`):**
  - Added `prefers-reduced-motion: reduce` check to `admin-panel/src/hooks/useCountUp.ts` (snaps directly to `numericTarget`).
  - Verified live in Playwright with `reducedMotion: 'reduce'`: computed `animationDuration` resolves to `1e-05s` (`0.01ms`).
  - Removed `/login` error shake loop & hover lifts, `NotificationsDropdown` pulsing dot, POS `"Auto-calc"` pulsing dot, and `Button` scale bounce.
- **Mobile (`RepairShopApp/src/hooks/useReducedMotion.ts`, `PriorityBadge`, `StatusBadge`, `Button`, `BottomSheet`, `ModalShell`, `Toast`, `PdfProgressModal`, `SkeletonCard`, `LoadingState`, `JobCard`, `JobDetailShell`, `ArrivalSelfieBanner`, `CompletionSelfieBanner`, `RoleDashboard`, `LoginScreen`):**
  - Created `useReducedMotion()` combining Reanimated `useReducedMotion()` + `AccessibilityInfo.isReduceMotionEnabled()` listener.
  - Eliminated infinite Urgent pulse (`PriorityBadge`), 400ms badge color tween (`StatusBadge`), `.springify()` / `withSpring` entrance scale bounce (`PdfProgressModal`, `BottomSheet`, `ModalShell`, `Toast`, `ArrivalSelfieBanner`, `CompletionSelfieBanner`), login error shake (`LoginScreen`), and card/tile spring bounce (`Button`, `JobCard`, `RoleDashboard`).
  - Wired `useReducedMotion()` so shimmers collapse to static blocks, enter transitions collapse to `undefined`, and overlays snap cleanly when OS reduced motion is active.
