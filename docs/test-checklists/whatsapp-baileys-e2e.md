# Baileys WhatsApp Integration — Deployment & 7-Message E2E Verification Checklist

## 1. Deployment Prerequisites

1. **Run SQL Migrations in Order (Supabase SQL Editor / CLI):**
   - `supabase/migrations/20261201100000_whatsapp_outbox_queue.sql`
   - `supabase/migrations/20261201100100_invoice_pdfs_storage_and_trigger.sql`
   - `supabase/migrations/20261201100200_remove_meta_whatsapp_columns.sql`

2. **Deploy Updated Supabase Edge Functions:**
   - `notify-on-job-created`
   - `notify-on-status-change`
   - `notify-on-finance-event`
   - `generate-invoice`
   - Delete legacy `whatsapp-webhook` function and remove `WHATSAPP_ACCESS_TOKEN`, `WHATSAPP_PHONE_NUMBER_ID`, `WHATSAPP_APP_SECRET`, `WHATSAPP_VERIFY_TOKEN` secrets.

3. **Deploy `wa-gateway` (Single Always-On Instance):**
   - Mount a persistent volume at `/data/.wa_sessions` (`replicas = 1` ONLY).
   - Set environment variables:
     - `WA_GATEWAY_SECRET`
     - `SUPABASE_URL`
     - `SUPABASE_SERVICE_ROLE_KEY`
     - `ADMIN_ORIGIN` (`https://internalmanagement.digitalsolution.cc`)
     - `PUPPETEER_EXECUTABLE_PATH=/usr/bin/chromium-browser` (automatic in `wa-gateway/Dockerfile`)
     - `PUPPETEER_SKIP_CHROMIUM_DOWNLOAD=true`

4. **Set `admin-panel` Environment Variables (Vercel):**
   - `WA_GATEWAY_URL` (server-side only)
   - `WA_GATEWAY_SECRET` (server-side only, never `NEXT_PUBLIC_`)
   - `NEXT_PUBLIC_WA_GATEWAY_URL` (optional; enables live Socket.IO QR/pairing updates)

---

## 2. Session Linking & Restart Persistence Verification

- [ ] Open `/settings/whatsapp` as an Admin. Confirm status starts as `DISCONNECTED` and no Meta credential fields exist.
- [ ] Verify the global warning banner appears for Admins and Receptionists when WhatsApp is not `CONNECTED` (hidden on `/settings/whatsapp`).
- [ ] Click **Generate QR Code**, confirm QR image renders via Socket.IO or polling fallback, and scan with WhatsApp **Linked Devices**.
- [ ] Verify status transitions `QR_READY` → `AUTHENTICATING` → `CONNECTED`, displaying the linked shop phone number.
- [ ] Restart the `wa-gateway` container/process **without** clicking Unlink: verify logs show startup recovery of `/data/.wa_sessions/session_default/creds.json` and status automatically returns to `CONNECTED` without re-scanning QR.
- [ ] (Optional Pairing Test) Unlink via **Unlink Device** confirmation modal, test **8-Char Pairing Code** with a shop number, confirm `ABCD-1234` displays and links cleanly.

---

## 3. End-to-End 7-Message Customer Delivery Checklist

Use a real customer test number you control (`+91...`). Confirm staff numbers NEVER receive customer WhatsApp notifications.

| # | Trigger Action | Expected Outbox `kind` | Timing / Quiet Hours | Pass |
|---|---|---|---|---|
| 1 | Create a new **Counter Sale** with customer mobile | `SALE_CREATED` | Immediate (3–8s worker pacing) | [ ] |
| 2 | Create a new **Repair Job** with customer mobile | `JOB_CREATED` | Immediate | [ ] |
| 3 | Technician changes job status to **In Progress** (and **Waiting for Materials**) | `JOB_STATUS_CHANGED` | Immediate | [ ] |
| 4 | Technician marks job **Completed** | `JOB_COMPLETED` | Immediate | [ ] |
| 5 | Mark job **Delivered** (with Google Review URL configured) | `REVIEW_REQUEST` | Immediate 7 AM–10 PM IST; deferred to 07:00 IST if 10 PM–7 AM IST | [ ] |
| 6 | Pay an invoice (`status = 'paid'`) OR click **Send WhatsApp Invoice** | `INVOICE_PDF` | Real A4 PDF attachment received in WhatsApp; row shows `storage_bucket='invoice-pdfs'` + preview works in `/settings/whatsapp` | [ ] |
| 7 | Send a **Pending Payment Reminder** from Pending Payments | `PAYMENT_PENDING` | Immediate 7 AM–10 PM IST; deferred to 07:00 IST if 10 PM–7 AM IST | [ ] |

---

## 4. Resilience & Fallback Checks

- [ ] **Disconnected Queueing:** Click **Disconnect (Keep Link)**, create a job, verify `whatsapp_messages` row sits in `queued`, then reconnect and verify `OutboxWorker` drains and marks it `sent` → `delivered`.
- [ ] **Retry Failed:** Temporarily force a failure (e.g., invalid number / simulated outage after `max_attempts`), click **Retry** / **Retry All Failed** on `/settings/whatsapp`, and confirm row resets to `queued` (`attempts = 0`).
- [ ] **Manual `wa.me` Fallback:** Confirm the manual WhatsApp buttons in `JobBillingCard`, `BillingScreen`, and `PendingPaymentsScreen` still open pre-filled `wa.me` / `whatsapp://` chats when clicked.
