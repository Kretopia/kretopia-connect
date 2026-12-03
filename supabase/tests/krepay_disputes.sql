-- Behaviour test for 20261203170000_krepay_disputes.sql, on a throwaway local Postgres (never production).
-- Run: psql -v ON_ERROR_STOP=1 -f supabase/tests/krepay_disputes.sql  (applies the foundation and this migration itself)
create schema if not exists auth; create table if not exists auth.users(id uuid primary key);
create or replace function auth.uid() returns uuid language sql as $$ select nullif(current_setting('app.uid', true),'')::uuid $$;
do $$ begin create role anon; exception when duplicate_object then null; end $$;
do $$ begin create role authenticated; exception when duplicate_object then null; end $$;
do $$ begin create role service_role; exception when duplicate_object then null; end $$;
\i supabase/migrations/20261203130000_krepay_ledger_foundation.sql
\i supabase/migrations/20261203170000_krepay_disputes.sql

create or replace function pg_temp.assert(cond boolean, msg text) returns void language plpgsql as $$ begin if cond is not true then raise exception '%', msg; end if; end $$;
create or replace function pg_temp.expect_fail(stmt text, needle text) returns void language plpgsql as $$
begin
  begin execute stmt; exception when others then
    if sqlerrm ilike '%' || needle || '%' then return; end if;
    raise exception 'expected error containing [%] but got [%]', needle, sqlerrm;
  end;
  raise exception 'expected failure but statement succeeded: %', stmt;
end $$;
create or replace function pg_temp.bal(k text) returns bigint language sql as $$ select coalesce(sum(balance_minor), 0)::bigint from public.krepay_ledger_accounts where kind = k $$;
create or replace function pg_temp.state(id text) returns text language sql as $$ select state from public.krepay_open_disputes() where dispute_id = id $$;
-- post a two-line entry: Dr first account kind / Cr second (platform-level accounts only)
create or replace function pg_temp.post(key text, kind text, dr text, cr text, minor bigint, rev uuid default null) returns uuid language sql as $$
  select public.krepay_post_entry(key, kind, 'USD',
    jsonb_build_array(
      jsonb_build_object('account_id', public.krepay_ensure_account(null, dr, 'USD'), 'direction', 'debit', 'amount_minor', minor),
      jsonb_build_object('account_id', public.krepay_ensure_account(null, cr, 'USD'), 'direction', 'credit', 'amount_minor', minor)),
    rev, 'pi_1') $$;

\echo '-- 1. the new kinds are accepted, and an unknown kind is still refused'
select pg_temp.post('stripe:dispute:dp_open:withdrawn', 'dispute_withdrawal', 'dispute_holds', 'provider_clearing', 5000);
select pg_temp.expect_fail($q$select public.krepay_ensure_account(null, 'made_up_kind', 'USD')$q$, 'check constraint');

\echo '-- 2. holds are debit-normal and not anyone''s balance'
select pg_temp.assert(pg_temp.bal('dispute_holds') = 5000, 'holds shows +5000 from its debit side');
select pg_temp.assert(pg_temp.bal('provider_clearing') = -5000, 'clearing shows the money left');

\echo '-- 3. each outcome is reported'
select pg_temp.post('stripe:dispute:dp_won:withdrawn', 'dispute_withdrawal', 'dispute_holds', 'provider_clearing', 700) as w \gset
select pg_temp.post('stripe:dispute:dp_won:reinstated', 'reversal:dispute_withdrawal', 'provider_clearing', 'dispute_holds', 700, :'w'::uuid);
select pg_temp.post('stripe:dispute:dp_lost:withdrawn', 'dispute_withdrawal', 'dispute_holds', 'provider_clearing', 900);
select pg_temp.post('stripe:dispute:dp_lost:lost', 'dispute_loss', 'dispute_losses', 'dispute_holds', 900);
select pg_temp.assert(pg_temp.state('dp_open') = 'open', 'dp_open is open');
select pg_temp.assert(pg_temp.state('dp_won') = 'reinstated', 'dp_won is reinstated');
select pg_temp.assert(pg_temp.state('dp_lost') = 'lost', 'dp_lost is lost');
select pg_temp.assert((select amount_minor from public.krepay_open_disputes() where dispute_id = 'dp_lost') = 900, 'amount is the withdrawal');
select pg_temp.assert((select payment_intent from public.krepay_open_disputes() where dispute_id = 'dp_open') = 'pi_1', 'traceable to the payment');

\echo '-- 4. only what is open stays held; the loss is recorded once'
select pg_temp.assert(pg_temp.bal('dispute_holds') = 5000, 'only the open dispute is still held');
select pg_temp.assert(pg_temp.bal('dispute_losses') = 900, 'losses hold the one lost dispute');

\echo '-- 5. a reinstatement that does not mirror, or a second one, is refused'
select pg_temp.expect_fail($q$select pg_temp.post('stripe:dispute:dp_won:again', 'reversal:dispute_withdrawal', 'provider_clearing', 'dispute_holds', 700, (select id from public.krepay_journal_entries where idempotency_key = 'stripe:dispute:dp_won:withdrawn'))$q$, 'reverses_entry_id');
select pg_temp.expect_fail($q$select pg_temp.post('stripe:dispute:dp_open:partial', 'reversal:dispute_withdrawal', 'provider_clearing', 'dispute_holds', 100, (select id from public.krepay_journal_entries where idempotency_key = 'stripe:dispute:dp_open:withdrawn'))$q$, 'mirror');

\echo '-- 6. service role only'
set role authenticated;
select pg_temp.expect_fail($q$select * from public.krepay_open_disputes()$q$, 'permission denied');
reset role;
\echo 'ALL KREPAY DISPUTE CHECKS PASSED'
