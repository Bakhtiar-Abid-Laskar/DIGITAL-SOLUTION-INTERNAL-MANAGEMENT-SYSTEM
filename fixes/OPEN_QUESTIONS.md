# Open Questions (`fixes/OPEN_QUESTIONS.md`)

No blocking business decisions prevented fixing items A1–A7 or B1–B6. However, one minor operational question is noted for future consideration:

1. **Customer Feedback Portal (`B5`):**
   - Currently, zero client screens or Edge Functions insert into `public.customer_feedback` (the `submit_customer_feedback` RPC mentioned in migration `20261101010000:11` was never implemented).
   - `feedback_public_insert` was restricted to authenticated `admin` and `receptionist` roles. If you later build a public customer feedback portal, it should submit through a dedicated Edge Function using a signed one-time job token rather than reopening anonymous table inserts.
