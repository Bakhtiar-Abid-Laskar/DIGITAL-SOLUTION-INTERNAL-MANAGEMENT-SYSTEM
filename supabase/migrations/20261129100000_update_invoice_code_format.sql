-- Migration: 20261129100000_update_invoice_code_format
-- Change generate_invoice_code() to produce the new DS/YYYY-YY/NNNN display format.
--
-- Financial year rule (April–March):
--   April 2026 – March 2027  →  "2026-27"
--
-- The sequence (invoice_code_seq) is UNCHANGED — no restart, no gaps.
-- Existing stored invoice_codes (INV-2026-0070 etc.) are NOT touched.
-- The formatInvoiceCode() helper in the client/Edge Function handles display of old codes.
--
-- New codes will look like: DS/2026-27/0071, DS/2026-27/0072, ...

create or replace function public.generate_invoice_code()
returns text
language plpgsql volatile security definer
set search_path = public
as $$
declare
  next_val bigint;
  now_ts   timestamp := now() at time zone 'Asia/Kolkata';
  yr_start int;
  yr_end   int;
  fy_label text;
begin
  next_val := nextval('public.invoice_code_seq');

  -- Financial year: April of one year to March of the next.
  -- If current month (1-based) >= 4 (April), fy starts this calendar year.
  if extract(month from now_ts) >= 4 then
    yr_start := extract(year from now_ts)::int;
  else
    yr_start := extract(year from now_ts)::int - 1;
  end if;
  yr_end   := yr_start + 1;
  fy_label := yr_start::text || '-' || lpad((yr_end % 100)::text, 2, '0');

  return 'DS/' || fy_label || '/' || lpad(next_val::text, 4, '0');
end;
$$;

-- Keep existing grant
grant execute on function public.generate_invoice_code() to authenticated;
