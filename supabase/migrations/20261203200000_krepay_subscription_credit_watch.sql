-- KrePay Paddle credits: a WATCH, not a posting rule. REVIEW FILE: not applied anywhere. Requires 20261203130000_krepay_ledger_foundation.sql
-- and the existing public.paddle_webhook_events (20261128100000). Read-only, service role only.
--
-- Why nothing is posted for a credit (adjustment action credit / credit_reverse): Paddle's documentation says a credit reduces the amount due
-- "without returning funds", exists only for manually-collected transactions (invoices) and needs no approval; it does not say whether Paddle's
-- balance owed to the merchant falls when the credit is created or when it is applied, and it does not define credit_reverse or what totals.fee /
-- earnings mean for a credit. Kretopia creates only automatic transactions, so the documented flow cannot produce one on a plan payment.
-- This function lists every credit event the event ledger holds (latest per adjustment) so an operator sees any that do arrive, together with
-- whether the credited payment is in the ledger. It cannot see events the Paddle destination does not send (it must be subscribed to adjustment.*).
-- Rollback: drop the function.

create or replace function public.krepay_subscription_credit_watch()
returns table(adjustment_id text, action text, status text, transaction_id text, currency text, total_minor bigint, earnings_minor bigint, fee_minor bigint, payment_in_ledger boolean, received_at timestamptz)
language sql stable security definer set search_path = public as $$
  with ev as (
    select distinct on (e.payload #>> '{data,id}')
           e.payload #>> '{data,id}' as adj, e.payload #>> '{data,action}' as act, e.payload #>> '{data,status}' as st,
           e.payload #>> '{data,transaction_id}' as txn,
           upper(coalesce(e.payload #>> '{data,totals,currency_code}', e.payload #>> '{data,currency_code}')) as cur,
           e.payload #>> '{data,totals,total}' as total, e.payload #>> '{data,totals,earnings}' as earn, e.payload #>> '{data,totals,fee}' as fee,
           e.received_at as at
    from public.paddle_webhook_events e
    where e.type in ('adjustment.created', 'adjustment.updated') and e.payload #>> '{data,action}' in ('credit', 'credit_reverse')
      and e.payload #>> '{data,id}' is not null
    order by e.payload #>> '{data,id}', e.payload ->> 'occurred_at' desc nulls last, e.received_at desc)
  select ev.adj, ev.act, ev.st, ev.txn, ev.cur,
         case when ev.total ~ '^\d{1,15}$' then ev.total::bigint end,
         case when ev.earn ~ '^\d{1,15}$' then ev.earn::bigint end,
         case when ev.fee ~ '^\d{1,15}$' then ev.fee::bigint end,
         exists (select 1 from public.krepay_journal_entries j where j.kind = 'subscription_payment' and j.provider_ref = ev.txn),
         ev.at
  from ev order by ev.at, ev.adj $$;

revoke all on function public.krepay_subscription_credit_watch() from public, anon, authenticated;
grant execute on function public.krepay_subscription_credit_watch() to service_role;
