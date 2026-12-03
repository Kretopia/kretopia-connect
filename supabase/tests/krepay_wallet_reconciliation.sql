-- Behaviour test for 20261203150000_krepay_wallet_reconciliation.sql, on a throwaway local Postgres (never production).
-- Run: psql -v ON_ERROR_STOP=1 -f supabase/tests/krepay_wallet_reconciliation.sql  (applies the foundation and this migration itself)
create schema if not exists auth; create table if not exists auth.users(id uuid primary key);
create or replace function auth.uid() returns uuid language sql as $$ select nullif(current_setting('app.uid', true),'')::uuid $$;
do $$ begin create role anon; exception when duplicate_object then null; end $$;
do $$ begin create role authenticated; exception when duplicate_object then null; end $$;
do $$ begin create role service_role; exception when duplicate_object then null; end $$;
create table public.wallets(user_id uuid primary key, balance numeric(10,2) not null default 0, updated_at timestamptz default now());
\i supabase/migrations/20261203130000_krepay_ledger_foundation.sql
\i supabase/migrations/20261203150000_krepay_wallet_reconciliation.sql

create or replace function pg_temp.assert(cond boolean, msg text) returns void language plpgsql as $$ begin if cond is not true then raise exception '%', msg; end if; end $$;
create or replace function pg_temp.expect_fail(stmt text, needle text) returns void language plpgsql as $$
begin
  begin execute stmt; exception when others then
    if sqlerrm ilike '%' || needle || '%' then return; end if;
    raise exception 'expected error containing [%] but got [%]', needle, sqlerrm;
  end;
  raise exception 'expected failure but statement succeeded: %', stmt;
end $$;

insert into public.wallets values ('00000000-0000-0000-0000-00000000000a', 12.34), ('00000000-0000-0000-0000-00000000000b', 0), ('00000000-0000-0000-0000-00000000000c', 5.00);

\echo '-- 1. before opening: every funded wallet differs from the (empty) ledger'
select pg_temp.assert((select count(*) from public.krepay_wallet_reconciliation() where diff_minor <> 0) = 2, 'two funded wallets should differ before opening');

\echo '-- 2. opening posts the positive difference once, never touches wallets, and is idempotent'
select count(*) filter (where action = 'opened') as opened from public.krepay_post_wallet_opening_balances() \gset
select pg_temp.assert(:opened = 2, 'two wallets should be opened');
select pg_temp.assert((select count(*) from public.krepay_wallet_reconciliation() where diff_minor <> 0) = 0, 'after opening the ledger equals the wallets');
select count(*) filter (where action = 'opened') as reopened from public.krepay_post_wallet_opening_balances() \gset
select pg_temp.assert(:reopened = 0, 'a second run must open nothing');
select pg_temp.assert((select balance from public.wallets where user_id = '00000000-0000-0000-0000-00000000000a') = 12.34, 'wallets must be untouched');
select pg_temp.assert((select balance_minor from public.krepay_ledger_accounts where owner_user_id = '00000000-0000-0000-0000-00000000000a' and kind = 'user_available') = 1234, 'ledger holds 1234 for A');

\echo '-- 3. drift is visible: a wallet movement the ledger never saw'
update public.wallets set balance = balance + 1.00 where user_id = '00000000-0000-0000-0000-00000000000c';
select pg_temp.assert((select diff_minor from public.krepay_wallet_reconciliation() where user_id = '00000000-0000-0000-0000-00000000000c') = 100, 'drift of 100 must show');
select pg_temp.assert((select count(*) from public.krepay_wallet_reconciliation() where diff_minor <> 0) = 1, 'only C drifts');

\echo '-- 4. a ledger ABOVE its wallet is reported, never forced'
update public.wallets set balance = 2.00 where user_id = '00000000-0000-0000-0000-00000000000a';
select pg_temp.assert((select action from public.krepay_post_wallet_opening_balances() where user_id = '00000000-0000-0000-0000-00000000000a') = 'needs_review', 'negative difference is needs_review');
select pg_temp.assert((select balance_minor from public.krepay_ledger_accounts where owner_user_id = '00000000-0000-0000-0000-00000000000a' and kind = 'user_available') = 1234, 'ledger untouched by needs_review');

\echo '-- 5. service role only'
set role authenticated;
select pg_temp.expect_fail($q$select * from public.krepay_wallet_reconciliation()$q$, 'permission denied');
select pg_temp.expect_fail($q$select * from public.krepay_post_wallet_opening_balances()$q$, 'permission denied');
reset role;
\echo 'ALL KREPAY WALLET CHECKS PASSED'
