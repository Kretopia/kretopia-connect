-- Behaviour test for 20261203190000_krepay_subscription_refunds.sql, on a throwaway local Postgres (never production).
-- Run: psql -v ON_ERROR_STOP=1 -f supabase/tests/krepay_subscription_refunds.sql  (applies the foundation and this migration itself)
create schema if not exists auth; create table if not exists auth.users(id uuid primary key);
create or replace function auth.uid() returns uuid language sql as $$ select nullif(current_setting('app.uid', true),'')::uuid $$;
do $$ begin create role anon; exception when duplicate_object then null; end $$;
do $$ begin create role authenticated; exception when duplicate_object then null; end $$;
do $$ begin create role service_role; exception when duplicate_object then null; end $$;
create table public.paddle_webhook_events (event_id text primary key, type text not null, payload jsonb not null, received_at timestamptz not null default now());
\i supabase/migrations/20261203130000_krepay_ledger_foundation.sql
\i supabase/migrations/20261203190000_krepay_subscription_refunds.sql

create or replace function pg_temp.assert(cond boolean, msg text) returns void language plpgsql as $$ begin if cond is not true then raise exception '%', msg; end if; end $$;
create or replace function pg_temp.expect_fail(stmt text, needle text) returns void language plpgsql as $$
begin
  begin execute stmt; exception when others then
    if sqlerrm ilike '%' || needle || '%' then return; end if;
    raise exception 'expected error containing [%] but got [%]', needle, sqlerrm;
  end;
  raise exception 'expected failure but statement succeeded: %', stmt;
end $$;
create or replace function pg_temp.state(id text) returns text language sql as $$ select state from public.krepay_subscription_refund_reconciliation() where adjustment_id = id $$;
-- an adjustment event: (event id, type, occurred_at, adjustment id, status, txn, earnings, fee, tax, total)
create or replace function pg_temp.event(eid text, typ text, at text, adj text, st text, txn text, earn text, fee text, tax text, total text, retained text default null) returns void language sql as $$
  insert into public.paddle_webhook_events(event_id, type, payload) values (eid, typ, jsonb_build_object('event_id', eid, 'occurred_at', at, 'data', jsonb_build_object(
    'id', adj, 'action', 'refund', 'status', st, 'transaction_id', txn, 'currency_code', 'USD',
    'totals', jsonb_strip_nulls(jsonb_build_object('currency_code', 'USD', 'earnings', earn, 'fee', fee, 'tax', tax, 'total', total, 'retained_fee', retained))))) $$;
-- post entries the way the recorder does
create or replace function pg_temp.pay(txn text, earn bigint, fee bigint) returns uuid language sql as $$
  select public.krepay_post_entry('paddle:txn:' || txn || ':completed', 'subscription_payment', 'USD',
    jsonb_build_array(
      jsonb_build_object('account_id', public.krepay_ensure_account(null, 'provider_clearing', 'USD'), 'direction', 'debit', 'amount_minor', earn),
      jsonb_build_object('account_id', public.krepay_ensure_account(null, 'provider_fees', 'USD'), 'direction', 'debit', 'amount_minor', fee),
      jsonb_build_object('account_id', public.krepay_ensure_account(null, 'platform_revenue', 'USD'), 'direction', 'credit', 'amount_minor', earn + fee)),
    null, txn) $$;
create or replace function pg_temp.refund(adj text, txn text, earn bigint, fee bigint, rev uuid default null, step text default 'approved') returns uuid language sql as $$
  select public.krepay_post_entry('paddle:adj:' || adj || ':' || step, case when rev is null then 'subscription_refund' else 'reversal:subscription_refund' end, 'USD',
    jsonb_build_array(
      jsonb_build_object('account_id', public.krepay_ensure_account(null, 'platform_revenue', 'USD'), 'direction', case when rev is null then 'debit' else 'credit' end, 'amount_minor', earn + fee),
      jsonb_build_object('account_id', public.krepay_ensure_account(null, 'provider_clearing', 'USD'), 'direction', case when rev is null then 'credit' else 'debit' end, 'amount_minor', earn),
      jsonb_build_object('account_id', public.krepay_ensure_account(null, 'provider_fees', 'USD'), 'direction', case when rev is null then 'credit' else 'debit' end, 'amount_minor', fee)),
    rev, txn) $$;

select pg_temp.pay('txn_1', 2728, 172);
\echo '-- 1. the helper counts refunded revenue and forgets a refund that was reversed'
select pg_temp.assert(public.krepay_subscription_refunded_revenue('txn_1') = 0, 'nothing refunded yet');
select pg_temp.refund('adj_ok', 'txn_1', 1364, 86) as r1 \gset
select pg_temp.assert(public.krepay_subscription_refunded_revenue('txn_1') = 1450, 'one partial refund');
select pg_temp.refund('adj_rev', 'txn_1', 1364, 86) as r2 \gset
select pg_temp.assert(public.krepay_subscription_refunded_revenue('txn_1') = 2900, 'two partial refunds');
select pg_temp.refund('adj_rev', 'txn_1', 1364, 86, :'r2'::uuid, 'reversed');
select pg_temp.assert(public.krepay_subscription_refunded_revenue('txn_1') = 1450, 'a reversed refund no longer counts');
select pg_temp.assert(public.krepay_subscription_refunded_revenue('txn_none') = 0, 'unknown transaction');

\echo '-- 2. each reconciliation state is reported (latest event per adjustment wins)'
select pg_temp.event('a1', 'adjustment.created', '2026-12-01T10:00:00Z', 'adj_ok', 'pending_approval', 'txn_1', '1364', '86', '116', '1566');
select pg_temp.event('a2', 'adjustment.updated', '2026-12-01T11:00:00Z', 'adj_ok', 'approved', 'txn_1', '1364', '86', '116', '1566');
select pg_temp.event('b1', 'adjustment.updated', '2026-12-01T11:00:00Z', 'adj_lost', 'approved', 'txn_1', '500', '30', '40', '570');
select pg_temp.event('c1', 'adjustment.updated', '2026-12-01T11:00:00Z', 'adj_diff', 'approved', 'txn_1', '1000', '50', '0', '1050');
select pg_temp.event('d1', 'adjustment.updated', '2026-12-01T11:00:00Z', 'adj_bad', 'approved', 'txn_1', '1001', '50', '0', '1050');
select pg_temp.event('e1', 'adjustment.updated', '2026-12-01T11:00:00Z', 'adj_kept', 'approved', 'txn_1', '1000', '50', '0', '1050', '20');
select pg_temp.event('f1', 'adjustment.created', '2026-12-01T11:00:00Z', 'adj_wait', 'pending_approval', 'txn_1', '100', '6', '8', '114');
select pg_temp.event('g1', 'adjustment.updated', '2026-12-01T10:00:00Z', 'adj_rev', 'approved', 'txn_1', '1364', '86', '116', '1566');
select pg_temp.event('g2', 'adjustment.updated', '2026-12-01T12:00:00Z', 'adj_rev', 'reversed', 'txn_1', '1364', '86', '116', '1566');
select pg_temp.event('h1', 'adjustment.updated', '2026-12-01T11:00:00Z', 'adj_revopen', 'reversed', 'txn_1', '100', '6', '8', '114');
select pg_temp.event('i1', 'adjustment.updated', '2026-12-01T11:00:00Z', 'adj_rej', 'rejected', 'txn_1', '100', '6', '8', '114');
insert into public.paddle_webhook_events(event_id, type, payload) values ('j1', 'adjustment.updated', '{"data":{"id":"adj_credit","action":"credit","status":"approved"}}');
select pg_temp.refund('adj_diff', 'txn_1', 999, 50);
select pg_temp.refund('adj_revopen', 'txn_1', 94, 6);
select pg_temp.refund('adj_orphan', 'txn_1', 10, 1);
select pg_temp.assert(pg_temp.state('adj_ok') = 'matched', 'adj_ok matched');
select pg_temp.assert(pg_temp.state('adj_lost') = 'missing_in_ledger', 'adj_lost missing');
select pg_temp.assert(pg_temp.state('adj_diff') = 'amount_differs', 'adj_diff differs');
select pg_temp.assert(pg_temp.state('adj_bad') = 'not_recordable', 'figures that do not add up');
select pg_temp.assert(pg_temp.state('adj_kept') = 'not_recordable', 'a fee kept by Paddle is not guessed');
select pg_temp.assert(pg_temp.state('adj_wait') = 'in_flight', 'pending approval is in flight');
select pg_temp.assert(pg_temp.state('adj_rev') = 'matched', 'reversed in both');
select pg_temp.assert(pg_temp.state('adj_revopen') = 'ledger_not_reversed', 'Paddle reversed it, the ledger still counts it');
select pg_temp.assert(pg_temp.state('adj_rej') = 'matched', 'a rejected refund is correctly absent');
select pg_temp.assert(pg_temp.state('adj_orphan') = 'ledger_only', 'ledger entry without an event row');
select pg_temp.assert((select count(*) from public.krepay_subscription_refund_reconciliation() where adjustment_id = 'adj_credit') = 0, 'a credit is not a refund');

\echo '-- 3. read-only, service role only'
select pg_temp.assert((select count(*) from public.paddle_webhook_events) = 12, 'event ledger untouched');
set role authenticated;
select pg_temp.expect_fail($q$select * from public.krepay_subscription_refund_reconciliation()$q$, 'permission denied');
select pg_temp.expect_fail($q$select public.krepay_subscription_refunded_revenue('txn_1')$q$, 'permission denied');
reset role;
\echo 'ALL KREPAY SUBSCRIPTION REFUND CHECKS PASSED'
