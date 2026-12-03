-- Behaviour test for 20261203160000_krepay_payout_reconciliation.sql, on a throwaway local Postgres (never production).
-- Run: psql -v ON_ERROR_STOP=1 -f supabase/tests/krepay_payout_reconciliation.sql  (applies the foundation and this migration itself)
create schema if not exists auth; create table if not exists auth.users(id uuid primary key);
create or replace function auth.uid() returns uuid language sql as $$ select nullif(current_setting('app.uid', true),'')::uuid $$;
do $$ begin create role anon; exception when duplicate_object then null; end $$;
do $$ begin create role authenticated; exception when duplicate_object then null; end $$;
do $$ begin create role service_role; exception when duplicate_object then null; end $$;
create table public.creator_payouts(id uuid primary key default gen_random_uuid(), user_id uuid not null, stripe_payout_id text unique, amount_cents integer not null, currency text not null, status text not null);
\i supabase/migrations/20261203130000_krepay_ledger_foundation.sql
\i supabase/migrations/20261203160000_krepay_payout_reconciliation.sql

create or replace function pg_temp.assert(cond boolean, msg text) returns void language plpgsql as $$ begin if cond is not true then raise exception '%', msg; end if; end $$;
create or replace function pg_temp.expect_fail(stmt text, needle text) returns void language plpgsql as $$
begin
  begin execute stmt; exception when others then
    if sqlerrm ilike '%' || needle || '%' then return; end if;
    raise exception 'expected error containing [%] but got [%]', needle, sqlerrm;
  end;
  raise exception 'expected failure but statement succeeded: %', stmt;
end $$;
create or replace function pg_temp.state(ref text) returns text language sql as $$ select state from public.krepay_payout_reconciliation() where stripe_payout_id = ref $$;
-- post a payout entry the way the recorder does: Dr payee_settlement (owner) / Cr provider_clearing
create or replace function pg_temp.post_payout(ref text, owner uuid, minor bigint) returns uuid language sql as $$
  select public.krepay_post_entry('stripe:payout:' || ref || ':paid', 'payout', 'USD',
    jsonb_build_array(
      jsonb_build_object('account_id', public.krepay_ensure_account(owner, 'payee_settlement', 'USD'), 'direction', 'debit', 'amount_minor', minor),
      jsonb_build_object('account_id', public.krepay_ensure_account(null, 'provider_clearing', 'USD'), 'direction', 'credit', 'amount_minor', minor)),
    null, ref) $$;

insert into public.creator_payouts(user_id, stripe_payout_id, amount_cents, currency, status) values
  ('00000000-0000-0000-0000-00000000000a', 'po_ok', 4000, 'usd', 'paid'),
  ('00000000-0000-0000-0000-00000000000a', 'po_lost', 1000, 'usd', 'paid'),
  ('00000000-0000-0000-0000-00000000000a', 'po_diff', 2000, 'usd', 'paid'),
  ('00000000-0000-0000-0000-00000000000a', 'po_wait', 500, 'usd', 'in_transit'),
  ('00000000-0000-0000-0000-00000000000b', 'po_failed_ok', 700, 'usd', 'failed'),
  ('00000000-0000-0000-0000-00000000000b', 'po_failed_open', 800, 'usd', 'failed');

select pg_temp.post_payout('po_ok', '00000000-0000-0000-0000-00000000000a', 4000);
select pg_temp.post_payout('po_diff', '00000000-0000-0000-0000-00000000000a', 1999);
select pg_temp.post_payout('po_failed_open', '00000000-0000-0000-0000-00000000000b', 800);
select pg_temp.post_payout('po_auto', '00000000-0000-0000-0000-00000000000c', 300);
-- po_failed_ok: paid in the ledger, then returned: the exact mirror
select pg_temp.post_payout('po_failed_ok', '00000000-0000-0000-0000-00000000000b', 700) as eid \gset
select public.krepay_post_entry('stripe:payout:po_failed_ok:failed', 'reversal:payout', 'USD',
  jsonb_build_array(
    jsonb_build_object('account_id', public.krepay_ensure_account('00000000-0000-0000-0000-00000000000b', 'payee_settlement', 'USD'), 'direction', 'credit', 'amount_minor', 700),
    jsonb_build_object('account_id', public.krepay_ensure_account(null, 'provider_clearing', 'USD'), 'direction', 'debit', 'amount_minor', 700)),
  :'eid'::uuid, 'po_failed_ok');

\echo '-- 1. each state is reported'
select pg_temp.assert(pg_temp.state('po_ok') = 'matched', 'po_ok matched');
select pg_temp.assert(pg_temp.state('po_lost') = 'missing_in_ledger', 'po_lost missing');
select pg_temp.assert(pg_temp.state('po_diff') = 'amount_differs', 'po_diff differs');
select pg_temp.assert(pg_temp.state('po_wait') = 'in_flight', 'po_wait in flight');
select pg_temp.assert(pg_temp.state('po_failed_ok') = 'matched', 'a returned payout that the ledger reversed is consistent');
select pg_temp.assert(pg_temp.state('po_failed_open') = 'ledger_not_reversed', 'failed in the app but still paid in the ledger');
select pg_temp.assert(pg_temp.state('po_auto') = 'ledger_only', 'ledger payout with no creator_payouts row');

\echo '-- 2. a payout takes payee_settlement below zero without being refused (the ledger cannot see how the balance was funded)'
select pg_temp.assert((select balance_minor from public.krepay_ledger_accounts where owner_user_id = '00000000-0000-0000-0000-00000000000c' and kind = 'payee_settlement') = -300, 'payee_settlement shows -300, not a refusal');

\echo '-- 3. read-only, service role only'
select pg_temp.assert((select count(*) from public.creator_payouts) = 6, 'creator_payouts untouched');
set role authenticated;
select pg_temp.expect_fail($q$select * from public.krepay_payout_reconciliation()$q$, 'permission denied');
reset role;
\echo 'ALL KREPAY PAYOUT CHECKS PASSED'
