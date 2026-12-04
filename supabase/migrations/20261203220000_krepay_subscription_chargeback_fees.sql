-- KrePay Paddle chargeback FEES. REVIEW FILE: not applied anywhere. Requires 20261203130000_krepay_ledger_foundation.sql and the existing
-- public.paddle_webhook_events (20261128100000). Independent of the other KrePay Paddle migrations. Read-only, service role only:
--   krepay_subscription_chargeback_fee_reconciliation()   per chargeback adjustment held in paddle_webhook_events (latest event per adjustment)
--                                                         against the fee entry in the ledger (kind subscription_chargeback_fee, key
--                                                         paddle:adj:<id>:chargeback_fee, posted in the PAYOUT currency).
--
-- The fee is read from payout_totals.chargeback_fee.amount (payout currency, payout_totals.currency_code), for action chargeback only.
-- state:
--   matched              recorded with the amount the payload implies and the same currency, or no fee to record (absent or zero)
--   missing_in_ledger    approved or reversed chargeback with a positive, readable fee, absent from the ledger (lost shadow write, ledger off)
--   amount_differs       recorded with another amount or currency, or recorded though the payload holds no positive fee
--   not_recordable       a fee that is not a non-negative integer string, or a payout currency that is not a three-letter code
--   not_due              the chargeback is neither approved nor reversed: nothing is posted for it
--   kept_after_reversal  recorded and matched, but Paddle now reports the chargeback reversed. The fee is deliberately not reversed (the
--                        documentation does not say Paddle returns it): an operator must confirm with Paddle whether it was
--   ledger_only          a fee entry in the ledger while the latest event holds no fee, or no event row exists
-- It only sees what the event ledger holds; the live Paddle notification destination must be subscribed to adjustment.* for any chargeback to be held.
-- Rollback: drop the function.

create or replace function public.krepay_subscription_chargeback_fee_reconciliation()
returns table(adjustment_id text, transaction_id text, currency text, status text, expected_minor bigint, ledger_minor bigint, state text)
language plpgsql stable security definer set search_path = public as $$
begin
  return query
  with ev as (
    select distinct on (e.payload #>> '{data,id}')
           e.payload #>> '{data,id}' as adj, e.payload #>> '{data,transaction_id}' as txn, e.payload #>> '{data,status}' as st,
           e.payload #>> '{data,payout_totals,chargeback_fee,amount}' as fee,
           upper(e.payload #>> '{data,payout_totals,currency_code}') as cur
    from public.paddle_webhook_events e
    where e.type in ('adjustment.created', 'adjustment.updated') and e.payload #>> '{data,action}' = 'chargeback' and e.payload #>> '{data,id}' is not null
    order by e.payload #>> '{data,id}', e.payload ->> 'occurred_at' desc nulls last, e.received_at desc),
  exp as (
    select adj, txn, st, cur, fee,
           case when fee ~ '^\d{1,15}$' and cur ~ '^[A-Z]{3}$' then fee::bigint end as minor
    from ev),
  led as (
    select substring(e.idempotency_key from '^paddle:adj:(.*):chargeback_fee$') as adj, e.provider_ref as txn, e.currency as cur,
           (select sum(l.amount_minor) from public.krepay_journal_lines l join public.krepay_ledger_accounts a on a.id = l.account_id
              where l.entry_id = e.id and a.kind = 'provider_fees' and l.direction = 'debit')::bigint as minor
    from public.krepay_journal_entries e where e.kind = 'subscription_chargeback_fee')
  select coalesce(exp.adj, led.adj), coalesce(exp.txn, led.txn), coalesce(exp.cur, led.cur), exp.st,
         case when exp.minor is not null then exp.minor end,
         led.minor,
         case
           when exp.adj is null then 'ledger_only'
           when exp.fee is null then case when led.adj is null then 'matched' else 'ledger_only' end
           when exp.st not in ('approved', 'reversed') then case when led.adj is null then 'not_due' else 'amount_differs' end
           when exp.minor is null then 'not_recordable'
           when exp.minor = 0 then case when led.adj is null then 'matched' else 'amount_differs' end
           when led.adj is null then 'missing_in_ledger'
           when led.minor = exp.minor and led.cur = exp.cur then case when exp.st = 'reversed' then 'kept_after_reversal' else 'matched' end
           else 'amount_differs'
         end
  from exp full outer join led on led.adj = exp.adj
  where exp.adj is null or exp.fee is not null or led.adj is not null
  order by 1;
end $$;

revoke all on function public.krepay_subscription_chargeback_fee_reconciliation() from public, anon, authenticated;
grant execute on function public.krepay_subscription_chargeback_fee_reconciliation() to service_role;
