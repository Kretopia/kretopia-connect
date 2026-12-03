-- KrePay plan-payment reconciliation. REVIEW FILE: not applied anywhere. Requires 20261203130000_krepay_ledger_foundation.sql and the existing
-- public.paddle_webhook_events (20261128100000). Additive: one read-only function, no table change. Service role only.
--
--   krepay_subscription_reconciliation()   per Paddle transaction.completed kept in paddle_webhook_events: what the payload says the revenue is
--                                          (earnings + fee, only when earnings + fee + tax = total, as the recorder requires) against what the ledger
--                                          recorded (kind subscription_payment, provider_ref = transaction id).
--
-- state:
--   matched           recorded with the same revenue and currency
--   missing_in_ledger recordable but absent from the ledger: a lost shadow write, or the ledger was off when it arrived
--   amount_differs    recorded with another amount or currency
--   not_recordable    the payload fails the recorder's checks (free, figures that do not add up, missing parts): nothing was posted on purpose
--   ledger_only       in the ledger with no event row (the event row is given back when processing failed and Paddle has not retried yet)
-- It sees only events the event ledger holds. Paddle adjustments (refunds) are not consumed, so a refunded payment still reads `matched`.
-- Rollback: drop function public.krepay_subscription_reconciliation().

create or replace function public.krepay_subscription_reconciliation()
returns table(transaction_id text, currency text, expected_minor bigint, ledger_minor bigint, state text)
language plpgsql stable security definer set search_path = public as $$
begin
  return query
  with ev as (
    select e.payload #>> '{data,id}' as txn,
           upper(coalesce(e.payload #>> '{data,details,totals,currency_code}', e.payload #>> '{data,currency_code}')) as cur,
           e.payload #>> '{data,details,totals,earnings}' as earn, e.payload #>> '{data,details,totals,fee}' as fee,
           e.payload #>> '{data,details,totals,tax}' as tax, e.payload #>> '{data,details,totals,total}' as total
    from public.paddle_webhook_events e where e.type = 'transaction.completed'),
  exp as (
    select txn, cur,
           case when earn ~ '^\d{1,15}$' and fee ~ '^\d{1,15}$' and tax ~ '^\d{1,15}$' and total ~ '^\d{1,15}$'
                     and earn::bigint + fee::bigint + tax::bigint = total::bigint and earn::bigint + fee::bigint > 0
                then earn::bigint + fee::bigint end as minor
    from ev where txn is not null),
  led as (
    select e.provider_ref as txn, e.currency as cur,
           (select sum(l.amount_minor) from public.krepay_journal_lines l join public.krepay_ledger_accounts a on a.id = l.account_id
              where l.entry_id = e.id and a.kind = 'platform_revenue' and l.direction = 'credit')::bigint as minor
    from public.krepay_journal_entries e where e.kind = 'subscription_payment')
  select coalesce(exp.txn, led.txn),
         coalesce(exp.cur, led.cur),
         exp.minor,
         led.minor,
         case
           when exp.txn is null then 'ledger_only'
           when exp.minor is null then 'not_recordable'
           when led.txn is null then 'missing_in_ledger'
           when led.minor = exp.minor and led.cur = exp.cur then 'matched'
           else 'amount_differs'
         end
  from exp full outer join led on led.txn = exp.txn
  order by 1;
end $$;

revoke all on function public.krepay_subscription_reconciliation() from public, anon, authenticated;
grant execute on function public.krepay_subscription_reconciliation() to service_role;
