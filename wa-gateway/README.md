# RepairShop `wa-gateway`

Standalone single-instance Baileys WhatsApp WebSocket gateway for **Digital Solution (RepairShop)**.

> **CRITICAL — SINGLE INSTANCE ONLY:**
> WhatsApp Baileys sockets live in process memory (`Map<tenantId, Session>`) and persist signal keys on local disk (`/data/.wa_sessions`). You **MUST NOT** scale this service horizontally (`replicas > 1`) or deploy behind non-sticky multiple workers; doing so causes Signal session key corruption and immediate WhatsApp logouts.

---

## Required Environment Variables

| Variable | Required | Description |
| :--- | :---: | :--- |
| `WA_GATEWAY_SECRET` | Yes | Shared secret checked via `x-gateway-secret` on every HTTP endpoint |
| `SUPABASE_URL` | Yes | Supabase project URL |
| `SUPABASE_SERVICE_ROLE_KEY` | Yes | Supabase service role key (used for admin Socket.IO JWT verification and outbox DB updates) |
| `ADMIN_ORIGIN` | Yes | Allowed CORS origin(s) for `admin-panel`, comma-separated (e.g. `https://internalmanagement.digitalsolution.cc`) |
| `PORT` | No | HTTP + Socket.IO listen port (default `4000`) |
| `WA_SESSIONS_DIR` | No | Persistent directory for session auth state (default `/data/.wa_sessions`) |
| `PUPPETEER_EXECUTABLE_PATH` | No | Path to Chromium executable for `INVOICE_PDF` rendering (set to `/usr/bin/chromium-browser` in Docker) |
| `PUPPETEER_SKIP_CHROMIUM_DOWNLOAD` | No | Set `true` in production containers using system Chromium |

Never embed `WA_GATEWAY_SECRET` or `SUPABASE_SERVICE_ROLE_KEY` in client code.

---

## Persistence & Hosting

Mount a persistent disk volume at **`/data/.wa_sessions`** (for example on Railway, Render, Fly.io, or Docker `-v wa_sessions:/data/.wa_sessions`).
On startup, the gateway scans `/data/.wa_sessions/` for `session_*` folders containing a valid `creds.json` and automatically reconnects each saved session.

---

## HTTP API (All require `x-gateway-secret` header)

- `GET /status` — Returns `{ tenantId, status, phoneNumber, qrDataUrl, pairingCode, lastError, updatedAt }`
- `POST /connect` — Body: `{ forceNew?: boolean }` (non-blocking; emits `whatsapp:qr` / `whatsapp:status` over Socket.IO)
- `POST /pair-code` — Body: `{ phoneNumber: string }` (returns `ABCD-1234` pairing code in `CODE_READY` state)
- `POST /send` — Body: `{ phone: string, message: string, attachments?: [{ url, name, mimetype }] }`
- `POST /disconnect` — Body: `{ wipeAuth?: boolean }`

---

## Local Development

```bash
cd wa-gateway
npm install
npm run typecheck
npm run build
WA_SESSIONS_DIR=./.wa_sessions npm start
```
