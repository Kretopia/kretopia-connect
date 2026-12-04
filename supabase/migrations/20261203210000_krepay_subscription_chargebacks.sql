-- KrePay Paddle chargebacks. REVIEW FILE: not applied anywhere. Requires 20261203130000_krepay_ledger_foundation.sql, the existing
-- public.paddle_webhook_events (20261128100000) and 20261203190000_krepay_subscription_refunds.sql. Additive, service role only:
--   krepay_subscription_refunded_revenue(txn)          REPLACED: revenue already given back against one Paddle transaction now counts refunds AND
--                                                      chargebacks (kind subscription_refund / subscription_chargeback), neither once reversed. The
--                                                      recorder uses it to refuse a refund or chargeback beyond the payment.
--   krepay_open_subscription_chargebacks(txn)          the recorded chargebacks of one transaction not yet reversed, with the revenue each took. The
--                                                      recorder matches a chargeback_reverse against exactly one of them.
--   krepay_subscription_chargeback_reconciliation()    read-only, per chargeback-family adjustment held in paddle_webhook_events (latest event per
--                                                      adjustment) against the ledger (kind subscription_chargeback, key paddle:adj:<id>:approved).
--
-- state:
--   matched               recorded with the revenue the payload implies, or correctly absent / reversed
--   missing_in_ledger     approved and recordable but absent from the ledger (lost shadow write, ledger off, or the original payment is unknown)
--   amount_differs        approved and recorded, but with another amount or currency, or already reversed in the ledger
--   not_recordable        approved but the payload fails the recorder's checks (figures that do not add up, missing parts, a fee kept by Paddle)
--   status_unrecognised   a chargeback whose status is neither approved nor reversed: the initial status of a chargeback is not documented
--   ledger_not_reversed   Paddle reports the chargeback reversed but the ledger still counts it
--   reverse_unlinked      a chargeback_reverse is held while a recorded chargeback of that transaction is still open in the ledger
--   warning_not_recorded  chargeback_warning / chargeback_warning_reverse: not posted (the documentation does not say whether money moves)
--   ledger_only           in the ledger with no event row
-- chargeback_fee_payout is payout_totals.chargeback_fee.amount as Paddle sent it (text, payout currency). It is NOT posted: it is shown so it is not lost.
-- It only sees what the event ledger holds; the live Paddle notification destination must be subscribed to adjustment.* for any chargeback to be held.
-- Rollback: drop the two new functions and restore krepay_subscription_refunded_revenue from 20261203190000.

create or replace function public.krepay_subscription_refunded_revenue(p_transaction_id text)
returns bigint language sql stable security definer set search_path = public as $$
  select coalesce(sum(l.amount_minor), 0)::bigint
  from public.krepay_journal_entries e
  join public.krepay_journal_lines l on l.entry_id = e.id and l.direction = 'debit'
  join public.krepay_ledger_accounts a on a.id = l.account_id and a.kind = 'platform_revenue'
  where e.kind in ('subscription_refund', 'subscription_chargeback') and e.provider_ref = p_transaction_id
    and not exists (select 1 from public.krepay_journal_entries r where r.reverses_entry_id = e.id) $$;

create or replace function public.krepay_open_subscription_chargebacks(p_transaction_id text)
returns table(entry_id uuid, idempotency_key text, currency text, revenue_minor bigint)
language sql stable security definer set search_path = public as $$
  select e.id, e.idempotency_key, e.currency,
         (select coalesce(sum(l.amount_minor), 0) from public.krepay_journal_lines l join public.krepay_ledger_accounts a on a.id = l.account_id
            where l.entry_id = e.id and l.direction = 'debit' and a.kind = 'platform_revenue')::bigint
  from public.krepay_journal_entries e
  where e.kind = 'subscription_chargeback' and e.provider_ref = p_transaction_id
    and not exists (select 1 from public.krepay_journal_entries r where r.reverses_entry_id = e.id)
  order by e.created_at, e.id $$;

create or replace function public.krepay_subscription_chargeback_reconciliation()
returns table(adjustment_id text, action text, transaction_id text, currency text, status text, expected_minor bigint, ledger_minor bigint, chargeback_fee_payout text, state text)
language plpgsql stable security definer set search_path = public as $$
begin
  return query
  with ev as (
    select distinct on (e.payload #>> '{data,id}')
           e.payload #>> '{data,id}' as adj, e.payload #>> '{data,action}' as act, e.payload #>> '{data,transaction_id}' as txn,
           upper(coalesce(e.payload #>> '{data,totals,currency_code}', e.payload #>> '{data,currency_code}')) as cur,
           e.payload #>> '{data,status}' as st,
           e.payload #>> '{data,totals,earnings}' as earn, e.payload #>> '{data,totals,fee}' as fee,
           e.payload #>> '{data,totals,tax}' as tax, e.payload #>> '{data,totals,total}' as total,
           e.payload #>> '{data,totals,retained_fee}' as retained,
           e.payload #>> '{data,payout_totals,chargeback_fee,amount}' as cbfee
    from public.paddle_webhook_events e
    where e.type in ('adjustment.created', 'adjustment.updated')
      and e.payload #>> '{data,action}' in ('chargeback', 'chargeback_reverse', 'chargeback_warning', 'chargeback_warning_reverse')
      and e.payload #>> '{data,id}' is not null
    order by e.payload #>> '{data,id}', e.payload ->> 'occurred_at' desc nulls last, e.received_at desc),
  exp as (
    select adj, act, txn, cur, st, cbfee,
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
    from public.krepay_journal_entries e where e.kind = 'subscription_chargeback'),
  cb as (
    select coalesce(exp.adj, led.adj) as adj, coalesce(exp.act, 'chargeback') as act, coalesce(exp.txn, led.txn) as txn, coalesce(exp.cur, led.cur) as cur,
           exp.st as st, case when exp.st = 'approved' then exp.minor end as expected,
           case when led.adj is null or led.reversed then 0 else led.minor end::bigint as ledgered, exp.cbfee as cbfee,
           case
             when exp.adj is null then 'ledger_only'
             when exp.st = 'approved' and exp.minor is null then 'not_recordable'
             when exp.st = 'approved' and led.adj is null then 'missing_in_ledger'
             when exp.st = 'approved' and not led.reversed and led.minor = exp.minor and led.cur = exp.cur then 'matched'
             when exp.st = 'approved' then 'amount_differs'
             when exp.st = 'reversed' and led.adj is not null and not led.reversed then 'ledger_not_reversed'
             when exp.st = 'reversed' then 'matched'
             else 'status_unrecognised'
           end as state
    from (select * from exp where act = 'chargeback') exp full outer join led on led.adj = exp.adj),
  other as (
    select exp.adj, exp.act, exp.txn, exp.cur, exp.st, null::bigint as expected, 0::bigint as ledgered, exp.cbfee,
           case when exp.act = 'chargeback_reverse'
                  then case when exists (select 1 from public.krepay_open_subscription_chargebacks(exp.txn)) then 'reverse_unlinked' else 'matched' end
                else 'warning_not_recorded' end as state
    from exp where exp.act <> 'chargeback')
  select cb.adj, cb.act, cb.txn, cb.cur, cb.st, cb.expected, cb.ledgered, cb.cbfee, cb.state from cb
  union all
  select other.adj, other.act, other.txn, other.cur, other.st, other.expected, other.ledgered, other.cbfee, other.state from other
  order by 1;
end $$;

revoke all on function public.krepay_subscription_refunded_revenue(text) from public, anon, authenticated;
revoke all on function public.krepay_open_subscription_chargebacks(text) from public, anon, authenticated;
revoke all on function public.krepay_subscription_chargeback_reconciliation() from public, anon, authenticated;
grant execute on function public.krepay_subscription_refunded_revenue(text) to service_role;
grant execute on function public.krepay_open_subscription_chargebacks(text) to service_role;
grant execute on function public.krepay_subscription_chargeback_reconciliation() to service_role;
