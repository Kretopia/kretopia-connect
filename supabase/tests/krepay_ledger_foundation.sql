-- Behaviour test for 20261203130000_krepay_ledger_foundation.sql, on a throwaway local Postgres (never production).
-- Run:  psql -v ON_ERROR_STOP=1 -f supabase/tests/krepay_ledger_foundation.sql   (the file applies the migration itself)
-- Every check RAISES on failure; the last line printed is "ALL KREPAY LEDGER CHECKS PASSED". Concurrency is checked separately (see end of file).

create schema if not exists auth; create table if not exists auth.users(id uuid primary key);
create or replace function auth.uid() returns uuid language sql as $$ select nullif(current_setting('app.uid', true),'')::uuid $$;
do $$ begin create role anon; exception when duplicate_object then null; end $$;
do $$ begin create role authenticated; exception when duplicate_object then null; end $$;
do $$ begin create role service_role; exception when duplicate_object then null; end $$;
grant usage on schema public, auth to anon, authenticated, service_role;

\i supabase/migrations/20261203130000_krepay_ledger_foundation.sql

create or replace function pg_temp.assert(cond boolean, msg text) returns void language plpgsql as $$ begin if cond is not true then raise exception '%', msg; end if; end $$;

create or replace function pg_temp.expect_fail(stmt text, needle text) returns void language plpgsql as $$
begin
  begin execute stmt; exception when others then
    if sqlerrm ilike '%' || needle || '%' then return; end if;
    raise exception 'expected error containing [%] but got [%] for: %', needle, sqlerrm, stmt;
  end;
  raise exception 'expected failure but statement succeeded: %', stmt;
end $$;

insert into auth.users values ('00000000-0000-0000-0000-00000000000a'),('00000000-0000-0000-0000-00000000000b');
insert into public.krepay_ledger_accounts(id, owner_user_id, kind, currency) values
  ('a0000000-0000-0000-0000-000000000001', null, 'provider_clearing', 'EUR'),
  ('a0000000-0000-0000-0000-000000000002', '00000000-0000-0000-0000-00000000000a', 'user_available', 'EUR'),
  ('a0000000-0000-0000-0000-000000000003', null, 'platform_revenue', 'EUR'),
  ('a0000000-0000-0000-0000-000000000004', '00000000-0000-0000-0000-00000000000b', 'user_available', 'EUR'),
  ('a0000000-0000-0000-0000-000000000005', null, 'provider_clearing', 'USD');

\echo '-- 1. balanced entry posts and moves balances'
select public.krepay_post_entry('pay-1','payment','EUR','[
  {"account_id":"a0000000-0000-0000-0000-000000000001","direction":"debit","amount_minor":1000},
  {"account_id":"a0000000-0000-0000-0000-000000000002","direction":"credit","amount_minor":900},
  {"account_id":"a0000000-0000-0000-0000-000000000003","direction":"credit","amount_minor":100}]'::jsonb) as e1 \gset
do $$ begin
  if (select balance_minor from krepay_ledger_accounts where id='a0000000-0000-0000-0000-000000000002') <> 900 then raise exception 'creator balance'; end if;
  if (select balance_minor from krepay_ledger_accounts where id='a0000000-0000-0000-0000-000000000001') <> 1000 then raise exception 'clearing balance'; end if;
end $$;

\echo '-- 2. idempotency: same key + same content returns the same entry, posts nothing twice; different content is refused'
select public.krepay_post_entry('pay-1','payment','EUR','[
  {"account_id":"a0000000-0000-0000-0000-000000000001","direction":"debit","amount_minor":1000},
  {"account_id":"a0000000-0000-0000-0000-000000000002","direction":"credit","amount_minor":900},
  {"account_id":"a0000000-0000-0000-0000-000000000003","direction":"credit","amount_minor":100}]'::jsonb) = :'e1'::uuid as same_entry \gset
select pg_temp.assert(:'same_entry'::boolean, 'idempotent replay returned a different entry');
do $$ begin
  if (select count(*) from krepay_journal_entries) <> 1 then raise exception 'replay created an entry'; end if;
  if (select balance_minor from krepay_ledger_accounts where id='a0000000-0000-0000-0000-000000000002') <> 900 then raise exception 'replay moved money'; end if;
end $$;
select pg_temp.expect_fail($q$select public.krepay_post_entry('pay-1','payment','EUR','[{"account_id":"a0000000-0000-0000-0000-000000000001","direction":"debit","amount_minor":5},{"account_id":"a0000000-0000-0000-0000-000000000003","direction":"credit","amount_minor":5}]'::jsonb)$q$, 'different content');

\echo '-- 3. unbalanced, one-line, zero/negative amounts, currency mismatch are refused and leave no trace'
select pg_temp.expect_fail($q$select public.krepay_post_entry('bad-1','x','EUR','[{"account_id":"a0000000-0000-0000-0000-000000000001","direction":"debit","amount_minor":10},{"account_id":"a0000000-0000-0000-0000-000000000003","direction":"credit","amount_minor":9}]'::jsonb)$q$, 'unbalanced');
select pg_temp.expect_fail($q$select public.krepay_post_entry('bad-2','x','EUR','[{"account_id":"a0000000-0000-0000-0000-000000000001","direction":"debit","amount_minor":10}]'::jsonb)$q$, 'at least two lines');
select pg_temp.expect_fail($q$select public.krepay_post_entry('bad-3','x','EUR','[{"account_id":"a0000000-0000-0000-0000-000000000001","direction":"debit","amount_minor":0},{"account_id":"a0000000-0000-0000-0000-000000000003","direction":"credit","amount_minor":0}]'::jsonb)$q$, 'amount_minor');
select pg_temp.expect_fail($q$select public.krepay_post_entry('bad-4','x','EUR','[{"account_id":"a0000000-0000-0000-0000-000000000005","direction":"debit","amount_minor":10},{"account_id":"a0000000-0000-0000-0000-000000000003","direction":"credit","amount_minor":10}]'::jsonb)$q$, 'holds USD');
do $$ begin if (select count(*) from krepay_journal_entries) <> 1 or (select count(*) from krepay_journal_lines) <> 3 then raise exception 'a refused entry left rows behind'; end if; end $$;

\echo '-- 4. a withdrawable balance cannot go below zero'
select pg_temp.expect_fail($q$select public.krepay_post_entry('over-1','payout','EUR','[{"account_id":"a0000000-0000-0000-0000-000000000002","direction":"debit","amount_minor":901},{"account_id":"a0000000-0000-0000-0000-000000000001","direction":"credit","amount_minor":901}]'::jsonb)$q$, 'krepay_account_non_negative');
select public.krepay_post_entry('payout-1','payout','EUR','[{"account_id":"a0000000-0000-0000-0000-000000000002","direction":"debit","amount_minor":900},{"account_id":"a0000000-0000-0000-0000-000000000001","direction":"credit","amount_minor":900}]'::jsonb) as e2 \gset
do $$ begin if (select balance_minor from krepay_ledger_accounts where id='a0000000-0000-0000-0000-000000000002') <> 0 then raise exception 'payout balance'; end if; end $$;

\echo '-- 5. immutability: no update, delete or truncate of entries or lines'
select pg_temp.expect_fail($q$update public.krepay_journal_lines set amount_minor = 1$q$, 'append-only');
select pg_temp.expect_fail($q$delete from public.krepay_journal_lines$q$, 'append-only');
select pg_temp.expect_fail($q$update public.krepay_journal_entries set kind = 'x'$q$, 'append-only');
select pg_temp.expect_fail($q$delete from public.krepay_journal_entries$q$, 'append-only');
select pg_temp.expect_fail($q$truncate public.krepay_journal_lines$q$, 'append-only');

\echo '-- 6. reversal: must mirror the original, and can happen once'
select pg_temp.expect_fail(format($q$select public.krepay_post_entry('rev-bad','reversal','EUR','[{"account_id":"a0000000-0000-0000-0000-000000000002","direction":"credit","amount_minor":800},{"account_id":"a0000000-0000-0000-0000-000000000001","direction":"debit","amount_minor":800}]'::jsonb, %L)$q$, :'e2'), 'does not mirror');
-- the creator already withdrew 900, so reversing the payment would push their balance negative: refused (clawback needs an explicit adjustment policy)
select pg_temp.expect_fail(format($q$select public.krepay_post_entry('rev-1','reversal','EUR','[{"account_id":"a0000000-0000-0000-0000-000000000001","direction":"credit","amount_minor":1000},{"account_id":"a0000000-0000-0000-0000-000000000002","direction":"debit","amount_minor":900},{"account_id":"a0000000-0000-0000-0000-000000000003","direction":"debit","amount_minor":100}]'::jsonb, %L)$q$, :'e1'), 'krepay_account_non_negative');
-- reverse the payout instead, then once more with a new key: second reversal of the same entry is refused
select public.krepay_post_entry('rev-payout','reversal','EUR','[{"account_id":"a0000000-0000-0000-0000-000000000002","direction":"credit","amount_minor":900},{"account_id":"a0000000-0000-0000-0000-000000000001","direction":"debit","amount_minor":900}]'::jsonb, :'e2'::uuid) as r1 \gset
select pg_temp.expect_fail(format($q$select public.krepay_post_entry('rev-payout-again','reversal','EUR','[{"account_id":"a0000000-0000-0000-0000-000000000002","direction":"credit","amount_minor":900},{"account_id":"a0000000-0000-0000-0000-000000000001","direction":"debit","amount_minor":900}]'::jsonb, %L)$q$, :'e2'), 'reverses_entry_id');
do $$ begin if (select balance_minor from krepay_ledger_accounts where id='a0000000-0000-0000-0000-000000000002') <> 900 then raise exception 'reversal balance'; end if; end $$;

\echo '-- 7. ledger as a whole stays balanced per entry and per currency'
do $$ begin
  if exists (select 1 from krepay_journal_lines group by entry_id having sum(amount_minor) filter (where direction='debit') <> sum(amount_minor) filter (where direction='credit')) then raise exception 'unbalanced entry exists'; end if;
end $$;

\echo '-- 8. provider events are claimed once'
select public.krepay_claim_provider_event('stripe','evt_1','payment_intent.succeeded', now()) as first_claim \gset
select public.krepay_claim_provider_event('stripe','evt_1','payment_intent.succeeded', now()) as second_claim \gset
select pg_temp.assert(:'first_claim'::boolean and not :'second_claim'::boolean, 'replayed provider event was claimed twice');

\echo '-- 9. access: clients read only their own accounts and lines; nobody but the service role posts or sees provider events'
set role authenticated; set app.uid = '00000000-0000-0000-0000-00000000000a';
do $$ begin
  if (select count(*) from public.krepay_ledger_accounts) <> 1 then raise exception 'owner should see exactly their own account'; end if;
  if (select count(*) from public.krepay_journal_lines where account_id <> 'a0000000-0000-0000-0000-000000000002') <> 0 then raise exception 'owner sees another account line'; end if;
end $$;
select pg_temp.expect_fail($q$insert into public.krepay_ledger_accounts(owner_user_id, kind, currency) values ('00000000-0000-0000-0000-00000000000a','user_available','EUR')$q$, 'permission denied');
select pg_temp.expect_fail($q$update public.krepay_ledger_accounts set balance_minor = 1000000$q$, 'permission denied');
select pg_temp.expect_fail($q$select public.krepay_post_entry('hack','x','EUR','[]'::jsonb)$q$, 'permission denied');
select pg_temp.expect_fail($q$select count(*) from public.krepay_provider_events$q$, 'permission denied');
reset role;
set role anon;
select pg_temp.expect_fail($q$select count(*) from public.krepay_ledger_accounts$q$, 'permission denied');
reset role;

\echo '-- 10. payment wiring helpers: find-or-create accounts (incl. the NULL-owner platform account), refund deltas, payee_settlement rules'
select public.krepay_ensure_account(null, 'provider_clearing', 'EUR') = 'a0000000-0000-0000-0000-000000000001'::uuid as same_global \gset
select pg_temp.assert(:'same_global'::boolean, 'ensure_account must return the existing global account');
select public.krepay_ensure_account('00000000-0000-0000-0000-00000000000a', 'payee_settlement', 'EUR') as ps1 \gset
select public.krepay_ensure_account('00000000-0000-0000-0000-00000000000a', 'payee_settlement', 'EUR') = :'ps1'::uuid as ps_same \gset
select pg_temp.assert(:'ps_same'::boolean, 'ensure_account must be idempotent');
select pg_temp.expect_fail($q$select public.krepay_ensure_account(null, 'payee_settlement', 'EUR')$q$, 'krepay_account_owner_required');
select public.krepay_post_entry('pay-ps','payment','EUR', jsonb_build_array(
  jsonb_build_object('account_id','a0000000-0000-0000-0000-000000000001','direction','debit','amount_minor',5000),
  jsonb_build_object('account_id',:'ps1','direction','credit','amount_minor',5000)), null, 'pi_x') as pe \gset
select public.krepay_post_entry('refund-ps-1','refund','EUR', jsonb_build_array(
  jsonb_build_object('account_id',:'ps1','direction','debit','amount_minor',1000),
  jsonb_build_object('account_id','a0000000-0000-0000-0000-000000000001','direction','credit','amount_minor',1000)), null, 'pi_x') as r1e \gset
select public.krepay_post_entry('refund-ps-2','refund','EUR', jsonb_build_array(
  jsonb_build_object('account_id',:'ps1','direction','debit','amount_minor',1500),
  jsonb_build_object('account_id','a0000000-0000-0000-0000-000000000001','direction','credit','amount_minor',1500)), null, 'pi_x') as r2e \gset
select public.krepay_refunded_minor('pi_x') = 2500 as sum_ok, public.krepay_refunded_minor('pi_none') = 0 as none_ok \gset
select pg_temp.assert(:'sum_ok'::boolean and :'none_ok'::boolean, 'refunded sum must add the refund entries of that payment only');
-- a refund after the payee's side was fully settled elsewhere must still be recordable: payee_settlement is not a non-negative account
select public.krepay_post_entry('refund-ps-3','refund','EUR', jsonb_build_array(
  jsonb_build_object('account_id',:'ps1','direction','debit','amount_minor',2500),
  jsonb_build_object('account_id','a0000000-0000-0000-0000-000000000001','direction','credit','amount_minor',2500)), null, 'pi_x') is not null as full_ok \gset
select pg_temp.assert(:'full_ok'::boolean, 'full refund must post');
set role authenticated;
select pg_temp.expect_fail($q$select public.krepay_ensure_account(null,'provider_clearing','EUR')$q$, 'permission denied');
select pg_temp.expect_fail($q$select public.krepay_refunded_minor('pi_x')$q$, 'permission denied');
reset role;

\echo '-- 11. refunds by account (milestone shape: one debit, several credits)'
select public.krepay_ensure_account('00000000-0000-0000-0000-00000000000a', 'user_pending', 'EUR') as up \gset
select public.krepay_ensure_account(null, 'platform_revenue', 'EUR') as pr \gset
select public.krepay_post_entry('m-pay','payment','EUR', jsonb_build_array(
  jsonb_build_object('account_id','a0000000-0000-0000-0000-000000000001','direction','debit','amount_minor',11000),
  jsonb_build_object('account_id',:'up','direction','credit','amount_minor',10000),
  jsonb_build_object('account_id',:'pr','direction','credit','amount_minor',1000)), null, 'pi_m') as mp \gset
select public.krepay_post_entry('m-ref-1','refund','EUR', jsonb_build_array(
  jsonb_build_object('account_id',:'up','direction','debit','amount_minor',2000),
  jsonb_build_object('account_id',:'pr','direction','debit','amount_minor',200),
  jsonb_build_object('account_id','a0000000-0000-0000-0000-000000000001','direction','credit','amount_minor',2200)), null, 'pi_m') as mr1 \gset
select (select amount_minor from public.krepay_refunded_by_account('pi_m') where account_id = :'up'::uuid) = 2000
   and (select amount_minor from public.krepay_refunded_by_account('pi_m') where account_id = :'pr'::uuid) = 200
   and public.krepay_refunded_minor('pi_m') = 2200 as by_acct_ok \gset
select pg_temp.assert(:'by_acct_ok'::boolean, 'refunded_by_account / refunded_minor must agree with the posted refund entries');
set role authenticated;
select pg_temp.expect_fail($q$select * from public.krepay_refunded_by_account('pi_m')$q$, 'permission denied');
reset role;

\echo 'ALL KREPAY LEDGER CHECKS PASSED'

-- Concurrency (run from two shells against the same database; account a...02 must hold >= 1000 beforehand):
--   psql -c "select public.krepay_post_entry('race-A','payout','EUR','[{\"account_id\":\"a0000000-0000-0000-0000-000000000002\",\"direction\":\"debit\",\"amount_minor\":600},{\"account_id\":\"a0000000-0000-0000-0000-000000000001\",\"direction\":\"credit\",\"amount_minor\":600}]'::jsonb)" &
--   psql -c "select public.krepay_post_entry('race-B', ...same shape, 600 ...)" &
-- Exactly one succeeds when the balance is 1000; the other fails with krepay_account_non_negative.
