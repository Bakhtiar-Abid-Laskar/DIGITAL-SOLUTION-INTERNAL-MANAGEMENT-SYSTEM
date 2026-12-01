# Manual Deployment & Secret Rotation Steps (`fixes/MANUAL_STEPS.md`)

**IMPORTANT:** The fixes on branch `fix/crash-and-security` have **NOT** been pushed to any live Supabase project. Follow these steps in strict order to deploy without an outage.

---

## Step 1: Rotate Compromised Secrets

The following credentials were previously committed in git history and **MUST** be treated as compromised and rotated:

1. **Generate a new random `APP_WEBHOOK_SECRET`** (e.g., 32+ bytes hex/base64 via `openssl rand -hex 32`).
2. **Generate a NEW VAPID key pair** (e.g., `npx web-push generate-vapid-keys`):
   - **WARNING:** Rotating the VAPID key pair will invalidate all existing browser Web Push subscriptions. Staff using Safari PWA or Desktop Web Push will need to re-enable notifications in Settings.
   - Update the public key in your environment variables:
     - `NEXT_PUBLIC_VAPID_PUBLIC_KEY` (Vercel / `admin-panel/.env.local`)
     - `EXPO_PUBLIC_VAPID_PUBLIC_KEY` (EAS / `RepairShopApp/.env`)
   - Also update (or remove) the hardcoded public-key fallback literals in:
     - `admin-panel/src/lib/webPushManager.ts:9-11`
     - `RepairShopApp/src/utils/webPushManager.ts:9-11`
3. **Evaluate Supabase Anon Key rotation:**
   - The committed anon JWT in `supabase/migrations/20261106023500_fix_push_notification_webhook_secret.sql:65-66` references project ref `sssdjuxbelektszepikt`, which **MATCHES** `supabase/.temp/project-ref`.
   - The Supabase anon key is public by design (bundled into client apps), so rotation is optional unless you want to invalidate that specific JWT; if you rotate it, update `NEXT_PUBLIC_SUPABASE_ANON_KEY`, `EXPO_PUBLIC_SUPABASE_ANON_KEY`, and `edge_webhook_auth_token` in Vault.

---

## Step 2: Set Edge Function Secrets & Database Vault Secrets

### 2A. Set Supabase Edge Function Secrets
Run against your linked Supabase project (replace placeholders with new values):

```bash
supabase secrets set APP_WEBHOOK_SECRET="<NEW_APP_WEBHOOK_SECRET>"
supabase secrets set VAPID_PUBLIC_KEY="<NEW_VAPID_PUBLIC_KEY>"
supabase secrets set VAPID_PRIVATE_KEY="<NEW_VAPID_PRIVATE_KEY>"
supabase secrets set VAPID_SUBJECT="mailto:<YOUR_SUPPORT_EMAIL>"
```

### 2B. Insert Vault Secrets in PostgreSQL
Run in the Supabase SQL Editor (Dashboard → SQL Editor) so `public.invoke_edge_webhook()` can authenticate to Edge Functions without hardcoded keys:

```sql
SELECT vault.create_secret('<NEW_APP_WEBHOOK_SECRET>', 'app_webhook_secret', 'Internal webhook secret for pg_net triggers');
SELECT vault.create_secret('<SUPABASE_ANON_OR_GATEWAY_JWT>', 'edge_webhook_auth_token', 'Supabase API gateway apikey/Bearer token for pg_net triggers');
```

*(If a secret with that name already exists in `vault.secrets`, use `vault.update_secret(...)` instead.)*

---

## Step 3: Deployment Order (Zero-Outage Sequence)

1. **Set Edge Function secrets** (`supabase secrets set ...` from Step 2A).
2. **Insert Vault secrets** in Postgres (Step 2B).
3. **Apply database migrations** in chronological order (`20261130100000` through `20261130100800`):
   ```bash
   supabase db push
   ```
4. **Deploy the 4 modified Edge Functions** (`_shared/notifications.ts` is bundled into each):
   ```bash
   supabase functions deploy test-drive-auth
   supabase functions deploy send-invoice-email
   supabase functions deploy export-customer-ledger
   # Also redeploy all functions that import _shared/notifications.ts:
   supabase functions deploy generate-invoice notify-on-finance-event notify-on-inventory-change notify-on-job-created notify-on-late-checkin notify-on-leave-event notify-on-material-event notify-on-onsite-visit notify-on-status-change process-pending-uploads send-notification
   ```
5. **Run Smoke Tests** (Step 4).

---

## Step 4: Post-Deployment Smoke-Test Checklist

- [ ] **B1 Leak Check (Anon RPC Denied):**
  ```bash
  curl -i -X POST "https://sssdjuxbelektszepikt.supabase.co/rest/v1/rpc/get_pending_invoices" \
    -H "apikey: <ANON_KEY>" -H "Content-Type: application/json" -d '{}'
  ```
  Expected: `401 Unauthorized` / `403 Forbidden` (must NOT return invoice rows). Repeat for `search_customers_v2`, `count_customers_v2`, `get_job_status_counts`, `get_unique_device_types`.
- [ ] **B2 WhatsApp Privacy:** Log in as a `technician` user and query `supabase.from('whatsapp_messages').select('*')`. Expected: **0 rows**.
- [ ] **B5 Customer Feedback:** Attempt an `anon` or `technician` insert into `customer_feedback`. Expected: RLS `42501` permission denied.
- [ ] **A1 & A4 Invoice Revision:** Revise a paid invoice containing catalog products (`product_id` set). Expected: succeeds without `428C9` (`total_tax`) or `42703` (`hsn_code`) errors.
- [ ] **A2 Customer Ledger RPC:** Call `get_customer_ledger` as admin/receptionist. Expected: returns `customer_contact` populated from `customers.phone`.
- [ ] **A3 Technician Pending Salary:** Call `get_technician_pending_salary` as a technician. Expected: returns estimate without `halfday_deduction_rate` error.
- [ ] **A5 Test Drive Auth:** Call `test-drive-auth` as an authenticated admin. Expected: HTTP `200` with `ok: true`.
- [ ] **A6 Send Invoice Email:** Trigger `send-invoice-email` for a job with customer email. Expected: HTTP `200` `{ "success": true }` and notification row logged.
- [ ] **A7 Export Customer Ledger:** Trigger `export-customer-ledger` for a customer with invoices and installments. Expected: HTTP `200` with valid `.xlsx` base64.
- [ ] **B4 Webhook Trigger:** Create or update a job and verify `notify-on-job-created` / `notify-on-status-change` receives the new Vault `x-webhook-secret` and returns `200`.

---

## Step 5: Final Leak-Check Reminder
After deployment, re-run the `anon` key curl checks across **all** RPCs listed in B1 and confirm every single one returns `401`/`403` with zero data returned.
