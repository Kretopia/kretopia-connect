-- Behaviour test for part 7 (20261206160000): reviews and credits through the guest's own page, the plan limits and the 30-day trial,
-- on a throwaway local Postgres (never production). Run through scripts/test-booking-sql.sh. Every check RAISES on failure.
-- Fictional people, dummy tokens and example.test addresses only.
\set ON_ERROR_STOP on
set timezone = 'UTC';

create schema if not exists auth; create table if not exists auth.users(id uuid primary key);
create or replace function auth.uid() returns uuid language sql stable as $$ select nullif(current_setting('app.uid', true),'')::uuid $$;
do $$ begin create role anon; exception when duplicate_object then null; end $$;
do $$ begin create role authenticated; exception when duplicate_object then null; end $$;
do $$ begin create role service_role bypassrls; exception when duplicate_object then null; end $$;
grant usage on schema public, auth to anon, authenticated, service_role;
grant execute on function auth.uid() to anon, authenticated, service_role;
create schema if not exists storage;
create table storage.buckets (id text primary key, name text not null, public boolean not null default false, file_size_limit bigint, allowed_mime_types text[]);
create table public.meetings (id uuid primary key default gen_random_uuid(), host_id uuid not null, title text, scheduled_for timestamptz);
grant select on public.meetings to authenticated, service_role;

\i supabase/migrations/20261206100000_booking_core.sql
\i supabase/migrations/20261206110000_booking_projects_sessions.sql
\i supabase/migrations/20261206120000_booking_payments_ledger.sql
\i supabase/migrations/20261206130000_booking_trust.sql
\i supabase/migrations/20261206140000_booking_guest_access.sql
\i supabase/migrations/20261206150000_booking_studio.sql
\i supabase/migrations/20261206160000_booking_trust_plans_kreto.sql
-- stand-in for the product's role table (the real one lives with the account system)
create table if not exists public.user_roles (user_id uuid not null, role text not null);
grant select on public.user_roles to authenticated, service_role;
\i supabase/migrations/20261206170000_booking_metrics.sql
-- the migrations are meant to be pasted more than once without harm
\i supabase/migrations/20261206160000_booking_trust_plans_kreto.sql
\i supabase/migrations/20261206170000_booking_metrics.sql

create or replace function pg_temp.assert(cond boolean, msg text) returns void language plpgsql as $$ begin if cond is not true then raise exception 'FAILED: %', msg; end if; end $$;
create or replace function pg_temp.expect_fail(stmt text, needle text) returns void language plpgsql as $$
begin
  begin execute stmt; exception when others then
    if sqlerrm ~* needle then return; end if;
    raise exception 'FAILED: expected error matching [%] but got [%] for: %', needle, sqlerrm, stmt;
  end;
  raise exception 'FAILED: expected failure [%] but statement succeeded: %', needle, stmt;
end $$;
select set_config('app.mon', (date_trunc('week', now() + interval '14 days'))::date::text, false);
create or replace function pg_temp.day(d int) returns date language sql as $$ select (current_setting('app.mon'))::date + d $$;
create or replace function pg_temp.at(d int, h int, m int) returns timestamptz language sql as $$ select ((pg_temp.day(d) + make_time(h, m, 0)) at time zone 'Asia/Makassar') $$;
create or replace function pg_temp.guest(p_owner uuid, p_email text, p_name text, p_token text) returns uuid language plpgsql as $$
declare r jsonb; v jsonb;
begin
  r := public.booking_guest_start_challenge(p_owner, p_email, p_name, '123456', 'ip-' || p_email);
  if (r->>'ok')::boolean is not true then raise exception 'helper: %', r; end if;
  v := public.booking_guest_verify(p_owner, (r->>'challenge_id')::uuid, '123456', p_token, 1440);
  if (v->>'ok')::boolean is not true then raise exception 'helper: %', v; end if;
  return (v->>'client_id')::uuid;
end $$;

insert into auth.users values ('00000000-0000-0000-0000-00000000000a'), ('00000000-0000-0000-0000-00000000000b'), ('00000000-0000-0000-0000-00000000000c');
\set A '''00000000-0000-0000-0000-00000000000a'''
\set B '''00000000-0000-0000-0000-00000000000b'''
\set C '''00000000-0000-0000-0000-00000000000c'''
\set TOKD '''tok-dewi-aaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaa'''
\set TOKK '''tok-komang-bbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbb'''

\echo '-- 0. owner A: hours, one published fixed service without a deposit'
set role authenticated; set app.uid = '00000000-0000-0000-0000-00000000000a';
select public.booking_owner_save_hours(:A, 'Studio', 'Asia/Makassar', '[{"weekday":1,"start_minute":540,"end_minute":1020}]'::jsonb) as resa \gset
select public.booking_owner_save_service(:A, 'small-piece', 'tattoo', 'fixed', '{"title":"Small piece","duration_minutes":60,"price_idr":500000,"deposit_idr":0,"cancellation_policy":"48h","hold_minutes":30}'::jsonb, true);
reset role; set app.uid = '';
select pg_temp.guest(:A, 'dewi@example.test', 'Dewi Sari', :TOKD) as cdewi \gset
select pg_temp.guest(:A, 'komang@example.test', 'Komang', :TOKK) as ckomang \gset
select (public.booking_guest_create_fixed(:TOKD, :A, 'small-piece', :'resa', pg_temp.at(0, 10, 0), true, 'idem-dewi-0001')->>'project_id')::uuid as pdewi \gset
select (public.booking_guest_create_fixed(:TOKK, :A, 'small-piece', :'resa', pg_temp.at(0, 12, 0), true, 'idem-komang-0001')->>'project_id')::uuid as pkomang \gset
-- the work happened: both bookings are delivered and attended (set directly, as no owner could in the past)
alter table public.booking_projects disable trigger user; alter table public.booking_sessions disable trigger user;
update public.booking_sessions set status = 'ATTENDED' where project_id in (:'pdewi', :'pkomang');
update public.booking_projects set status = 'DELIVERED' where id in (:'pdewi', :'pkomang');
alter table public.booking_projects enable trigger user; alter table public.booking_sessions enable trigger user;

\echo '-- 1. a review needs the professional to invite first, and only its own client can write it'
select pg_temp.expect_fail(format($q$select public.booking_guest_submit_review(%L, %L, %L, 5, 'Lovely', true)$q$, :TOKD, :A, :'pdewi'), 'needs an invitation');
select pg_temp.assert((public.booking_guest_portal(:TOKD, :A)->'projects'->0->'review'->>'invited')::boolean = false, 'the client is not asked before the invitation');
set role authenticated; set app.uid = '00000000-0000-0000-0000-00000000000a';
select public.booking_invite_review(:A, :'pdewi'); select public.booking_invite_review(:A, :'pkomang');
reset role; set app.uid = '';
select pg_temp.assert((public.booking_guest_portal(:TOKD, :A)->'projects'->0->'review'->>'invited')::boolean and (public.booking_guest_portal(:TOKD, :A)->'projects'->0->'review'->'submitted') = 'null'::jsonb, 'after the invitation the client sees they may review');
select pg_temp.expect_fail(format($q$select public.booking_guest_submit_review(%L, %L, %L, 5, 'Not mine', true)$q$, :TOKK, :A, :'pdewi'), 'project not found');
select pg_temp.expect_fail(format($q$select public.booking_guest_submit_review(%L, %L, %L, 0, 'x', true)$q$, :TOKD, :A, :'pdewi'), 'bad review');
select pg_temp.expect_fail(format($q$select public.booking_guest_submit_review(%L, %L, %L, 6, 'x', true)$q$, :TOKD, :A, :'pdewi'), 'bad review');
select pg_temp.expect_fail(format($q$select public.booking_guest_submit_review(%L, %L, %L, 5, %L, true)$q$, :TOKD, :A, :'pdewi', repeat('x', 2001)), 'bad review');
select pg_temp.expect_fail(format($q$select public.booking_guest_submit_review('tok-nobody-zzzzzzzzzzzzzzzzzzzzzzzzzzzzzzzzzzzz', %L, %L, 5, 'x', true)$q$, :A, :'pdewi'), 'token_invalid');
select public.booking_guest_submit_review(:TOKD, :A, :'pdewi', 5, 'Lovely work, very calm studio.', true) as sdewi \gset
select pg_temp.assert((:'sdewi'::jsonb->'review'->'submitted'->>'rating')::int = 5 and (:'sdewi'::jsonb->'review'->'submitted'->>'status') = 'submitted', 'the client sees what they sent and that it is not public yet');
select pg_temp.expect_fail(format($q$select public.booking_guest_submit_review(%L, %L, %L, 1, 'again', true)$q$, :TOKD, :A, :'pdewi'), 'review_exists');
select public.booking_guest_submit_review(:TOKK, :A, :'pkomang', 4, 'Good, private feedback.', false);

\echo '-- 2. nothing is public until the professional publishes, and never without the client''s consent'
select pg_temp.assert((public.booking_public_reviews(:A)->>'count')::int = 0, 'a submitted review is not public');
set role authenticated; set app.uid = '00000000-0000-0000-0000-00000000000a';
select pg_temp.expect_fail(format($q$select public.booking_owner_set_review_status(%L, (select id from public.booking_reviews where project_id = %L), 'published')$q$, :A, :'pkomang'), 'review_consent_missing');
select pg_temp.expect_fail(format($q$select public.booking_owner_set_review_status(%L, (select id from public.booking_reviews where project_id = %L), 'removed')$q$, :A, :'pdewi'), 'bad status');
select public.booking_owner_set_review_status(:A, (select id from public.booking_reviews where project_id = :'pdewi'), 'published');
reset role; set app.uid = '';
select pg_temp.assert((public.booking_public_reviews(:A)->>'count')::int = 1 and (public.booking_public_reviews(:A)->>'average')::numeric = 5.0, 'the consented review is public with the average');
select pg_temp.assert(public.booking_public_reviews(:A)->'reviews'->0->>'name' = 'Dewi S.' and public.booking_public_reviews(:A)::text !~* 'example\.test|@|client_id|owner_id', 'the public sees a first name and an initial, never contact details or ids');
set role authenticated; set app.uid = '00000000-0000-0000-0000-00000000000a';
select public.booking_owner_set_review_status(:A, (select id from public.booking_reviews where project_id = :'pdewi'), 'hidden');
reset role; set app.uid = '';
select pg_temp.assert((public.booking_public_reviews(:A)->>'count')::int = 0, 'hiding takes it off the public page at once');
set role authenticated; set app.uid = '00000000-0000-0000-0000-00000000000a';
select public.booking_owner_set_review_status(:A, (select id from public.booking_reviews where project_id = :'pdewi'), 'published');
select pg_temp.assert(jsonb_array_length(public.booking_owner_trust(:A)->'reviews') = 2 and jsonb_array_length(public.booking_owner_trust(:A)->'finished') = 2, 'the owner sees every review and the finished work');
set app.uid = '00000000-0000-0000-0000-00000000000b';
select pg_temp.expect_fail(format($q$select public.booking_owner_trust(%L)$q$, :A), 'not_owner|not allowed|owner');
select pg_temp.expect_fail(format($q$select public.booking_owner_set_review_status(%L, (select id from public.booking_reviews limit 1), 'hidden')$q$, :A), 'not_owner|not allowed|owner');
reset role; set app.uid = '';

\echo '-- 3. a credit is a separate yes, and a no withdraws it'
set role authenticated; set app.uid = '00000000-0000-0000-0000-00000000000a';
select public.booking_owner_add_credit_draft(:A, :'pdewi', 'Small piece, Studio') as ddewi \gset
select public.booking_owner_add_credit_draft(:A, :'pkomang', 'Small piece, Studio') as dkomang \gset
select pg_temp.expect_fail(format($q$select public.booking_owner_add_credit_draft(%L, %L, 'again')$q$, :A, :'pdewi'), 'credit_exists');
select pg_temp.expect_fail(format($q$select public.booking_publish_credit_draft(%L, %L)$q$, :A, :'ddewi'), 'credit_permission_missing');
reset role; set app.uid = '';
select pg_temp.assert((public.booking_guest_portal(:TOKD, :A)->'projects'->0->'credit_requests'->0->>'allowed')::boolean = false, 'the client sees a pending credit request');
select pg_temp.expect_fail(format($q$select public.booking_guest_credit_choice(%L, %L, %L, true)$q$, :TOKK, :A, :'ddewi'), 'credit draft not found');
select pg_temp.assert((public.booking_guest_credit_choice(:TOKD, :A, :'ddewi', true)->'credit_requests'->0->>'allowed')::boolean, 'the client allowed this credit');
select public.booking_guest_credit_choice(:TOKK, :A, :'dkomang', false);
select pg_temp.assert((select status from public.booking_credit_drafts where id = :'dkomang') = 'withdrawn' and (select permission_given_at from public.booking_credit_drafts where id = :'dkomang') is null, 'a no withdraws the draft and records no permission');
select pg_temp.expect_fail(format($q$select public.booking_guest_credit_choice(%L, %L, %L, true)$q$, :TOKK, :A, :'dkomang'), 'credit_not_open');
set role authenticated; set app.uid = '00000000-0000-0000-0000-00000000000a';
select pg_temp.expect_fail(format($q$select public.booking_publish_credit_draft(%L, %L)$q$, :A, :'dkomang'), 'credit_permission_missing');
select public.booking_publish_credit_draft(:A, :'ddewi');
reset role; set app.uid = '';
select pg_temp.assert((select status from public.booking_credit_drafts where id = :'ddewi') = 'published', 'with the client''s permission the credit can be published');

\echo '-- 4. plans: free until a trial, one trial ever, limits where rows are made, pro only from the service role'
select pg_temp.assert(public.booking_effective_plan(:B) = 'free', 'a new workspace is free');
update public.booking_plan_limits set max_published_services = 1, max_new_projects_per_month = 2 where plan = 'free';
set role authenticated; set app.uid = '00000000-0000-0000-0000-00000000000b';
select public.booking_owner_save_hours(:B, 'Studio B', 'Asia/Makassar', '[{"weekday":1,"start_minute":540,"end_minute":1020}]'::jsonb) as resb \gset
select public.booking_owner_save_service(:B, 's-one', 'tattoo', 'fixed', '{"title":"One","duration_minutes":60,"price_idr":300000}'::jsonb, true);
select pg_temp.expect_fail(format($q$select public.booking_owner_save_service(%L, 's-two', 'tattoo', 'fixed', '{"title":"Two","duration_minutes":60,"price_idr":300000}'::jsonb, true)$q$, :B), 'plan_limit_services');
select public.booking_owner_save_service(:B, 's-two', 'tattoo', 'fixed', '{"title":"Two","duration_minutes":60,"price_idr":300000}'::jsonb, false);
select pg_temp.assert((public.booking_plan_status(:B)->>'plan') = 'free' and (public.booking_plan_status(:B)->>'trial_available')::boolean and (public.booking_plan_status(:B)#>>'{usage,published_services}')::int = 1 and (public.booking_plan_status(:B)#>>'{limits,published_services}')::int = 1, 'the status shows the plan, the limit and the use');
select pg_temp.expect_fail(format($q$select public.booking_set_plan(%L, 'pro')$q$, :B), 'permission denied');
select pg_temp.expect_fail($q$insert into public.booking_workspace_plans (owner_id, plan) values ('00000000-0000-0000-0000-00000000000b', 'pro')$q$, 'permission denied');
select public.booking_start_trial(:B);
select pg_temp.assert((public.booking_plan_status(:B)->>'plan') = 'trial' and (public.booking_plan_status(:B)->>'trial_days_left')::int between 29 and 30 and not (public.booking_plan_status(:B)->>'trial_available')::boolean, 'the trial runs for 30 days and cannot be offered again');
select public.booking_owner_set_service_status(:B, (select id from public.booking_services where slug = 's-two' and owner_id = :B), 'published');
select pg_temp.expect_fail(format($q$select public.booking_start_trial(%L)$q$, :B), 'trial_already_used');
reset role; set app.uid = '';
-- the trial ends: back to free, nothing already published is taken down, but nothing new is added over the limit
update public.booking_workspace_plans set trial_ends_at = now() - interval '1 minute' where owner_id = :B;
select pg_temp.assert(public.booking_effective_plan(:B) = 'free' and (select count(*) from public.booking_services where owner_id = :B and status = 'published') = 2, 'an ended trial leaves published services as they are');
set role authenticated; set app.uid = '00000000-0000-0000-0000-00000000000b';
select pg_temp.expect_fail(format($q$select public.booking_owner_save_service(%L, 's-three', 'tattoo', 'fixed', '{"title":"Three","duration_minutes":60,"price_idr":300000}'::jsonb, true)$q$, :B), 'plan_limit_services');
select pg_temp.expect_fail(format($q$select public.booking_start_trial(%L)$q$, :B), 'trial_already_used');
reset role; set app.uid = '';
-- the monthly cap on new bookings holds for every door
select pg_temp.guest(:B, 'g1@example.test', 'Guest One', 'tok-g1-aaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaa') as cg1 \gset
select pg_temp.guest(:B, 'g2@example.test', 'Guest Two', 'tok-g2-bbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbb') as cg2 \gset
select public.booking_guest_create_fixed('tok-g1-aaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaa', :B, 's-one', :'resb', pg_temp.at(0, 10, 0), true, 'idem-g1-0001');
select public.booking_guest_create_fixed('tok-g1-aaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaa', :B, 's-one', :'resb', pg_temp.at(0, 12, 0), true, 'idem-g1-0002');
select pg_temp.expect_fail(format($q$select public.booking_guest_create_fixed('tok-g2-bbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbb', %L, 's-one', %L, pg_temp.at(0, 14, 0), true, 'idem-g2-0001')$q$, :B, :'resb'), 'plan_limit_projects');
select pg_temp.assert((select count(*) from public.booking_projects where owner_id = :B) = 2 and (select count(*) from public.booking_sessions where owner_id = :B) = 2, 'a refused booking leaves nothing behind (no project, no held time)');
set role authenticated; set app.uid = '00000000-0000-0000-0000-00000000000b';
select pg_temp.expect_fail(format($q$select public.booking_owner_create_walkin(%L, 'Walk In', 'walk@example.test', null, 's-one', %L, pg_temp.at(0, 15, 0), null, null, null, true, null, 60, 'walk-0001-aaaa')$q$, :B, :'resb'), 'plan_limit_projects');
reset role; set app.uid = '';
-- pro (set by the service role: the billing stub) lifts the limits
select public.booking_set_plan(:B, 'pro');
select pg_temp.assert(public.booking_effective_plan(:B) = 'pro', 'pro is set only by the service role');
select public.booking_guest_create_fixed('tok-g2-bbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbb', :B, 's-one', :'resb', pg_temp.at(0, 14, 0), true, 'idem-g2-0001');
select pg_temp.expect_fail($q$select public.booking_set_plan('00000000-0000-0000-0000-00000000000b', 'enterprise')$q$, 'bad plan');
-- a workspace that never asked for anything is free, and other workspaces are untouched
select pg_temp.assert(public.booking_effective_plan(:C) = 'free' and public.booking_effective_plan(:A) = 'free', 'plans are per workspace');

\echo '-- 5. who can call what'
set role anon;
select pg_temp.expect_fail(format($q$select public.booking_public_reviews(%L)$q$, :A), 'permission denied');
select pg_temp.expect_fail(format($q$select public.booking_guest_submit_review(%L, %L, %L, 5, 'x', true)$q$, :TOKD, :A, :'pdewi'), 'permission denied');
reset role;
set role authenticated; set app.uid = '00000000-0000-0000-0000-00000000000a';
select pg_temp.expect_fail(format($q$select public.booking_guest_submit_review(%L, %L, %L, 5, 'x', true)$q$, :TOKD, :A, :'pdewi'), 'permission denied');
select pg_temp.expect_fail(format($q$select public.booking_guest_credit_choice(%L, %L, %L, true)$q$, :TOKD, :A, :'ddewi'), 'permission denied');
select pg_temp.expect_fail(format($q$select public.booking_effective_plan(%L)$q$, :A), 'permission denied');
select pg_temp.expect_fail($q$insert into public.booking_plan_limits (plan, max_published_services, max_new_projects_per_month) values ('pro', 1, 1) on conflict (plan) do update set max_published_services = 1$q$, 'permission denied');
reset role; set app.uid = '';

\echo '-- 6. metrics: counters hold no person, the admin view is for administrators only and returns counts'
select public.booking_count_funnel(:A, 'services_viewed'); select public.booking_count_funnel(:A, 'services_viewed'); select public.booking_count_funnel(:A, 'slots_viewed');
select pg_temp.expect_fail(format($q$select public.booking_count_funnel(%L, 'page_loaded')$q$, :A), 'check constraint');
select pg_temp.assert((select hits from public.booking_funnel_counts where owner_id = :A and event = 'services_viewed') = 2, 'counted once per call, per day');
set role authenticated; set app.uid = '00000000-0000-0000-0000-00000000000a';
select pg_temp.expect_fail($q$select public.booking_admin_metrics(30)$q$, 'not allowed');
select pg_temp.expect_fail($q$select public.booking_count_funnel('00000000-0000-0000-0000-00000000000a', 'services_viewed')$q$, 'permission denied');
select pg_temp.expect_fail($q$select * from public.booking_funnel_counts$q$, 'permission denied');
reset role; set app.uid = '';
insert into public.user_roles values ('00000000-0000-0000-0000-00000000000c', 'admin');
set role authenticated; set app.uid = '00000000-0000-0000-0000-00000000000c';
select public.booking_admin_metrics(30) as m \gset
select pg_temp.expect_fail($q$select public.booking_admin_metrics(0)$q$, 'bad range');
reset role; set app.uid = '';
select pg_temp.assert((:'m'::jsonb->'funnel'->>'services_viewed')::int = 2 and (:'m'::jsonb->'funnel'->>'slots_viewed')::int = 1, 'the funnel counters are reported');
select pg_temp.assert((:'m'::jsonb->'events'->>'guest_verified')::int >= 3 and (:'m'::jsonb->'events'->>'booking_requested')::int >= 4 and (:'m'::jsonb->'events'->>'review_submitted')::int = 2 and (:'m'::jsonb->'events'->>'trial_started')::int = 1, 'bookings are counted once each from the activity log');
select pg_temp.assert((:'m'::jsonb->'plans'->>'workspaces')::int = 2 and (:'m'::jsonb->'plans'->>'pro')::int = 1, 'plans are counted per workspace');
select pg_temp.assert(:'m'::text !~* 'example\.test|@|owner_id|client_id|Dewi', 'the report holds counts only: no names, addresses or ids');

\echo 'ALL TRUST AND PLAN BOOKING CHECKS PASSED'
