-- talent_referrals: a person records only their own referral, never to themselves, one manager each. Local scratch database only.
\set ON_ERROR_STOP on
create schema if not exists auth;
create or replace function auth.uid() returns uuid language sql stable as $$ select nullif(current_setting('app.uid', true),'')::uuid $$;
do $$ begin create role authenticated; exception when duplicate_object then null; end $$;
grant usage on schema public, auth to authenticated; grant execute on function auth.uid() to authenticated;
create table public.talent_managers (id uuid primary key default gen_random_uuid(), manager_user_id uuid not null, referral_code text not null unique);
create table public.talent_referrals (id uuid primary key default gen_random_uuid(), manager_id uuid not null references public.talent_managers(id), talent_user_id uuid not null, status text not null default 'active', unique (manager_id, talent_user_id));
alter table public.talent_managers enable row level security; alter table public.talent_referrals enable row level security;
create policy "Managers can view own record" on public.talent_managers for select to authenticated using (manager_user_id = auth.uid());
create policy "Managers can view their referrals" on public.talent_referrals for select to authenticated using (manager_id in (select id from public.talent_managers where manager_user_id = auth.uid()));
create policy "System can insert referrals" on public.talent_referrals for insert to authenticated with check (true);
grant select, insert on public.talent_managers, public.talent_referrals to authenticated;
\i supabase/migrations/20261207110000_talent_referrals_own_insert_only.sql
\i supabase/migrations/20261207110000_talent_referrals_own_insert_only.sql
insert into public.talent_managers (id, manager_user_id, referral_code) values ('00000000-0000-0000-0000-0000000000f1', '00000000-0000-0000-0000-0000000000a1', 'MGRONE'), ('00000000-0000-0000-0000-0000000000f2', '00000000-0000-0000-0000-0000000000a2', 'MGRTWO');
create or replace function pg_temp.expect_fail(stmt text, needle text) returns void language plpgsql as $$
begin begin execute stmt; exception when others then if sqlerrm ~* needle then return; end if; raise exception 'FAILED: expected [%] got [%]', needle, sqlerrm; end; raise exception 'FAILED: succeeded: %', stmt; end $$;
set role authenticated; set app.uid = '00000000-0000-0000-0000-0000000000c1';
insert into public.talent_referrals (manager_id, talent_user_id) values ('00000000-0000-0000-0000-0000000000f1', '00000000-0000-0000-0000-0000000000c1');   -- own referral: allowed
select pg_temp.expect_fail($q$insert into public.talent_referrals (manager_id, talent_user_id) values ('00000000-0000-0000-0000-0000000000f1', '00000000-0000-0000-0000-0000000000c9')$q$, 'row-level security');   -- someone else's
select pg_temp.expect_fail($q$insert into public.talent_referrals (manager_id, talent_user_id) values ('00000000-0000-0000-0000-0000000000f2', '00000000-0000-0000-0000-0000000000c1')$q$, 'unique|duplicate');   -- second manager
set app.uid = '00000000-0000-0000-0000-0000000000a1';
select pg_temp.expect_fail($q$insert into public.talent_referrals (manager_id, talent_user_id) values ('00000000-0000-0000-0000-0000000000f1', '00000000-0000-0000-0000-0000000000a1')$q$, 'row-level security');   -- self-referral
select pg_temp.expect_fail($q$insert into public.talent_referrals (manager_id, talent_user_id) values ('00000000-0000-0000-0000-0000000000f2', '00000000-0000-0000-0000-0000000000f1')$q$, 'row-level security');   -- forged for another id
reset role;
do $$ begin if (select count(*) from public.talent_referrals) <> 1 then raise exception 'FAILED: only the one legitimate referral should exist'; end if; end $$;
\echo 'TALENT REFERRAL CHECKS PASSED'
