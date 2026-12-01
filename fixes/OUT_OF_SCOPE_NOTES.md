# Out of Scope Notes (`fixes/OUT_OF_SCOPE_NOTES.md`)

Issues observed during verification/fixing that were intentionally **NOT** touched per the strict 14-item scope:

1. **Hardcoded Placeholder Sender Email in `send-invoice-email` (`supabase/functions/send-invoice-email/index.ts:149`):**
   - `from: 'Digital Solution <billing@yourdomain.com>'` is still a placeholder domain. Verify your Resend domain and update this sender address separately.
2. **Pre-existing Billing Rounding Discrepancy (`packages/shared/src/billing.ts:48`):**
   - `calculateGrandTotal(500, 300, 18, 50)` returns `890` (due to `roundToNearestTen`) while `admin-panel/src/lib/billing.test.ts:14` expects `894`. Left untouched per instructions.
3. **VAPID Public Key Fallback Literals in Client Apps:**
   - `admin-panel/src/lib/webPushManager.ts:9-11` and `RepairShopApp/src/utils/webPushManager.ts:9-11` contain hardcoded fallback strings for the old VAPID public key. Documented in `fixes/MANUAL_STEPS.md` to update after rotating the VAPID key pair.
4. **Hardcoded URL in `20261106023500` / `20261130100700`:**
   - `https://sssdjuxbelektszepikt.supabase.co/functions/v1/` is non-secret, and `20261130100700` allows overriding it via `app.settings.edge_functions_base_url`.
5. **Local Supabase & Deno Tooling Absent:**
   - Neither `supabase` CLI nor `deno` CLI is installed on PATH in this Windows environment, so `supabase db reset` / `supabase test db` / `deno check` could not be executed locally.
