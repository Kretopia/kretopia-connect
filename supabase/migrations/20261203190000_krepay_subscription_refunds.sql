-- KrePay Paddle refunds. REVIEW FILE: not applied anywhere. Requires 20261203130000_krepay_ledger_foundation.sql and the existing
-- public.paddle_webhook_events (20261128100000). Additive, service role only:
--   krepay_subscription_refunded_revenue(txn)     the revenue already refunded against one Paddle transaction (refunds Paddle later reversed do not
--                                                 count). The recorder uses it to refuse a refund beyond the payment.
--   krepay_subscription_refund_reconciliation()   read-only, per Paddle refund adjustment held in paddle_webhook_events (latest event per adjustment)
--                                                 against the ledger (kind subscription_refund, key paddle:adj:<id>:approved).
--
-- state:
--   matched              recorded with the revenue the payload implies (approved), or correctly absent / reversed (pending, rejected, reversed)
--   in_flight            pending approval: nothing to record yet
--   missing_in_ledger    approved and recordable but absent from the ledger: a lost shadow write, or the ledger was off, or the original payment is unknown
--   amount_differs       approved and recorded, but with another amount, or already reversed in the ledger
--   not_recordable       approved but the payload fails the recorder's checks (figures that do not add up, missing parts, a fee retained by Paddle)
--   ledger_not_reversed  Paddle reports the refund reversed but the ledger still counts it
--   ledger_only          in the ledger with no event row
-- It only sees what the event ledger holds, and the live Paddle notification destination must be subscribed to adjustment.* for any refund to be held.
-- Rollback: drop both functions.

create or replace function public.krepay_subscription_refunded_revenue(p_transaction_id text)
returns bigint language sql stable security definer set search_path = public as $$
  select coalesce(sum(l.amount_minor), 0)::bigint
  from public.krepay_journal_entries e
  join public.krepay_journal_lines l on l.entry_id = e.id and l.direction = 'debit'
  join public.krepay_ledger_accounts a on a.id = l.account_id and a.kind = 'platform_revenue'
  where e.kind = 'subscription_refund' and e.provider_ref = p_transaction_id
    and not exists (select 1 from public.krepay_journal_entries r where r.reverses_entry_id = e.id) $$;

create or replace function public.krepay_subscription_refund_reconciliation()
returns table(adjustment_id text, transaction_id text, currency text, status text, expected_minor bigint, ledger_minor bigint, state text)
language plpgsql stable security definer set search_path = public as $$
begin
  return query
  with ev as (
    select distinct on (e.payload #>> '{data,id}')
           e.payload #>> '{data,id}' as adj, e.payload #>> '{data,transaction_id}' as txn,
           upper(coalesce(e.payload #>> '{data,totals,currency_code}', e.payload #>> '{data,currency_code}')) as cur,
           e.payload #>> '{data,status}' as st,
           e.payload #>> '{data,totals,earnings}' as earn, e.payload #>> '{data,totals,fee}' as fee,
           e.payload #>> '{data,totals,tax}' as tax, e.payload #>> '{data,totals,total}' as total,
           e.payload #>> '{data,totals,retained_fee}' as retained
    from public.paddle_webhook_events e
    where e.type in ('adjustment.created', 'adjustment.updated') and e.payload #>> '{data,action}' = 'refund' and e.payload #>> '{data,id}' is not null
    order by e.payload #>> '{data,id}', e.payload ->> 'occurred_at' desc nulls last, e.received_at desc),
  exp as (
    select adj, txn, cur, st,
           case when earn ~ '^\d{1,15}$' and fee ~ '^\d{1,15}$' and tax ~ '^\d{1,15}$' and total ~ '^\d{1,15}$'
                     and earn::bigint + fee::bigint + tax::bigint = total::bigint and earn::bigint + fee::bigint > 0
                     and (retained is null or retained ~ '^0+$')
                then earn::bigint + fee::bigint end as minor
    from ev),
  led as (
    select substring(e.idempotency_key from '^paddle:adj:(.*):approved$') as adj, e.provider_ref as txn, e.currency as cur,
           (select sum(l.amount_minor) from public.krepay_journal_lines l join public.krepay_ledger_accounts a on a.id = l.account_id
              where l.entry_id = e.id and a.kind = 'platform_revenue' and l.direction = 'debit')::bigint as minor,
           exists (select 1 from public.krepay_journal_entries r where r.reverses_entry_id = e.id) as reversed
    from public.krepay_journal_entries e where e.kind = 'subscription_refund')
  select coalesce(exp.adj, led.adj),
         coalesce(exp.txn, led.txn),
         coalesce(exp.cur, led.cur),
         exp.st,
         case when exp.st = 'approved' then exp.minor end,
         case when led.adj is null or led.reversed then 0 else led.minor end::bigint,
         case
           when exp.adj is null then 'ledger_only'
           when exp.st = 'pending_approval' then 'in_flight'
           when exp.st = 'approved' and exp.minor is null then 'not_recordable'
           when exp.st = 'approved' and led.adj is null then 'missing_in_ledger'
           when exp.st = 'approved' and not led.reversed and led.minor = exp.minor and led.cur = exp.cur then 'matched'
           when exp.st = 'approved' then 'amount_differs'
           when exp.st = 'reversed' and led.adj is not null and not led.reversed then 'ledger_not_reversed'
           when led.adj is not null and not led.reversed then 'amount_differs'
           else 'matched'
         end
  from exp full outer join led on led.adj = exp.adj
  order by 1;
end $$;

revoke all on function public.krepay_subscription_refunded_revenue(text) from public, anon, authenticated;
revoke all on function public.krepay_subscription_refund_reconciliation() from public, anon, authenticated;
grant execute on function public.krepay_subscription_refunded_revenue(text) to service_role;
grant execute on function public.krepay_subscription_refund_reconciliation() to service_role;
