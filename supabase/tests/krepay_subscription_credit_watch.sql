-- Behaviour test for 20261203200000_krepay_subscription_credit_watch.sql, on a throwaway local Postgres (never production).
-- Run: psql -v ON_ERROR_STOP=1 -f supabase/tests/krepay_subscription_credit_watch.sql  (applies the foundation, the refund migration and this one itself)
create schema if not exists auth; create table if not exists auth.users(id uuid primary key);
create or replace function auth.uid() returns uuid language sql as $$ select nullif(current_setting('app.uid', true),'')::uuid $$;
do $$ begin create role anon; exception when duplicate_object then null; end $$;
do $$ begin create role authenticated; exception when duplicate_object then null; end $$;
do $$ begin create role service_role; exception when duplicate_object then null; end $$;
create table public.paddle_webhook_events (event_id text primary key, type text not null, payload jsonb not null, received_at timestamptz not null default now());
\i supabase/migrations/20261203130000_krepay_ledger_foundation.sql
\i supabase/migrations/20261203190000_krepay_subscription_refunds.sql
\i supabase/migrations/20261203200000_krepay_subscription_credit_watch.sql

create or replace function pg_temp.assert(cond boolean, msg text) returns void language plpgsql as $$ begin if cond is not true then raise exception '%', msg; end if; end $$;
create or replace function pg_temp.event(eid text, typ text, at text, adj text, act text, st text, txn text, earn text, fee text, tax text, total text) returns void language sql as $$
  insert into public.paddle_webhook_events(event_id, type, payload) values (eid, typ, jsonb_build_object('event_id', eid, 'occurred_at', at, 'data', jsonb_build_object(
    'id', adj, 'action', act, 'status', st, 'transaction_id', txn, 'currency_code', 'USD',
    'totals', jsonb_build_object('currency_code', 'USD', 'earnings', earn, 'fee', fee, 'tax', tax, 'total', total)))) $$;

-- one payment in the ledger (txn_1), none for txn_2
select public.krepay_post_entry('paddle:txn:txn_1:completed', 'subscription_payment', 'USD',
  jsonb_build_array(
    jsonb_build_object('account_id', public.krepay_ensure_account(null, 'provider_clearing', 'USD'), 'direction', 'debit', 'amount_minor', 2728),
    jsonb_build_object('account_id', public.krepay_ensure_account(null, 'provider_fees', 'USD'), 'direction', 'debit', 'amount_minor', 172),
    jsonb_build_object('account_id', public.krepay_ensure_account(null, 'platform_revenue', 'USD'), 'direction', 'credit', 'amount_minor', 2900)),
  null, 'txn_1');

\echo '-- 1. nothing held: the watch is empty'
select pg_temp.assert((select count(*) from public.krepay_subscription_credit_watch()) = 0, 'empty when no credit event');

\echo '-- 2. credits are listed (latest event per adjustment), refunds and chargebacks are not'
select pg_temp.event('c1', 'adjustment.created', '2026-12-01T10:00:00Z', 'adj_c1', 'credit', 'pending_approval', 'txn_1', '1000', '0', '80', '1080');
select pg_temp.event('c2', 'adjustment.updated', '2026-12-01T11:00:00Z', 'adj_c1', 'credit', 'approved', 'txn_1', '1000', '0', '80', '1080');
select pg_temp.event('c3', 'adjustment.updated', '2026-12-01T12:00:00Z', 'adj_c2', 'credit_reverse', 'approved', 'txn_2', '500', 'x', '40', '540');
select pg_temp.event('r1', 'adjustment.updated', '2026-12-01T12:00:00Z', 'adj_r', 'refund', 'approved', 'txn_1', '100', '5', '8', '113');
select pg_temp.event('k1', 'adjustment.updated', '2026-12-01T12:00:00Z', 'adj_k', 'chargeback', 'approved', 'txn_1', '100', '5', '8', '113');
select pg_temp.event('t1', 'transaction.completed', '2026-12-01T12:00:00Z', 'adj_t', 'credit', 'approved', 'txn_1', '100', '5', '8', '113');
select pg_temp.assert((select count(*) from public.krepay_subscription_credit_watch()) = 2, 'two credit adjustments, nothing else');
select pg_temp.assert((select status from public.krepay_subscription_credit_watch() where adjustment_id = 'adj_c1') = 'approved', 'latest event wins');
select pg_temp.assert((select payment_in_ledger from public.krepay_subscription_credit_watch() where adjustment_id = 'adj_c1'), 'credited payment is in the ledger');
select pg_temp.assert(not (select payment_in_ledger from public.krepay_subscription_credit_watch() where adjustment_id = 'adj_c2'), 'credited payment unknown to the ledger');
select pg_temp.assert((select total_minor from public.krepay_subscription_credit_watch() where adjustment_id = 'adj_c1') = 1080, 'total read');
select pg_temp.assert((select fee_minor from public.krepay_subscription_credit_watch() where adjustment_id = 'adj_c2') is null, 'an unreadable figure is null, not guessed');

\echo '-- 3. the watch posts nothing and leaves the refund reconciliation alone'
select pg_temp.assert((select count(*) from public.krepay_journal_entries) = 1, 'no entry posted by the watch');
select pg_temp.assert((select count(*) from public.krepay_subscription_refund_reconciliation() where adjustment_id in ('adj_c1', 'adj_c2')) = 0, 'refund reconciliation does not list credits');

\echo '-- 4. service role only'
select pg_temp.assert(not has_function_privilege('anon', 'public.krepay_subscription_credit_watch()', 'execute'), 'anon cannot run it');
select pg_temp.assert(not has_function_privilege('authenticated', 'public.krepay_subscription_credit_watch()', 'execute'), 'authenticated cannot run it');
select pg_temp.assert(has_function_privilege('service_role', 'public.krepay_subscription_credit_watch()', 'execute'), 'service role can');
\echo 'ALL KREPAY SUBSCRIPTION CREDIT WATCH CHECKS PASSED'
