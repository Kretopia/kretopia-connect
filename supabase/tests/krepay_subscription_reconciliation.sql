-- Behaviour test for 20261203180000_krepay_subscription_reconciliation.sql, on a throwaway local Postgres (never production).
-- Run: psql -v ON_ERROR_STOP=1 -f supabase/tests/krepay_subscription_reconciliation.sql  (applies the foundation and this migration itself)
create schema if not exists auth; create table if not exists auth.users(id uuid primary key);
create or replace function auth.uid() returns uuid language sql as $$ select nullif(current_setting('app.uid', true),'')::uuid $$;
do $$ begin create role anon; exception when duplicate_object then null; end $$;
do $$ begin create role authenticated; exception when duplicate_object then null; end $$;
do $$ begin create role service_role; exception when duplicate_object then null; end $$;
create table public.paddle_webhook_events (event_id text primary key, type text not null, payload jsonb not null, received_at timestamptz not null default now());
\i supabase/migrations/20261203130000_krepay_ledger_foundation.sql
\i supabase/migrations/20261203180000_krepay_subscription_reconciliation.sql

create or replace function pg_temp.assert(cond boolean, msg text) returns void language plpgsql as $$ begin if cond is not true then raise exception '%', msg; end if; end $$;
create or replace function pg_temp.expect_fail(stmt text, needle text) returns void language plpgsql as $$
begin
  begin execute stmt; exception when others then
    if sqlerrm ilike '%' || needle || '%' then return; end if;
    raise exception 'expected error containing [%] but got [%]', needle, sqlerrm;
  end;
  raise exception 'expected failure but statement succeeded: %', stmt;
end $$;
create or replace function pg_temp.state(id text) returns text language sql as $$ select state from public.krepay_subscription_reconciliation() where transaction_id = id $$;
create or replace function pg_temp.event(id text, txn text, earn text, fee text, tax text, total text, cur text default 'USD') returns void language sql as $$
  insert into public.paddle_webhook_events(event_id, type, payload) values (id, 'transaction.completed', jsonb_build_object('event_id', id, 'data', jsonb_build_object(
    'id', txn, 'currency_code', cur, 'details', jsonb_build_object('totals', jsonb_build_object('currency_code', cur, 'earnings', earn, 'fee', fee, 'tax', tax, 'total', total))))) $$;
-- post a revenue entry the way the recorder does
create or replace function pg_temp.post(txn text, earn bigint, fee bigint) returns uuid language sql as $$
  select public.krepay_post_entry('paddle:txn:' || txn || ':completed', 'subscription_payment', 'USD',
    jsonb_build_array(
      jsonb_build_object('account_id', public.krepay_ensure_account(null, 'provider_clearing', 'USD'), 'direction', 'debit', 'amount_minor', earn),
      jsonb_build_object('account_id', public.krepay_ensure_account(null, 'provider_fees', 'USD'), 'direction', 'debit', 'amount_minor', fee),
      jsonb_build_object('account_id', public.krepay_ensure_account(null, 'platform_revenue', 'USD'), 'direction', 'credit', 'amount_minor', earn + fee)),
    null, txn) $$;

select pg_temp.event('e1', 'txn_ok', '2728', '172', '232', '3132');
select pg_temp.event('e2', 'txn_lost', '1000', '60', '80', '1140');
select pg_temp.event('e3', 'txn_diff', '2000', '100', '0', '2100');
select pg_temp.event('e4', 'txn_bad', '2729', '172', '232', '3132');
select pg_temp.event('e5', 'txn_free', '0', '0', '0', '0');
insert into public.paddle_webhook_events(event_id, type, payload) values ('e6', 'subscription.created', '{"data":{"id":"sub_1"}}');
select pg_temp.post('txn_ok', 2728, 172);
select pg_temp.post('txn_diff', 1999, 100);
select pg_temp.post('txn_orphan', 500, 25);

\echo '-- 1. each state is reported'
select pg_temp.assert(pg_temp.state('txn_ok') = 'matched', 'txn_ok matched');
select pg_temp.assert(pg_temp.state('txn_lost') = 'missing_in_ledger', 'txn_lost missing');
select pg_temp.assert(pg_temp.state('txn_diff') = 'amount_differs', 'txn_diff differs');
select pg_temp.assert(pg_temp.state('txn_bad') = 'not_recordable', 'figures that do not add up are not recordable');
select pg_temp.assert(pg_temp.state('txn_free') = 'not_recordable', 'a free transaction is not recordable');
select pg_temp.assert(pg_temp.state('txn_orphan') = 'ledger_only', 'ledger entry without an event row');

\echo '-- 2. other event types are not transactions'
select pg_temp.assert((select count(*) from public.krepay_subscription_reconciliation() where transaction_id = 'sub_1') = 0, 'a subscription event is not listed');

\echo '-- 3. the ledger shows revenue, the fee and what Paddle owes'
select pg_temp.assert((select sum(balance_minor) from public.krepay_ledger_accounts where kind = 'platform_revenue') = 2900 + 2099 + 525, 'revenue is earnings + fee per payment');
select pg_temp.assert((select sum(balance_minor) from public.krepay_ledger_accounts where kind = 'provider_fees') = 172 + 100 + 25, 'fees are recorded');

\echo '-- 4. read-only, service role only'
select pg_temp.assert((select count(*) from public.paddle_webhook_events) = 6, 'event ledger untouched');
set role authenticated;
select pg_temp.expect_fail($q$select * from public.krepay_subscription_reconciliation()$q$, 'permission denied');
reset role;
\echo 'ALL KREPAY SUBSCRIPTION CHECKS PASSED'
