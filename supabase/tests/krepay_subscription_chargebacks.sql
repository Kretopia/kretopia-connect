-- Behaviour test for 20261203210000_krepay_subscription_chargebacks.sql, on a throwaway local Postgres (never production).
-- Run: psql -v ON_ERROR_STOP=1 -f supabase/tests/krepay_subscription_chargebacks.sql  (applies the foundation, the refund migration and this one itself)
create schema if not exists auth; create table if not exists auth.users(id uuid primary key);
create or replace function auth.uid() returns uuid language sql as $$ select nullif(current_setting('app.uid', true),'')::uuid $$;
do $$ begin create role anon; exception when duplicate_object then null; end $$;
do $$ begin create role authenticated; exception when duplicate_object then null; end $$;
do $$ begin create role service_role; exception when duplicate_object then null; end $$;
create table public.paddle_webhook_events (event_id text primary key, type text not null, payload jsonb not null, received_at timestamptz not null default now());
\i supabase/migrations/20261203130000_krepay_ledger_foundation.sql
\i supabase/migrations/20261203190000_krepay_subscription_refunds.sql
\i supabase/migrations/20261203210000_krepay_subscription_chargebacks.sql

create or replace function pg_temp.assert(cond boolean, msg text) returns void language plpgsql as $$ begin if cond is not true then raise exception '%', msg; end if; end $$;
create or replace function pg_temp.state(id text) returns text language sql as $$ select state from public.krepay_subscription_chargeback_reconciliation() where adjustment_id = id $$;
-- an adjustment event: (event id, type, occurred_at, adjustment id, action, status, txn, earnings, fee, tax, total, retained fee, chargeback fee in payout currency)
create or replace function pg_temp.event(eid text, typ text, at text, adj text, act text, st text, txn text, earn text, fee text, tax text, total text, retained text default null, cbfee text default null) returns void language sql as $$
  insert into public.paddle_webhook_events(event_id, type, payload) values (eid, typ, jsonb_build_object('event_id', eid, 'occurred_at', at, 'data', jsonb_strip_nulls(jsonb_build_object(
    'id', adj, 'action', act, 'status', st, 'transaction_id', txn, 'currency_code', 'USD',
    'totals', jsonb_strip_nulls(jsonb_build_object('currency_code', 'USD', 'earnings', earn, 'fee', fee, 'tax', tax, 'total', total, 'retained_fee', retained)),
    'payout_totals', case when cbfee is null then null else jsonb_build_object('chargeback_fee', jsonb_build_object('amount', cbfee)) end)))) $$;
create or replace function pg_temp.pay(txn text, earn bigint, fee bigint) returns uuid language sql as $$
  select public.krepay_post_entry('paddle:txn:' || txn || ':completed', 'subscription_payment', 'USD',
    jsonb_build_array(
      jsonb_build_object('account_id', public.krepay_ensure_account(null, 'provider_clearing', 'USD'), 'direction', 'debit', 'amount_minor', earn),
      jsonb_build_object('account_id', public.krepay_ensure_account(null, 'provider_fees', 'USD'), 'direction', 'debit', 'amount_minor', fee),
      jsonb_build_object('account_id', public.krepay_ensure_account(null, 'platform_revenue', 'USD'), 'direction', 'credit', 'amount_minor', earn + fee)),
    null, txn) $$;
-- a given-back-revenue entry as the recorder posts it: kind subscription_refund or subscription_chargeback; reversal when rev is not null
create or replace function pg_temp.giveback(k text, adj text, txn text, earn bigint, fee bigint, rev uuid default null, step text default 'approved') returns uuid language sql as $$
  select public.krepay_post_entry('paddle:adj:' || adj || ':' || step, case when rev is null then k else 'reversal:' || k end, 'USD',
    jsonb_build_array(
      jsonb_build_object('account_id', public.krepay_ensure_account(null, 'platform_revenue', 'USD'), 'direction', case when rev is null then 'debit' else 'credit' end, 'amount_minor', earn + fee),
      jsonb_build_object('account_id', public.krepay_ensure_account(null, 'provider_clearing', 'USD'), 'direction', case when rev is null then 'credit' else 'debit' end, 'amount_minor', earn),
      jsonb_build_object('account_id', public.krepay_ensure_account(null, 'provider_fees', 'USD'), 'direction', case when rev is null then 'credit' else 'debit' end, 'amount_minor', fee)),
    rev, txn) $$;

select pg_temp.pay('txn_1', 2728, 172);
select pg_temp.pay('txn_2', 2728, 172);

\echo '-- 1. refunded revenue counts refunds AND chargebacks, and forgets what was reversed'
select pg_temp.assert(public.krepay_subscription_refunded_revenue('txn_1') = 0, 'nothing given back yet');
select pg_temp.giveback('subscription_refund', 'adj_refund', 'txn_1', 1364, 86) as r1 \gset
select pg_temp.assert(public.krepay_subscription_refunded_revenue('txn_1') = 1450, 'a refund counts');
select pg_temp.giveback('subscription_chargeback', 'adj_ok', 'txn_1', 1364, 86) as c1 \gset
select pg_temp.assert(public.krepay_subscription_refunded_revenue('txn_1') = 2900, 'a chargeback counts too');
select pg_temp.giveback('subscription_chargeback', 'adj_ok', 'txn_1', 1364, 86, :'c1'::uuid, 'reversed');
select pg_temp.assert(public.krepay_subscription_refunded_revenue('txn_1') = 1450, 'a reversed chargeback no longer counts');
select pg_temp.assert(public.krepay_subscription_refunded_revenue('txn_none') = 0, 'unknown transaction');

\echo '-- 2. open chargebacks: unreversed chargebacks only, with the revenue each took'
select pg_temp.giveback('subscription_chargeback', 'adj_open', 'txn_2', 470, 30) as c2 \gset
select pg_temp.assert((select count(*) from public.krepay_open_subscription_chargebacks('txn_1')) = 0, 'txn_1 has none open: refund ignored, chargeback reversed');
select pg_temp.assert((select count(*) from public.krepay_open_subscription_chargebacks('txn_2')) = 1, 'txn_2 has one open');
select pg_temp.assert((select revenue_minor from public.krepay_open_subscription_chargebacks('txn_2')) = 500, 'revenue of the open chargeback');
select pg_temp.assert((select idempotency_key from public.krepay_open_subscription_chargebacks('txn_2')) = 'paddle:adj:adj_open:approved', 'key to mirror it by');
select pg_temp.assert((select count(*) from public.krepay_open_subscription_chargebacks('txn_none')) = 0, 'unknown transaction');

\echo '-- 3. each reconciliation state is reported (latest event per adjustment wins; refunds and credits are not listed)'
-- adj_ok: recorded then reversed in the ledger, and Paddle says reversed too -> matched
select pg_temp.event('a1', 'adjustment.created', '2026-12-01T10:00:00Z', 'adj_ok', 'chargeback', 'approved', 'txn_1', '1364', '86', '116', '1566', null, '1500');
select pg_temp.event('a2', 'adjustment.updated', '2026-12-01T11:00:00Z', 'adj_ok', 'chargeback', 'reversed', 'txn_1', '1364', '86', '116', '1566', null, '1500');
-- adj_lost: approved, recordable, absent from the ledger
select pg_temp.event('b1', 'adjustment.created', '2026-12-01T11:00:00Z', 'adj_lost', 'chargeback', 'approved', 'txn_1', '500', '30', '40', '570');
-- adj_open: approved, recorded with 500 -> matched
select pg_temp.event('o1', 'adjustment.created', '2026-12-01T11:00:00Z', 'adj_open', 'chargeback', 'approved', 'txn_2', '470', '30', '40', '540');
-- adj_diff: approved, recorded with another amount
select pg_temp.giveback('subscription_chargeback', 'adj_diff', 'txn_2', 400, 20) as c3 \gset
select pg_temp.event('c1', 'adjustment.created', '2026-12-01T11:00:00Z', 'adj_diff', 'chargeback', 'approved', 'txn_2', '1000', '50', '0', '1050');
-- adj_bad / adj_kept: approved but not recordable
select pg_temp.event('d1', 'adjustment.created', '2026-12-01T11:00:00Z', 'adj_bad', 'chargeback', 'approved', 'txn_1', '1001', '50', '0', '1050');
select pg_temp.event('e1', 'adjustment.created', '2026-12-01T11:00:00Z', 'adj_kept', 'chargeback', 'approved', 'txn_1', '1000', '50', '0', '1050', '20');
-- adj_pend: a status the recorder does not act on
select pg_temp.event('f1', 'adjustment.created', '2026-12-01T11:00:00Z', 'adj_pend', 'chargeback', 'pending_approval', 'txn_1', '1000', '50', '0', '1050');
-- adj_unrev: Paddle says reversed, the ledger still counts it
select pg_temp.giveback('subscription_chargeback', 'adj_unrev', 'txn_1', 100, 5);
select pg_temp.event('g1', 'adjustment.updated', '2026-12-01T11:00:00Z', 'adj_unrev', 'chargeback', 'reversed', 'txn_1', '100', '5', '0', '105');
-- adj_norec: reversed with nothing ever recorded -> matched
select pg_temp.event('h1', 'adjustment.updated', '2026-12-01T11:00:00Z', 'adj_norec', 'chargeback', 'reversed', 'txn_1', '100', '5', '0', '105');
-- a chargeback_reverse for txn_2 (one still open) and one for txn_3 (none open)
select pg_temp.event('i1', 'adjustment.created', '2026-12-01T12:00:00Z', 'adj_rev_open', 'chargeback_reverse', 'approved', 'txn_2', '470', '30', '40', '540');
select pg_temp.event('i2', 'adjustment.created', '2026-12-01T12:00:00Z', 'adj_rev_none', 'chargeback_reverse', 'approved', 'txn_3', '1364', '86', '116', '1566');
-- warnings
select pg_temp.event('j1', 'adjustment.created', '2026-12-01T12:00:00Z', 'adj_warn', 'chargeback_warning', 'approved', 'txn_1', '100', '5', '8', '113');
select pg_temp.event('j2', 'adjustment.created', '2026-12-01T12:00:00Z', 'adj_warn_rev', 'chargeback_warning_reverse', 'approved', 'txn_1', '100', '5', '8', '113');
-- not part of this family: a refund and a credit
select pg_temp.event('k1', 'adjustment.created', '2026-12-01T12:00:00Z', 'adj_refund', 'refund', 'approved', 'txn_1', '1364', '86', '116', '1566');
select pg_temp.event('k2', 'adjustment.created', '2026-12-01T12:00:00Z', 'adj_credit', 'credit', 'approved', 'txn_1', '100', '5', '8', '113');
-- ledger-only chargeback: no event row
select pg_temp.giveback('subscription_chargeback', 'adj_ghost', 'txn_2', 10, 1);

select pg_temp.assert(pg_temp.state('adj_ok') = 'matched', 'adj_ok matched (approved then reversed on both sides)');
select pg_temp.assert(pg_temp.state('adj_lost') = 'missing_in_ledger', 'adj_lost missing_in_ledger');
select pg_temp.assert(pg_temp.state('adj_open') = 'matched', 'adj_open matched');
select pg_temp.assert(pg_temp.state('adj_diff') = 'amount_differs', 'adj_diff amount_differs');
select pg_temp.assert(pg_temp.state('adj_bad') = 'not_recordable', 'adj_bad not_recordable (figures do not add up)');
select pg_temp.assert(pg_temp.state('adj_kept') = 'not_recordable', 'adj_kept not_recordable (fee kept by Paddle)');
select pg_temp.assert(pg_temp.state('adj_pend') = 'status_unrecognised', 'adj_pend status_unrecognised');
select pg_temp.assert(pg_temp.state('adj_unrev') = 'ledger_not_reversed', 'adj_unrev ledger_not_reversed');
select pg_temp.assert(pg_temp.state('adj_norec') = 'matched', 'adj_norec matched (nothing to undo)');
select pg_temp.assert(pg_temp.state('adj_rev_open') = 'reverse_unlinked', 'a chargeback_reverse beside an open chargeback is reported');
select pg_temp.assert(pg_temp.state('adj_rev_none') = 'matched', 'a chargeback_reverse with nothing open is matched');
select pg_temp.assert(pg_temp.state('adj_warn') = 'warning_not_recorded', 'warning not recorded');
select pg_temp.assert(pg_temp.state('adj_warn_rev') = 'warning_not_recorded', 'warning reverse not recorded');
select pg_temp.assert(pg_temp.state('adj_ghost') = 'ledger_only', 'ledger_only');
select pg_temp.assert((select count(*) from public.krepay_subscription_chargeback_reconciliation() where adjustment_id in ('adj_refund', 'adj_credit')) = 0, 'refunds and credits are not listed');
select pg_temp.assert((select chargeback_fee_payout from public.krepay_subscription_chargeback_reconciliation() where adjustment_id = 'adj_ok') = '1500', 'the chargeback fee is shown, not posted');
select pg_temp.assert((select expected_minor from public.krepay_subscription_chargeback_reconciliation() where adjustment_id = 'adj_open') = 500, 'expected revenue read from the payload');
select pg_temp.assert((select ledger_minor from public.krepay_subscription_chargeback_reconciliation() where adjustment_id = 'adj_ok') = 0, 'a reversed chargeback holds nothing in the ledger');

\echo '-- 4. service role only'
select pg_temp.assert(not has_function_privilege('anon', 'public.krepay_subscription_chargeback_reconciliation()', 'execute'), 'anon cannot reconcile');
select pg_temp.assert(not has_function_privilege('authenticated', 'public.krepay_open_subscription_chargebacks(text)', 'execute'), 'authenticated cannot list chargebacks');
select pg_temp.assert(not has_function_privilege('authenticated', 'public.krepay_subscription_refunded_revenue(text)', 'execute'), 'authenticated cannot sum');
select pg_temp.assert(has_function_privilege('service_role', 'public.krepay_subscription_chargeback_reconciliation()', 'execute'), 'service role can');
\echo 'ALL KREPAY SUBSCRIPTION CHARGEBACK CHECKS PASSED'
