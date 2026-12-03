-- KrePay payout reconciliation. REVIEW FILE: not applied anywhere. Requires 20261203130000_krepay_ledger_foundation.sql. Additive: one read-only
-- function, no table change, no write to creator_payouts. Service role only.
--
--   krepay_payout_reconciliation()   per Stripe payout: what the application recorded (creator_payouts) against what the ledger recorded
--                                    (kind 'payout', reversed by kind 'reversal:payout' when Stripe reported the payout failed after it was paid).
--
-- state:
--   matched              paid in both, same amount and currency (or never paid and nothing recorded)
--   in_flight            pending / in transit in the application, nothing in the ledger yet (expected)
--   missing_in_ledger    paid in the application, absent from the ledger: a lost shadow write, or the ledger was off
--   amount_differs       recorded in both, different amount or currency
--   ledger_not_reversed  failed or canceled in the application, but the ledger still counts it as paid out
--   ledger_only          in the ledger with no creator_payouts row (for example an automatic Stripe payout of the connected account)
-- It cannot see how a connected balance was funded: payee_settlement can be negative after a payout (see recordPayout.ts). That is a limit of the
-- ledger's coverage, not something this function can repair.
-- Rollback: drop function public.krepay_payout_reconciliation().

create or replace function public.krepay_payout_reconciliation()
returns table(stripe_payout_id text, user_id uuid, app_status text, app_minor bigint, ledger_minor bigint, currency text, state text)
language plpgsql stable security definer set search_path = public as $$
begin
  return query
  with led as (
    select e.provider_ref as ref, e.currency as cur,
           (select sum(l.amount_minor) from public.krepay_journal_lines l where l.entry_id = e.id and l.direction = 'debit')::bigint as minor,
           (select a.owner_user_id from public.krepay_journal_lines l join public.krepay_ledger_accounts a on a.id = l.account_id
              where l.entry_id = e.id and a.kind = 'payee_settlement' limit 1) as owner,
           exists (select 1 from public.krepay_journal_entries r where r.reverses_entry_id = e.id) as reversed
    from public.krepay_journal_entries e where e.kind = 'payout'),
  app as (select p.stripe_payout_id as ref, p.user_id as owner, p.status, p.amount_cents::bigint as minor, upper(p.currency) as cur from public.creator_payouts p)
  select coalesce(app.ref, led.ref),
         coalesce(app.owner, led.owner),
         app.status::text,
         app.minor,
         case when led.ref is null or led.reversed then 0 else led.minor end::bigint,
         coalesce(app.cur, led.cur),
         case
           when app.ref is null then 'ledger_only'
           when app.status = 'paid' and led.ref is null then 'missing_in_ledger'
           when app.status = 'paid' and (led.reversed or led.minor <> app.minor or led.cur <> app.cur) then 'amount_differs'
           when app.status = 'paid' then 'matched'
           when app.status in ('failed', 'canceled') and led.ref is not null and not led.reversed then 'ledger_not_reversed'
           when app.status in ('failed', 'canceled') then 'matched'
           else 'in_flight'
         end
  from app full outer join led on led.ref = app.ref
  order by 1;
end $$;

revoke all on function public.krepay_payout_reconciliation() from public, anon, authenticated;
grant execute on function public.krepay_payout_reconciliation() to service_role;
