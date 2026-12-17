-- Behaviour test for supabase/migrations/20261217100000_kreto_proposal_events.sql on a throwaway local Postgres (never production), run through
-- scripts/test-kreto-events-sql.sh. Every check RAISES on failure; the last line is "ALL KRETO EVENT CHECKS PASSED". Fictional users only.
\set ON_ERROR_STOP on
set timezone = 'UTC';
create schema if not exists auth; create table if not exists auth.users(id uuid primary key);
create or replace function auth.uid() returns uuid language sql stable as $$ select nullif(current_setting('app.uid', true),'')::uuid $$;
do $$ begin create role anon; exception when duplicate_object then null; end $$;
do $$ begin create role authenticated; exception when duplicate_object then null; end $$;
do $$ begin create role service_role bypassrls; exception when duplicate_object then null; end $$;
alter default privileges in schema public grant all on tables to anon, authenticated, service_role;
alter default privileges in schema public grant all on functions to anon, authenticated, service_role;
grant usage on schema public, auth to anon, authenticated, service_role;
grant execute on function auth.uid() to anon, authenticated, service_role;
-- What the migration depends on, as in production: an admin role check, and the orchestrator's action table.
create type public.app_role as enum ('admin', 'user');
create table public.user_roles (user_id uuid not null, role public.app_role not null);
create function public.has_role(_user_id uuid, _role public.app_role) returns boolean language sql stable security definer as $$ select exists (select 1 from public.user_roles where user_id = _user_id and role = _role) $$;
create type public.orch_action_status as enum ('proposed', 'approved', 'rejected', 'executed', 'failed', 'auto_executed');
create table public.orch_actions (id uuid primary key default gen_random_uuid(), user_id uuid not null, status public.orch_action_status not null default 'proposed', proposed_at timestamptz not null default now());

\i supabase/migrations/20261217100000_kreto_proposal_events.sql
\i supabase/migrations/20261217100000_kreto_proposal_events.sql

create or replace function pg_temp.assert(cond boolean, msg text) returns void language plpgsql as $$ begin if cond is not true then raise exception 'FAILED: %', msg; end if; end $$;
create or replace function pg_temp.mkuser(n int) returns uuid language plpgsql as $$
declare u uuid := ('00000000-0000-0000-0000-' || lpad(n::text, 12, '0'))::uuid;
begin insert into auth.users values (u) on conflict do nothing; return u; end $$;
create or replace function pg_temp.as_run(uid uuid, rolename text, stmt text) returns void language plpgsql as $$
begin
  perform set_config('app.uid', coalesce(uid::text, ''), true);
  execute 'set local role ' || quote_ident(rolename);
  begin execute stmt; exception when others then reset role; raise; end;
  reset role;
end $$;
create or replace function pg_temp.as_q(uid uuid, rolename text, stmt text) returns text language plpgsql as $$
declare out text;
begin
  perform set_config('app.uid', coalesce(uid::text, ''), true);
  execute 'set local role ' || quote_ident(rolename);
  begin execute stmt into out; exception when others then reset role; raise; end;
  reset role;
  return out;
end $$;
create or replace function pg_temp.expect_fail_as(uid uuid, rolename text, stmt text, needle text) returns void language plpgsql as $$
begin
  begin perform pg_temp.as_run(uid, rolename, stmt);
  exception when others then
    if sqlerrm ~* needle then return; end if;
    raise exception 'FAILED: expected error matching [%] but got [%] for: %', needle, sqlerrm, stmt;
  end;
  raise exception 'FAILED: expected an error matching [%] but it succeeded: %', needle, stmt;
end $$;

select pg_temp.mkuser(1) as ann \gset
select pg_temp.mkuser(2) as ben \gset
select pg_temp.mkuser(3) as root \gset
insert into public.user_roles values (:'root', 'admin');

-- 0. The table holds enumerated values and two numbers: no free text column exists.
select pg_temp.assert((select string_agg(column_name, ',' order by column_name) from information_schema.columns where table_schema = 'public' and table_name = 'kreto_proposal_events')
  = 'created_at,draft_changed,edit_ratio,event,id,kind,surface,user_id', 'no text or content column');
select pg_temp.assert((select count(*) from public.kreto_time_estimates) = 8 and (select count(*) from public.kreto_time_estimates where approved_at is null) = 8, 'eight proposed estimates, all unapproved after a double paste');

-- 1. The app's existing 3-argument call works and stores one row for the caller.
select pg_temp.assert(pg_temp.as_q(:'ann', 'authenticated', $q$ select public.log_kreto_event('passport_gap', 'kreto_page', 'shown') $q$) = 'true', '3-arg call stores');
select pg_temp.assert((select count(*) from public.kreto_proposal_events where user_id = :'ann') = 1, 'row stored for ann');
-- A repeated impression within 30 minutes is the same impression; another kind is not.
select pg_temp.assert(pg_temp.as_q(:'ann', 'authenticated', $q$ select public.log_kreto_event('passport_gap', 'kreto_page', 'shown') $q$) = 'false', 'repeat shown ignored');
select pg_temp.assert(pg_temp.as_q(:'ann', 'authenticated', $q$ select public.log_kreto_event('intent_step', 'kreto_page', 'shown') $q$) = 'true', 'other kind counts');
-- Other events are not deduplicated.
select pg_temp.assert(pg_temp.as_q(:'ann', 'authenticated', $q$ select public.log_kreto_event('passport_gap', 'kreto_page', 'opened') $q$) = 'true', 'opened');

-- 2. Reading: the owner sees only their own rows.
select pg_temp.assert(pg_temp.as_q(:'ben', 'authenticated', $q$ select count(*)::text from public.kreto_proposal_events $q$) = '0', 'ben sees none of ann''s');
select pg_temp.assert(pg_temp.as_q(:'ann', 'authenticated', $q$ select count(*)::text from public.kreto_proposal_events $q$) = '3', 'ann sees her three');
select pg_temp.expect_fail_as(null, 'anon', $q$ select count(*) from public.kreto_proposal_events $q$, 'permission denied');

-- 3. Writing: only through the function. No direct insert, update or delete, for anyone but the owner's account deletion.
select pg_temp.expect_fail_as(:'ann', 'authenticated', $q$ insert into public.kreto_proposal_events (user_id, kind, surface, event) values (auth.uid(), 'passport_gap', 'kreto_page', 'accepted') $q$, 'permission denied');
select pg_temp.expect_fail_as(:'ann', 'authenticated', $q$ update public.kreto_proposal_events set event = 'accepted' $q$, 'permission denied');
select pg_temp.expect_fail_as(:'ann', 'authenticated', $q$ delete from public.kreto_proposal_events $q$, 'permission denied');
select pg_temp.expect_fail_as(null, 'anon', $q$ select public.log_kreto_event('passport_gap', 'kreto_page', 'shown') $q$, 'permission denied');
select pg_temp.expect_fail_as(null, 'authenticated', $q$ select public.log_kreto_event('passport_gap', 'kreto_page', 'shown') $q$, 'ke_not_signed_in');

-- 4. Only enumerated values and sane numbers.
select pg_temp.expect_fail_as(:'ann', 'authenticated', $q$ select public.log_kreto_event('invoice_amount_4200', 'kreto_page', 'shown') $q$, 'ke_bad_kind');
select pg_temp.expect_fail_as(:'ann', 'authenticated', $q$ select public.log_kreto_event('passport_gap', 'somewhere', 'shown') $q$, 'ke_bad_surface');
select pg_temp.expect_fail_as(:'ann', 'authenticated', $q$ select public.log_kreto_event('passport_gap', 'kreto_page', 'liked') $q$, 'ke_bad_event');
select pg_temp.expect_fail_as(:'ann', 'authenticated', $q$ select public.log_kreto_event('application_draft', 'scout', 'accepted', true, 1.5) $q$, 'ke_bad_ratio');
select pg_temp.expect_fail_as(:'ann', 'authenticated', $q$ select public.log_kreto_event('application_draft', 'scout', 'accepted', true, -0.1) $q$, 'ke_bad_ratio');
select pg_temp.expect_fail_as(:'ann', 'authenticated', $q$ select public.log_kreto_event('application_draft', 'scout', 'drafted', null, 0.2) $q$, 'ke_bad_ratio');
select pg_temp.assert(pg_temp.as_q(:'ann', 'authenticated', $q$ select public.log_kreto_event('application_draft', 'scout', 'accepted', true, 0.4) $q$) = 'true', 'ratio on accepted');

-- 5. A flood is dropped, never an error: 300 events in the hour is the ceiling.
insert into public.kreto_proposal_events (user_id, kind, surface, event) select :'ben', 'passport_gap', 'kreto_page', 'opened' from generate_series(1, 300);
select pg_temp.assert(pg_temp.as_q(:'ben', 'authenticated', $q$ select public.log_kreto_event('passport_gap', 'kreto_page', 'opened') $q$) = 'false', 'over the hourly cap is dropped');
select pg_temp.assert((select count(*) from public.kreto_proposal_events where user_id = :'ben') = 300, 'nothing past the cap was stored');
delete from public.kreto_proposal_events where user_id = :'ben';

-- 6. The administrators' report. Build a known history first.
delete from public.kreto_proposal_events;
select pg_temp.as_run(:'ann', 'authenticated', $q$
  select public.log_kreto_event('application_draft', 'scout', 'drafted'); select public.log_kreto_event('application_draft', 'scout', 'drafted');
  select public.log_kreto_event('application_draft', 'scout', 'edited', true, null);
  select public.log_kreto_event('application_draft', 'scout', 'accepted', true, 0.4);
  select public.log_kreto_event('application_draft', 'scout', 'accepted', false, 0.0);
  select public.log_kreto_event('passport_gap', 'kreto_page', 'shown'); select public.log_kreto_event('passport_gap', 'kreto_page', 'opened');
  select public.log_kreto_event('intent_step', 'kreto_page', 'dismissed') $q$);
select pg_temp.as_run(:'ben', 'authenticated', $q$ select public.log_kreto_event('passport_gap', 'kreto_page', 'shown') $q$);
insert into public.orch_actions (user_id, status) values (:'ann', 'executed'), (:'ann', 'executed'), (:'ann', 'rejected'), (:'ben', 'proposed');
insert into public.orch_actions (user_id, status, proposed_at) values (:'ann', 'executed', now() - interval '90 days');   -- outside the window

select pg_temp.expect_fail_as(:'ann', 'authenticated', $q$ select public.kreto_usefulness_report(30) $q$, 'ke_not_admin');
select pg_temp.expect_fail_as(:'root', 'authenticated', $q$ select public.kreto_usefulness_report(0) $q$, 'ke_bad_window');
create temp table rep as select pg_temp.as_q(:'root', 'authenticated', $q$ select public.kreto_usefulness_report(30)::text $q$)::jsonb as j;
select pg_temp.assert((select (j->>'people')::int from rep) = 2 and (select (j->>'events')::int from rep) = 9, 'people and events counted');
select pg_temp.assert((select (k->>'drafted')::int from rep, jsonb_array_elements(j->'by_kind') k where k->>'kind' = 'application_draft') = 2, 'drafted counted');
select pg_temp.assert((select (k->>'accept_rate_of_drafts')::numeric from rep, jsonb_array_elements(j->'by_kind') k where k->>'kind' = 'application_draft') = 1.000, 'accept rate of drafts = 2/2');
select pg_temp.assert((select (k->>'edit_rate_of_drafts')::numeric from rep, jsonb_array_elements(j->'by_kind') k where k->>'kind' = 'application_draft') = 0.500, 'edit rate of drafts = 1/2');
select pg_temp.assert((select (k->>'avg_edit_ratio')::numeric from rep, jsonb_array_elements(j->'by_kind') k where k->>'kind' = 'application_draft') = 0.200, 'average edit ratio of accepted = (0.4 + 0)/2');
select pg_temp.assert((select (k->>'accepted_as_drafted')::int from rep, jsonb_array_elements(j->'by_kind') k where k->>'kind' = 'application_draft') = 1, 'one used as drafted');
select pg_temp.assert((select (k->>'open_rate')::numeric from rep, jsonb_array_elements(j->'by_kind') k where k->>'kind' = 'passport_gap') = 0.500, 'open rate = 1 of 2 shown');
-- No denominator, no rate: the dismissed-only kind has no impressions, so its rates are null, not 0%.
select pg_temp.assert((select (k->'dismiss_rate') = 'null'::jsonb and (k->'open_rate') = 'null'::jsonb from rep, jsonb_array_elements(j->'by_kind') k where k->>'kind' = 'intent_step'), 'rates are null without a denominator');
select pg_temp.assert((select (k->'accept_rate_of_drafts') = 'null'::jsonb from rep, jsonb_array_elements(j->'by_kind') k where k->>'kind' = 'passport_gap'), 'no drafts, no accept rate');
-- "Completed" actions come from the orchestrator's own status, inside the window only.
select pg_temp.assert((select (j->'orchestrator_actions_by_status'->>'executed')::int from rep) = 2, 'executed actions in the window');
select pg_temp.assert((select (j->'orchestrator_actions_by_status'->>'rejected')::int from rep) = 1, 'rejected actions');
-- Estimated minutes: nothing is approved yet, so 0 counted and the accepted kind is LISTED, not silently zero.
select pg_temp.assert((select (j->>'estimated_minutes_saved')::numeric from rep) = 0, 'unapproved figures count for nothing');
select pg_temp.assert((select j->'accepted_kinds_without_approved_figure' from rep) = '["application_draft"]'::jsonb, 'the uncounted kind is listed');

-- 7. Approving a figure: administrators only, bounded, and then it counts (2 accepted x 5 minutes).
select pg_temp.expect_fail_as(:'ann', 'authenticated', $q$ select public.kreto_approve_time_estimate('application_draft', 5) $q$, 'ke_not_admin');
select pg_temp.expect_fail_as(:'root', 'authenticated', $q$ select public.kreto_approve_time_estimate('application_draft', 500) $q$, 'ke_bad_minutes');
select pg_temp.expect_fail_as(:'root', 'authenticated', $q$ select public.kreto_approve_time_estimate('nonsense', 5) $q$, 'ke_bad_kind');
select pg_temp.as_run(:'root', 'authenticated', $q$ select public.kreto_approve_time_estimate('application_draft', 5) $q$);
select pg_temp.assert((select approved_by from public.kreto_time_estimates where kind = 'application_draft') = :'root' and (select approved_at from public.kreto_time_estimates where kind = 'application_draft') is not null, 'approval stamped');
create temp table rep2 as select pg_temp.as_q(:'root', 'authenticated', $q$ select public.kreto_usefulness_report(30)::text $q$)::jsonb as j;
select pg_temp.assert((select (j->>'estimated_minutes_saved')::numeric from rep2) = 10, 'two accepted x 5 approved minutes');
select pg_temp.assert((select j->'accepted_kinds_without_approved_figure' from rep2) = '[]'::jsonb, 'nothing left uncounted');
select pg_temp.assert((select j->>'estimate_label' from rep2) like '%not measured%', 'labelled as an estimate');
-- The estimates table is not readable or writable by clients.
select pg_temp.expect_fail_as(:'ann', 'authenticated', $q$ select * from public.kreto_time_estimates $q$, 'permission denied');
select pg_temp.expect_fail_as(:'root', 'authenticated', $q$ update public.kreto_time_estimates set minutes = 99 $q$, 'permission denied');

-- 8. Account deletion takes the person's events with it (and nothing else deletes them).
delete from auth.users where id = :'ben';
select pg_temp.assert((select count(*) from public.kreto_proposal_events where user_id = :'ben') = 0, 'events go with the account');
select pg_temp.assert((select count(*) from public.kreto_proposal_events where user_id = :'ann') > 0, 'other people keep theirs');

select 'ALL KRETO EVENT CHECKS PASSED';
