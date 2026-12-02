# Phase 9 — Appendices, Keyframes, Live Verification Log & UNVERIFIED Register

---

## Appendix A — All `@keyframes` Source Definitions (`admin-panel/src/app/globals.css`)

```css
/* Lines 67-91 of admin-panel/src/app/globals.css */
@keyframes fade-in {
  from { opacity: 0; }
  to   { opacity: 1; }
}

@keyframes scale-in {
  from { opacity: 0; transform: scale(0.96); }
  to   { opacity: 1; transform: scale(1); }
}

@keyframes slide-in-right {
  from { transform: translateX(100%); }
  to   { transform: translateX(0); }
}

@keyframes shimmer {
  0% { transform: translateX(-100%); }
  100% { transform: translateX(100%); }
}

@keyframes shake {
  0%, 100% { transform: translateX(0); }
  20%, 60% { transform: translateX(-8px); }
  40%, 80% { transform: translateX(8px); }
}
```

---

## Appendix B — Live Chrome Inspection Log (`http://localhost:3000`)

- **Browser Engine:** System Chrome (`C:\Program Files\Google\Chrome\Application\chrome.exe`) driven via Playwright (`.../scratch/probe_public.js`).
- **Viewports Checked:** Desktop (`1440×900`), Tablet (`768×1024`), Mobile (`390×844`).
- **Artifacts Saved (in session scratch folder):**
  - Metrics JSON: `live_public_metrics.json`
  - Screenshots: `login_desktop.png`, `login_tablet.png`, `login_mobile.png`, `feedback_desktop.png`, `feedback_tablet.png`, `feedback_mobile.png`, `reset_password_desktop.png`, `reset_password_tablet.png`, `reset_password_mobile.png`.
- **Recorded Observations:**
  - `/login` rendered natively across all 3 viewports with zero horizontal overflow (`scrollW === clientW`), `h1` `"Welcome Back!"` (`26px` desktop/tablet -> `24px` mobile, `rgb(22, 35, 63)`), `Username / Email` input (`14px` / `50px` desktop -> `16px` / `52.8px` tablet & mobile), password toggle button (`27×27px`).
  - `/feedback/probe-invalid-token` & `/reset-password` both redirected to `/login` unauthenticated due to `AuthContext.tsx:55-57,98-100`.

---

## Appendix C — `UNVERIFIED` Register (Explicit Gaps & Limitations)

Per **Master Prompt Section 2 Rule 1** and confirmed scope (**A3: Codebase + Public Chrome only**):

| Scope / Item | Verification Status | Reason & Source Used Instead |
|---|---|---|
| **Web Authenticated Routes (`W4`–`W25`)** (`/` through `/settings/whatsapp`) | `UNVERIFIED` (Runtime DOM / computed pixels) | Require authenticated Supabase Admin/Receptionist session; documented exhaustively from TypeScript/JSX source, CSS classes, `globals.css`, and static contrast math + user-supplied screenshots (`media_1796168848031_5a07798c.jpg` for `/settings/geofence`). |
| **Web `/feedback/[token]` & `/reset-password` Runtime Computed Pixels** | `UNVERIFIED` (Runtime DOM when unauthenticated) | Redirected to `/login` by `AuthContext.tsx` bug during unauthenticated Chrome probe; UI verified from `feedback/[token]/page.tsx`, `reset-password/page.tsx`, and user screenshot (`media_1796169286640_a03dd97f.jpg`). |
| **Web `animate-[scan_2s_ease-in-out_infinite]`** (`CameraBarcodeScannerModal.tsx:244`) | `UNVERIFIED` (Keyframes in CSS) | Keyframe `@keyframes scan` was not found in `globals.css`; utility class exists in TSX (`CameraBarcodeScannerModal.tsx:244`), meaning the animation only plays if defined at Tailwind/plugin build level or fails silently. |
| **Mobile App Native Android/iOS Runtime (`M1`–`M38`)** | `UNVERIFIED` (Device runtime pixels) | React Native APK/device harness outside Chrome probe; documented from `tokens.ts`, `StyleSheet.create`, Reanimated worklets, and user-supplied Android screenshot (`media_1796168278171_e6c4832b.jpg` for `UpdateWorkScreen`). |

---

## Appendix D — Domain Glossary

- **Job (`jobs`):** A customer device repair ticket identified by server-generated sequence code `DS-YYYY-NNNN` (`generate_job_code()` RPC). Types: `In-Shop` vs `Onsite`.
- **Material Allotment (`material_allotments` / `job_materials`):** Spare parts issued to technicians for field/shop jobs, tracked until used or returned (`return_allocated_material`).
- **Onsite Completion PIN:** 6-digit OTP sent to customer WhatsApp via `onsite-completion-pin` Edge Function after departure selfie, required before an Onsite job can transition to `Completed` (unless overridden by Admin with audit reason).
- **GST Tax Regimes:** `intra_state` (splits tax 50/50 into `CGST` + `SGST`) vs `inter_state` (`IGST`), supporting both `exclusive` and `inclusive` per-line pricing.
- **Baileys WhatsApp Gateway:** Persistent external Node/Socket.IO WhatsApp Web worker polling the PostgreSQL `whatsapp_messages` outbox table, managed from `W25 /settings/whatsapp`.
