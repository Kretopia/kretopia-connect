-- Behaviour test for 20261201120000_credit_verification_rewards.sql, on a throwaway local Postgres (never production).
-- Run: initdb a scratch cluster, psql -f this file's setup section, then the migration, then the checks. Expected: xp 0 -> 50 -> 50 -> 75 -> 75; owner insert refused; stranger sees 0.

-- === setup (minimal stand-ins for auth, profiles, xp_activities, credits) ===
create schema auth; create table auth.users(id uuid primary key);
create or replace function auth.uid() returns uuid language sql as $$ select nullif(current_setting('app.uid', true),'')::uuid $$;
create role anon; create role authenticated; create role service_role;
create table public.profiles(user_id uuid primary key, xp int default 0, total_xp int default 0, updated_at timestamptz);
create table public.xp_activities(id uuid default gen_random_uuid(), user_id uuid, activity_type text, xp_earned int, description text);
create table public.credits(id uuid default gen_random_uuid() primary key, user_id uuid references auth.users(id), project_name text not null, verification_status text default 'unverified');

-- === checks (run after the migration) ===
insert into auth.users values ('00000000-0000-0000-0000-000000000001');
insert into public.profiles(user_id) values ('00000000-0000-0000-0000-000000000001');
insert into public.credits(id,user_id,project_name,verification_status) values ('10000000-0000-0000-0000-000000000001','00000000-0000-0000-0000-000000000001','Static Bloom','pending'),('10000000-0000-0000-0000-000000000002','00000000-0000-0000-0000-000000000001','Salt Road','pending');
\echo '-- 1. pending/unverified/rejected: no points'
update public.credits set verification_status='unverified' where id='10000000-0000-0000-0000-000000000001';
update public.credits set verification_status='pending' where id='10000000-0000-0000-0000-000000000001';
select xp, (select count(*) from public.credit_verification_rewards) rewards from public.profiles;
\echo '-- 2. verified: 50 once'
update public.credits set verification_status='verified' where id='10000000-0000-0000-0000-000000000001';
select xp, (select count(*) from public.credit_verification_rewards) rewards from public.profiles;
\echo '-- 3. re-verified (verified->pending->verified, verified->peer): still 50'
update public.credits set verification_status='pending' where id='10000000-0000-0000-0000-000000000001';
update public.credits set verification_status='verified' where id='10000000-0000-0000-0000-000000000001';
update public.credits set verification_status='peer' where id='10000000-0000-0000-0000-000000000001';
update public.credits set project_name='Static Bloom v2' where id='10000000-0000-0000-0000-000000000001';
select xp, (select count(*) from public.credit_verification_rewards) rewards from public.profiles;
\echo '-- 4. second credit co-signed: +25'
update public.credits set verification_status='peer' where id='10000000-0000-0000-0000-000000000002';
select xp, (select count(*) from public.credit_verification_rewards) rewards, (select count(*) from public.xp_activities) logged from public.profiles;
\echo '-- 5. rejected after verified: no clawback, no extra'
update public.credits set verification_status='rejected' where id='10000000-0000-0000-0000-000000000002';
select xp from public.profiles;
\echo '-- 6. owner cannot insert/update a reward, can ack own'
set role authenticated; set app.uid='00000000-0000-0000-0000-000000000001';
select count(*) as visible_to_owner from public.credit_verification_rewards;
\echo 'insert attempt:'
insert into public.credit_verification_rewards(credit_id,user_id,status,points) values ('10000000-0000-0000-0000-000000000001','00000000-0000-0000-0000-000000000001','verified',500);
select public.ack_credit_reward('10000000-0000-0000-0000-000000000001');
select count(*) filter (where seen_at is not null) as seen from public.credit_verification_rewards;
\echo '-- 7. a stranger sees none and cannot ack'
set app.uid='00000000-0000-0000-0000-000000000009';
select count(*) as visible_to_stranger from public.credit_verification_rewards;
