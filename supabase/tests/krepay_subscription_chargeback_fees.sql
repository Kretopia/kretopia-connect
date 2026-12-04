-- Behaviour test for 20261203220000_krepay_subscription_chargeback_fees.sql, on a throwaway local Postgres (never production).
-- Run: psql -v ON_ERROR_STOP=1 -f supabase/tests/krepay_subscription_chargeback_fees.sql  (applies the foundation and this migration itself)
create schema if not exists auth; create table if not exists auth.users(id uuid primary key);
create or replace function auth.uid() returns uuid language sql as $$ select nullif(current_setting('app.uid', true),'')::uuid $$;
do $$ begin create role anon; exception when duplicate_object then null; end $$;
do $$ begin create role authenticated; exception when duplicate_object then null; end $$;
do $$ begin create role service_role; exception when duplicate_object then null; end $$;
create table public.paddle_webhook_events (event_id text primary key, type text not null, payload jsonb not null, received_at timestamptz not null default now());
\i supabase/migrations/20261203130000_krepay_ledger_foundation.sql
\i supabase/migrations/20261203220000_krepay_subscription_chargeback_fees.sql

create or replace function pg_temp.assert(cond boolean, msg text) returns void language plpgsql as $$ begin if cond is not true then raise exception '%', msg; end if; end $$;
create or replace function pg_temp.state(id text) returns text language sql as $$ select state from public.krepay_subscription_chargeback_fee_reconciliation() where adjustment_id = id $$;
-- a chargeback event: (event id, type, occurred_at, adjustment id, action, status, txn, fee amount or null, payout currency or null)
create or replace function pg_temp.event(eid text, typ text, at text, adj text, act text, st text, txn text, fee text, cur text) returns void language sql as $$
  insert into public.paddle_webhook_events(event_id, type, payload) values (eid, typ, jsonb_build_object('event_id', eid, 'occurred_at', at, 'data', jsonb_strip_nulls(jsonb_build_object(
    'id', adj, 'action', act, 'status', st, 'transaction_id', txn,
    'payout_totals', jsonb_strip_nulls(jsonb_build_object('currency_code', cur, 'chargeback_fee', case when fee is null then null else jsonb_build_object('amount', fee, 'original', null) end)))))) $$;
-- the fee entry as the recorder posts it: Dr provider_fees / Cr provider_clearing, in the payout currency
create or replace function pg_temp.fee(adj text, txn text, cur text, amount bigint) returns uuid language sql as $$
  select public.krepay_post_entry('paddle:adj:' || adj || ':chargeback_fee', 'subscription_chargeback_fee', cur,
    jsonb_build_array(
      jsonb_build_object('account_id', public.krepay_ensure_account(null, 'provider_fees', cur), 'direction', 'debit', 'amount_minor', amount),
      jsonb_build_object('account_id', public.krepay_ensure_account(null, 'provider_clearing', cur), 'direction', 'credit', 'amount_minor', amount)),
    null, txn) $$;

\echo '-- 1. nothing held: empty'
select pg_temp.assert((select count(*) from public.krepay_subscription_chargeback_fee_reconciliation()) = 0, 'empty when nothing held');

\echo '-- 2. each state is reported (latest event per adjustment wins)'
select pg_temp.event('a1', 'adjustment.created', '2026-12-01T10:00:00Z', 'adj_ok', 'chargeback', 'approved', 'txn_1', '1500', 'USD');
select pg_temp.fee('adj_ok', 'txn_1', 'USD', 1500);
select pg_temp.event('b1', 'adjustment.created', '2026-12-01T10:00:00Z', 'adj_lost', 'chargeback', 'approved', 'txn_1', '1500', 'USD');
select pg_temp.event('c1', 'adjustment.created', '2026-12-01T10:00:00Z', 'adj_diff', 'chargeback', 'approved', 'txn_1', '1500', 'USD');
select pg_temp.fee('adj_diff', 'txn_1', 'USD', 1400);
select pg_temp.event('d1', 'adjustment.created', '2026-12-01T10:00:00Z', 'adj_cur', 'chargeback', 'approved', 'txn_1', '1500', 'USD');
select pg_temp.fee('adj_cur', 'txn_1', 'EUR', 1500);
select pg_temp.event('e1', 'adjustment.created', '2026-12-01T10:00:00Z', 'adj_bad', 'chargeback', 'approved', 'txn_1', '15.00', 'USD');
select pg_temp.event('e2', 'adjustment.created', '2026-12-01T10:00:00Z', 'adj_nocur', 'chargeback', 'approved', 'txn_1', '1500', null);
select pg_temp.event('f1', 'adjustment.created', '2026-12-01T10:00:00Z', 'adj_pend', 'chargeback', 'pending_approval', 'txn_1', '1500', 'USD');
select pg_temp.event('g1', 'adjustment.created', '2026-12-01T10:00:00Z', 'adj_zero', 'chargeback', 'approved', 'txn_1', '0', 'USD');
select pg_temp.event('h1', 'adjustment.created', '2026-12-01T10:00:00Z', 'adj_rev', 'chargeback', 'approved', 'txn_1', '1500', 'USD');
select pg_temp.event('h2', 'adjustment.updated', '2026-12-01T11:00:00Z', 'adj_rev', 'chargeback', 'reversed', 'txn_1', '1500', 'USD');
select pg_temp.fee('adj_rev', 'txn_1', 'USD', 1500);
select pg_temp.event('i1', 'adjustment.created', '2026-12-01T10:00:00Z', 'adj_nofee', 'chargeback', 'approved', 'txn_1', null, 'USD');
select pg_temp.event('j1', 'adjustment.created', '2026-12-01T10:00:00Z', 'adj_stale', 'chargeback', 'approved', 'txn_1', null, 'USD');
select pg_temp.fee('adj_stale', 'txn_1', 'USD', 700);
select pg_temp.fee('adj_ghost', 'txn_1', 'USD', 300);
-- not part of the family: a refund with a fee (the docs show one), a warning, a credit
select pg_temp.event('k1', 'adjustment.created', '2026-12-01T10:00:00Z', 'adj_refund', 'refund', 'approved', 'txn_1', '10', 'USD');
select pg_temp.event('k2', 'adjustment.created', '2026-12-01T10:00:00Z', 'adj_warn', 'chargeback_warning', 'approved', 'txn_1', '1500', 'USD');
select pg_temp.event('k3', 'adjustment.created', '2026-12-01T10:00:00Z', 'adj_credit', 'credit', 'approved', 'txn_1', '1500', 'USD');
select pg_temp.event('k4', 'transaction.completed', '2026-12-01T10:00:00Z', 'adj_txn', 'chargeback', 'approved', 'txn_1', '1500', 'USD');

select pg_temp.assert(pg_temp.state('adj_ok') = 'matched', 'adj_ok matched');
select pg_temp.assert(pg_temp.state('adj_lost') = 'missing_in_ledger', 'adj_lost missing_in_ledger');
select pg_temp.assert(pg_temp.state('adj_diff') = 'amount_differs', 'adj_diff amount_differs');
select pg_temp.assert(pg_temp.state('adj_cur') = 'amount_differs', 'adj_cur amount_differs (other currency)');
select pg_temp.assert(pg_temp.state('adj_bad') = 'not_recordable', 'adj_bad not_recordable (not an integer string)');
select pg_temp.assert(pg_temp.state('adj_nocur') = 'not_recordable', 'adj_nocur not_recordable (no payout currency)');
select pg_temp.assert(pg_temp.state('adj_pend') = 'not_due', 'adj_pend not_due');
select pg_temp.assert(pg_temp.state('adj_zero') = 'matched', 'adj_zero matched (nothing to record)');
select pg_temp.assert(pg_temp.state('adj_rev') = 'kept_after_reversal', 'adj_rev kept_after_reversal');
select pg_temp.assert(pg_temp.state('adj_nofee') is null, 'a chargeback without fee and without entry is not listed');
select pg_temp.assert(pg_temp.state('adj_stale') = 'ledger_only', 'a fee entry while the event holds no fee: ledger_only');
select pg_temp.assert(pg_temp.state('adj_ghost') = 'ledger_only', 'a fee entry with no event row: ledger_only');
select pg_temp.assert((select count(*) from public.krepay_subscription_chargeback_fee_reconciliation() where adjustment_id in ('adj_refund', 'adj_warn', 'adj_credit', 'adj_txn')) = 0, 'refunds, warnings, credits and other event types are not listed');
select pg_temp.assert((select expected_minor from public.krepay_subscription_chargeback_fee_reconciliation() where adjustment_id = 'adj_ok') = 1500, 'expected fee read from the payload');
select pg_temp.assert((select ledger_minor from public.krepay_subscription_chargeback_fee_reconciliation() where adjustment_id = 'adj_diff') = 1400, 'ledger fee read from the entry');
select pg_temp.assert((select currency from public.krepay_subscription_chargeback_fee_reconciliation() where adjustment_id = 'adj_ok') = 'USD', 'payout currency reported');

\echo '-- 3. read-only and service role only'
select pg_temp.assert((select count(*) from public.krepay_journal_entries) = 6, 'the function posts nothing: only the six entries this test posted');
select pg_temp.assert(not has_function_privilege('anon', 'public.krepay_subscription_chargeback_fee_reconciliation()', 'execute'), 'anon cannot run it');
select pg_temp.assert(not has_function_privilege('authenticated', 'public.krepay_subscription_chargeback_fee_reconciliation()', 'execute'), 'authenticated cannot run it');
select pg_temp.assert(has_function_privilege('service_role', 'public.krepay_subscription_chargeback_fee_reconciliation()', 'execute'), 'service role can');
\echo 'ALL KREPAY SUBSCRIPTION CHARGEBACK FEE CHECKS PASSED'
