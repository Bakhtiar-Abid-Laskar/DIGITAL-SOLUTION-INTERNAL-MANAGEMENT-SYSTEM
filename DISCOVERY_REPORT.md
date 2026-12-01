# `wa-gateway` Discovery & Oracle Cloud Migration Audit Report

**Audit Date:** 2026-12-01  
**Mode:** Read-only code & infrastructure discovery (no existing files modified; no secrets printed)  
**Target Migration:** Railway (US-East / Singapore container) → Self-managed Oracle Cloud Always Free Ubuntu VM (Docker, ARM64 `aarch64` A1 or AMD `x86_64` Micro)

---

## 1. Executive Summary

`wa-gateway` is a single-process Node.js 22 + TypeScript service (`wa-gateway/package.json`, `wa-gateway/Dockerfile`) that maintains one in-memory `@whiskeysockets/baileys@^7.0.0-rc14` WhatsApp WebSocket session (`DEFAULT_TENANT_ID = 'default'`), drains a Postgres-backed outbox (`public.whatsapp_messages`), and renders A4 tax-invoice PDFs via headless Chromium (`puppeteer-core`). Because both Baileys Signal session memory and Chromium PDF rendering live in this single container, migrating cleanly requires **strictly zero overlap** between the Railway and Oracle instances during cutover and **at least 2 GB+ RAM** (making Oracle ARM A1 2 OCPU / 12 GB a clear **GO** and Oracle AMD Micro 1 GB a **NO-GO** while Chromium stays in-process).

### Verification of Prompt Context Claims

| Prompt Context Claim | Verdict | Code Evidence & Nuance |
|---|---|---|
| Single-instance Node.js 22 + TS service from `wa-gateway/Dockerfile`, port `4000`, persistent disk `/data/.wa_sessions` | **Confirmed** | Base `node:22-alpine` (`wa-gateway/Dockerfile:1,12`), `PORT || 4000` (`wa-gateway/src/server.ts:9`), `WA_SESSIONS_DIR || '/data/.wa_sessions'` (`wa-gateway/src/server.ts:14`). Volume is external (Railway `VOLUME` line was removed from Dockerfile at `wa-gateway/Dockerfile:33-35`). |
| Admin API `/health`, `/status`, `/connect`, `/pair-code`, `/send`, `/disconnect`, protected by `x-gateway-secret` | **Partially Accurate** | `/status`, `/connect`, `/pair-code`, `/send`, `/disconnect` require `x-gateway-secret` (`wa-gateway/src/server.ts:67-140`). **`/health` is unauthenticated** (`wa-gateway/src/server.ts:66-72`). Socket.IO authenticates via **Supabase Admin JWT**, not `x-gateway-secret` (`wa-gateway/src/socket.ts:17-33,80-89`). |
| Polls `public.whatsapp_messages` via `claim_whatsapp_outbox`, 3–8s delay, 10 PM–7 AM IST quiet hours, daily cap, backoff retries | **Confirmed (with nuance)** | Polls every `2500ms` idle (`wa-gateway/src/outbox.ts:12`), `3000-8000ms` post-send delay (`outbox.ts:58-60,181`). Quiet hours defer **only `PAYMENT_PENDING` and `REVIEW_REQUEST`** (`outbox.ts:13,40-55`); urgent messages send 24/7. Daily cap (`WA_MAX_DAILY_SENDS || 500`, `outbox.ts:15,137-148`) + exponential backoff (`30s * 2^(attempts-1)` capped at `30m`, `outbox.ts:62-65`). |
| Renders PDFs (`pdf.ts`) with Chromium via `puppeteer-core`, stores in private `invoice-pdfs`, attaches to `INVOICE_PDF` | **Confirmed (with nuance)** | `generateAndStoreInvoicePdf` calls `generate-invoice` Edge Function (`wa-gateway/src/pdf.ts:110-124`), launches Chromium per PDF (`pdf.ts:41-62`), uploads to `invoice-pdfs` (`pdf.ts:145-150`), and attaches an in-memory `Buffer` directly (`outbox.ts:205-231`), while also saving `storage_bucket`, `storage_path`, and a `300s` signed URL (`outbox.ts:232-242`). Note: `generate-invoice` also performs a Google Drive HTML upload side effect (`supabase/functions/generate-invoice/index.ts:351-401`). |
| Railway hosts only `wa-gateway` | **Confirmed in Repo Config** | Only `wa-gateway` has a `Dockerfile`; web has `vercel.json` and `admin-panel/next.config.ts`; mobile uses Expo/EAS (`eas.json`). |

---

## 2. Architecture Diagram

```mermaid
flowchart LR
  subgraph Vercel["Vercel (admin-panel Next.js)"]
    UI["/settings/whatsapp\n& WhatsAppStatusBanner"]
    Proxy["/api/whatsapp/*\n(waGatewayServer.ts)"]
  end

  subgraph Supabase["Supabase (sssdjuxbelektszepikt)"]
    Auth["Supabase Auth (JWT)"]
    DB[("Postgres\nwhatsapp_messages\nwhatsapp_settings\ninvoices / jobs / sales")]
    Edge["Edge Functions\nnotify-on-job-created\nnotify-on-status-change\nnotify-on-finance-event\ngenerate-invoice"]
    Bucket[("Private Storage\ninvoice-pdfs")]
    DB -->|"pg_net triggers"| Edge
    Edge -->|"queueCustomerWhatsApp"| DB
  end

  subgraph GatewayHost["wa-gateway Container (Railway -> Oracle VM)"]
    Express["Express HTTP (:4000)\n/health, /status, /connect\n/pair-code, /send, /disconnect"]
    SIO["Socket.IO\nroom: tenant:default"]
    WA["WhatsAppService\n(@whiskeysockets/baileys v7)"]
    Worker["OutboxWorker\n(2.5s poll, 3-8s pace,\n10PM-7AM IST quiet, 500/d cap)"]
    PDF["pdf.ts\npuppeteer-core + Chromium"]
    Disk[("/data/.wa_sessions\nsession_default/creds.json")]
    Express --> WA
    SIO --> WA
    WA <--> Disk
    Worker --> WA
    Worker --> PDF
  end

  WAWeb["WhatsApp Web Servers\n(Noise / WebSocket)"]

  UI -->|"Bearer JWT + HTTP"| Proxy
  Proxy -->|"x-gateway-secret + HTTPS"| Express
  UI <-->|"WSS Socket.IO\n(optional NEXT_PUBLIC_WA_GATEWAY_URL)"| SIO
  SIO -->|"Verify Admin JWT"| Auth
  Worker <-->|"service_role RPC / Updates"| DB
  PDF -->|"Bearer service_role"| Edge
  PDF -->|"Upload / Signed URL"| Bucket
  WA <-->|"Encrypted E2EE WS"| WAWeb
```

---

## 3. Repository Structure, Build & Runtime Compatibility

### 3.1 File & Config Inventory (Step 0)

- **Repo Root (`d:\Digital Solution`):** NPM workspace (`package.json:1-25`, workspaces `["admin-panel", "packages/*"]` — note `wa-gateway` is intentionally **excluded** from root workspaces and keeps its own lockfile `wa-gateway/package-lock.json`).
- **Infra / CI Files:**
  - `.github/workflows/ci.yml:1-59` — runs `tsc` + `jest` for `admin-panel` and `tsc` for `RepairShopApp`; does **not** build or test `wa-gateway`.
  - `vercel.json`, `RepairShopApp/vercel.json`, `eas.json` — no `railway.json`, `railway.toml`, `docker-compose.yml`, `.dockerignore`, `Procfile`, or `nixpacks.toml` exist anywhere in the repo.
- **`wa-gateway/` File Tree:**
  - `wa-gateway/package.json:1-30` (`"type": "module"`, Node scripts `build: tsc`, `start: node dist/server.js`, `typecheck: tsc --noEmit`; no `"engines"` field).
  - `wa-gateway/tsconfig.json:1-17` (`target: ES2022`, `module: NodeNext`, `strict: true`, `outDir: ./dist`).
  - `wa-gateway/Dockerfile:1-37`
  - `wa-gateway/.gitignore:1-5` (ignores `node_modules/`, `dist/`, `.env`, `.wa_sessions/`, `*.log`).
  - `wa-gateway/.env.example:1-6`
  - `wa-gateway/README.md:1-52`
  - `wa-gateway/src/server.ts` (171 lines), `session.ts` (713 lines), `outbox.ts` (368 lines), `pdf.ts` (194 lines), `socket.ts` (110 lines), `helpers.ts` (135 lines).

### 3.2 Dockerfile, Architecture (`linux/arm64`) & Footprint Analysis (Step 1)

1. **Docker Build (`wa-gateway/Dockerfile:1-37`):**
   - Multi-stage Alpine build using `FROM node:22-alpine` (`lines 1,12`).
   - Runner installs system Chromium + graphics/font libraries via `apk add --no-cache chromium nss freetype harfbuzz ca-certificates ttf-freefont` (`lines 20-26`) and sets `ENV PUPPETEER_SKIP_CHROMIUM_DOWNLOAD=true` + `ENV PUPPETEER_EXECUTABLE_PATH=/usr/bin/chromium-browser` (`lines 17-18`).
   - Runs `npm ci --omit=dev` (`line 29`), creates `/data/.wa_sessions` (`line 33`), `EXPOSE 4000` (`line 36`), `CMD ["node", "dist/server.js"]` (`line 37`).
   - **Gaps in Dockerfile:**
     - No `USER` directive — runs as **`root`** inside the container (`line 12-37`), which requires `--no-sandbox` for Chromium (`wa-gateway/src/pdf.ts:46`).
     - No `.dockerignore` in `wa-gateway/` — `docker build` context uploads `wa-gateway/node_modules`, `dist/`, and any local `.wa_sessions`/`.env` unless `.dockerignore` is added (`COPY src ./src` is safe, but build context transfer is bloated).
     - No `HEALTHCHECK` instruction in Dockerfile.
     - No Railway-only environment dependencies: `PORT` defaults to `4000` (`server.ts:9`); `RAILWAY_GIT_COMMIT_SHA` (`server.ts:70`) is optional and returns `null` when absent.

2. **`linux/arm64` Compatibility Verdict:**
   - **JS/NPM dependencies:** Verified in `wa-gateway/package-lock.json` that `whatsapp-rust-bridge` (`0.5.4`, line 3175) is pure Rust-compiled **WebAssembly + JS** (`node_modules/whatsapp-rust-bridge/package.json`: *"powered by Rust and WebAssembly"*, `files: ["dist/index.js", "pkg/whatsapp_rust_bridge.d.ts"]`). `@whiskeysockets/baileys` (`line 1241`) and `protobufjs` (`line 2477`) have `"hasInstallScript": true`, and `sharp` (`0.35.6`, `line 2740`) is marked `"peer": true` + `optionalDependencies` (`line 2757`, includes `@img/sharp-libvips-linux-arm64` at `line 418`, though Alpine musl prebuilts are not listed separately — npm skips failed optional peer deps or falls back to `@img/sharp-wasm32`).
   - **Chromium on Alpine ARM64:** Alpine Linux's `chromium` package builds for `aarch64`, placing `/usr/bin/chromium-browser`. Exact runtime execution on `node:22-alpine` `linux/arm64` is **`UNVERIFIED`** locally (audited on Windows x64), and Alpine Chromium can occasionally hit musl/seccomp issues on ARM64; **Debian (`node:22-bookworm-slim` + `apt-get install chromium fonts-noto-core fonts-noto-extra`) is safer on ARM64**.

3. **Font & Rupee Glyph (`₹`) / Devanagari Support:**
   - `svgTemplate.ts:772` specifies `font-family: 'Inter', 'Roboto', 'Noto Sans', 'Segoe UI', Arial, sans-serif;` and `svgTemplate.ts:57` formats amounts with `RUPEE = '\u20B9'`.
   - `wa-gateway/Dockerfile:26` installs only `ttf-freefont`. None of Inter/Roboto/Noto Sans are installed. Whether Alpine's `ttf-freefont` renders Devanagari cleanly (and matches SVG metric assumptions at `svgTemplate.ts:146-152`) on Alpine is **`UNVERIFIED`**; installing `font-noto` / `font-noto-devanagari` (Alpine) or `fonts-noto-core` (Debian) is recommended to guarantee `₹` (`U+20B9`) and Hindi/Devanagari rendering.

4. **Memory / CPU Footprint Estimate:**
   - **Idle (`Node 22 + Baileys + OutboxWorker`):** ~120–220 MB RSS.
   - **During PDF Render (`puppeteer.launch`):** `pdf.ts:41-61` launches a **brand-new browser process per invoice PDF** (`args: ['--no-sandbox', '--disable-setuid-sandbox', '--disable-dev-shm-usage']`, `lines 43-47`; note `--single-process` is **not** set) and closes it in `finally`. Each Chromium instance temporarily consumes ~250–500 MB RAM + CPU spike. Because `OutboxWorker` claims `p_limit: 1` (`outbox.ts:139`), at most 1 PDF renders at a time unless concurrent `/send` flows are added later. Peak total container RAM during PDF rendering is ~450–750 MB (+ OS overhead).

---

## 4. Environment Variable & Configuration Inventory (Step 2)

### 4.1 Environment Variables (Names Only — No Values)

| Variable | Where Read (`file:line`) | Req | Default | Purpose |
|---|---|---|---|---|
| `PORT` | `wa-gateway/src/server.ts:9` | Opt | `4000` | Express + Socket.IO HTTP listen port |
| `WA_GATEWAY_SECRET` | `wa-gateway/src/server.ts:10` | **Req** | `""` (exits 1) | Shared header secret (`x-gateway-secret`) |
| `SUPABASE_URL` | `wa-gateway/src/server.ts:11` | **Req** | `""` (exits 1) | Supabase project REST/Functions/Storage base URL |
| `SUPABASE_SERVICE_ROLE_KEY` | `wa-gateway/src/server.ts:12` | **Req** | `""` (exits 1) | Supabase privileged client & `generate-invoice` Bearer auth |
| `ADMIN_ORIGIN` | `wa-gateway/src/server.ts:13` | Opt* | `""` | Comma-separated allowed browser origins (*req for Socket.IO/CORS browser calls) |
| `WA_SESSIONS_DIR` | `wa-gateway/src/server.ts:14` | Opt | `/data/.wa_sessions` | Persistent folder root for Baileys auth files |
| `WA_MAX_DAILY_SENDS` | `wa-gateway/src/outbox.ts:15` | Opt | `500` | Daily outbound cap in IST day window |
| `PUPPETEER_EXECUTABLE_PATH` | `wa-gateway/src/pdf.ts:19` | Opt | OS path probe | Overrides Chromium binary path (`/usr/bin/chromium-browser` in `Dockerfile:18`) |
| `PUPPETEER_SKIP_CHROMIUM_DOWNLOAD` | `wa-gateway/Dockerfile:17` | Build | `true` | Prevents npm Puppeteer download (read by puppeteer-core/npm if applicable) |
| `RAILWAY_GIT_COMMIT_SHA` | `wa-gateway/src/server.ts:70` | Opt | `null` | Informational commit hash returned on `/health` |
| `WA_GATEWAY_URL` | `admin-panel/src/lib/waGatewayServer.ts:91` | **Req** | fallback to public | Server-only gateway base URL used by Next.js API proxy |
| `WA_GATEWAY_SECRET` (`admin-panel`) | `admin-panel/src/lib/waGatewayServer.ts:97` | **Req** | `""` (503) | Server-only shared secret sent by Vercel `/api/whatsapp/*` |
| `NEXT_PUBLIC_WA_GATEWAY_URL` | `admin-panel/src/app/(admin)/settings/whatsapp/page.tsx:286`, `waGatewayServer.ts:92` | Opt | `undefined` | Public WSS URL for live Socket.IO QR updates in `/settings/whatsapp` |
| `NEXT_PUBLIC_SUPABASE_URL` | `admin-panel/src/lib/waGatewayServer.ts:19`, `supabase.ts:3` | **Req** | `""` | Supabase project URL for Next.js proxy & client |
| `NEXT_PUBLIC_SUPABASE_ANON_KEY` | `admin-panel/src/lib/waGatewayServer.ts:20`, `supabase.ts:4` | **Req** | `""` | Supabase anon key for JWT verification in Next.js proxy |

### 4.2 Hard-Coded Constants, Timezones & Magic Numbers

| Constant / Value | Location | Notes |
|---|---|---|
| `DEFAULT_TENANT_ID = 'default'` | `wa-gateway/src/helpers.ts:5` | Single-shop tenant key; `session_default/` folder |
| `FALLBACK_WA_VERSION = [2, 3000, 1043857760]` | `wa-gateway/src/session.ts:89` | Fallback if `fetchLatestWaWebVersion` fails/times out (`5000ms`, `session.ts:638-639`) |
| `STARTUP_WATCHDOG_MS = 45_000` | `wa-gateway/src/session.ts:90` | Marks stuck `INITIALIZING`/`AUTHENTICATING` socket `FAILED` |
| `RESTART_DELAY_MS = 1_000` | `wa-gateway/src/session.ts:91` | Delay before reconnecting after Baileys `515 restartRequired` |
| `connectTimeoutMs: 60_000`, `keepAliveIntervalMs: 25_000` | `wa-gateway/src/session.ts:274-275` | Baileys WebSocket timeouts |
| `IST_TZ = 'Asia/Kolkata'` | `wa-gateway/src/outbox.ts:11` | Explicit IANA timezone via `dayjs-timezone`; server clock TZ irrelevant |
| Quiet hours `22:00` – `07:00` IST | `wa-gateway/src/outbox.ts:46-54`, `whatsappOutbox.ts:47-68` | Applies **only** to `PAYMENT_PENDING` and `REVIEW_REQUEST` |
| `IDLE_POLL_MS = 2500`, Pacing `3000–8000ms` | `wa-gateway/src/outbox.ts:12,58-60` | Poll interval when idle/disconnected vs delay between sends |
| Daily cap pause `60_000ms` | `wa-gateway/src/outbox.ts:146` | Re-checks every 60s once `sentTodayCount >= WA_MAX_DAILY_SENDS` |
| Exponential retry backoff `30s * 2^(attempts-1)` (max `30m`), `max_attempts = 5` | `wa-gateway/src/outbox.ts:62-65`, `20261201100000:17` | Applies to transient send & PDF failures |
| Chromium PDF timeout `25_000ms`, Edge fetch `30_000ms`, Signed URL TTL `300s` | `wa-gateway/src/pdf.ts:7,51,123` | Hardcoded TTLs and timeouts |
| Hardcoded Supabase URL & Anon Key in `admin-panel/.env.example` / old migration | `admin-panel/.env.example:1-2`, `supabase/migrations/20260821200000:57-58` | Anon key (public) & project ref `sssdjuxbelektszepikt` |

---

## 5. WhatsApp Session Layer (Step 3)

1. **Persistence Mechanism & Directory Layout:**
   - Uses Baileys `useMultiFileAuthState(sessionDir)` (`wa-gateway/src/session.ts:255`) inside `<WA_SESSIONS_DIR>/session_default/` (`wa-gateway/src/helpers.ts:21-28`, sanitized with `/[^a-zA-Z0-9_-]/g` at `helpers.ts:11`).
   - Files created inside `session_default/`: `creds.json` plus numerous Signal key files (`app-state-sync-key-*.json`, `pre-key-*.json`, `session-*.json`, `sender-key-*.json`, `lid-mapping-*.json`).
   - **Startup Recovery (`restoreSavedSessions`, `session.ts:142-165`):** Scans `WA_SESSIONS_DIR` for `session_*` folders passing `hasValidCredsFile(dirPath)`.
   - **Empty / Corrupted / Unregistered Handling (`helpers.ts:34-47`):** `hasValidCredsFile` parses `creds.json` and returns `true` **only** if `(noiseKey || signedIdentityKey)` AND `(registered === true || account)` exist. Corrupt JSON or empty folders return `false`, are ignored on boot (`session.ts:157`), and are wiped (`fs.rmSync`) on the next manual `/connect` or `/pair-code` (`session.ts:227-230`). **No file locks** exist inside `session_default/`.

2. **Socket Configuration & Lifecycle Events (`session.ts:262-390`):**
   - `browser: Browsers.macOS('Chrome')`, `printQRInTerminal: false`, `syncFullHistory: false`, `shouldSyncHistoryMessage: () => true`, `markOnlineOnConnect: true`, `makeCacheableSignalKeyStore` (`session.ts:264-275`).
   - `creds.update`: Saves credentials (`await saveCreds()`). If linked (`registered || account`) while in `QR_READY` / `CODE_READY`, switches immediately to `AUTHENTICATING` and emits `whatsapp:authenticated` (`session.ts:280-299`).
   - `qr`: Generates PNG data URL via `QRCode.toDataURL` (`session.ts:330`), sets `QR_READY`, emits `whatsapp:qr`. Skipped if `record.status === 'CODE_READY'` (`session.ts:328`) so QR rotations do not wipe an active pairing code.
   - `open`: Sets `CONNECTED`, extracts phone number from `sock.user.id`, triggers `outboxWorker.triggerPoll()` (`server.ts:38`, `session.ts:352-365`).
   - **Disconnect Reason Matrix (`session.ts:366-423`):**
     - `515` (`DisconnectReason.restartRequired`): Closes old socket, keeps `sessionDir` (`preserveDir: true`), sets `AUTHENTICATING`, reconnects after `1000ms` via `runSerializedInit(..., { bypassGuard: true, preserveDir: true })` (`session.ts:370-390`).
     - `401` (`DisconnectReason.loggedOut` or HTTP `401`): Deletes `session_default/` (`fs.rmSync`) and removes session (`session.ts:392-400`).
     - **`connectionReplaced` (`440`) & `badSession` (`500`):** **NOT explicitly handled!** Falls through to the generic `close` handler (`session.ts:402-423`). Because `isRegistered` is `true`, **both trigger an endless 3-second reconnect loop (`session.ts:418-422`)**!

3. **Single-Instance Risk & Cutover Safety:**
   - There is **no distributed lock** (no Postgres advisory lock, Redis lock, or PID lockfile). If Railway and Oracle both mount copies of `session_default` simultaneously, WhatsApp kicks one socket with `440` (`connectionReplaced`), and our generic `else` branch makes it reconnect every 3 seconds — causing two nodes to kick each other until WhatsApp bans or logs out (`401`) the device, corrupting Signal ratchet state.
   - **Copyability:** Copying the entire `/data/.wa_sessions/` directory (preserving permissions) works cleanly **only if** Railway is completely scaled down / stopped first (`0` replicas), `session_default/` is copied cleanly (`tar` archive via `railway ssh` or fresh QR re-link if `tar` transfer isn't practical), and only **one** container starts with it.

---

## 6. HTTP & Socket.IO Surface (Step 4)

### 6.1 Express HTTP Endpoints (`wa-gateway/src/server.ts`)

| Endpoint | Auth & Validation | Response Shape | Caller |
|---|---|---|---|
| `GET /health` | **None** (`server.ts:66-72`) | `200 { ok: true, service: 'wa-gateway', commit }` | Railway / Docker / Load balancer |
| `GET /status` | `x-gateway-secret` timing-safe (`server.ts:75-85`) | `200 SessionStatusPayload` | `admin-panel` `/api/whatsapp/status` (`waGatewayServer.ts:90-130`) |
| `POST /connect` | `x-gateway-secret`; body `{ forceNew?: boolean, force?: boolean }` (`server.ts:87-94`) | `202 SessionStatusPayload` (non-blocking) | `admin-panel` `/api/whatsapp/connect` |
| `POST /pair-code` | `x-gateway-secret`; requires non-empty `phoneNumber` (`server.ts:96-108`) | `200 SessionStatusPayload` (`CODE_READY`) or `400 { error }` | `admin-panel` `/api/whatsapp/pair-code` |
| `POST /send` | `x-gateway-secret`; requires `phone` + (`message` or `attachments`) (`server.ts:110-130`) | `200 SendMessageResult`, `422` permanent, or `502` transient | Ad-hoc / manual REST only (outbox worker calls `WhatsAppService` directly) |
| `POST /disconnect` | `x-gateway-secret`; body `{ wipeAuth?: boolean }` (`server.ts:132-140`) | `200 SessionStatusPayload` or `500 { error }` | `admin-panel` `/api/whatsapp/disconnect` |

### 6.2 Socket.IO Events (`wa-gateway/src/socket.ts`)

| Event / Direction | Auth & Payload | Consumer (`admin-panel/src/app/(admin)/settings/whatsapp/page.tsx`) |
|---|---|---|
| `join:tenant` (C → S) | Requires active Supabase `admin` JWT in `{ token }` or `handshake.auth.token` (`socket.ts:17-33,80-89`). **Client `tenantId` ignored**; joins `tenant:default` (`socket.ts:92-93`) and emits current `whatsapp:status` + `whatsapp:qr`. | `page.tsx:297-305` |
| `whatsapp:status` (S → C) | `SessionStatusPayload` | `page.tsx:311-315` |
| `whatsapp:qr` (S → C) | `{ tenantId, qrDataUrl }` | `page.tsx:317-325` |
| `whatsapp:pairing_code` | *Listened on client (`page.tsx:327-339`), never emitted by `socket.ts`* (delivered via `whatsapp:status`) | `page.tsx:327-339` |
| `whatsapp:authenticated` (S → C) | `{ tenantId, phoneNumber }` | `page.tsx:342-352` |
| `whatsapp:ready` (S → C) | `{ tenantId, phoneNumber }` | `page.tsx:354-364` |
| `whatsapp:disconnected` (S → C) | `{ tenantId, reason }` | `page.tsx:366-375` |

### 6.3 Security Controls & Vercel Requirements

- **Secret Comparison:** Uses `crypto.timingSafeEqual` after length/non-empty check (`wa-gateway/src/helpers.ts:108-114`) — timing-safe.
- **CORS (`server.ts:48-64`, `socket.ts:39-49`):** Strict allowlist parsed from `ADMIN_ORIGIN`. Note: requests **without** an `Origin` header (server-to-server calls like Vercel `/api/whatsapp/*` or `curl`) bypass browser CORS (`if (origin)` at `server.ts:50`, `if (!origin ...)` at `socket.ts:41`).
- **Rate Limiting:** **None** on either Express (`wa-gateway`) or Next.js `/api/whatsapp/*` routes (mitigated only by admin auth + `x-gateway-secret`).
- **Vercel / Browser URLs (`admin-panel`):**
  - Server proxy routes (`admin-panel/src/lib/waGatewayServer.ts:91-97`) use **`WA_GATEWAY_URL`** + **`WA_GATEWAY_SECRET`**. Because `admin-panel` runs on Vercel (public internet), `WA_GATEWAY_URL` must be publicly routable HTTPS.
  - Live Socket.IO (`settings/whatsapp/page.tsx:286`) uses **`NEXT_PUBLIC_WA_GATEWAY_URL`**. Because `https://internalmanagement.digitalsolution.cc` is HTTPS, the browser **requires `https://` / `wss://` with a valid TLS certificate** (plain HTTP/WS is blocked as Mixed Content; fallback polling via `/api/whatsapp/status` works even if `NEXT_PUBLIC_WA_GATEWAY_URL` is unset).

---

## 7. Outbox Worker Behavior (Step 5)

1. **Queueing Path (`supabase/functions/_shared/whatsappOutbox.ts:75-196`):**
   - Called by `notify-on-job-created`, `notify-on-status-change`, and `notify-on-finance-event`.
   - Checks master switch (`is_active = true`) + per-event toggle in `whatsapp_settings` (`lines 94-122`).
   - Normalizes customer phone (`normalizePhoneForWhatsApp`, `packages/shared/src/whatsappTemplates.ts:239-270`). Strips `00` prefix, maps 10-digit `[6-9]*` and 11-digit `0[6-9]*` to `91<10digits>`, allows 11–15 digit international numbers. Invalid numbers immediately insert a `failed` row (`lines 125-146`).
   - Inserts `status = 'queued'` with `dedupe_key` (`upsert(..., ignoreDuplicates: true)`, `lines 169-182`).
   - **Event `kind` values:**
     - **Immediate (24/7):** `JOB_CREATED`, `JOB_STATUS_CHANGED`, `JOB_COMPLETED`, `DEVICE_DELIVERED`, `SALE_CREATED`, `INVOICE_PDF`, `TEST_MESSAGE`.
     - **Quiet-hours deferred (`10 PM – 7 AM IST` → `07:00 IST`):** `PAYMENT_PENDING`, `REVIEW_REQUEST` (`whatsappOutbox.ts:32-35`, `wa-gateway/src/outbox.ts:13`).
   - *Note:* `whatsappOutbox.ts:14` lists `DEVICE_DELIVERED`, while `notify-on-status-change/index.ts:173-203` enqueues `REVIEW_REQUEST` on `Delivered`.

2. **Claiming, Recovery & Delivery Loop (`wa-gateway/src/outbox.ts` + `20261201100000`):**
   - **Boot recovery (`outbox.ts:76,107-113`):** Calls `recover_stale_whatsapp_sending()`, which moves `sending` rows with `updated_at < now() - interval '2 minutes'` back to `queued` (or `failed` if `attempts >= max_attempts`) (`20261201100000:90-124`).
   - **Poll cycle (`outbox.ts:115-188`):** If `whatsappService.isConnected('default')` is `false`, sleeps `2500ms` (`lines 118-121`). Otherwise checks IST daily count (`sent` + `delivered` + `read` since IST midnight `< WA_MAX_DAILY_SENDS`, `lines 137-148`), then calls `claim_whatsapp_outbox(p_limit: 1)`.
   - **`claim_whatsapp_outbox` (`20261201100000:54-84`):** Runs `SECURITY DEFINER`, restricts to `current_setting('role', true) = 'service_role'`, picks oldest due row (`status = 'queued' AND scheduled_at <= now() AND attempts < max_attempts`) with **`FOR UPDATE SKIP LOCKED`**, atomically sets `status = 'sending'` and `attempts = attempts + 1`.
   - **WhatsApp Existence Check (`session.ts:505-513`):** Calls `sock.onWhatsApp(jid)`. If `!match?.exists`, returns `permanentFailure: true` → immediately marked `failed` (`outbox.ts:297-307`).
   - **Status Transitions:** `queued` → `sending` → `sent` (with `wa_message_id`) → `delivered` → `read` via Baileys `messages.update` receipts (`outbox.ts:326-367`), or `queued` (backoff `30s * 2^(attempts-1)`, max `30m`) / `failed` (`attempts >= max_attempts` or `permanentFailure`). Admins can reset `failed` rows via `retry_failed_whatsapp_messages` (`20261201100000:130-162`).

3. **Outage & Duplicate-Send Risks:**
   - **During Downtime / Cutover:** Edge Functions continue inserting `status = 'queued'` rows into Postgres safely with `dedupe_key`. Zero messages are lost while `wa-gateway` is offline; once the new container links/reconnects, `OutboxWorker` drains the backlog at 3–8s intervals.
   - **Mid-Send Crash / `SIGTERM` Risk:** `outboxWorker.stop()` (`outbox.ts:81-87`) only clears the future timer and does **not** await an in-flight `dispatchRow()`. If the process is killed after `sock.sendMessage()` transmits over WebSocket but before Postgres updates `status = 'sent'`, `recover_stale_whatsapp_sending()` will re-queue and **re-send** that message 2 minutes later.

---

## 8. Invoice PDF Pipeline (Step 6)

1. **End-to-End Trace:**
   - **Enqueue:** Either `trigger_notify_invoice_paid_insert` / `trigger_notify_invoice_paid_update` on `public.invoices` (`20261201100100:66-79`) or manual UI action `SEND_INVOICE_PDF` invokes `notify-on-finance-event`, queuing `INVOICE_PDF` (`invoice_id`, `job_id`, `sale_id`, `attachment_url: null`).
   - **Dispatch (`outbox.ts:197-243`):** Detects `msgKind === 'INVOICE_PDF' && !attachmentUrl`:
     - On retries where `storage_bucket` & `storage_path` are already saved (`lines 198-218`), downloads PDF via a fresh 300s signed URL (`downloadPrivateInvoicePdf`, `pdf.ts:172-194`).
     - Otherwise calls `generateAndStoreInvoicePdf` (`pdf.ts:76-167`), which `POST`s `{ docType, invoiceId, jobId, saleId }` (`30s` timeout) to `${SUPABASE_URL}/functions/v1/generate-invoice` with `Authorization: Bearer ${SUPABASE_SERVICE_ROLE_KEY}`.
   - **HTML & Side Effect (`generate-invoice/index.ts:335-406`):** Renders SVG-in-HTML (`svgTemplate.ts:735-809` with base64 `LOGO_B64` & `QR_B64`, `210mm x 297mm` A4 print CSS) **and attempts a Google Drive HTML upload (`lines 351-401`)**, returning `{ html, driveLink }`.
   - **Chromium Render (`pdf.ts:41-62`):** Launches Chromium (`25s` timeout on `page.setContent(html, { waitUntil: 'load' })`), calls `page.pdf({ format: 'A4', printBackground: true, preferCSSPageSize: true })`, closes browser cleanly in `finally`. **No temporary files** are written to disk (all buffers stay in memory).
   - **Storage & Delivery (`pdf.ts:145-166`, `outbox.ts:225-242`):** Uploads PDF to private bucket `invoice-pdfs` at `invoices/YYYY-MM/<sanitized_code>.pdf` (`upsert: true`), creates a `300s` signed URL, saves `storage_bucket`, `storage_path`, `attachment_url`, `attachment_name`, and sends `buffer` directly via Baileys `{ document: buffer, fileName, mimetype: 'application/pdf', caption }` (`session.ts:565-572`).

2. **Cheaper Alternatives for Memory-Constrained VMs (e.g., 1 GB AMD Micro):**
   - **Alternative A (Recommended for 1 GB VM):** Render the SVG/PDF **serverlessly inside a Vercel Next.js route or external PDF microservice (`@resvg/resvg-js` + `pdf-lib` or Browserless)** and store the resulting PDF in `invoice-pdfs` / set `storage_bucket` + `storage_path` on the outbox row before or on demand — then `wa-gateway` only downloads bytes (`downloadPrivateInvoicePdf`) and needs **zero Chromium** (~150 MB total VM footprint).
   - **Alternative B (Zero Chromium in `wa-gateway`):** Convert `svgTemplate.ts` in `generate-invoice` (or `pdf.ts`) using pure-JS **`pdfkit` + `svg-to-pdfkit`** (or `@resvg/resvg-wasm` → PNG pages → `pdf-lib`) so `wa-gateway/Dockerfile` drops the ~860 MB Chromium layer entirely. Requires verifying complex SVG `<filter>` / `<feDropShadow>` / `<linearGradient>` fidelity (`svgTemplate.ts:518-541`).

---

## 9. Supabase Touchpoints, Security & Observability (Steps 7 & 8)

### 9.1 Supabase Resources Touched by `wa-gateway` (`SUPABASE_SERVICE_ROLE_KEY`)

| Resource | Usage in `wa-gateway` | RLS / Permissions |
|---|---|---|
| `auth.getUser(token)` & `public.users` (`select role, is_active`) | `socket.ts:21-33` (Admin JWT check on Socket.IO `join:tenant`) | Service role bypasses RLS |
| `public.whatsapp_messages` | Read daily count (`outbox.ts:139`), update `sent`/`queued`/`failed`/`delivered`/`read` (`outbox.ts:154-365`) | RLS enabled (`20260903100000:129`); **NOTE:** `"Staff can view whatsapp messages" USING (true)` existed in `20260903100000:133-136` — fix `20261130100500_drop_permissive_whatsapp_messages_policy.sql` sits in `fixes/migrations/`, **not** `supabase/migrations/` (`UNVERIFIED` whether applied live) |
| `public.invoices` | Fallback lookup by `job_id` (`pdf.ts:88-95`) | Service role |
| RPC `claim_whatsapp_outbox(integer)` | `outbox.ts:151` | `SECURITY DEFINER`, `service_role` only (`20261201100000:86-87`) |
| RPC `recover_stale_whatsapp_sending()` | `outbox.ts:110` | `SECURITY DEFINER`, `service_role` only (`20261201100000:126-127`) |
| Edge Function `generate-invoice` | `pdf.ts:110-124` (Bearer `SUPABASE_SERVICE_ROLE_KEY`) | `authorizeEdgeRequest` accepts service role (`generate-invoice/index.ts:281`) |
| Storage Bucket `invoice-pdfs` | Upload PDFs + `createSignedUrl` (`pdf.ts:145-180`) | Private bucket (`10 MB`, `application/pdf`); RLS read/insert limited to `admin`/`receptionist` (`20261201100100:14-47`) |

*(Committed Secret Audit: Anon key JWT + URL exist in `admin-panel/.env.example:1-2` and `supabase/migrations/20260821200000:57-58`. Legacy internal webhook header string literal exists in `supabase/migrations/20261106023500_fix_push_notification_webhook_secret.sql:13` (Vault fix lives in `fixes/migrations/20261130100700*`, `UNVERIFIED` live). **Zero `service_role` keys or `WA_GATEWAY_SECRET` values are committed.**)*

### 9.2 Observability, PII Logging & Lifecycle Handling (Step 8)

- **Logging:** Baileys `pino` logger is `'silent'` (`session.ts:92,265`). Custom `console.info` / `console.error` logs emit status transitions, disconnect codes, and error messages **only** — no phone numbers, QR payloads, credentials, or message bodies are logged in `wa-gateway`. *(Note: `notify-on-finance-event/index.ts:30` logs `JSON.stringify(payload)` inside Supabase Edge logs; unrelated to `wa-gateway` container.)*
- **`/health` Semantics:** Returns `200 { ok: true, service: 'wa-gateway', commit }` unconditionally once Express starts (`server.ts:66-72`). It measures **process liveness only**, **not** WhatsApp WebSocket connectivity or Postgres reachability.
- **Process Crashes & Shutdown (`server.ts:157-171`):**
  - No `process.on('unhandledRejection')` or `process.on('uncaughtException')` handlers.
  - On `SIGTERM`/`SIGINT`: `outboxWorker.stop()` stops the timer without draining in-flight `dispatchRow()`, then `whatsappService.shutdownAll()` closes sockets immediately (`session.ts:626-633`) and `httpServer.close()` exits.
  - **Docker `--restart unless-stopped`:** Recovers process crashes and VM reboots cleanly via `restoreSavedSessions()` + `recover_stale_whatsapp_sending()`, **except** if `/data/.wa_sessions` was corrupted/wiped or WhatsApp logged out (`401` deletes `session_default/`).

---

## 10. Risks and Bugs Found

| Severity | Finding | Location |
|---|---|---|
| **HIGH** | **`connectionReplaced` (`440`) & `badSession` (`500`) trigger infinite 3s reconnect loop:** Generic close branch auto-reconnects whenever `isRegistered` is true. During a Railway→Oracle overlap or external Web login replacement, two nodes will ping-pong reconnects until banned/logged out. | `wa-gateway/src/session.ts:402-423` |
| **HIGH** | **Graceful `SIGTERM` aborts in-flight sends & lacks drain wait:** `shutdown()` kills Baileys sockets immediately without waiting for `OutboxWorker.polling` to finish writing `status = 'sent'`, creating a duplicate-send risk after `recover_stale_whatsapp_sending()`'s 2-minute window. | `wa-gateway/src/server.ts:157-163`, `wa-gateway/src/outbox.ts:81-87`, `20261201100000:109` |
| **MED** | **Running Chromium as `root` & missing `.dockerignore`:** Container runs as `root` (`--no-sandbox` required) and lacks `.dockerignore`, bloating build contexts. | `wa-gateway/Dockerfile:12-37` |
| **MED** | **No HTTP rate limiting on `/connect`, `/pair-code`, `/send`:** Protections rely solely on `x-gateway-secret` + admin checks; bug or brute loop on admin UI could spam pairing codes. | `wa-gateway/src/server.ts:75-140` |
| **MED** | **Alpine `ttf-freefont` glyph coverage vs SVG fonts (`Inter`/`Noto Sans`/`₹`) `UNVERIFIED` on ARM64 Alpine:** May fall back awkwardly or clip `₹` / Devanagari if fonts aren't added. | `wa-gateway/Dockerfile:26`, `svgTemplate.ts:57,772` |
| **MED** | **Permissive RLS migration in `fixes/migrations/` only:** `20261130100500` (`DROP POLICY "Staff can view whatsapp messages"`) is not in `supabase/migrations/`. | `fixes/migrations/20261130100500*.sql`, `20260903100000:133-136` |
| **LOW** | **Dead Socket.IO client listeners & missing `whatsapp:pairing_code` emit:** `page.tsx:327-339` listens for `whatsapp:pairing_code` (status arrives via `whatsapp:status` instead, so UI works via state/polling). | `wa-gateway/src/socket.ts:52-68`, `settings/whatsapp/page.tsx:327-339` |
| **LOW** | **`generate-invoice` side-effect Drive upload runs on every WhatsApp PDF render:** Adds latency (~1–3s) to `OutboxWorker` dispatch and queues `pending_uploads` if Drive auth expires. | `generate-invoice/index.ts:351-401`, `wa-gateway/src/pdf.ts:110-124` |

---

## 11. Migration Plan: Railway → Oracle Cloud Always Free (Step 9)

### 11.1 Shape Go / No-Go Verdict

| Oracle Always Free Shape | Verdict | Reason |
|---|---|---|
| **VM.Standard.A1.Flex (ARM64 `aarch64`, 2 OCPU / 12 GB RAM)** | **GO** | 12 GB RAM comfortably runs Node + Baileys + Chromium bursts (~750 MB peak) with zero OOM risk. Verify `docker build` + test render one invoice PDF (`₹` glyph) on ARM64 before cutover. |
| **VM.Standard.E2.1.Micro (AMD `x86_64`, 1 OCPU / 1 GB RAM)** | **NO-GO (as-is)** | Ubuntu + Docker + Node (~180 MB) + Chromium PDF launch (~400 MB) exceeds 1 GB physical RAM and risks OOM kills crashing the Baileys socket. Only viable if: **(a)** you add 2 GB zram/swap *and* ideally **(b)** move PDF rendering off `wa-gateway`. |

### 11.2 Ordered Code & Dockerfile Changes (Before Cutover)

1. **[Priority 1 — High] Handle `connectionReplaced` (`440`) & `badSession` (`500`) without auto-reconnect loop (`wa-gateway/src/session.ts:392-423`):** Stop reconnecting on `DisconnectReason.connectionReplaced` (`440`); mark `DISCONNECTED` with `"Session replaced by another instance or device"` so two hosts never fight. On `badSession` (`500`), limit or pause auto-retry instead of tight 3s loops.
2. **[Priority 1 — High] Graceful in-flight outbox drain on `SIGTERM` (`wa-gateway/src/outbox.ts`, `wa-gateway/src/server.ts:157-163`):** Wait up to 15s for `outboxWorker.drain()` (`!this.polling`) before calling `whatsappService.shutdownAll()`.
3. **[Priority 2 — Med] Add `wa-gateway/.dockerignore`:** Exclude `node_modules/`, `dist/`, `.env`, `.wa_sessions/`, `*.log`.
4. **[Priority 2 — Med] Add `font-noto` + Docker `HEALTHCHECK` (or switch base to `node:22-bookworm-slim` for ARM64 Chromium reliability):** Ensures crisp `₹` (`U+20B9`) and Devanagari glyphs in invoice PDFs and container health visibility.
5. **[Priority 3 — Low] Optional `skipDriveUpload` flag on `generate-invoice`:** Let `wa-gateway/src/pdf.ts` pass `skipDriveUpload: true` when rendering strictly for WhatsApp PDF attachment so Drive hiccups don't slow outbox sends.

### 11.3 Zero-Loss Cutover Plan (Railway → Oracle VM)

> **Rule:** Never run both Railway and Oracle with the same `session_default/` credentials at the same time.

1. **Freeze Outbox & Prepare Oracle VM (No Downtime Yet):**
   - Provision Ubuntu VM, install Docker, create host directory `/opt/wa-gateway/sessions` (`chmod 700`), write `/opt/wa-gateway/.env` (same `WA_GATEWAY_SECRET`, `SUPABASE_URL`, `SUPABASE_SERVICE_ROLE_KEY`, `ADMIN_ORIGIN`, `PORT=4000`, `WA_SESSIONS_DIR=/data/.wa_sessions`).
   - Build image on Oracle VM and test `GET /health` + Chromium test PDF on a dummy port (`4001`) **without** copying `session_default/` yet, then stop the test container.
2. **Stop Railway Completely (Queue Safely Buffers in Postgres):**
   - In Supabase: incoming jobs/sales/invoices keep writing `status = 'queued'` to `public.whatsapp_messages` (`dedupe_key` preserves every event).
   - If you want to migrate **without re-scanning QR**, export `/data/.wa_sessions/session_default/` first *after* stopping the process or right before scale-to-0 (`tar -czf wa_sessions.tar.gz -C /data/.wa_sessions .`), **then scale Railway replicas to `0` / stop/delete the Railway deployment**. *(Wait 5s to confirm Railway socket is closed.)*
   - *(Simpler zero-risk alternative if migrating without `tar` SCP: stop Railway (`0` replicas), start clean Oracle container, and scan QR once on `/settings/whatsapp` — Postgres outbox auto-drains all queued messages immediately upon `CONNECTED`!)*
3. **Copy Session & Start Oracle Container:**
   - Extract `wa_sessions.tar.gz` into `/opt/wa-gateway/sessions` (verify `session_default/creds.json` has `"registered": true`).
   - Run the Oracle `docker run` command (Section 11.4).
4. **Verify Health & Connection:**
   - Verify `http://127.0.0.1:4000/health` (`200 ok`) and `GET /status` (with `x-gateway-secret`) returns `"status": "CONNECTED"`.
   - Confirm in Supabase `whatsapp_messages` that queued backlog drains cleanly (`sent` → `delivered`).
5. **Switch DNS / Vercel & Test:**
   - Update `WA_GATEWAY_URL` and `NEXT_PUBLIC_WA_GATEWAY_URL` in **Vercel → Environment Variables** to the new Oracle HTTPS URL and redeploy `admin-panel`.
   - Test `/settings/whatsapp` Socket.IO live badge and send 1 test message.
6. **Rollback Plan:**
   - Stop/remove the Oracle container (`docker stop wa-gateway && docker rm wa-gateway`), scale Railway back to `1` replica (its volume `/data/.wa_sessions` is untouched, or re-scan QR if `creds.json` keys rotated during Oracle runtime), and revert `WA_GATEWAY_URL` / `NEXT_PUBLIC_WA_GATEWAY_URL` in Vercel.

### 11.4 Exact Production `docker run` Command (Oracle VM)

```bash
docker run -d \
  --name wa-gateway \
  --restart unless-stopped \
  --init \
  -p 127.0.0.1:4000:4000 \
  --env-file /opt/wa-gateway/.env \
  -v /opt/wa-gateway/sessions:/data/.wa_sessions \
  --shm-size=512m \
  --memory=1536m \
  --memory-swap=2g \
  --cpus=1.5 \
  wa-gateway:latest
```

### 11.5 HTTPS/WSS Exposure Recommendation (Vercel + Socket.IO)

- **Best Option for Oracle Cloud VM: Cloudflare Tunnel (`cloudflared`)**
  - **Pros:** Keeps OCI Security List / UFW **100% closed** (zero open inbound ports `80`/`443` needed — only outbound `443`), gives instant Cloudflare-managed TLS + WebSocket (`WSS`) proxying for Socket.IO at e.g. `https://wa.digitalsolution.cc` → `http://127.0.0.1:4000`, DDoS protection, and zero Let's Encrypt port-80 renewal headaches. Ensure Cloudflare WebSockets toggle is ON (default) and no aggressive WAF bot challenge blocks `/api/whatsapp/*` (`x-gateway-secret` server requests) or `/socket.io/`.
- **Alternative: Caddy Reverse Proxy on VM**
  - **Pros:** Zero Cloudflare timeout limits (`100s` proxy cap doesn't affect long-lived Socket.IO ping/pong either way since Baileys/Socket.IO ping every 25s) and no intermediary hop; `reverse_proxy 127.0.0.1:4000` handles HTTPS + WSS + Let's Encrypt automatically in 3 lines.
  - **Cons:** Requires opening inbound TCP `80` and `443` in **both** OCI VCN Security List and Ubuntu `iptables`/`ufw`, plus an `A` record pointing to the VM's public IP.
- **Verdict:** Use **Cloudflare Tunnel** if your domain DNS is already on Cloudflare (zero open firewall ports); otherwise use **Caddy** with a standard `A` record.

### 11.6 Session Directory Backup Plan

- **Hourly/Daily Local Snapshots (Stop-Free Warning):** Baileys updates Signal ratchet keys in `session_default/` on every sent/received message. Copying live files mid-write can occasionally capture a torn JSON file.
- **Recommended Safe Backup:** Run a nightly `cron` job at `03:30 IST` (quiet hours, zero outbox traffic):
  1. Quick `tar -czf /opt/wa-backups/wa_sessions_$(date +\%F).tar.gz -C /opt/wa-gateway/sessions .` (retain 7 days locally).
  2. Encrypt with `age` or `gpg` and upload off-box (OCI Object Storage Free Tier 20 GB or private R2/S3) — **never** store unencrypted `creds.json` / Signal keys in public or unencrypted cloud buckets (anyone with `session_default/` controls the shop's WhatsApp account).

---

## 12. Open Questions for You

1. **Oracle VM Shape Chosen:** Have you already provisioned **ARM A1 (2+ OCPU / 12 GB)** or **AMD Micro (1 GB)**? *(Determines whether Chromium stays in `wa-gateway` or needs offloading.)*
2. **DNS Provider for `digitalsolution.cc`:** Is your domain DNS hosted on Cloudflare (enabling 1-command Cloudflare Tunnel with zero open ports) or another registrar (making Caddy + A record simpler)?
3. **Current Session State on Railway:** Is the shop's WhatsApp currently linked (`CONNECTED`) on Railway, or are you still waiting to link it fresh? *(If not yet linked, you don't need to transfer `/data/.wa_sessions` at all — just stop Railway, boot Oracle, and scan QR once.)*
4. **Pending Audit Migrations (`fixes/migrations/`):** Have `fixes/migrations/20261130100500_drop_permissive_whatsapp_messages_policy.sql` and `20261130100700_vault_secrets_for_invoke_edge_webhook.sql` already been executed in your live Supabase SQL Editor?
