-- Behaviour test for supabase/migrations/20261209100000_founding_circle_core.sql, ..110000_founding_circle_review.sql, ..120000_founding_circle_evidence.sql, ..130000_founding_circle_public.sql, ..140000_founding_circle_badge.sql, ..150000_founding_circle_referrals.sql, ..160000_founding_circle_email_prep.sql and 20261216100000_founding_circle_email_sender.sql, on a throwaway local Postgres
-- (never production). Run through scripts/test-founding-circle-sql.sh (it also runs the parallel races). Every check RAISES on failure; the last line is
-- "ALL FOUNDING CIRCLE CORE CHECKS PASSED". Fictional users and dummy values only.
\set ON_ERROR_STOP on
set timezone = 'UTC';

-- Stand-ins for the Supabase pieces the migration relies on (auth schema, roles, has_role), and Supabase's habit of granting
-- everything on new objects, so that the migration's own revokes are what is being tested.
create schema if not exists auth; create table if not exists auth.users(id uuid primary key);
create or replace function auth.uid() returns uuid language sql stable as $$ select nullif(current_setting('app.uid', true),'')::uuid $$;
do $$ begin create role anon; exception when duplicate_object then null; end $$;
do $$ begin create role authenticated; exception when duplicate_object then null; end $$;
do $$ begin create role service_role bypassrls; exception when duplicate_object then null; end $$;
alter default privileges in schema public grant all on tables to anon, authenticated, service_role;
alter default privileges in schema public grant all on functions to anon, authenticated, service_role;
grant usage on schema public, auth to anon, authenticated, service_role;
grant execute on function auth.uid() to anon, authenticated, service_role;
create type public.app_role as enum ('admin', 'moderator', 'user');
create table public.user_roles (user_id uuid not null, role public.app_role not null);
create or replace function public.has_role(_user_id uuid, _role app_role) returns boolean language sql stable security definer set search_path = public as $$
  select exists (select 1 from public.user_roles where user_id = _user_id and role = _role) $$;

create table public.profiles (user_id uuid primary key, username text, full_name text, avatar_url text);
alter table auth.users add column if not exists email text;
-- Stand-ins for the existing product tables the evidence recorder READS (columns exactly as in the generated legacy types).
create table public.credits (id uuid primary key default gen_random_uuid(), user_id uuid not null, created_at timestamptz not null default now(), project_name text,
  verification_status text, verification_url text, source_url text, url text, verified_by_user_id uuid, verified_by_name text);
create table public.credit_evidence (id uuid primary key default gen_random_uuid(), credit_id uuid not null references public.credits(id), kind text not null, status text not null,
  actor_user_id uuid, created_at timestamptz not null default now(), source_table text, source_id text);
create table public.connections (id uuid primary key default gen_random_uuid(), user_id uuid not null, connected_user_id uuid not null, status text, created_at timestamptz default now());
create table public.applications (id uuid primary key default gen_random_uuid(), applicant_id uuid not null, created_at timestamptz default now());
create table public.projects (id uuid primary key default gen_random_uuid(), created_by uuid not null, created_at timestamptz default now());
create table public.project_collaborators (id uuid primary key default gen_random_uuid(), project_id uuid not null, user_id uuid, status text not null default 'pending',
  accepted_at timestamptz, invited_by uuid not null, created_at timestamptz not null default now());
-- Stand-ins for the existing email tables the dry run READS (columns as in supabase/migrations/20260413000526_email_infra.sql and the notification preferences migration), and profile columns it filters on.
alter table public.profiles add column onboarding_completed boolean, add column account_type text, add column updated_at timestamptz not null default now();
create table public.email_send_log (id uuid primary key default gen_random_uuid(), message_id text, template_name text not null, recipient_email text not null, status text not null, created_at timestamptz not null default now());
create table public.suppressed_emails (id uuid primary key default gen_random_uuid(), email text not null unique, reason text not null);
create table public.email_unsubscribe_tokens (id uuid primary key default gen_random_uuid(), token text not null unique, email text not null unique, used_at timestamptz);
create table public.notification_preferences (user_id uuid primary key, email_matches boolean default true, email_messages boolean default true, email_projects boolean default true, email_opportunities boolean default true);
create table public.milestones (id uuid primary key default gen_random_uuid(), project_id uuid not null, created_by uuid not null, created_at timestamptz default now());

\i supabase/migrations/20261209100000_founding_circle_core.sql
\i supabase/migrations/20261209100000_founding_circle_core.sql
\i supabase/migrations/20261209110000_founding_circle_review.sql
\i supabase/migrations/20261209110000_founding_circle_review.sql
\i supabase/migrations/20261209120000_founding_circle_evidence.sql
\i supabase/migrations/20261209120000_founding_circle_evidence.sql
\i supabase/migrations/20261209130000_founding_circle_public.sql
\i supabase/migrations/20261209130000_founding_circle_public.sql
\i supabase/migrations/20261209140000_founding_circle_badge.sql
\i supabase/migrations/20261209140000_founding_circle_badge.sql
\i supabase/migrations/20261209150000_founding_circle_referrals.sql
\i supabase/migrations/20261209150000_founding_circle_referrals.sql
\i supabase/migrations/20261209160000_founding_circle_email_prep.sql
\i supabase/migrations/20261209160000_founding_circle_email_prep.sql
\i supabase/migrations/20261216100000_founding_circle_email_sender.sql
\i supabase/migrations/20261216100000_founding_circle_email_sender.sql

create table public.fc_test_ctx (k text primary key, v text);

create or replace function pg_temp.assert(cond boolean, msg text) returns void language plpgsql as $$ begin if cond is not true then raise exception 'FAILED: %', msg; end if; end $$;
create or replace function pg_temp.mkuser(n int) returns uuid language plpgsql as $$
declare u uuid := ('00000000-0000-0000-0000-' || lpad(n::text, 12, '0'))::uuid;
begin insert into auth.users values (u) on conflict do nothing; return u; end $$;
-- Runs one statement as a given user and role, the way PostgREST would.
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
  raise exception 'FAILED: expected failure [%] but statement succeeded: %', needle, stmt;
end $$;
create or replace function pg_temp.cand(u uuid) returns uuid language sql as $$ select id from public.fc_candidates where user_id = u $$;
create or replace function pg_temp.state(c uuid) returns text language sql as $$ select state from public.fc_candidates where id = c $$;
create or replace function pg_temp.audit_actions(c uuid) returns text language sql as $$
  select string_agg(action, ',' order by id) from public.fc_audit_log where candidate_id = c $$;
-- The four core missions plus two distinct open impact missions, approved by the admin (what an award now needs).
create or replace function pg_temp.approve_all(c uuid) returns void language plpgsql as $$
declare m text;
begin
  foreach m in array array['identity', 'credibility', 'connection', 'commitment', 'collaborator', 'pioneer'] loop
    perform pg_temp.as_run(pg_temp.mkuser(900), 'authenticated', format($q$select public.fc_decide_mission(%L, %L, 'approve')$q$, c, m));
  end loop;
end $$;
-- Gets a fresh person through apply, invite, accept and submit (the real functions), so a test starts where it needs to.
create or replace function pg_temp.apply_as(n int, cohort text default 'cohort-001') returns uuid language plpgsql as $$
declare u uuid := pg_temp.mkuser(n);
begin perform pg_temp.as_run(u, 'authenticated', format($q$select public.fc_apply(%L, 'privacy-draft-1')$q$, cohort)); return pg_temp.cand(u); end $$;
create or replace function pg_temp.to_review(n int, cohort text default 'cohort-001') returns uuid language plpgsql as $$
declare u uuid := pg_temp.mkuser(n); s uuid := pg_temp.mkuser(900); c uuid := pg_temp.apply_as(n, cohort);
begin
  perform pg_temp.as_run(s, 'authenticated', format($q$select public.fc_staff_transition(%L, 'invited')$q$, c));
  perform pg_temp.as_run(u, 'authenticated', format($q$select public.fc_accept_invitation(%L)$q$, c));
  perform pg_temp.approve_all(c);
  perform pg_temp.as_run(u, 'authenticated', format($q$select public.fc_submit_for_review(%L)$q$, c));
  return c;
end $$;

-- People: one admin, one named appeal contact (staff table), everyone else is an ordinary account.
select pg_temp.mkuser(900), pg_temp.mkuser(901);
insert into public.user_roles values (pg_temp.mkuser(900), 'admin');
insert into public.fc_staff (user_id, staff_role) values (pg_temp.mkuser(901), 'appeal_contact');

\echo '-- 1. seeds: everything is off and PROPOSED, and every number comes from the config row'
do $$ declare r jsonb; begin
  perform pg_temp.assert((select count(*) from public.fc_rules_versions) = 1, 'running the migration twice must not duplicate the rules');
  perform pg_temp.assert((select count(*) from public.fc_cohorts) = 1 and (select count(*) from public.fc_capacity) = 1, 'running twice must not duplicate the cohort or the counter');
  select config into r from public.fc_rules_versions where version = 'v1.1-proposed';
  perform pg_temp.assert((select status from public.fc_rules_versions) = 'PROPOSED', 'the seeded rules are PROPOSED');
  perform pg_temp.assert((select status from public.fc_cohorts where id = 'cohort-001') = 'draft', 'the seeded cohort is draft, so nothing is open');
  perform pg_temp.assert((select size_cap from public.fc_cohorts where id = 'cohort-001') = (r ->> 'cohort_size')::int, 'cohort size comes from the config');
  perform pg_temp.assert((select lifetime_cap from public.fc_capacity) = (r ->> 'lifetime_cap')::int and (select last_issued from public.fc_capacity) = 0, 'counter starts at 0 with the configured cap');
  perform pg_temp.assert((r ->> 'cohort_size')::int = 25 and (r ->> 'accept_window_hours')::int = 72 and (r ->> 'challenge_days')::int = 30
    and (r ->> 'review_working_days')::int = 10 and (r ->> 'lifetime_cap')::int = 500, 'the PROPOSED numbers are the Bible v1.1 numbers');
  perform pg_temp.assert(r -> 'reminder_days' = '[7,14,21,27]'::jsonb, 'reminder days 7, 14, 21, 27');
  perform pg_temp.assert((r #>> '{impact_missions,opportunity_seeker,open}') = 'false' and (r #>> '{impact_missions,connector,open}') = 'false'
    and (r #>> '{impact_missions,ambassador,open}') = 'false', 'seeker, connector and ambassador start closed');
  perform pg_temp.assert(not exists (select 1 from public.fc_state_moves where from_state in ('declined', 'expired', 'withdrawn', 'revoked')), 'terminal states have no way out');
  perform pg_temp.assert((select array_agg(to_state) from public.fc_state_moves where from_state = 'awarded') = array['revoked'], 'a member can only be revoked');
end $$;

\echo '-- 2. applying: closed cohort, unapproved rules, no session, no consent and a second application are all refused'
do $$ declare u uuid := pg_temp.mkuser(1); c uuid; begin
  perform pg_temp.expect_fail_as(u, 'authenticated', $q$select public.fc_apply('cohort-001', 'privacy-draft-1')$q$, 'fc_cohort_closed');
  update public.fc_cohorts set status = 'open', size_cap = 100 where id = 'cohort-001';
  perform pg_temp.expect_fail_as(u, 'authenticated', $q$select public.fc_apply('cohort-001', 'privacy-draft-1')$q$, 'fc_rules_not_approved');
  update public.fc_rules_versions set status = 'APPROVED' where version = 'v1.1-proposed';
  perform pg_temp.expect_fail_as(null, 'authenticated', $q$select public.fc_apply('cohort-001', 'privacy-draft-1')$q$, 'fc_not_authenticated');
  perform pg_temp.expect_fail_as(u, 'anon', $q$select public.fc_apply('cohort-001', 'privacy-draft-1')$q$, 'permission denied');
  perform pg_temp.expect_fail_as(u, 'authenticated', $q$select public.fc_apply('cohort-001', '')$q$, 'fc_consent_required');
  perform pg_temp.as_run(u, 'authenticated', $q$select public.fc_apply('cohort-001', 'privacy-draft-1')$q$);
  c := pg_temp.cand(u);
  perform pg_temp.assert(pg_temp.state(c) = 'applied', 'applied');
  perform pg_temp.assert((select rules_version from public.fc_candidates where id = c) = 'v1.1-proposed', 'the candidate is stamped with the rules version');
  perform pg_temp.assert((select consent_version from public.fc_candidates where id = c) = 'privacy-draft-1' and (select consent_at from public.fc_candidates where id = c) is not null, 'consent recorded');
  perform pg_temp.expect_fail_as(u, 'authenticated', $q$select public.fc_apply('cohort-001', 'privacy-draft-1')$q$, 'fc_already_applied');
  insert into public.fc_test_ctx values ('c1', c::text);
end $$;

\echo '-- 3. legal and illegal moves, and who may make them'
do $$ declare u uuid := pg_temp.mkuser(1); s uuid := pg_temp.mkuser(900); c uuid := (select v::uuid from public.fc_test_ctx where k = 'c1'); begin
  perform pg_temp.expect_fail_as(u, 'authenticated', format($q$select public.fc_accept_invitation(%L)$q$, c), 'fc_illegal_transition');   -- applied -> accepted
  perform pg_temp.expect_fail_as(u, 'authenticated', format($q$select public.fc_staff_transition(%L, 'invited')$q$, c), 'fc_not_staff');
  perform pg_temp.expect_fail_as(s, 'authenticated', format($q$select public.fc_award(%L)$q$, c), 'fc_illegal_transition');               -- applied -> awarded
  perform pg_temp.expect_fail_as(s, 'authenticated', format($q$select public.fc_staff_transition(%L, 'awarded')$q$, c), 'fc_not_allowed');
  perform pg_temp.expect_fail_as(s, 'authenticated', format($q$select public.fc_staff_transition(%L, 'expired')$q$, c), 'fc_not_allowed');
  perform pg_temp.expect_fail_as(s, 'authenticated', format($q$select public.fc_staff_transition(%L, 'declined')$q$, c), 'fc_reason_required');
  perform pg_temp.expect_fail_as(s, 'authenticated', format($q$select public.fc_staff_transition(%L, 'declined', 'no')$q$, c), 'fc_reason_required');
  perform pg_temp.expect_fail_as(s, 'authenticated', format($q$select public.fc_staff_transition(%L, 'in_review')$q$, c), 'fc_illegal_transition');
  perform pg_temp.as_run(s, 'authenticated', format($q$select public.fc_staff_transition(%L, 'waitlisted')$q$, c));
  perform pg_temp.assert(pg_temp.state(c) = 'waitlisted', 'waitlisted');
  perform pg_temp.as_run(s, 'authenticated', format($q$select public.fc_staff_transition(%L, 'invited')$q$, c));
  perform pg_temp.assert(pg_temp.state(c) = 'invited', 'invited from the waitlist');
end $$;

\echo '-- 4. the two clocks are set by the server: 72 hours to accept, then 30 days from acceptance, in UTC'
do $$ declare u uuid := pg_temp.mkuser(1); c uuid := (select v::uuid from public.fc_test_ctx where k = 'c1'); f public.fc_candidates; begin
  select * into f from public.fc_candidates where id = c;
  perform pg_temp.assert(f.accept_by - f.invited_at = interval '72 hours', 'accept_by = invited_at + 72h');
  perform pg_temp.assert(f.accepted_at is null and f.deadline_at is null, 'no challenge clock before acceptance');
  perform pg_temp.as_run(u, 'authenticated', format($q$select public.fc_accept_invitation(%L)$q$, c));
  select * into f from public.fc_candidates where id = c;
  perform pg_temp.assert(f.state = 'accepted' and f.deadline_at - f.accepted_at = interval '30 days', 'deadline_at = accepted_at + 30 days');
  perform pg_temp.assert(pg_typeof(f.deadline_at)::text = 'timestamp with time zone', 'the deadline is a UTC-aware timestamp');
  perform pg_temp.expect_fail_as(u, 'authenticated', format($q$select public.fc_accept_invitation(%L)$q$, c), 'fc_illegal_transition');   -- cannot accept twice
  -- working days: Wed 9 Dec 2026 + 10 working days = Wed 23 Dec; a listed holiday pushes it one day on; a weekend is skipped
  perform pg_temp.assert(public.fc_add_working_days('2026-12-09 10:00+08', 10, '{}', 'Asia/Makassar') = '2026-12-23 10:00+08'::timestamptz, '10 working days from Wed 9 Dec');
  perform pg_temp.assert(public.fc_add_working_days('2026-12-09 10:00+08', 10, '{2026-12-14}', 'Asia/Makassar') = '2026-12-24 10:00+08'::timestamptz, 'a holiday does not count');
  perform pg_temp.assert(public.fc_add_working_days('2026-12-11 10:00+08', 1, '{}', 'Asia/Makassar') = '2026-12-14 10:00+08'::timestamptz, 'Friday + 1 working day is Monday');
  -- submit: the review clock starts and the place is held (an in_review candidate never expires)
  perform pg_temp.as_run(u, 'authenticated', format($q$select public.fc_submit_for_review(%L)$q$, c));
  select * into f from public.fc_candidates where id = c;
  perform pg_temp.assert(f.state = 'in_review' and f.review_due_at > f.review_started_at + interval '13 days', 'review due about 10 working days out');
  update public.fc_candidates set deadline_at = now() - interval '1 day', accepted_at = now() - interval '31 days' where id = c;   -- time passes (owner-only edit)
  perform pg_temp.assert(public.fc_expire_due() = 0 and pg_temp.state(c) = 'in_review', 'a candidate in review is not expired when the 30 days are over');
end $$;

\echo '-- 5. an expired acceptance returns the place; so do withdrawn and declined; awarded places stay held'
insert into public.fc_cohorts (id, name, region, status, size_cap, rules_version) values ('cohort-cap', 'Capacity test', 'Test', 'open', 2, 'v1.1-proposed');
do $$ declare s uuid := pg_temp.mkuser(900); a uuid := pg_temp.apply_as(11, 'cohort-cap'); b uuid := pg_temp.apply_as(12, 'cohort-cap'); d uuid := pg_temp.apply_as(13, 'cohort-cap'); e uuid := pg_temp.apply_as(14, 'cohort-cap'); j text; begin
  perform pg_temp.as_run(s, 'authenticated', format($q$select public.fc_staff_transition(%L, 'invited')$q$, a));
  perform pg_temp.as_run(s, 'authenticated', format($q$select public.fc_staff_transition(%L, 'invited')$q$, b));
  perform pg_temp.expect_fail_as(s, 'authenticated', format($q$select public.fc_staff_transition(%L, 'invited')$q$, d), 'fc_cohort_full');
  perform pg_temp.assert(pg_temp.state(d) = 'applied', 'the refused invitation changed nothing');
  -- a closes its window unaccepted: it is expired by the sweep and the place is back
  update public.fc_candidates set accept_by = now() - interval '1 minute', invited_at = now() - interval '73 hours' where id = a;
  perform pg_temp.assert(pg_temp.as_q(null, 'service_role', 'select public.fc_expire_due()::text') = '1', 'the sweep expires exactly the lapsed invitation');
  perform pg_temp.assert(pg_temp.state(a) = 'expired', 'expired');
  perform pg_temp.as_run(s, 'authenticated', format($q$select public.fc_staff_transition(%L, 'invited')$q$, d));
  perform pg_temp.assert(pg_temp.state(d) = 'invited', 'the returned place was reused');
  -- b withdraws: the place is back again
  perform pg_temp.as_run(pg_temp.mkuser(12), 'authenticated', format($q$select public.fc_withdraw(%L)$q$, b));
  perform pg_temp.as_run(s, 'authenticated', format($q$select public.fc_staff_transition(%L, 'invited')$q$, e));
  perform pg_temp.assert(pg_temp.state(e) = 'invited', 'a withdrawn place is returned');
  -- acceptance after the window: answered, not raised, and saved as expired
  update public.fc_candidates set accept_by = now() - interval '1 minute', invited_at = now() - interval '73 hours' where id = d;
  j := pg_temp.as_q(pg_temp.mkuser(13), 'authenticated', format($q$select public.fc_accept_invitation(%L)::text$q$, d));
  perform pg_temp.assert(j::jsonb ->> 'ok' = 'false' and j::jsonb ->> 'error' = 'invitation_expired' and pg_temp.state(d) = 'expired', 'late acceptance answers invitation_expired and expires the candidate');
  perform pg_temp.assert((select accepted_at from public.fc_candidates where id = d) is null and (select deadline_at from public.fc_candidates where id = d) is null, 'a late acceptance starts no 30-day clock');
  -- a declined candidate also frees the place
  perform pg_temp.as_run(s, 'authenticated', format($q$select public.fc_staff_transition(%L, 'declined', 'Passport has no work records yet')$q$, e));
  perform pg_temp.assert((select decision_reason from public.fc_candidates where id = e) = 'Passport has no work records yet', 'the candidate is told what is missing');
  perform pg_temp.assert((select count(*) from public.fc_candidates where cohort_id = 'cohort-cap' and state in ('invited', 'accepted', 'in_challenge', 'in_review', 'awarded')) = 0, 'no place is held any more');
end $$;

\echo '-- 6. a hold stops expiry and awarding'
do $$ declare s uuid := pg_temp.mkuser(900); u uuid := pg_temp.mkuser(21); c uuid := pg_temp.apply_as(21); begin
  perform pg_temp.as_run(s, 'authenticated', format($q$select public.fc_staff_transition(%L, 'invited')$q$, c));
  perform pg_temp.expect_fail_as(s, 'authenticated', format($q$select public.fc_set_hold(%L, true)$q$, c), 'fc_reason_required');
  perform pg_temp.as_run(s, 'authenticated', format($q$select public.fc_set_hold(%L, true, 'checking a duplicate account')$q$, c));
  update public.fc_candidates set accept_by = now() - interval '1 minute', invited_at = now() - interval '73 hours' where id = c;
  perform pg_temp.assert(public.fc_expire_due() = 0 and pg_temp.state(c) = 'invited', 'a held candidate does not expire');
  perform pg_temp.as_run(s, 'authenticated', format($q$select public.fc_set_hold(%L, false)$q$, c));
  perform pg_temp.assert(public.fc_expire_due() = 1 and pg_temp.state(c) = 'expired', 'released, the lapse is applied');
  perform pg_temp.assert(pg_temp.audit_actions(c) = 'apply,invite,hold_on,hold_off,expire', 'hold and release are in the audit log: ' || coalesce(pg_temp.audit_actions(c), 'null'));
end $$;

\echo '-- 7. awarding: next number in order, atomic, once, and never past the cap'
do $$ declare s uuid := pg_temp.mkuser(900); c1 uuid := (select v::uuid from public.fc_test_ctx where k = 'c1'); c2 uuid; j jsonb; begin
  perform pg_temp.expect_fail_as(pg_temp.mkuser(1), 'authenticated', format($q$select public.fc_award(%L)$q$, c1), 'fc_not_staff');
  perform pg_temp.as_run(s, 'authenticated', format($q$select public.fc_set_hold(%L, true, 'second look at the Co-Sign')$q$, c1));
  perform pg_temp.expect_fail_as(s, 'authenticated', format($q$select public.fc_award(%L)$q$, c1), 'fc_on_hold');
  perform pg_temp.as_run(s, 'authenticated', format($q$select public.fc_set_hold(%L, false)$q$, c1));
  perform pg_temp.expect_fail_as(s, 'authenticated', format($q$select public.fc_award(%L)$q$, c1), 'fc_not_ready.*identity not approved');   -- no missions approved yet
  perform pg_temp.approve_all(c1);
  j := pg_temp.as_q(s, 'authenticated', format($q$select public.fc_award(%L)::text$q$, c1))::jsonb;
  perform pg_temp.assert((j ->> 'member_no')::int = 1 and pg_temp.state(c1) = 'awarded', 'first award gets number 1');
  perform pg_temp.assert((select last_issued from public.fc_capacity) = 1, 'counter moved to 1');
  perform pg_temp.assert((select user_id from public.fc_memberships where member_no = 1) = pg_temp.mkuser(1) and (select visibility_opt_in from public.fc_memberships where member_no = 1) = false, 'membership belongs to the candidate and is not public by default');
  -- duplicate award: the move is refused, and a second membership row for the same candidate cannot be written either
  perform pg_temp.expect_fail_as(s, 'authenticated', format($q$select public.fc_award(%L)$q$, c1), 'fc_illegal_transition');
  begin insert into public.fc_memberships (member_no, candidate_id, user_id) values (2, c1, pg_temp.mkuser(1)); raise exception 'FAILED: a second membership for one candidate was accepted';
  exception when unique_violation then null; end;
  perform pg_temp.assert((select count(*) from public.fc_memberships) = 1, 'still exactly one membership');
  c2 := pg_temp.to_review(31);
  j := pg_temp.as_q(s, 'authenticated', format($q$select public.fc_award(%L)::text$q$, c2))::jsonb;
  perform pg_temp.assert((j ->> 'member_no')::int = 2, 'numbers are issued in award order');
  -- cap reached: refused, and the refusal leaves nothing behind (state, counter, membership, audit)
  declare c3 uuid := pg_temp.to_review(32); cap int := (select lifetime_cap from public.fc_capacity); n_audit int; begin
    update public.fc_capacity set last_issued = cap;
    select count(*) into n_audit from public.fc_audit_log where candidate_id = c3;
    perform pg_temp.expect_fail_as(s, 'authenticated', format($q$select public.fc_award(%L)$q$, c3), 'fc_capacity_exhausted');
    perform pg_temp.assert(pg_temp.state(c3) = 'in_review' and (select count(*) from public.fc_memberships) = 2 and (select last_issued from public.fc_capacity) = cap
      and (select count(*) from public.fc_audit_log where candidate_id = c3) = n_audit, 'a refused award changes nothing');
    update public.fc_capacity set last_issued = 2;
    insert into public.fc_test_ctx values ('c3', c3::text);
  end;
  perform pg_temp.assert(pg_temp.audit_actions(c1) = 'apply,waitlisted,invite,accept,submit,hold_on,hold_off,mission_approved,mission_approved,mission_approved,mission_approved,mission_approved,mission_approved,award,number_issued', 'the whole path is in the audit log: ' || coalesce(pg_temp.audit_actions(c1), 'null'));
end $$;

\echo '-- 8. revoking retires the number for good'
do $$ declare s uuid := pg_temp.mkuser(900); c1 uuid := (select v::uuid from public.fc_test_ctx where k = 'c1'); c3 uuid := (select v::uuid from public.fc_test_ctx where k = 'c3'); j jsonb; begin
  perform pg_temp.expect_fail_as(s, 'authenticated', format($q$select public.fc_revoke(%L, '')$q$, c1), 'fc_reason_required');
  perform pg_temp.as_run(s, 'authenticated', format($q$select public.fc_revoke(%L, 'Fabricated work record found on review')$q$, c1));
  perform pg_temp.assert(pg_temp.state(c1) = 'revoked', 'revoked');
  perform pg_temp.assert((select status from public.fc_memberships where member_no = 1) = 'revoked' and (select revoked_reason from public.fc_memberships where member_no = 1) is not null, 'the membership row stays, marked revoked, with its reason');
  perform pg_temp.assert((select last_issued from public.fc_capacity) = 2, 'the counter never goes down');
  j := pg_temp.as_q(s, 'authenticated', format($q$select public.fc_award(%L)::text$q$, c3))::jsonb;
  perform pg_temp.assert((j ->> 'member_no')::int = 3, 'the next member gets 3, never the retired 1');
  perform pg_temp.assert((select count(*) from public.fc_memberships where member_no = 1) = 1, 'number 1 exists once, retired');
  begin delete from public.fc_memberships where member_no = 1; raise exception 'FAILED: a membership row was deleted';
  exception when others then if sqlerrm !~ 'fc_membership_permanent' then raise; end if; end;
  begin update public.fc_memberships set member_no = 99 where member_no = 1; raise exception 'FAILED: a member number was changed';
  exception when others then if sqlerrm !~ 'fc_membership_immutable' then raise; end if; end;
  begin update public.fc_memberships set awarded_at = now() where member_no = 2; raise exception 'FAILED: awarded_at was changed';
  exception when others then if sqlerrm !~ 'fc_membership_immutable' then raise; end if; end;
  perform pg_temp.expect_fail_as(s, 'authenticated', format($q$select public.fc_staff_transition(%L, 'invited')$q$, c1), 'fc_illegal_transition');   -- revoked is final
end $$;

\echo '-- 9. the appeal contact never makes the decision'
do $$ declare ap uuid := pg_temp.mkuser(901); s uuid := pg_temp.mkuser(900); c uuid := pg_temp.to_review(41); begin
  update public.fc_candidates set appeal_contact_id = ap where id = c;
  perform pg_temp.expect_fail_as(ap, 'authenticated', format($q$select public.fc_staff_transition(%L, 'declined', 'Missing a Co-Sign from outside')$q$, c), 'fc_appeal_contact_conflict');
  perform pg_temp.expect_fail_as(ap, 'authenticated', format($q$select public.fc_award(%L)$q$, c), 'fc_appeal_contact_conflict');
  perform pg_temp.as_run(s, 'authenticated', format($q$select public.fc_staff_transition(%L, 'in_challenge', 'Add one more work record')$q$, c));
  perform pg_temp.assert(pg_temp.state(c) = 'in_challenge' and (select decided_by from public.fc_candidates where id = c) = s, 'a different reviewer decides, and is recorded');
end $$;

\echo '-- 10. candidates cannot write state, deadline or number, even if a grant or policy were added by mistake'
do $$ declare u uuid := pg_temp.mkuser(1); c uuid := (select v::uuid from public.fc_test_ctx where k = 'c1'); c2 uuid := pg_temp.cand(pg_temp.mkuser(31)); begin
  perform pg_temp.expect_fail_as(u, 'authenticated', format($q$update public.fc_candidates set state = 'awarded' where id = %L$q$, c), 'permission denied');
  perform pg_temp.expect_fail_as(u, 'authenticated', format($q$update public.fc_candidates set deadline_at = now() + interval '1 year' where id = %L$q$, c), 'permission denied');
  perform pg_temp.expect_fail_as(u, 'authenticated', $q$insert into public.fc_candidates (user_id, cohort_id, state, rules_version, consent_version, consent_at) values (gen_random_uuid(), 'cohort-001', 'awarded', 'v1.1-proposed', 'x', now())$q$, 'permission denied');
  perform pg_temp.expect_fail_as(u, 'authenticated', format($q$delete from public.fc_candidates where id = %L$q$, c), 'permission denied');
  perform pg_temp.expect_fail_as(u, 'authenticated', $q$update public.fc_memberships set member_no = 1$q$, 'permission denied');
  perform pg_temp.expect_fail_as(u, 'authenticated', $q$update public.fc_capacity set last_issued = 0$q$, 'permission denied');
  perform pg_temp.expect_fail_as(u, 'authenticated', $q$insert into public.fc_mission_evidence (candidate_id, mission_id, event_type, occurred_at, idempotency_key) values (gen_random_uuid(), 'identity', 'x.y', now(), 'k')$q$, 'permission denied');
  perform pg_temp.expect_fail_as(u, 'authenticated', $q$update public.fc_rules_versions set status = 'APPROVED'$q$, 'permission denied');
  perform pg_temp.expect_fail_as(null, 'anon', $q$select count(*) from public.fc_candidates$q$, 'permission denied');
  -- defence in depth: add grants AND permissive policies, and the trigger still refuses (authenticated and the service role)
  grant update, insert, delete on public.fc_candidates, public.fc_memberships, public.fc_capacity to authenticated;
  create policy fc_tmp_all on public.fc_candidates for all to authenticated using (true) with check (true);
  create policy fc_tmp_all on public.fc_memberships for all to authenticated using (true) with check (true);
  create policy fc_tmp_all on public.fc_capacity for all to authenticated using (true) with check (true);
  perform pg_temp.expect_fail_as(u, 'authenticated', format($q$update public.fc_candidates set state = 'awarded' where id = %L$q$, c2), 'fc_server_managed');
  perform pg_temp.expect_fail_as(u, 'authenticated', $q$update public.fc_capacity set last_issued = 0$q$, 'fc_server_managed');
  perform pg_temp.expect_fail_as(u, 'authenticated', $q$insert into public.fc_memberships (member_no, candidate_id, user_id) values (400, gen_random_uuid(), gen_random_uuid())$q$, 'fc_server_managed|violates');
  perform pg_temp.expect_fail_as(u, 'authenticated', $q$delete from public.fc_memberships$q$, 'fc_server_managed');
  perform pg_temp.expect_fail_as(null, 'service_role', format($q$update public.fc_candidates set state = 'awarded' where id = %L$q$, c2), 'fc_server_managed');
  perform pg_temp.expect_fail_as(null, 'service_role', $q$update public.fc_capacity set last_issued = 0$q$, 'fc_server_managed');
  drop policy fc_tmp_all on public.fc_candidates; drop policy fc_tmp_all on public.fc_memberships; drop policy fc_tmp_all on public.fc_capacity;
  revoke update, insert, delete on public.fc_candidates, public.fc_memberships, public.fc_capacity from authenticated;
  -- server-only and staff-only functions
  perform pg_temp.expect_fail_as(u, 'authenticated', $q$select public.fc_expire_due()$q$, 'permission denied');
  perform pg_temp.expect_fail_as(null, 'service_role', format($q$select public.fc__move(%L, 'awarded', null, 'staff', null, 'x')$q$, c2), 'permission denied');
  perform pg_temp.expect_fail_as(null, 'service_role', format($q$select public.fc_award(%L)$q$, c2), 'permission denied');   -- the service role cannot award either
  perform pg_temp.expect_fail_as(pg_temp.mkuser(2), 'authenticated', format($q$select public.fc_accept_invitation(%L)$q$, c2), 'fc_not_yours');
  perform pg_temp.expect_fail_as(pg_temp.mkuser(2), 'authenticated', format($q$select public.fc_withdraw(%L)$q$, c2), 'fc_not_yours');
  perform pg_temp.expect_fail_as(pg_temp.mkuser(2), 'authenticated', format($q$select public.fc_submit_for_review(%L)$q$, c2), 'fc_not_yours');
end $$;

\echo '-- 11. cross-user access: candidates see only their own rows; staff-only tables show nothing to anyone else'
do $$ declare a uuid := pg_temp.mkuser(31); b uuid := pg_temp.mkuser(32); ca uuid := pg_temp.cand(pg_temp.mkuser(31)); cb uuid := pg_temp.cand(pg_temp.mkuser(32)); s uuid := pg_temp.mkuser(900); begin
  insert into public.fc_mission_evidence (candidate_id, mission_id, event_type, source_table, source_id, occurred_at, idempotency_key) values
    (ca, 'identity', 'passport.work_record', 'credits', 'cr-a', now(), 'a-1'), (cb, 'identity', 'passport.work_record', 'credits', 'cr-b', now(), 'b-1');
  insert into public.fc_referrals (referrer_candidate_id, attribution_kind, referred_user_id) values (ca, 'manual', pg_temp.mkuser(70)), (cb, 'manual', pg_temp.mkuser(71));
  perform pg_temp.assert(pg_temp.as_q(a, 'authenticated', 'select count(*)::text from public.fc_candidates') = '1', 'a candidate sees only their own application');
  perform pg_temp.assert(pg_temp.as_q(a, 'authenticated', 'select id::text from public.fc_candidates') = ca::text, 'and it is theirs');
  perform pg_temp.assert(pg_temp.as_q(a, 'authenticated', 'select count(*)::text from public.fc_mission_evidence') = '1', 'evidence: own rows only');
  perform pg_temp.assert(pg_temp.as_q(a, 'authenticated', 'select count(*)::text from public.fc_referrals') = '1', 'referrals: own rows only');
  perform pg_temp.assert(pg_temp.as_q(a, 'authenticated', 'select count(*)::text from public.fc_memberships') = '1', 'memberships: own row only (31 holds number 2)');
  perform pg_temp.assert(pg_temp.as_q(pg_temp.mkuser(2), 'authenticated', 'select count(*)::text from public.fc_candidates') = '0', 'someone who never applied sees no applications');
  perform pg_temp.assert(pg_temp.as_q(a, 'authenticated', 'select count(*)::text from public.fc_audit_log') = '0', 'the audit log is staff-only');
  perform pg_temp.assert(pg_temp.as_q(a, 'authenticated', 'select count(*)::text from public.fc_capacity') = '0', 'the counter is staff-only: no public places-left number');
  perform pg_temp.assert(pg_temp.as_q(a, 'authenticated', 'select count(*)::text from public.fc_staff') = '0', 'the reviewer list is staff-only');
  perform pg_temp.expect_fail_as(a, 'authenticated', 'select count(*) from public.fc_state_moves', 'permission denied');
  perform pg_temp.assert(pg_temp.as_q(s, 'authenticated', 'select count(*)::text from public.fc_candidates') = (select count(*)::text from public.fc_candidates), 'staff see every application');
  perform pg_temp.assert(pg_temp.as_q(s, 'authenticated', 'select last_issued::text from public.fc_capacity') = '3', 'staff see the counter');
  perform pg_temp.assert(pg_temp.as_q(pg_temp.mkuser(901), 'authenticated', 'select count(*)::text from public.fc_audit_log') <> '0', 'a reviewer on the staff list sees the audit log');
end $$;

\echo '-- 12. evidence is idempotent, referrals are deduplicated, rules are frozen once used, the audit log is append-only'
do $$ declare ca uuid := pg_temp.cand(pg_temp.mkuser(31)); cb uuid := pg_temp.cand(pg_temp.mkuser(32)); begin
  begin insert into public.fc_mission_evidence (candidate_id, mission_id, event_type, source_table, source_id, occurred_at, idempotency_key) values (ca, 'identity', 'passport.work_record', 'credits', 'cr-a', now(), 'a-1');
    raise exception 'FAILED: the same evidence event was recorded twice'; exception when unique_violation then null; end;
  begin insert into public.fc_mission_evidence (candidate_id, mission_id, event_type, occurred_at, idempotency_key) values (ca, 'Identity!', 'passport.work_record', now(), 'bad');
    raise exception 'FAILED: a malformed mission id was accepted'; exception when check_violation then null; end;
  begin insert into public.fc_mission_evidence (candidate_id, mission_id, event_type, occurred_at, idempotency_key, evidence_status) values (ca, 'identity', 'a.b', now(), 'e1', 'verified');
    raise exception 'FAILED: an invented evidence status was accepted'; exception when check_violation then null; end;
  perform pg_temp.assert((select evidence_status from public.fc_mission_evidence where idempotency_key = 'a-1') = 'self_reported' and (select related_party from public.fc_mission_evidence where idempotency_key = 'a-1') = false, 'evidence starts self-reported and not related-party');
  begin insert into public.fc_referrals (referrer_candidate_id, attribution_kind, referred_user_id) values (cb, 'manual', pg_temp.mkuser(70));
    raise exception 'FAILED: a person was attributed twice'; exception when unique_violation then null; end;
  begin insert into public.fc_referrals (referrer_candidate_id, attribution_kind, referred_user_id) values (ca, 'manual', pg_temp.mkuser(31));
    raise exception 'FAILED: a self-referral was accepted'; exception when others then if sqlerrm !~ 'fc_self_referral' then raise; end if; end;
  begin update public.fc_rules_versions set config = config || '{"cohort_size": 30}' where version = 'v1.1-proposed';
    raise exception 'FAILED: rules a candidate is stamped with were edited'; exception when others then if sqlerrm !~ 'fc_rules_in_use' then raise; end if; end;
  begin delete from public.fc_rules_versions where version = 'v1.1-proposed';
    raise exception 'FAILED: a used rules version was deleted'; exception when others then if sqlerrm !~ 'fc_rules_in_use' then raise; end if; end;
  insert into public.fc_rules_versions (version, status, config) select 'v1.2-proposed', 'PROPOSED', config || '{"cohort_size": 30}' from public.fc_rules_versions where version = 'v1.1-proposed';
  perform pg_temp.assert((select config ->> 'cohort_size' from public.fc_rules_versions where version = 'v1.2-proposed') = '30', 'a change is a new version');
  begin update public.fc_audit_log set reason = 'edited' where id = (select min(id) from public.fc_audit_log); raise exception 'FAILED: an audit row was edited';
  exception when others then if sqlerrm !~ 'fc_audit_immutable' then raise; end if; end;
  begin delete from public.fc_audit_log; raise exception 'FAILED: audit rows were deleted';
  exception when others then if sqlerrm !~ 'fc_audit_immutable' then raise; end if; end;
  begin truncate public.fc_audit_log; raise exception 'FAILED: the audit log was truncated';
  exception when others then if sqlerrm !~ 'fc_audit_immutable' then raise; end if; end;
end $$;

\echo '-- 13. nobody holds two live places, and deleting an account keeps the retired number'
insert into public.fc_cohorts (id, name, region, status, size_cap, rules_version) values ('cohort-002', 'Second cohort', 'Test', 'open', 5, 'v1.1-proposed');
do $$ declare u uuid := pg_temp.mkuser(51); c uuid; begin
  c := pg_temp.apply_as(51);
  perform pg_temp.expect_fail_as(u, 'authenticated', $q$select public.fc_apply('cohort-002', 'privacy-draft-1')$q$, 'fc_already_applied');
  -- revoked member whose account is deleted: the candidate and the membership stay, the number stays retired
  perform pg_temp.assert((select member_no from public.fc_memberships where candidate_id = pg_temp.cand(pg_temp.mkuser(1))) = 1, 'member 1 exists (revoked)');
  delete from auth.users where id = pg_temp.mkuser(1);
  perform pg_temp.assert((select user_id from public.fc_candidates where id = (select v::uuid from public.fc_test_ctx where k = 'c1')) is null, 'deleting the account detaches the candidate');
  perform pg_temp.assert((select count(*) from public.fc_memberships where member_no = 1) = 1 and (select user_id from public.fc_memberships where member_no = 1) is null, 'the retired number survives account deletion');
end $$;

\echo '-- 14. review console: staff list, assignment, mission decisions, readiness gate, exceptions, reads'
insert into public.profiles values (pg_temp.mkuser(900), 'founder_admin', 'Admin One', null), (pg_temp.mkuser(901), 'appeal_ann', 'Ann Appeal', null),
  (pg_temp.mkuser(903), 'reviewer_rae', 'Rae Reviewer', null), (pg_temp.mkuser(904), 'backup_bo', 'Bo Backup', null), (pg_temp.mkuser(81), 'creator_kai', '=Kai Creator', null);
select pg_temp.mkuser(903), pg_temp.mkuser(904);
do $$ declare adm uuid := pg_temp.mkuser(900); rae uuid := pg_temp.mkuser(903); k uuid := pg_temp.mkuser(81); begin
  -- only administrators name the reviewers
  perform pg_temp.expect_fail_as(k, 'authenticated', $q$select public.fc_set_staff('reviewer_rae', 'reviewer')$q$, 'fc_not_admin');
  perform pg_temp.expect_fail_as(adm, 'authenticated', $q$select public.fc_set_staff('nobody_here', 'reviewer')$q$, 'fc_user_not_found');
  perform pg_temp.expect_fail_as(adm, 'authenticated', $q$select public.fc_set_staff('reviewer_rae', 'owner')$q$, 'fc_bad_role');
  perform pg_temp.as_run(adm, 'authenticated', $q$select public.fc_set_staff('Reviewer_Rae', 'reviewer')$q$);       -- the username match ignores case
  perform pg_temp.as_run(adm, 'authenticated', $q$select public.fc_set_staff('backup_bo', 'backup')$q$);
  perform pg_temp.expect_fail_as(rae, 'authenticated', $q$select public.fc_set_staff('backup_bo', 'reviewer')$q$, 'fc_not_admin');   -- a reviewer cannot rename the team
  perform pg_temp.assert((select count(*) from public.fc_staff where active) = 3, 'the staff list holds the appeal contact, the reviewer and the backup');
  -- the console is closed to everyone else
  perform pg_temp.expect_fail_as(k, 'authenticated', $q$select public.fc_console_overview()$q$, 'fc_not_staff');
  perform pg_temp.expect_fail_as(null, 'anon', $q$select public.fc_console_overview()$q$, 'permission denied');
  perform pg_temp.expect_fail_as(null, 'service_role', $q$select public.fc_console_overview()$q$, 'permission denied');
  perform pg_temp.expect_fail_as(k, 'authenticated', format($q$select public.fc_console_audit(%L)$q$, gen_random_uuid()), 'fc_not_staff');
  perform pg_temp.as_run(rae, 'authenticated', $q$select public.fc_console_overview()$q$);
end $$;

do $$ declare adm uuid := pg_temp.mkuser(900); rae uuid := pg_temp.mkuser(903); ann uuid := pg_temp.mkuser(901); k uuid := pg_temp.mkuser(81);
  c uuid := pg_temp.apply_as(81); other uuid := pg_temp.cand(pg_temp.mkuser(32)); j jsonb; begin
  perform pg_temp.as_run(adm, 'authenticated', format($q$select public.fc_staff_transition(%L, 'invited')$q$, c));
  perform pg_temp.as_run(k, 'authenticated', format($q$select public.fc_accept_invitation(%L)$q$, c));
  -- mission decisions
  perform pg_temp.expect_fail_as(k, 'authenticated', format($q$select public.fc_decide_mission(%L, 'identity', 'approve')$q$, c), 'fc_not_staff');
  perform pg_temp.expect_fail_as(rae, 'authenticated', format($q$select public.fc_decide_mission(%L, 'credibility', 'reject')$q$, c), 'fc_reason_required');
  perform pg_temp.expect_fail_as(rae, 'authenticated', format($q$select public.fc_decide_mission(%L, 'nonsense', 'approve')$q$, c), 'fc_unknown_mission');
  perform pg_temp.expect_fail_as(rae, 'authenticated', format($q$select public.fc_decide_mission(%L, 'connector', 'approve')$q$, c), 'fc_unknown_mission');            -- closed in the pilot
  perform pg_temp.expect_fail_as(rae, 'authenticated', format($q$select public.fc_decide_mission(%L, 'opportunity_seeker', 'approve')$q$, c), 'fc_unknown_mission');
  perform pg_temp.expect_fail_as(rae, 'authenticated', format($q$select public.fc_decide_mission(%L, 'identity', 'maybe')$q$, c), 'fc_bad_decision');
  perform pg_temp.as_run(rae, 'authenticated', format($q$select public.fc_decide_mission(%L, 'identity', 'approve')$q$, c));
  perform pg_temp.as_run(rae, 'authenticated', format($q$select public.fc_decide_mission(%L, 'credibility', 'reject', 'The Co-Sign came from a collaborator on the same candidate list; ask someone who hired you')$q$, c));
  perform pg_temp.assert(pg_temp.as_q(k, 'authenticated', 'select count(*)::text from public.fc_mission_decisions') = '2', 'the candidate reads their own two decisions');
  perform pg_temp.assert(pg_temp.as_q(k, 'authenticated', $q$select missing_items from public.fc_mission_decisions where mission_id = 'credibility'$q$) like 'The Co-Sign came from%', 'and finds out exactly what is missing');
  perform pg_temp.assert(pg_temp.as_q(pg_temp.mkuser(32), 'authenticated', format($q$select count(*)::text from public.fc_mission_decisions where candidate_id = %L$q$, c)) = '0', 'another candidate cannot read them');
  perform pg_temp.assert(pg_temp.as_q(k, 'authenticated', 'select count(*)::text from public.fc_exceptions') = '0', 'exceptions are staff-only');
  -- the gate: not ready until every core mission and two DISTINCT open impact missions are approved
  j := public.fc__readiness(c);
  perform pg_temp.assert((j ->> 'ready')::boolean is false and j -> 'missing' @> '["credibility not approved"]'::jsonb and j -> 'missing' @> '["2 more impact mission(s) to approve"]'::jsonb, 'readiness names what is missing: ' || j::text);
  perform pg_temp.as_run(rae, 'authenticated', format($q$select public.fc_decide_mission(%L, 'credibility', 'approve')$q$, c));      -- a revised decision replaces the rejection
  perform pg_temp.assert((select status from public.fc_mission_decisions where candidate_id = c and mission_id = 'credibility') = 'approved'
    and (select count(*) from public.fc_mission_decisions where candidate_id = c and mission_id = 'credibility') = 1, 'one current decision per mission');
  perform pg_temp.as_run(rae, 'authenticated', format($q$select public.fc_decide_mission(%L, 'connection', 'approve')$q$, c));
  perform pg_temp.as_run(rae, 'authenticated', format($q$select public.fc_decide_mission(%L, 'commitment', 'approve')$q$, c));
  perform pg_temp.as_run(rae, 'authenticated', format($q$select public.fc_decide_mission(%L, 'collaborator', 'approve')$q$, c));
  perform pg_temp.as_run(rae, 'authenticated', format($q$select public.fc_decide_mission(%L, 'collaborator', 'approve')$q$, c));      -- the same mission twice is still one
  j := public.fc__readiness(c);
  perform pg_temp.assert((j ->> 'ready')::boolean is false and (j ->> 'impact_approved')::int = 1, 'one impact mission is not two');
  perform pg_temp.as_run(rae, 'authenticated', format($q$select public.fc_decide_mission(%L, 'professional', 'approve')$q$, c));
  perform pg_temp.assert((public.fc__readiness(c) ->> 'ready')::boolean is true, 'ready with four core and two distinct impact missions');
  perform pg_temp.as_run(k, 'authenticated', format($q$select public.fc_submit_for_review(%L)$q$, c));
  perform pg_temp.assert((pg_temp.as_q(adm, 'authenticated', format($q$select public.fc_award(%L)::text$q$, c))::jsonb ->> 'member_no')::int >= 4, 'awarded once ready');
  perform pg_temp.expect_fail_as(rae, 'authenticated', format($q$select public.fc_decide_mission(%L, 'identity', 'approve')$q$, c), 'fc_illegal_transition');   -- awarded: decisions are closed
  -- direct writes are refused, for the client and for the service role
  perform pg_temp.expect_fail_as(k, 'authenticated', $q$update public.fc_mission_decisions set status = 'approved'$q$, 'permission denied');
  perform pg_temp.expect_fail_as(k, 'authenticated', $q$delete from public.fc_exceptions$q$, 'permission denied');
  perform pg_temp.expect_fail_as(null, 'service_role', $q$update public.fc_mission_decisions set status = 'approved'$q$, 'fc_server_managed');
  perform pg_temp.expect_fail_as(null, 'service_role', $q$insert into public.fc_exceptions (candidate_id, kind, reason, decision, logged_before_deadline, decided_by) values (gen_random_uuid(), 'other', 'xxx', 'granted', true, gen_random_uuid())$q$, 'fc_server_managed');
  insert into public.fc_test_ctx values ('kai', c::text);
end $$;

\echo '-- 15. exceptions move the deadline and are logged with reason, decision and timing'
do $$ declare adm uuid := pg_temp.mkuser(900); rae uuid := pg_temp.mkuser(903); u uuid := pg_temp.mkuser(82); c uuid := pg_temp.apply_as(82); before_ timestamptz; f public.fc_candidates; begin
  perform pg_temp.as_run(adm, 'authenticated', format($q$select public.fc_staff_transition(%L, 'invited')$q$, c));
  perform pg_temp.as_run(u, 'authenticated', format($q$select public.fc_accept_invitation(%L)$q$, c));
  select deadline_at into before_ from public.fc_candidates where id = c;
  perform pg_temp.expect_fail_as(u, 'authenticated', format($q$select public.fc_log_exception(%L, 'illness', 'Flu for a week', 'granted', 7)$q$, c), 'fc_not_staff');
  perform pg_temp.expect_fail_as(rae, 'authenticated', format($q$select public.fc_log_exception(%L, 'illness', 'x', 'granted', 7)$q$, c), 'fc_reason_required');
  perform pg_temp.expect_fail_as(rae, 'authenticated', format($q$select public.fc_log_exception(%L, 'illness', 'Flu for a week', 'declined', 7)$q$, c), 'fc_bad_days');
  perform pg_temp.expect_fail_as(rae, 'authenticated', format($q$select public.fc_log_exception(%L, 'holiday', 'Flu for a week', 'granted', 7)$q$, c), 'violates check|exceptions_kind');
  perform pg_temp.expect_fail_as(rae, 'authenticated', format($q$select public.fc_log_exception(%L, 'illness', 'Flu for a week', 'granted', 400)$q$, c), 'fc_bad_days');
  perform pg_temp.as_run(rae, 'authenticated', format($q$select public.fc_log_exception(%L, 'illness', 'Flu for a week, agreed by message on the 12th', 'granted', 7, 'commitment', true)$q$, c));
  select * into f from public.fc_candidates where id = c;
  perform pg_temp.assert(f.deadline_at = before_ + interval '7 days', 'the deadline moved by exactly 7 days');
  perform pg_temp.assert((select logged_before_deadline and agreed_in_writing and previous_deadline = before_ and new_deadline = f.deadline_at and mission_id = 'commitment'
    from public.fc_exceptions where candidate_id = c), 'the exception row records the old and new deadline, timing and writing');
  perform pg_temp.as_run(rae, 'authenticated', format($q$select public.fc_log_exception(%L, 'travel', 'Asked for more time, not justified', 'declined')$q$, c));
  perform pg_temp.assert((select deadline_at from public.fc_candidates where id = c) = f.deadline_at and (select count(*) from public.fc_exceptions where candidate_id = c) = 2, 'a declined exception is logged and moves nothing');
  perform pg_temp.assert(pg_temp.audit_actions(c) = 'apply,invite,accept,exception_granted,exception_declined', 'both are in the audit log: ' || coalesce(pg_temp.audit_actions(c), 'null'));
  perform pg_temp.assert(pg_temp.as_q(adm, 'authenticated', format($q$select count(*)::text from public.fc_exceptions where candidate_id = %L$q$, c)) = '2', 'staff read the exceptions');
  -- after the deadline: logged as late, and the reviewer can then send a candidate back to the challenge
  update public.fc_candidates set deadline_at = now() - interval '1 day', accepted_at = now() - interval '31 days' where id = c;
  perform pg_temp.as_run(rae, 'authenticated', format($q$select public.fc_log_exception(%L, 'platform_outage', 'The upload page was down', 'granted', 3)$q$, c));
  perform pg_temp.assert((select not logged_before_deadline from public.fc_exceptions where candidate_id = c and kind = 'platform_outage'), 'an exception logged after the deadline says so');
  declare r uuid := pg_temp.to_review(83); begin
    update public.fc_candidates set deadline_at = now() - interval '1 day', accepted_at = now() - interval '31 days' where id = r;
    perform pg_temp.expect_fail_as(adm, 'authenticated', format($q$select public.fc_staff_transition(%L, 'in_challenge', 'Add one more work record')$q$, r), 'fc_deadline_passed');
    perform pg_temp.as_run(rae, 'authenticated', format($q$select public.fc_log_exception(%L, 'accessibility', 'Needed a screen-reader friendly upload route', 'granted', 5)$q$, r));
    perform pg_temp.as_run(adm, 'authenticated', format($q$select public.fc_staff_transition(%L, 'in_challenge', 'Add one more work record')$q$, r));
    perform pg_temp.assert(pg_temp.state(r) = 'in_challenge', 'after the extension the reviewer can ask for changes');
    -- a candidate who has already closed gets no exception
    perform pg_temp.as_run(pg_temp.mkuser(83), 'authenticated', format($q$select public.fc_withdraw(%L)$q$, r));
    perform pg_temp.expect_fail_as(rae, 'authenticated', format($q$select public.fc_log_exception(%L, 'other', 'Too late for this one', 'granted', 2)$q$, r), 'fc_illegal_transition');
  end;
end $$;

\echo '-- 16. reviewer, backup and appeal contact: three people, on the list, and the appeal contact decided nothing'
do $$ declare adm uuid := pg_temp.mkuser(900); rae uuid := pg_temp.mkuser(903); bo uuid := pg_temp.mkuser(904); ann uuid := pg_temp.mkuser(901);
  c uuid := pg_temp.apply_as(84); d uuid; begin
  perform pg_temp.as_run(adm, 'authenticated', format($q$select public.fc_staff_transition(%L, 'invited')$q$, c));
  perform pg_temp.as_run(pg_temp.mkuser(84), 'authenticated', format($q$select public.fc_accept_invitation(%L)$q$, c));
  perform pg_temp.expect_fail_as(rae, 'authenticated', format($q$select public.fc_assign_reviewers(%L, %L, %L, %L)$q$, c, rae, bo, ann), 'fc_not_admin');
  perform pg_temp.expect_fail_as(adm, 'authenticated', format($q$select public.fc_assign_reviewers(%L, %L, %L, %L)$q$, c, rae, rae, ann), 'fc_same_person');
  perform pg_temp.expect_fail_as(adm, 'authenticated', format($q$select public.fc_assign_reviewers(%L, %L, %L, %L)$q$, c, bo, bo, ann), 'fc_same_person');
  perform pg_temp.expect_fail_as(adm, 'authenticated', format($q$select public.fc_assign_reviewers(%L, %L, %L, %L)$q$, c, bo, rae, ann), 'fc_not_staff');         -- wrong roles
  perform pg_temp.expect_fail_as(adm, 'authenticated', format($q$select public.fc_assign_reviewers(%L, %L, %L, %L)$q$, c, rae, bo, pg_temp.mkuser(31)), 'fc_not_staff');   -- not on the list
  -- Ann decides one mission on this candidate while she is only on the list: she can no longer be named the appeal contact for it
  perform pg_temp.as_run(ann, 'authenticated', format($q$select public.fc_decide_mission(%L, 'identity', 'approve')$q$, c));
  perform pg_temp.expect_fail_as(adm, 'authenticated', format($q$select public.fc_assign_reviewers(%L, %L, %L, %L)$q$, c, rae, bo, ann), 'fc_appeal_contact_conflict');
  d := pg_temp.apply_as(85);
  perform pg_temp.as_run(adm, 'authenticated', format($q$select public.fc_staff_transition(%L, 'invited')$q$, d));
  perform pg_temp.as_run(pg_temp.mkuser(85), 'authenticated', format($q$select public.fc_accept_invitation(%L)$q$, d));
  perform pg_temp.as_run(adm, 'authenticated', format($q$select public.fc_assign_reviewers(%L, %L, %L, %L)$q$, d, rae, bo, ann));
  perform pg_temp.assert((select reviewer_id = rae and backup_reviewer_id = bo and appeal_contact_id = ann from public.fc_candidates where id = d), 'assigned');
  perform pg_temp.expect_fail_as(ann, 'authenticated', format($q$select public.fc_decide_mission(%L, 'identity', 'approve')$q$, d), 'fc_appeal_contact_conflict');
  perform pg_temp.expect_fail_as(ann, 'authenticated', format($q$select public.fc_log_exception(%L, 'illness', 'Flu for a week', 'granted', 3)$q$, d), 'fc_appeal_contact_conflict');
  perform pg_temp.expect_fail_as(ann, 'authenticated', format($q$select public.fc_staff_transition(%L, 'declined', 'Missing a work record')$q$, d), 'fc_appeal_contact_conflict');
  perform pg_temp.as_run(rae, 'authenticated', format($q$select public.fc_decide_mission(%L, 'identity', 'approve')$q$, d));   -- the reviewer can
  perform pg_temp.assert(pg_temp.audit_actions(d) like '%assign_reviewers%', 'the assignment is in the audit log');
  perform pg_temp.as_run(adm, 'authenticated', format($q$select public.fc_assign_reviewers(%L, null, null, null)$q$, d));
  perform pg_temp.assert((select reviewer_id is null and appeal_contact_id is null from public.fc_candidates where id = d), 'slots can be cleared');
end $$;

\echo '-- 17. console reads: everything one screen needs, staff only, and nothing breaks without a profile row'
do $$ declare adm uuid := pg_temp.mkuser(900); rae uuid := pg_temp.mkuser(903); c uuid := (select v::uuid from public.fc_test_ctx where k = 'kai'); o jsonb; kai jsonb; au jsonb; begin
  insert into public.fc_mission_evidence (candidate_id, mission_id, event_type, source_table, source_id, occurred_at, idempotency_key, flags)
    values (c, 'credibility', 'cosign.received', 'credit_vouches', 'v-1', now(), 'kai-1', array['reciprocal_pair']);
  o := pg_temp.as_q(adm, 'authenticated', 'select public.fc_console_overview()::text')::jsonb;
  perform pg_temp.assert((o #>> '{me,is_admin}') = 'true' and (o #>> '{capacity,cap}')::int = 500 and (o #>> '{capacity,issued}')::int >= 4, 'the admin sees who they are and the counter');
  perform pg_temp.assert((pg_temp.as_q(rae, 'authenticated', 'select public.fc_console_overview()::text')::jsonb #>> '{me,is_admin}') = 'false'
    and (pg_temp.as_q(rae, 'authenticated', 'select public.fc_console_overview()::text')::jsonb #>> '{me,staff_role}') = 'reviewer', 'a reviewer is told they are not an admin');
  perform pg_temp.assert(jsonb_array_length(o -> 'candidates') = (select count(*) from public.fc_candidates), 'every candidate is listed, profile row or not');
  perform pg_temp.assert(jsonb_array_length(o -> 'staff') = 3 and (o -> 'staff') @> '[{"username": "reviewer_rae"}]'::jsonb, 'the staff list carries usernames');
  perform pg_temp.assert(o -> 'rules' @> '[{"version": "v1.1-proposed"}]'::jsonb and o -> 'cohorts' @> '[{"id": "cohort-001"}]'::jsonb, 'rules and cohorts come with it');
  select x into kai from jsonb_array_elements(o -> 'candidates') x where x ->> 'id' = c::text;
  perform pg_temp.assert(kai ->> 'username' = 'creator_kai' and kai ->> 'state' = 'awarded' and (kai ->> 'member_no') is not null, 'username, state and number');
  perform pg_temp.assert(jsonb_array_length(kai -> 'decisions') = 6 and jsonb_array_length(kai -> 'evidence') = 1, 'decisions and evidence travel with the candidate');
  perform pg_temp.assert((kai #>> '{evidence,0,source_table}') = 'credit_vouches' and (kai #>> '{evidence,0,source_id}') = 'v-1' and (kai #> '{evidence,0,flags}') @> '["reciprocal_pair"]'::jsonb, 'source link fields and flags are exposed');
  perform pg_temp.assert((kai #>> '{readiness,ready}') = 'true', 'readiness is computed');
  select x into kai from jsonb_array_elements(o -> 'candidates') x where x ->> 'id' = (select v from public.fc_test_ctx where k = 'c3');
  perform pg_temp.assert(kai is not null and kai ->> 'last_activity' is not null, 'last activity is set');
  perform pg_temp.assert(jsonb_array_length(pg_temp.as_q(adm, 'authenticated', $q$select public.fc_console_overview('cohort-cap')::text$q$)::jsonb -> 'candidates') = 4, 'the cohort filter narrows the list');
  -- clocks in the read: days left while the challenge runs, hours left while an invitation is open
  select x into kai from jsonb_array_elements(pg_temp.as_q(adm, 'authenticated', 'select public.fc_console_overview()::text')::jsonb -> 'candidates') x where x ->> 'state' = 'in_challenge' limit 1;
  perform pg_temp.assert(kai is not null and (kai ->> 'days_left') is not null, 'days left is numeric while the challenge runs');
  au := pg_temp.as_q(adm, 'authenticated', format($q$select public.fc_console_audit(%L)::text$q$, c))::jsonb;
  perform pg_temp.assert(au #>> '{0,action}' = 'apply' and au @> '[{"action": "mission_approved"}]'::jsonb and au @> '[{"action": "number_issued"}]'::jsonb, 'the audit trail is complete and ordered');
  perform pg_temp.assert((au #>> '{0,actor_username}') = 'creator_kai', 'actor names are resolved from the profile');
end $$;

\echo '-- 18. mission evidence: recorded from existing events, idempotent, flagged, never from sign-ins or clicks'
create or replace function pg_temp.accepted(n int) returns uuid language plpgsql as $$
declare u uuid := pg_temp.mkuser(n); s uuid := pg_temp.mkuser(900); c uuid := pg_temp.apply_as(n);
begin
  perform pg_temp.as_run(s, 'authenticated', format($q$select public.fc_staff_transition(%L, 'invited')$q$, c));
  perform pg_temp.as_run(u, 'authenticated', format($q$select public.fc_accept_invitation(%L)$q$, c));
  update public.fc_candidates set accepted_at = now() - interval '10 days', deadline_at = now() + interval '20 days' where id = c;   -- ten days into the challenge
  return c;
end $$;
create or replace function pg_temp.cosign(owner_credit uuid, actor uuid, ago interval, src text) returns void language sql as $$
  insert into public.credit_evidence (credit_id, kind, status, actor_user_id, created_at, source_table, source_id) values (owner_credit, 'endorsement', 'confirmed', actor, now() - ago, 'credit_endorsements', src) $$;
create or replace function pg_temp.evn(c uuid, m text, ev text) returns integer language sql as $$
  select count(*)::int from public.fc_mission_evidence where candidate_id = c and mission_id = m and event_type = ev $$;
create or replace function pg_temp.ev1(c uuid, m text, ev text, src text) returns public.fc_mission_evidence language sql as $$
  select * from public.fc_mission_evidence where candidate_id = c and mission_id = m and event_type = ev and source_id = src $$;

do $$
declare k uuid := pg_temp.mkuser(270); l uuid := pg_temp.mkuser(271); o uuid := pg_temp.mkuser(272); adm uuid := pg_temp.mkuser(900);
        ck uuid; cl uuid; kc1 uuid; kc2 uuid; kc3 uuid; kc4 uuid; lc1 uuid; xc1 uuid; r jsonb; e public.fc_mission_evidence; n1 integer; n2 integer; pj uuid;
begin
  ck := pg_temp.accepted(270); cl := pg_temp.accepted(271);
  update auth.users set email = 'kai@example.test' where id = k;
  perform pg_temp.mkuser(n) from generate_series(281, 285) n;
  update auth.users set email = 'kai@example.test' where id = pg_temp.mkuser(283);        -- a second account on the same email address
  update auth.users set email = 'friend@example.test' where id = pg_temp.mkuser(281);

  -- Kai's work records: one verified by someone else, one with a link, two bare (one of them added inside the window)
  insert into public.credits (user_id, created_at, project_name, verification_status, verified_by_user_id) values (k, now() - interval '100 days', 'Verified by a client', 'verified', pg_temp.mkuser(284)) returning id into kc1;
  insert into public.credits (user_id, created_at, project_name, url) values (k, now() - interval '90 days', 'Linked', 'https://example.test/work') returning id into kc2;
  insert into public.credits (user_id, created_at, project_name) values (k, now() - interval '80 days', 'Bare') returning id into kc3;
  insert into public.credits (user_id, created_at, project_name) values (k, now() - interval '5 days', 'New this month') returning id into kc4;
  insert into public.credits (user_id, created_at, project_name) values (pg_temp.mkuser(281), now() - interval '60 days', 'Friend work') returning id into xc1;
  insert into public.credits (user_id, created_at, project_name) values (l, now() - interval '60 days', 'Lena work') returning id into lc1;

  -- Co-Signs RECEIVED by Kai: a friend (inside the window, and Kai co-signed the friend too), an old one (before the window), himself, a second account on his email,
  -- an unauthenticated confirmer, and Lena (who is also a candidate, and whom Kai co-signs back).
  perform pg_temp.cosign(kc1, pg_temp.mkuser(281), interval '3 days', 'e-friend');
  perform pg_temp.cosign(kc2, pg_temp.mkuser(282), interval '40 days', 'e-old');
  perform pg_temp.cosign(kc3, k, interval '2 days', 'e-self');
  perform pg_temp.cosign(kc3, pg_temp.mkuser(283), interval '2 days', 'e-sameemail');
  perform pg_temp.cosign(kc2, null, interval '1 day', 'e-nobody');
  perform pg_temp.cosign(kc4, l, interval '1 day', 'e-lena');
  -- Co-Signs GIVEN by Kai inside the window: to the friend, and to Lena
  perform pg_temp.cosign(xc1, k, interval '4 days', 'g-friend');
  perform pg_temp.cosign(lc1, k, interval '1 day', 'g-lena');
  -- a Co-Sign Kai gave long before the window: not recorded at all
  perform pg_temp.cosign(xc1, k, interval '200 days', 'g-ancient');
  -- connections: one stored as two rows, one pending, one before the window
  insert into public.connections (user_id, connected_user_id, status, created_at) values
    (k, pg_temp.mkuser(284), 'accepted', now() - interval '6 days'), (pg_temp.mkuser(284), k, 'accepted', now() - interval '6 days'),
    (k, pg_temp.mkuser(285), 'pending', now() - interval '6 days'), (k, pg_temp.mkuser(282), 'accepted', now() - interval '50 days'), (k, k, 'accepted', now() - interval '2 days');
  insert into public.applications (applicant_id, created_at) values (k, now() - interval '9 days'), (k, now() - interval '30 days');
  -- Studio: a project Kai created with a milestone
  insert into public.projects (created_by, created_at) values (k, now() - interval '8 days') returning id into pj;
  insert into public.milestones (project_id, created_by, created_at) values (pj, k, now() - interval '7 days');
  -- Lena also has a work record and was co-signed by Kai (above)
  insert into public.credits (user_id, created_at, project_name) values (l, now() - interval '3 days', 'Lena new');

  -- Kai refreshes his own record
  r := pg_temp.as_q(k, 'authenticated', format($q$select public.fc_sync_evidence(%L)::text$q$, ck))::jsonb;
  perform pg_temp.assert((r ->> 'ok') = 'true' and (r ->> 'recorded')::int > 0, 'the first refresh records evidence');

  -- Identity: existing records count (all four), with the right standing for each
  perform pg_temp.assert(pg_temp.evn(ck, 'identity', 'work_record') = 4, 'all four work records are identity evidence');
  perform pg_temp.assert((pg_temp.ev1(ck, 'identity', 'work_record', kc1::text)).evidence_status = 'externally_confirmed', 'verified by someone else is externally confirmed');
  perform pg_temp.assert((pg_temp.ev1(ck, 'identity', 'work_record', kc2::text)).evidence_status = 'evidence_linked', 'a link makes it evidence linked');
  perform pg_temp.assert((pg_temp.ev1(ck, 'identity', 'work_record', kc3::text)).evidence_status = 'self_reported', 'a bare record stays self reported');
  perform pg_temp.assert((pg_temp.ev1(ck, 'identity', 'work_record', kc1::text)).source_table = 'credits', 'evidence points at the existing record');
  -- Credibility: the friend counts; the old one, himself and his second account are REJECTED with the reason; the unauthenticated one is linked but flagged
  e := pg_temp.ev1(ck, 'credibility', 'cosign.received', 'e-friend');
  perform pg_temp.assert(e.evidence_status = 'externally_confirmed' and e.actor_id = pg_temp.mkuser(281) and e.flags = array['reciprocal_pair'], 'an authenticated confirmer inside the window counts, and the reciprocal pair is flagged');
  e := pg_temp.ev1(ck, 'credibility', 'cosign.received', 'e-old');
  perform pg_temp.assert(e.evidence_status = 'rejected' and e.review_reason = 'outside_challenge_window' and e.flags = array['outside_window'], 'a Co-Sign from before the window is rejected with the reason');
  e := pg_temp.ev1(ck, 'credibility', 'cosign.received', 'e-self');
  perform pg_temp.assert(e.evidence_status = 'rejected' and e.review_reason = 'self_confirmation' and e.flags = array['self_confirmation'], 'self-confirmation is rejected');
  e := pg_temp.ev1(ck, 'credibility', 'cosign.received', 'e-sameemail');
  perform pg_temp.assert(e.evidence_status = 'rejected' and e.flags = array['self_confirmation'], 'a second account on the same email is a self-confirmation too');
  e := pg_temp.ev1(ck, 'credibility', 'cosign.received', 'e-nobody');
  perform pg_temp.assert(e.evidence_status = 'evidence_linked' and e.flags = array['unauthenticated_confirmer'], 'an unauthenticated confirmer is never externally confirmed');
  e := pg_temp.ev1(ck, 'credibility', 'cosign.received', 'e-lena');
  perform pg_temp.assert(e.evidence_status = 'externally_confirmed' and e.flags = array['both_candidates', 'reciprocal_pair'], 'two candidates co-signing each other are flagged as a reciprocal pair between candidates');
  perform pg_temp.assert((select count(*) from public.fc_mission_evidence where candidate_id = ck and mission_id = 'credibility') = 6, 'six credibility rows, nothing invented');
  -- Connection: one connection per person (two stored rows count once), pending and old ones are ignored, a Co-Sign given inside the window counts
  perform pg_temp.assert(pg_temp.evn(ck, 'connection', 'connection.accepted') = 1, 'a connection stored as two rows counts once; pending, old and self rows are ignored');
  perform pg_temp.assert(pg_temp.evn(ck, 'connection', 'cosign.given') = 2, 'two Co-Signs given inside the window, the ancient one is not recorded');
  perform pg_temp.assert((pg_temp.ev1(ck, 'connection', 'cosign.given', 'g-friend')).flags = array['reciprocal_pair'], 'giving a Co-Sign to someone who co-signed you is flagged');
  perform pg_temp.assert((pg_temp.ev1(ck, 'connection', 'cosign.given', 'g-lena')).flags = array['both_candidates', 'reciprocal_pair'], 'and so is giving one to another candidate who co-signed you');
  -- Commitment: only things done inside the window, never anything else
  perform pg_temp.assert(pg_temp.evn(ck, 'commitment', 'commitment.work_record') = 1 and pg_temp.evn(ck, 'commitment', 'commitment.application') = 1
    and pg_temp.evn(ck, 'commitment', 'commitment.connection') = 1 and pg_temp.evn(ck, 'commitment', 'commitment.milestone') = 1, 'commitment counts in-window work, application, connection and milestone once each');
  perform pg_temp.assert(pg_temp.evn(ck, 'commitment', 'commitment.cosign_received') = 3 and pg_temp.evn(ck, 'commitment', 'commitment.cosign_given') = 2,
    'commitment counts in-window Co-Signs received (not his own) and given');
  -- Collaborator is open in the rules, so the project and its milestone are recorded; the closed missions record nothing
  perform pg_temp.assert(pg_temp.evn(ck, 'collaborator', 'project.created') = 1 and pg_temp.evn(ck, 'collaborator', 'project.milestone') = 1, 'the open Collaborator mission records the project and its milestone');
  perform pg_temp.assert(not exists (select 1 from public.fc_mission_evidence where mission_id in ('opportunity_seeker', 'connector', 'ambassador')), 'closed missions record nothing');
  perform pg_temp.assert(not exists (select 1 from public.fc_mission_evidence where candidate_id = ck and source_table not in ('credits', 'credit_endorsements', 'connections', 'applications', 'projects', 'project_collaborators', 'milestones')),
    'evidence only ever points at the meaningful-record tables, never at sign-ins or clicks');
  select count(*) into n1 from public.fc_mission_evidence where candidate_id = ck;

  -- Idempotent: a repeat by the candidate, by staff, and by the bulk call records nothing and writes no audit line
  perform pg_temp.assert((pg_temp.as_q(k, 'authenticated', format($q$select public.fc_sync_evidence(%L)::text$q$, ck))::jsonb ->> 'recorded')::int = 0, 'a repeat by the candidate records nothing');
  perform pg_temp.assert((pg_temp.as_q(adm, 'authenticated', format($q$select public.fc_sync_evidence(%L)::text$q$, ck))::jsonb ->> 'recorded')::int = 0, 'a repeat by staff records nothing');
  select count(*) into n2 from public.fc_mission_evidence where candidate_id = ck;
  perform pg_temp.assert(n1 = n2, 'the same event is never recorded twice');
  perform pg_temp.assert((select count(*) from public.fc_audit_log where candidate_id = ck and action = 'evidence_synced') = 1, 'only the refresh that recorded something is in the audit log');

  -- A reviewer's call survives a refresh, and a flag that appears later is added without touching the status
  e := pg_temp.ev1(ck, 'credibility', 'cosign.received', 'e-friend');
  perform pg_temp.expect_fail_as(adm, 'authenticated', format($q$select public.fc_review_evidence(%L, 'rejected', '')$q$, e.id), 'fc_reason_required');
  perform pg_temp.expect_fail_as(adm, 'authenticated', format($q$select public.fc_review_evidence(%L, 'bogus', 'a reason')$q$, e.id), 'fc_bad_status');
  perform pg_temp.expect_fail_as(k, 'authenticated', format($q$select public.fc_review_evidence(%L, 'rejected', 'a reason')$q$, e.id), 'fc_not_staff');
  perform pg_temp.as_run(adm, 'authenticated', format($q$select public.fc_review_evidence(%L, 'rejected', 'friend is a business partner')$q$, e.id));
  e := pg_temp.ev1(ck, 'credibility', 'cosign.received', 'e-friend');
  perform pg_temp.assert(e.evidence_status = 'rejected' and e.reviewer_id = adm and e.review_reason = 'friend is a business partner' and e.reviewed_at is not null, 'the review is stored with the reviewer and the reason');
  insert into public.credit_evidence (credit_id, kind, status, actor_user_id, created_at, source_table, source_id)
    values (kc4, 'vouch', 'confirmed', pg_temp.mkuser(281), now() - interval '1 hour', 'credit_vouches', 'v-second');   -- the friend confirms a second time: the first row becomes a repeat
  r := pg_temp.as_q(k, 'authenticated', format($q$select public.fc_sync_evidence(%L)::text$q$, ck))::jsonb;
  perform pg_temp.assert((r ->> 'recorded')::int > 0, 'the new Co-Sign is recorded');
  e := pg_temp.ev1(ck, 'credibility', 'cosign.received', 'e-friend');
  perform pg_temp.assert(e.evidence_status = 'rejected' and e.review_reason = 'friend is a business partner', 'a refresh never overwrites a reviewer decision');
  perform pg_temp.assert((pg_temp.ev1(ck, 'credibility', 'cosign.received', 'v-second')).flags @> array['repeat_confirmer'], 'the same confirmer twice is flagged');
  -- a flag that arrives later: Lena was NOT yet co-signed back by Kai on this second record; add the reverse now and refresh Lena
  perform pg_temp.as_run(l, 'authenticated', format($q$select public.fc_sync_evidence(%L)::text$q$, cl));
  perform pg_temp.assert((select count(*) from public.fc_mission_evidence where candidate_id = cl and flags @> array['reciprocal_pair', 'both_candidates']) >= 1, 'the other candidate sees the reciprocal pair too');

  -- Window: a Co-Sign dated after the deadline is outside it
  perform pg_temp.cosign(kc1, pg_temp.mkuser(284), interval '-25 days', 'e-future');   -- 25 days from now, after the 20-day deadline
  perform pg_temp.as_run(k, 'authenticated', format($q$select public.fc_sync_evidence(%L)::text$q$, ck));
  perform pg_temp.assert((pg_temp.ev1(ck, 'credibility', 'cosign.received', 'e-future')).evidence_status = 'rejected', 'a Co-Sign after the deadline is outside the window');

  -- Who may do what
  perform pg_temp.expect_fail_as(o, 'authenticated', format($q$select public.fc_sync_evidence(%L)$q$, ck), 'fc_not_yours');
  perform pg_temp.expect_fail_as(l, 'authenticated', format($q$select public.fc_sync_evidence(%L)$q$, ck), 'fc_not_yours');
  perform pg_temp.expect_fail_as(null, 'authenticated', format($q$select public.fc_sync_evidence(%L)$q$, ck), 'fc_not_authenticated');
  perform pg_temp.expect_fail_as(k, 'anon', format($q$select public.fc_sync_evidence(%L)$q$, ck), 'permission denied');
  perform pg_temp.expect_fail_as(null, 'service_role', format($q$select public.fc__sync_evidence(%L, null, 'system')$q$, ck), 'permission denied');
  perform pg_temp.expect_fail_as(k, 'authenticated', 'select public.fc_sync_all_evidence()', 'fc_not_staff');
  perform pg_temp.expect_fail_as(k, 'authenticated', format($q$select public.fc_record_manual_evidence(%L, 'connection', 'peer_critique', 'self_reported', 'I gave myself one')$q$, ck), 'fc_not_staff');
  perform pg_temp.expect_fail_as(k, 'authenticated', format($q$insert into public.fc_mission_evidence (candidate_id, mission_id, event_type, occurred_at, idempotency_key) values (%L, 'identity', 'work_record', now(), 'forged')$q$, ck), 'permission denied|fc_server_managed');
  perform pg_temp.expect_fail_as(k, 'authenticated', format($q$update public.fc_mission_evidence set evidence_status = 'externally_confirmed' where candidate_id = %L$q$, ck), 'permission denied|fc_server_managed');
  perform pg_temp.assert((select count(*) from public.fc_mission_evidence where candidate_id = ck and idempotency_key = 'forged') = 0, 'nothing was forged');
  -- RLS: a candidate reads only their own evidence
  perform pg_temp.assert(pg_temp.as_q(k, 'authenticated', format($q$select count(*) from public.fc_mission_evidence where candidate_id = %L$q$, ck))::int > 0, 'the candidate reads their own evidence');
  perform pg_temp.assert(pg_temp.as_q(o, 'authenticated', format($q$select count(*) from public.fc_mission_evidence where candidate_id = %L$q$, ck))::int = 0, 'a stranger reads none');
  perform pg_temp.assert(pg_temp.as_q(l, 'authenticated', format($q$select count(*) from public.fc_mission_evidence where candidate_id = %L$q$, ck))::int = 0, 'another candidate reads none of it');

  -- Manual evidence: critique and Pioneer entered by a reviewer; closed missions refused; confirmed needs a source; the appeal contact is kept out
  perform pg_temp.expect_fail_as(adm, 'authenticated', format($q$select public.fc_record_manual_evidence(%L, 'connector', 'invite', 'self_reported', 'a note')$q$, ck), 'fc_unknown_mission');
  perform pg_temp.expect_fail_as(adm, 'authenticated', format($q$select public.fc_record_manual_evidence(%L, 'connection', 'Peer Critique', 'self_reported', 'a note')$q$, ck), 'fc_bad_event');
  perform pg_temp.expect_fail_as(adm, 'authenticated', format($q$select public.fc_record_manual_evidence(%L, 'connection', 'peer_critique', 'externally_confirmed', 'checked it')$q$, ck), 'fc_source_required');
  perform pg_temp.expect_fail_as(adm, 'authenticated', format($q$select public.fc_record_manual_evidence(%L, 'connection', 'peer_critique', 'self_reported', 'x')$q$, ck), 'fc_reason_required');
  perform pg_temp.as_run(adm, 'authenticated', format($q$select public.fc_record_manual_evidence(%L, 'connection', 'peer_critique', 'evidence_linked', 'Read the critique thread, it names specific pieces', 'https://example.test/critique/1')$q$, ck));
  perform pg_temp.as_run(adm, 'authenticated', format($q$select public.fc_record_manual_evidence(%L, 'pioneer', 'usability_session', 'self_reported', 'Session notes received by email')$q$, ck));
  e := pg_temp.ev1(ck, 'connection', 'peer_critique', 'https://example.test/critique/1');
  perform pg_temp.assert(e.source_table is null and e.reviewer_id = adm and e.evidence_status = 'evidence_linked' and e.review_reason like 'Read the critique%', 'manual evidence carries the reviewer, the note and a link, and no source table');
  perform pg_temp.assert(pg_temp.evn(ck, 'pioneer', 'usability_session') = 1, 'Pioneer is recorded by hand');
  perform pg_temp.as_run(adm, 'authenticated', format($q$select public.fc_assign_reviewers(%L, null, null, %L)$q$, ck, pg_temp.mkuser(901)));
  perform pg_temp.expect_fail_as(pg_temp.mkuser(901), 'authenticated', format($q$select public.fc_record_manual_evidence(%L, 'pioneer', 'usability_session', 'self_reported', 'a second one')$q$, ck), 'fc_appeal_contact_conflict');
  perform pg_temp.expect_fail_as(pg_temp.mkuser(901), 'authenticated', format($q$select public.fc_review_evidence(%L, 'rejected', 'a reason')$q$, e.id), 'fc_appeal_contact_conflict');

  -- Bulk refresh: staff only, live candidates only
  r := pg_temp.as_q(adm, 'authenticated', 'select public.fc_sync_all_evidence()::text')::jsonb;
  perform pg_temp.assert((r ->> 'candidates')::int >= 2 and (r ->> 'recorded')::int >= 0, 'the bulk refresh walks the live candidates');

  -- States: only while the challenge or review is live
  perform pg_temp.apply_as(290);
  perform pg_temp.expect_fail_as(pg_temp.mkuser(290), 'authenticated', format($q$select public.fc_sync_evidence(%L)$q$, pg_temp.cand(pg_temp.mkuser(290))), 'fc_illegal_transition');
  update public.fc_candidates set state = 'declined' where id = cl;
  perform pg_temp.expect_fail_as(l, 'authenticated', format($q$select public.fc_sync_evidence(%L)$q$, cl), 'fc_illegal_transition');
  perform pg_temp.expect_fail_as(adm, 'authenticated', format($q$select public.fc_record_manual_evidence(%L, 'pioneer', 'usability_session', 'self_reported', 'too late')$q$, cl), 'fc_illegal_transition');
  update public.fc_candidates set state = 'accepted' where id = cl;
end $$;

\echo '-- 19. public page, application form, invitation clock and the candidate''s own status'
do $$
declare adm uuid := pg_temp.mkuser(900); u uuid := pg_temp.mkuser(300); o uuid := pg_temp.mkuser(301); c uuid; r jsonb; t text; m jsonb;
        good text := '{"discipline": "  Photographer ", "based_in": "Canggu", "availability": "part_time", "work_link": "https://example.test/work", "why": "To meet peers"}';
begin
  -- the one public question: no counts, nothing else
  r := pg_temp.as_q(null, 'anon', 'select public.fc_public_status()::text')::jsonb;
  perform pg_temp.assert(r = '{"applications_open": true, "cohort_id": "cohort-001"}'::jsonb, 'anyone may learn only whether applications are open, and the id of the open cohort');
  insert into public.fc_test_ctx values ('open_cohorts', (select string_agg(id, ',') from public.fc_cohorts where status = 'open'));
  update public.fc_cohorts set status = 'closed' where status = 'open';
  perform pg_temp.assert((pg_temp.as_q(null, 'anon', 'select public.fc_public_status()::text')::jsonb ->> 'applications_open') = 'false', 'with no open cohort, applications are not open');
  perform pg_temp.assert((pg_temp.as_q(null, 'anon', 'select public.fc_public_status()::text')::jsonb -> 'cohort_id') = 'null'::jsonb, 'and no cohort id is given out');
  update public.fc_cohorts set status = 'open' where id = any (string_to_array((select v from public.fc_test_ctx where k = 'open_cohorts'), ','));
  perform pg_temp.expect_fail_as(null, 'anon', 'select public.fc_my_status()', 'permission denied');
  perform pg_temp.expect_fail_as(null, 'anon', format($q$select public.fc_submit_application('cohort-001', 'privacy-draft-1', %L::jsonb)$q$, good), 'permission denied');

  -- the form refuses bad answers BEFORE anything is created
  perform pg_temp.expect_fail_as(u, 'authenticated', $q$select public.fc_submit_application('cohort-001', 'privacy-draft-1', '{}'::jsonb)$q$, 'fc_bad_answers');
  perform pg_temp.expect_fail_as(u, 'authenticated', $q$select public.fc_submit_application('cohort-001', 'privacy-draft-1', '{"discipline":"Photographer","based_in":"Ubud","availability":"part_time","admin":"yes"}'::jsonb)$q$, 'fc_bad_answers');
  perform pg_temp.expect_fail_as(u, 'authenticated', $q$select public.fc_submit_application('cohort-001', 'privacy-draft-1', '{"discipline":"Photographer","based_in":"Ubud","availability":"always"}'::jsonb)$q$, 'fc_bad_answers');
  perform pg_temp.expect_fail_as(u, 'authenticated', $q$select public.fc_submit_application('cohort-001', 'privacy-draft-1', '{"discipline":"Photographer","based_in":"Ubud","availability":"part_time","work_link":"http://example.test"}'::jsonb)$q$, 'fc_bad_answers');
  perform pg_temp.expect_fail_as(u, 'authenticated', $q$select public.fc_submit_application('cohort-001', 'privacy-draft-1', '{"discipline":"Photographer","based_in":"Ubud","availability":"part_time","work_link":"javascript:alert(1)"}'::jsonb)$q$, 'fc_bad_answers');
  perform pg_temp.expect_fail_as(u, 'authenticated', $q$select public.fc_submit_application('cohort-001', 'privacy-draft-1', '{"discipline":7,"based_in":"Ubud","availability":"part_time"}'::jsonb)$q$, 'fc_bad_answers');
  perform pg_temp.expect_fail_as(u, 'authenticated', format($q$select public.fc_submit_application('cohort-001', 'privacy-draft-1', jsonb_build_object('discipline','Photographer','based_in','Ubud','availability','part_time','why', %L))$q$, repeat('x', 501)), 'fc_bad_answers');
  perform pg_temp.expect_fail_as(u, 'authenticated', format($q$select public.fc_submit_application('cohort-001', '', %L::jsonb)$q$, good), 'fc_consent_required');
  perform pg_temp.expect_fail_as(null, 'authenticated', format($q$select public.fc_submit_application('cohort-001', 'privacy-draft-1', %L::jsonb)$q$, good), 'fc_not_authenticated');
  perform pg_temp.assert(not exists (select 1 from public.fc_candidates where user_id = u), 'a refused form creates no candidate');
  update public.fc_cohorts set status = 'draft' where id = 'cohort-001';
  perform pg_temp.expect_fail_as(u, 'authenticated', format($q$select public.fc_submit_application('cohort-001', 'privacy-draft-1', %L::jsonb)$q$, good), 'fc_cohort_closed');
  update public.fc_cohorts set status = 'open' where id = 'cohort-001';
  perform pg_temp.assert(not exists (select 1 from public.fc_candidates where user_id = u), 'a closed cohort creates no candidate either');

  -- nobody yet: the status view says so
  r := pg_temp.as_q(u, 'authenticated', 'select public.fc_my_status()::text')::jsonb;
  perform pg_temp.assert(r -> 'candidate' = 'null'::jsonb and (r ->> 'applications_open') = 'true', 'no application yet');

  -- a good form: answers trimmed and kept, the candidate stamped with consent and rules, audit written, and only once
  perform pg_temp.as_run(u, 'authenticated', format($q$select public.fc_submit_application('cohort-001', 'privacy-draft-1', %L::jsonb)$q$, good));
  c := pg_temp.cand(u);
  perform pg_temp.assert((select application ->> 'discipline' from public.fc_candidates where id = c) = 'Photographer' and (select application ->> 'work_link' from public.fc_candidates where id = c) = 'https://example.test/work', 'answers are trimmed and stored');
  perform pg_temp.assert(pg_temp.state(c) = 'applied' and pg_temp.audit_actions(c) = 'apply', 'one candidate, one audit entry');
  perform pg_temp.expect_fail_as(u, 'authenticated', format($q$select public.fc_submit_application('cohort-001', 'privacy-draft-1', %L::jsonb)$q$, good), 'fc_already_applied');
  perform pg_temp.expect_fail_as(u, 'authenticated', format($q$update public.fc_candidates set application = '{}' where id = %L$q$, c), 'permission denied|fc_server_managed');
  perform pg_temp.assert((pg_temp.as_q(adm, 'authenticated', format($q$select public.fc_console_application(%L)::text$q$, c))::jsonb #>> '{application,based_in}') = 'Canggu', 'reviewers read the answers');
  perform pg_temp.expect_fail_as(u, 'authenticated', format($q$select public.fc_console_application(%L)$q$, c), 'fc_not_staff');

  -- applied: no clock yet
  r := pg_temp.as_q(u, 'authenticated', 'select public.fc_my_status()::text')::jsonb;
  perform pg_temp.assert(r #>> '{candidate,state}' = 'applied' and (r #> '{candidate,accept_seconds_left}') = 'null'::jsonb, 'no clock before an invitation');

  -- invited: the 72-hour clock is the server's, in seconds
  perform pg_temp.as_run(adm, 'authenticated', format($q$select public.fc_staff_transition(%L, 'invited')$q$, c));
  r := pg_temp.as_q(u, 'authenticated', 'select public.fc_my_status()::text')::jsonb;
  perform pg_temp.assert((r #>> '{candidate,accept_seconds_left}')::bigint between 72 * 3600 - 60 and 72 * 3600, 'the invitation shows about 72 hours left, computed by the server');
  perform pg_temp.assert((r #>> '{rules,accept_window_hours}')::int = 72 and (r #>> '{rules,challenge_days}')::int = 30, 'the numbers shown come from the rules the candidate was stamped with');
  update public.fc_candidates set accept_by = now() + interval '90 minutes' where id = c;
  perform pg_temp.assert((pg_temp.as_q(u, 'authenticated', 'select public.fc_my_status()::text')::jsonb #>> '{candidate,accept_seconds_left}')::bigint between 5390 and 5400, 'the clock counts down');
  update public.fc_candidates set accept_by = now() - interval '1 minute' where id = c;
  perform pg_temp.assert((pg_temp.as_q(u, 'authenticated', 'select public.fc_my_status()::text')::jsonb #>> '{candidate,accept_seconds_left}')::bigint = 0, 'never negative');
  r := pg_temp.as_q(u, 'authenticated', format($q$select public.fc_accept_invitation(%L)::text$q$, c))::jsonb;
  perform pg_temp.assert((r ->> 'ok') = 'false' and (r ->> 'error') = 'invitation_expired' and pg_temp.state(c) = 'expired', 'a late acceptance answers invitation_expired and saves the expiry');
  perform pg_temp.assert((pg_temp.as_q(u, 'authenticated', 'select public.fc_my_status()::text')::jsonb #>> '{candidate,state}') = 'expired', 'the status shows the expiry');

  -- a second person, through the whole journey: the missions list, what the reviewer wrote for them, and what they must never see
  perform pg_temp.as_run(o, 'authenticated', format($q$select public.fc_submit_application('cohort-001', 'privacy-draft-1', %L::jsonb)$q$, good));
  c := pg_temp.cand(o);
  perform pg_temp.as_run(adm, 'authenticated', format($q$select public.fc_staff_transition(%L, 'invited')$q$, c));
  perform pg_temp.as_run(o, 'authenticated', format($q$select public.fc_accept_invitation(%L)$q$, c));
  r := pg_temp.as_q(o, 'authenticated', 'select public.fc_my_status()::text')::jsonb;
  perform pg_temp.assert((r #>> '{candidate,challenge_seconds_left}')::bigint between 30 * 86400 - 120 and 30 * 86400, 'the 30-day clock starts at acceptance');
  m := r #> '{candidate,missions}';
  perform pg_temp.assert(jsonb_array_length(m) = 9, 'four core and five open impact missions are listed');
  perform pg_temp.assert(not (m @> '[{"id": "connector"}]'::jsonb) and not (m @> '[{"id": "ambassador"}]'::jsonb) and not (m @> '[{"id": "opportunity_seeker"}]'::jsonb), 'closed missions are not offered');
  perform pg_temp.assert(m #>> '{0,id}' = 'identity' and m #>> '{0,kind}' = 'core' and (m #> '{0,decision}') = 'null'::jsonb, 'core missions come first and start undecided');
  perform pg_temp.as_run(adm, 'authenticated', format($q$select public.fc_decide_mission(%L, 'identity', 'approve')$q$, c));
  perform pg_temp.as_run(adm, 'authenticated', format($q$select public.fc_decide_mission(%L, 'credibility', 'reject', 'Add a Co-Sign from someone you worked with')$q$, c));
  perform pg_temp.as_run(adm, 'authenticated', format($q$select public.fc_record_manual_evidence(%L, 'connection', 'peer_critique', 'self_reported', 'Seen in the shared thread')$q$, c));
  perform pg_temp.as_run(adm, 'authenticated', format($q$select public.fc_record_manual_evidence(%L, 'connection', 'peer_critique', 'self_reported', 'A second one, but rejected below')$q$, c));
  perform pg_temp.as_run(adm, 'authenticated', format($q$select public.fc_review_evidence(%L, 'rejected', 'not a critique')$q$, (select id from public.fc_mission_evidence where candidate_id = c and review_reason like 'A second one%')));
  perform pg_temp.as_run(adm, 'authenticated', format($q$select public.fc_staff_transition(%L, 'in_review')$q$, c));
  perform pg_temp.as_run(adm, 'authenticated', format($q$select public.fc_set_hold(%L, true, 'internal: checking a possible duplicate account')$q$, c));
  perform pg_temp.assert(pg_temp.as_q(o, 'authenticated', 'select public.fc_my_status()::text') like '%"in_review_paused": true%', 'a paused review says only that it is paused');
  t := pg_temp.as_q(o, 'authenticated', 'select public.fc_my_status()::text');
  r := t::jsonb; m := r #> '{candidate,missions}';
  perform pg_temp.assert(m #>> '{0,decision}' = 'approved' and m #>> '{1,decision}' = 'rejected' and m #>> '{1,missing}' = 'Add a Co-Sign from someone you worked with', 'the candidate sees each decision and the sentence written for them');
  perform pg_temp.assert((m -> 2 ->> 'evidence_count')::int = 1, 'the evidence count leaves out rejected evidence');
  perform pg_temp.assert(t not like '%duplicate account%' and t not like '%reviewer%' and t not like '%flags%' and t not like '%decided_by%' and t not like '%appeal%', 'no hold reason, reviewer, flag or appeal-contact detail ever reaches the candidate');
  -- a stranger gets their own (empty) view, never someone else's
  perform pg_temp.assert((pg_temp.as_q(pg_temp.mkuser(302), 'authenticated', 'select public.fc_my_status()::text')::jsonb -> 'candidate') = 'null'::jsonb, 'a stranger sees nothing of another candidate');
end $$;

\echo '-- 20. the Passport badge: the owner chooses, only an active membership shows, and nothing else is touched'
do $$
declare adm uuid := pg_temp.mkuser(900); m uuid := pg_temp.mkuser(310); nm uuid := pg_temp.mkuser(311); c uuid; no int; r jsonb; ev_before int; cred_before int;
begin
  c := pg_temp.to_review(310);
  perform pg_temp.assert(pg_temp.as_q(null, 'anon', format($q$select public.fc_badge_for(%L)::text$q$, m)) is null, 'before the award there is no badge');
  perform pg_temp.assert(pg_temp.as_q(m, 'authenticated', 'select public.fc_my_badge()::text') is null, 'a candidate has no badge view');
  perform pg_temp.expect_fail_as(m, 'authenticated', 'select public.fc_set_badge_visibility(true)', 'fc_not_member');
  select count(*) into ev_before from public.fc_mission_evidence;
  select count(*) into cred_before from public.credits;
  perform pg_temp.as_run(adm, 'authenticated', format($q$select public.fc_award(%L)$q$, c));
  select member_no into no from public.fc_memberships where candidate_id = c;

  -- awarded, but the owner has not chosen: nobody sees it, and a visitor cannot tell a hidden member from a non-member
  perform pg_temp.assert(pg_temp.as_q(null, 'anon', format($q$select public.fc_badge_for(%L)::text$q$, m)) is null, 'an award alone shows nothing publicly');
  perform pg_temp.assert(pg_temp.as_q(null, 'anon', format($q$select public.fc_badge_for(%L)::text$q$, nm)) is null, 'a non-member shows nothing either');
  r := pg_temp.as_q(m, 'authenticated', 'select public.fc_my_badge()::text')::jsonb;
  perform pg_temp.assert((r ->> 'member_no')::int = no and (r ->> 'visible') = 'false' and (r ->> 'status') = 'active', 'the owner sees their number, that it is not public, and their standing');

  -- only the owner decides; nobody else can
  perform pg_temp.expect_fail_as(nm, 'authenticated', 'select public.fc_set_badge_visibility(true)', 'fc_not_member');
  perform pg_temp.expect_fail_as(null, 'authenticated', 'select public.fc_set_badge_visibility(true)', 'fc_not_authenticated');
  perform pg_temp.expect_fail_as(m, 'anon', 'select public.fc_set_badge_visibility(true)', 'permission denied');
  perform pg_temp.expect_fail_as(m, 'authenticated', 'select public.fc_set_badge_visibility(null)', 'fc_bad_choice');
  perform pg_temp.expect_fail_as(m, 'authenticated', format($q$update public.fc_memberships set visibility_opt_in = true where user_id = %L$q$, m), 'permission denied|fc_server_managed');
  perform pg_temp.expect_fail_as(adm, 'authenticated', format($q$update public.fc_memberships set visibility_opt_in = true where user_id = %L$q$, m), 'permission denied|fc_server_managed');
  perform pg_temp.assert(pg_temp.as_q(null, 'anon', format($q$select public.fc_badge_for(%L)::text$q$, m)) is null, 'still hidden after the refused attempts');

  -- the owner opts in: the number shows, to a guest and to a signed-in visitor, and only the number
  perform pg_temp.as_run(m, 'authenticated', 'select public.fc_set_badge_visibility(true)');
  perform pg_temp.assert(pg_temp.as_q(null, 'anon', format($q$select public.fc_badge_for(%L)::text$q$, m))::jsonb = jsonb_build_object('member_no', no), 'a guest sees the number and nothing else');
  perform pg_temp.assert(pg_temp.as_q(nm, 'authenticated', format($q$select public.fc_badge_for(%L)::text$q$, m))::jsonb = jsonb_build_object('member_no', no), 'so does a signed-in visitor');
  perform pg_temp.assert((select visibility_set_at from public.fc_memberships where user_id = m) is not null, 'the time of the choice is kept');
  -- and the choice can be taken back
  perform pg_temp.as_run(m, 'authenticated', 'select public.fc_set_badge_visibility(false)');
  perform pg_temp.assert(pg_temp.as_q(null, 'anon', format($q$select public.fc_badge_for(%L)::text$q$, m)) is null, 'hiding takes it off the public Passport at once');
  perform pg_temp.as_run(m, 'authenticated', 'select public.fc_set_badge_visibility(true)');
  perform pg_temp.assert(pg_temp.audit_actions(c) like '%badge_shown,badge_hidden,badge_shown', 'each choice is in the audit log');

  -- standing: a suspended or revoked membership shows nothing, even though the owner opted in; the number stays retired
  update public.fc_memberships set status = 'suspended' where user_id = m;
  perform pg_temp.assert(pg_temp.as_q(null, 'anon', format($q$select public.fc_badge_for(%L)::text$q$, m)) is null, 'a suspended membership shows nothing');
  perform pg_temp.assert((pg_temp.as_q(m, 'authenticated', 'select public.fc_my_badge()::text')::jsonb ->> 'status') = 'suspended', 'but the owner can see why');
  perform pg_temp.expect_fail_as(m, 'authenticated', 'select public.fc_set_badge_visibility(false)', 'fc_not_member');
  update public.fc_memberships set status = 'active' where user_id = m;
  perform pg_temp.assert(pg_temp.as_q(null, 'anon', format($q$select public.fc_badge_for(%L)::text$q$, m)) is not null, 'reinstated, it shows again');
  perform pg_temp.as_run(adm, 'authenticated', format($q$select public.fc_revoke(%L, 'integrity breach found in review')$q$, c));
  perform pg_temp.assert(pg_temp.as_q(null, 'anon', format($q$select public.fc_badge_for(%L)::text$q$, m)) is null, 'a revoked membership shows nothing');
  perform pg_temp.assert((pg_temp.as_q(m, 'authenticated', 'select public.fc_my_badge()::text')::jsonb ->> 'status') = 'revoked' and (select member_no from public.fc_memberships where candidate_id = c) = no, 'the revoked number stays on the record, retired');

  -- the badge never touches the work record
  perform pg_temp.assert((select count(*) from public.fc_mission_evidence) = ev_before and (select count(*) from public.credits) = cred_before, 'choosing or losing a badge changes no evidence and no work record');
  perform pg_temp.assert(pg_temp.as_q(null, 'anon', 'select public.fc_badge_for(null)::text') is null and pg_temp.as_q(null, 'anon', $q$select public.fc_badge_for('99999999-9999-9999-9999-999999999999')::text$q$) is null, 'unknown and null users show nothing');
end $$;

\echo '-- 21. referrals: manual, documented, capped, deduplicated, private to staff, and no link or code anywhere'
create or replace function pg_temp.person(n int, uname text, mail text) returns uuid language plpgsql as $$
declare u uuid := pg_temp.mkuser(n);
begin
  update auth.users set email = mail where id = u;
  insert into public.profiles (user_id, username) values (u, uname) on conflict (user_id) do update set username = excluded.username;
  return u;
end $$;
do $$
declare adm uuid := pg_temp.mkuser(900); a uuid; b uuid; d uuid; f uuid; g uuid; h uuid; ca uuid; cb uuid; r jsonb; rb uuid; rd uuid; rf uuid; rg uuid; cr uuid; o uuid; co uuid; cc uuid; rc uuid; ev public.fc_mission_evidence;
begin
  a := pg_temp.person(320, 'ref_alee', 'alee@gmail.com');
  b := pg_temp.person(321, 'ref_bee', 'bee@example.test');
  perform pg_temp.person(322, 'ref_bee2', 'bee+promo@example.test');
  d := pg_temp.person(323, 'ref_dee', 'd.ee@gmail.com');
  perform pg_temp.person(324, 'ref_dee2', 'dee@googlemail.com');
  perform pg_temp.person(328, 'ref_alee2', 'a.lee+extra@gmail.com');
  f := pg_temp.person(325, 'ref_eff', 'eff@example.test');
  g := pg_temp.person(326, 'ref_gee', 'gee@example.test');
  h := pg_temp.person(327, 'ref_aitch', 'aitch@example.test');
  ca := pg_temp.accepted(320); cb := pg_temp.accepted(321);

  -- who may record
  perform pg_temp.expect_fail_as(a, 'authenticated', format($q$select public.fc_record_referral(%L, 'ref_bee', 'Met at the Canggu meetup, personal message')$q$, ca), 'fc_not_staff');
  perform pg_temp.expect_fail_as(null, 'anon', format($q$select public.fc_record_referral(%L, 'ref_bee', 'Met at the Canggu meetup, personal message')$q$, ca), 'permission denied');
  perform pg_temp.expect_fail_as(adm, 'authenticated', format($q$select public.fc_record_referral(%L, 'ref_bee', 'short')$q$, ca), 'fc_reason_required');
  perform pg_temp.expect_fail_as(adm, 'authenticated', format($q$select public.fc_record_referral(%L, 'nobody_here', 'Met at the Canggu meetup, personal message')$q$, ca), 'fc_user_not_found');
  perform pg_temp.expect_fail_as(adm, 'authenticated', format($q$select public.fc_record_referral(%L, 'ref_alee', 'I referred myself, documented here')$q$, ca), 'fc_self_referral');
  perform pg_temp.expect_fail_as(adm, 'authenticated', format($q$select public.fc_record_referral(%L, 'ref_alee2', 'Same person under another gmail spelling')$q$, ca), 'fc_referral_duplicate_identity');

  -- record: manual only, no code, the note kept privately, and audited
  r := pg_temp.as_q(adm, 'authenticated', format($q$select public.fc_record_referral(%L, 'ref_bee', 'Met at the Canggu meetup, personal message on 10 Dec')::text$q$, ca))::jsonb;
  rb := (r ->> 'referral_id')::uuid;
  perform pg_temp.assert((r ->> 'used')::int = 1 and (r ->> 'max')::int = 3, 'the cap comes from the rules: three');
  perform pg_temp.assert((select attribution_kind from public.fc_referrals where id = rb) = 'manual' and (select code from public.fc_referrals where id = rb) is null and (select recorded_by from public.fc_referrals where id = rb) = adm, 'a manual attribution with no code, recorded by the reviewer');
  perform pg_temp.assert((select attribution_note from public.fc_referral_private where referral_id = rb) like 'Met at the Canggu%', 'the note is kept');
  perform pg_temp.assert(pg_temp.audit_actions(ca) like '%referral_recorded', 'the audit log has it');

  -- duplicates: the same account, the same email under a +tag, and Gmail dots or googlemail
  perform pg_temp.expect_fail_as(adm, 'authenticated', format($q$select public.fc_record_referral(%L, 'ref_bee', 'Documented a second time over again')$q$, ca), 'fc_referral_duplicate');
  perform pg_temp.expect_fail_as(adm, 'authenticated', format($q$select public.fc_record_referral(%L, 'ref_bee2', 'Same person using a plus tag address')$q$, ca), 'fc_referral_duplicate_identity');
  rd := (pg_temp.as_q(adm, 'authenticated', format($q$select public.fc_record_referral(%L, 'ref_dee', 'Colleague from the studio, introduced in person')::text$q$, ca))::jsonb ->> 'referral_id')::uuid;
  perform pg_temp.expect_fail_as(adm, 'authenticated', format($q$select public.fc_record_referral(%L, 'ref_dee2', 'Same person, other gmail spelling again')$q$, ca), 'fc_referral_duplicate_identity');
  -- a swap between two candidates: Bee was referred by Alee, so Bee cannot refer Alee
  perform pg_temp.expect_fail_as(adm, 'authenticated', format($q$select public.fc_record_referral(%L, 'ref_alee', 'Swapping referrals between friends')$q$, cb), 'fc_referral_reciprocal');

  -- the cap: three allowed, the fourth refused, and a rejection frees a place
  rf := (pg_temp.as_q(adm, 'authenticated', format($q$select public.fc_record_referral(%L, 'ref_eff', 'Former client, introduced by email thread')::text$q$, ca))::jsonb ->> 'referral_id')::uuid;
  perform pg_temp.expect_fail_as(adm, 'authenticated', format($q$select public.fc_record_referral(%L, 'ref_gee', 'A fourth person, over the limit')$q$, ca), 'fc_referral_cap');
  perform pg_temp.expect_fail_as(adm, 'authenticated', format($q$select public.fc_reject_referral(%L, '')$q$, rf), 'fc_reason_required');
  perform pg_temp.expect_fail_as(a, 'authenticated', format($q$select public.fc_reject_referral(%L, 'a reason')$q$, rf), 'fc_not_staff');
  perform pg_temp.as_run(adm, 'authenticated', format($q$select public.fc_reject_referral(%L, 'mass outreach, not a personal invitation')$q$, rf));
  perform pg_temp.expect_fail_as(adm, 'authenticated', format($q$select public.fc_reject_referral(%L, 'rejecting twice')$q$, rf), 'fc_illegal_transition');
  perform pg_temp.expect_fail_as(adm, 'authenticated', format($q$select public.fc_qualify_referral(%L)$q$, rf), 'fc_illegal_transition');
  rg := (pg_temp.as_q(adm, 'authenticated', format($q$select public.fc_record_referral(%L, 'ref_gee', 'Introduced after the salon, in person')::text$q$, ca))::jsonb ->> 'referral_id')::uuid;
  perform pg_temp.expect_fail_as(adm, 'authenticated', format($q$select public.fc_record_referral(%L, 'ref_aitch', 'Over the limit again, no room')$q$, ca), 'fc_referral_cap');

  -- qualifying needs a work record published SINCE the attribution
  perform pg_temp.expect_fail_as(adm, 'authenticated', format($q$select public.fc_qualify_referral(%L)$q$, rb), 'fc_not_qualified');
  insert into public.credits (user_id, created_at, project_name) values (b, (select attributed_at from public.fc_referrals where id = rb) - interval '1 day', 'Older work');
  perform pg_temp.expect_fail_as(adm, 'authenticated', format($q$select public.fc_qualify_referral(%L)$q$, rb), 'fc_not_qualified');
  insert into public.credits (user_id, created_at, project_name) values (b, now() + interval '1 second', 'First work since') returning id into cr;
  r := pg_temp.as_q(adm, 'authenticated', format($q$select public.fc_qualify_referral(%L)::text$q$, rb))::jsonb;
  perform pg_temp.assert((r ->> 'recorded_as_evidence') = 'false', 'with Connector closed in the rules, a qualified referral is documented but NOT mission evidence');
  perform pg_temp.assert((select qualifying_source from public.fc_referrals where id = rb) = 'credits:' || cr::text and (select qualified_at from public.fc_referrals where id = rb) is not null, 'the qualifying record is named');
  perform pg_temp.assert(not exists (select 1 from public.fc_mission_evidence where candidate_id = ca and mission_id in ('connector', 'ambassador')), 'no Connector or Ambassador evidence exists');
  perform pg_temp.expect_fail_as(adm, 'authenticated', format($q$select public.fc_qualify_referral(%L)$q$, rb), 'fc_illegal_transition');

  -- the console read
  r := pg_temp.as_q(adm, 'authenticated', format($q$select public.fc_console_referrals(%L)::text$q$, ca))::jsonb;
  perform pg_temp.assert((r ->> 'used')::int = 3 and (r ->> 'max')::int = 3 and (r ->> 'connector_open') = 'false', 'the read reports the cap and that Connector is closed');
  perform pg_temp.assert(jsonb_array_length(r -> 'referrals') = 4, 'all four are listed, including the rejected one');
  perform pg_temp.assert((select count(*) from jsonb_array_elements(r -> 'referrals') x where x ->> 'referred_username' = 'ref_bee' and x ->> 'status' = 'qualified' and x ->> 'note' like 'Met at the Canggu%') = 1, 'status, username and note');
  perform pg_temp.assert((select count(*) from jsonb_array_elements(r -> 'referrals') x where x ->> 'status' = 'rejected' and x ->> 'rejection' like 'mass outreach%') = 1, 'the rejection and its reason');
  perform pg_temp.expect_fail_as(a, 'authenticated', format($q$select public.fc_console_referrals(%L)$q$, ca), 'fc_not_staff');

  -- privacy: the referrer may read their own referral rows, never the private notes or hashes; the referred person reads nothing
  perform pg_temp.assert(pg_temp.as_q(a, 'authenticated', format($q$select count(*) from public.fc_referrals where referrer_candidate_id = %L$q$, ca))::int = 4, 'a referrer reads their own referral rows');
  perform pg_temp.assert(pg_temp.as_q(a, 'authenticated', 'select count(*) from public.fc_referral_private')::int = 0, 'but none of the private notes or identity hashes');
  perform pg_temp.assert(pg_temp.as_q(a, 'authenticated', 'select count(*) from public.fc_referrals where identity_key is not null')::int = 0, 'and no identity hash sits on the referral row');
  perform pg_temp.assert(pg_temp.as_q(b, 'authenticated', 'select count(*) from public.fc_referrals')::int = 0 and pg_temp.as_q(b, 'authenticated', 'select count(*) from public.fc_referral_private')::int = 0, 'the referred person reads nothing');
  perform pg_temp.assert(pg_temp.as_q(adm, 'authenticated', 'select count(*) from public.fc_referral_private')::int >= 4, 'staff read the private details');
  perform pg_temp.expect_fail_as(a, 'authenticated', format($q$insert into public.fc_referrals (referrer_candidate_id, attribution_kind, code) values (%L, 'link', 'ABC123')$q$, ca), 'permission denied|fc_server_managed');
  perform pg_temp.expect_fail_as(adm, 'authenticated', format($q$update public.fc_referral_private set attribution_note = 'rewritten' where referral_id = %L$q$, rb), 'permission denied|fc_server_managed');
  perform pg_temp.assert(not exists (select 1 from public.fc_referrals where code is not null or attribution_kind <> 'manual'), 'there is no referral link or code anywhere');

  -- states: only while the challenge or review is live
  update public.fc_candidates set state = 'declined' where id = cb;
  perform pg_temp.expect_fail_as(adm, 'authenticated', format($q$select public.fc_record_referral(%L, 'ref_aitch', 'Recorded after the candidate left')$q$, cb), 'fc_illegal_transition');
  update public.fc_candidates set state = 'accepted' where id = cb;
end $$;

-- Connector open in a (hypothetical) later rules version: a qualified referral becomes mission evidence, and a rejection takes it back
do $$
declare adm uuid := pg_temp.mkuser(900); c uuid; x uuid; y uuid; rid uuid; r jsonb;
begin
  x := pg_temp.person(330, 'ref_open_a', 'open.a@example.test'); y := pg_temp.person(331, 'ref_open_b', 'open.b@example.test');
  c := pg_temp.accepted(330);
  insert into public.fc_rules_versions (version, status, config)
    select 'v-connector-open', 'PROPOSED', jsonb_set(config, '{impact_missions,connector,open}', 'true') from public.fc_rules_versions where version = 'v1.1-proposed';
  update public.fc_candidates set rules_version = 'v-connector-open' where id = c;
  rid := (pg_temp.as_q(adm, 'authenticated', format($q$select public.fc_record_referral(%L, 'ref_open_b', 'Introduced at the studio open day, in person')::text$q$, c))::jsonb ->> 'referral_id')::uuid;
  insert into public.credits (user_id, created_at, project_name) values (y, now() + interval '1 second', 'Work since');
  r := pg_temp.as_q(adm, 'authenticated', format($q$select public.fc_qualify_referral(%L)::text$q$, rid))::jsonb;
  perform pg_temp.assert((r ->> 'recorded_as_evidence') = 'true' and pg_temp.evn(c, 'connector', 'referral.qualified') = 1, 'with Connector open, a qualified referral is one piece of evidence');
  perform pg_temp.as_run(adm, 'authenticated', format($q$select public.fc_reject_referral(%L, 'found to be a duplicate account after all')$q$, rid));
  perform pg_temp.assert((select evidence_status from public.fc_mission_evidence where candidate_id = c and mission_id = 'connector') = 'rejected', 'rejecting the referral takes its evidence back');
  perform pg_temp.assert(pg_temp.audit_actions(c) like '%referral_recorded,referral_qualified,referral_rejected', 'recorded, qualified and rejected are all in the audit log');
end $$;

\echo '-- 22. email preparation: a read-only dry run that sends nothing, masks addresses, and applies suppression, preferences, the frequency cap and the daily cap'
create or replace function pg_temp.emailer(n int, uname text, mail text, fullname text default null, stale boolean default true, onboarded boolean default true, acct text default 'individual') returns uuid language plpgsql as $$
declare u uuid := pg_temp.mkuser(n);
begin
  update auth.users set email = mail where id = u;
  insert into public.profiles (user_id, username, full_name, onboarding_completed, account_type, updated_at)
    values (u, uname, fullname, onboarded, acct, case when stale then now() - interval '60 days' else now() end)
    on conflict (user_id) do update set username = excluded.username, full_name = excluded.full_name, onboarding_completed = excluded.onboarding_completed, account_type = excluded.account_type, updated_at = excluded.updated_at;
  return u;
end $$;
do $$
declare adm uuid := pg_temp.mkuser(900); r jsonb; a uuid; b uuid; c uuid; d uuid; e uuid; f uuid; g uuid; h uuid; i uuid; j uuid; k uuid; l uuid; m uuid; cr uuid; before_log int; before_all text;
begin
  a := pg_temp.emailer(340, 'em_alice', 'alice@x.test', 'Alice Wong');
  b := pg_temp.emailer(341, 'em_bob', 'bob@x.test', 'Bob Ray');
  c := pg_temp.emailer(342, 'em_cy', 'cy@x.test', 'Cy Lane');
  d := pg_temp.emailer(343, 'em_di', 'di@x.test', 'Di Park');
  e := pg_temp.emailer(344, 'em_ed', 'ed@x.test', 'Ed Roe');
  f := pg_temp.emailer(345, 'em_fay', 'fay@x.test', 'Fay Kim');
  g := pg_temp.emailer(346, 'em_gus', 'gus@x.test', 'Gus Fry', stale => false);
  h := pg_temp.emailer(347, 'em_hal', null, 'Hal Moss');
  i := pg_temp.emailer(348, 'em_ivy', 'ivy@x.test', 'Ivy Co', acct => 'company');
  j := pg_temp.emailer(349, 'em_jo', 'jo@x.test', 'Jo Lin', onboarded => false);
  k := pg_temp.emailer(350, 'em_kit', 'kit@x.test', 'New User');
  l := pg_temp.emailer(351, 'em_lee', 'lee@x.test', 'Lee Fox');
  m := pg_temp.emailer(352, 'em_mo', 'mo@x.test', 'Mo Gray');
  insert into public.suppressed_emails (email, reason) values ('BOB@x.test', 'unsubscribe');
  insert into public.email_unsubscribe_tokens (token, email, used_at) values ('t1', 'cy@x.test', now());
  insert into public.notification_preferences (user_id, email_matches) values (d, false);
  insert into public.email_send_log (template_name, recipient_email, status, created_at) values
    ('re-engagement', 'ed@x.test', 'sent', now() - interval '5 days'),
    ('fc-update-passport', 'fay@x.test', 'sent', now() - interval '90 days'),
    ('re-engagement', 'lee@x.test', 'failed', now() - interval '5 days'),
    ('day2-engagement', 'MO@x.test', 'sent', now() - interval '3 days');

  -- who may run it
  perform pg_temp.expect_fail_as(a, 'authenticated', $q$select public.fc_email_dry_run('fc-update-passport')$q$, 'fc_not_admin');
  perform pg_temp.expect_fail_as(pg_temp.mkuser(901), 'authenticated', $q$select public.fc_email_dry_run('fc-update-passport')$q$, 'fc_not_admin');
  perform pg_temp.expect_fail_as(null, 'anon', $q$select public.fc_email_dry_run('fc-update-passport')$q$, 'permission denied');
  perform pg_temp.expect_fail_as(adm, 'authenticated', $q$select public.fc_email_dry_run('re-engagement')$q$, 'fc_unknown_template');
  perform pg_temp.expect_fail_as(adm, 'authenticated', $q$select public.fc__email_policy()$q$, 'permission denied');

  select count(*) into before_log from public.email_send_log;
  before_all := (select string_agg(relname, ',' order by relname) from pg_class where relnamespace = 'public'::regnamespace and relkind = 'r');
  r := pg_temp.as_q(adm, 'authenticated', $q$select public.fc_email_dry_run('fc-update-passport', 100)::text$q$)::jsonb;

  -- the totals: only Passports untouched for 30 days, in individual accounts that finished onboarding
  perform pg_temp.assert((r #>> '{totals,audience}')::int = 10, 'audience: the 10 stale, onboarded, individual accounts (not the fresh Passport, the company, the one who never finished onboarding)');
  perform pg_temp.assert((r #>> '{totals,would_send}')::int = 3, 'would send: Alice, Kit and Lee (Lee only had a FAILED earlier send)');
  perform pg_temp.assert(r #> '{totals,excluded}' = '{"suppressed":1,"unsubscribed":1,"email_preferences_off":1,"recently_emailed":2,"already_sent_this":1,"no_email":1}'::jsonb, 'every exclusion is named and counted');
  perform pg_temp.assert((r ->> 'sends_nothing') = 'true' and (r #>> '{policy,status}') = 'PROPOSED', 'it says it sends nothing and the limits are PROPOSED');
  perform pg_temp.assert((select array_agg(x ->> 'username' order by x ->> 'username') from jsonb_array_elements(r -> 'rows') x where x ->> 'decision' = 'would_send') = array['em_alice', 'em_kit', 'em_lee'], 'the would-send rows are exactly those three');
  perform pg_temp.assert((select x ->> 'reason' from jsonb_array_elements(r -> 'rows') x where x ->> 'username' = 'em_mo') = 'recently_emailed', 'the frequency cap spans other re-engagement kinds and is not case sensitive');
  perform pg_temp.assert((select x ->> 'reason' from jsonb_array_elements(r -> 'rows') x where x ->> 'username' = 'em_bob') = 'suppressed', 'a suppressed address is never selected, whatever its case');

  -- names and addresses
  perform pg_temp.assert((select x ->> 'first_name' from jsonb_array_elements(r -> 'rows') x where x ->> 'username' = 'em_alice') = 'Alice', 'first name only');
  perform pg_temp.assert((select x -> 'first_name' from jsonb_array_elements(r -> 'rows') x where x ->> 'username' = 'em_kit') = 'null'::jsonb, 'a placeholder name such as "New" is not used');
  perform pg_temp.assert((select x ->> 'email_masked' from jsonb_array_elements(r -> 'rows') x where x ->> 'username' = 'em_alice') = 'a***@x***.test', 'addresses are masked');
  perform pg_temp.assert(r::text !~ '@x\.test' and r::text !~ 'alice@', 'no full address appears anywhere in the output');

  -- it wrote nothing
  perform pg_temp.assert((select count(*) from public.email_send_log) = before_log, 'no send-log row was written');
  perform pg_temp.assert(before_all = (select string_agg(relname, ',' order by relname) from pg_class where relnamespace = 'public'::regnamespace and relkind = 'r'), 'no table was created');

  -- the other template: people with a work record and no confirmed co-sign
  insert into public.credits (user_id, project_name) values (a, 'A film') returning id into cr;
  insert into public.credits (user_id, project_name) values (b, 'B film');
  insert into public.credits (user_id, project_name) values (k, 'K film') returning id into cr;
  insert into public.credit_evidence (credit_id, kind, status) values (cr, 'endorsement', 'confirmed');
  insert into public.credits (user_id, project_name) values (l, 'L film') returning id into cr;
  insert into public.credit_evidence (credit_id, kind, status) values (cr, 'endorsement', 'pending');
  r := pg_temp.as_q(adm, 'authenticated', $q$select public.fc_email_dry_run('fc-request-cosign', 100)::text$q$)::jsonb;
  perform pg_temp.assert((r #>> '{totals,audience}')::int = 3, 'co-sign audience: Alice, Bob and Lee (Kit already has a confirmed co-sign; a pending one does not count)');
  perform pg_temp.assert((select array_agg(x ->> 'username' order by x ->> 'username') from jsonb_array_elements(r -> 'rows') x where x ->> 'decision' = 'would_send') = array['em_alice', 'em_lee'], 'Bob is suppressed');

  -- the limit on rows shown
  r := pg_temp.as_q(adm, 'authenticated', $q$select public.fc_email_dry_run('fc-update-passport', 2)::text$q$)::jsonb;
  perform pg_temp.assert(jsonb_array_length(r -> 'rows') = 2 and (r ->> 'truncated') = 'true' and (r #>> '{totals,audience}')::int = 10, 'a row limit shortens the list but not the totals');

  -- the daily cap: 35 more eligible people, only 30 in all would be sent
  for n in 600..634 loop perform pg_temp.emailer(n, 'em_bulk' || n, 'bulk' || n || '@x.test', 'Bulk ' || n); end loop;
  r := pg_temp.as_q(adm, 'authenticated', $q$select public.fc_email_dry_run('fc-update-passport', 500)::text$q$)::jsonb;
  perform pg_temp.assert((r #>> '{totals,would_send}')::int = 30 and (r #>> '{totals,over_daily_cap}')::int = 8, 'a day sends at most 30 people; the rest are held back, not dropped');

  -- ===== The sender safeguards (20261216100000): switch, claims, idempotency, exact count, daily cap, release =====
  -- nobody signed in can reach the sender functions or the tables behind them
  perform pg_temp.expect_fail_as(adm, 'authenticated', $q$select public.fc_email_claim_batch('fc-update-passport', 30)$q$, 'permission denied');
  perform pg_temp.expect_fail_as(adm, 'authenticated', $q$select public.fc_email_plan('fc-update-passport', 10)$q$, 'permission denied');
  perform pg_temp.expect_fail_as(adm, 'authenticated', $q$select * from public.fc__email_audience('fc-update-passport')$q$, 'permission denied');
  perform pg_temp.expect_fail_as(adm, 'authenticated', $q$select * from public.fc_email_claims$q$, 'permission denied');
  perform pg_temp.expect_fail_as(adm, 'authenticated', $q$select * from public.fc_email_switch$q$, 'permission denied');
  perform pg_temp.expect_fail_as(null, 'anon', $q$select public.fc_email_mark(gen_random_uuid(), 'fc-update-passport', 'failed')$q$, 'permission denied');
  perform pg_temp.expect_fail_as(null, 'service_role', $q$select * from public.fc__email_audience('fc-update-passport')$q$, 'permission denied');

  -- the preview the server runs is the same one the administrators see, and still masked
  r := pg_temp.as_q(null, 'service_role', $q$select public.fc_email_plan('fc-update-passport', 500)::text$q$)::jsonb;
  perform pg_temp.assert((r #>> '{totals,would_send}')::int = 30 and (r #>> '{totals,daily_cap_left}')::int = 30 and r::text !~ '@x\.test', 'the server preview agrees with the dry run, shows the cap left and no full address');

  -- sending is OFF by default: nothing can be claimed
  perform pg_temp.assert((select sending_enabled_until from public.fc_email_switch) is null, 'the switch starts closed');
  perform pg_temp.expect_fail_as(null, 'service_role', $q$select public.fc_email_claim_batch('fc-update-passport', 30)$q$, 'fc_sending_disabled');
  perform pg_temp.assert((select count(*) from public.fc_email_claims) = 0, 'a refused claim writes nothing');

  -- an open window is not enough on its own: the approved number must match exactly
  update public.fc_email_switch set sending_enabled_until = now() + interval '1 hour';
  perform pg_temp.expect_fail_as(null, 'service_role', $q$select public.fc_email_claim_batch('fc-update-passport', 29)$q$, 'fc_count_mismatch');
  perform pg_temp.expect_fail_as(null, 'service_role', $q$select public.fc_email_claim_batch('fc-update-passport', 31)$q$, 'fc_count_mismatch');
  perform pg_temp.expect_fail_as(null, 'service_role', $q$select public.fc_email_claim_batch('fc-update-passport', 0)$q$, 'fc_bad_expected');
  perform pg_temp.expect_fail_as(null, 'service_role', $q$select public.fc_email_claim_batch('re-engagement', 30)$q$, 'fc_unknown_template');
  perform pg_temp.assert((select count(*) from public.fc_email_claims) = 0, 'a count that does not match claims nobody');

  -- the claim: exactly the approved people, real addresses to the server only, and never anyone excluded
  r := pg_temp.as_q(null, 'service_role', $q$select public.fc_email_claim_batch('fc-update-passport', 30)::text$q$)::jsonb;
  perform pg_temp.assert((r ->> 'claimed')::int = 30 and jsonb_array_length(r -> 'rows') = 30, 'exactly the 30 approved people are claimed');
  perform pg_temp.assert(r::text ~ '@x\.test' and r::text !~ 'bob@x\.test|cy@x\.test|dee@x\.test|ed@x\.test|hal@|ivy@|jo@x\.test|mo@x\.test|gus@x\.test', 'the rows carry real addresses, and none of the suppressed, unsubscribed, opted-out, recently emailed, company, unfinished or fresh accounts');
  perform pg_temp.assert((select count(*) from public.fc_email_claims where status = 'claimed') = 30, 'thirty claims recorded');

  -- idempotent per person and template, and the cap is used up
  perform pg_temp.expect_fail_as(null, 'service_role', $q$select public.fc_email_claim_batch('fc-update-passport', 30)$q$, 'fc_count_mismatch');
  r := pg_temp.as_q(null, 'service_role', $q$select public.fc_email_plan('fc-update-passport', 500)::text$q$)::jsonb;
  perform pg_temp.assert((r #>> '{totals,would_send}')::int = 0 and (r #>> '{totals,daily_cap_left}')::int = 0 and (r #>> '{totals,excluded,already_claimed}')::int = 30, 'a claimed person is never selected again, and the day is full');
  perform pg_temp.assert((r #>> '{totals,over_daily_cap}')::int = 8, 'the people held back by the cap are still held back, not dropped');

  -- the per-person frequency cap spans both templates: someone just claimed for one is skipped for the other
  r := pg_temp.as_q(null, 'service_role', $q$select public.fc_email_plan('fc-request-cosign', 500)::text$q$)::jsonb;
  perform pg_temp.assert(exists (select 1 from jsonb_array_elements(r -> 'rows') x where x ->> 'reason' = 'recently_claimed') or (r #>> '{totals,audience}')::int = 0, 'a person claimed for one template is skipped for the other within the cooldown');

  -- recording what happened, and giving back only what was never attempted
  perform pg_temp.as_q(null, 'service_role', format($q$select public.fc_email_mark(%L, 'fc-update-passport', 'enqueued')::text$q$, (select user_id from public.fc_email_claims order by user_id limit 1)));
  perform pg_temp.expect_fail_as(null, 'service_role', format($q$select public.fc_email_mark(%L, 'fc-update-passport', 'sent')$q$, (select user_id from public.fc_email_claims order by user_id limit 1)), 'fc_bad_status');
  perform pg_temp.expect_fail_as(null, 'service_role', $q$select public.fc_email_mark(gen_random_uuid(), 'fc-update-passport', 'failed')$q$, 'fc_no_claim');
  perform pg_temp.assert(pg_temp.as_q(null, 'service_role', format($q$select public.fc_email_release('fc-update-passport', %L::uuid[])::text$q$, (select array_agg(user_id) from public.fc_email_claims))) = '29', 'only the 29 never-attempted claims are given back; the attempted one stays');
  perform pg_temp.assert((select count(*) from public.fc_email_claims) = 1, 'the attempted claim is never released');
  r := pg_temp.as_q(null, 'service_role', $q$select public.fc_email_plan('fc-update-passport', 500)::text$q$)::jsonb;
  perform pg_temp.assert((r #>> '{totals,would_send}')::int = 29 and (r #>> '{totals,daily_cap_left}')::int = 29, 'released people are eligible again and the cap counts only the claim that stands');

  -- the window closes by itself
  update public.fc_email_switch set sending_enabled_until = now() - interval '1 minute';
  perform pg_temp.expect_fail_as(null, 'service_role', $q$select public.fc_email_claim_batch('fc-update-passport', 29)$q$, 'fc_sending_disabled');
  update public.fc_email_switch set sending_enabled_until = null;
  delete from public.fc_email_claims;
end $$;

-- Fixtures for the parallel races in scripts/test-founding-circle-sql.sh: two candidates in review with ONE number left, the same candidate
-- awarded by two reviewers at once, and one cohort place left with two applicants.
do $$ declare r1a uuid := pg_temp.to_review(61); r1b uuid := pg_temp.to_review(62); r2 uuid := pg_temp.to_review(63); i1 uuid; i2 uuid; begin
  update public.fc_capacity set last_issued = lifetime_cap - 1;
  insert into public.fc_cohorts (id, name, region, status, size_cap, rules_version) values ('cohort-race', 'Race cohort', 'Test', 'open', 1, 'v1.1-proposed');
  i1 := pg_temp.apply_as(64, 'cohort-race'); i2 := pg_temp.apply_as(65, 'cohort-race');
  insert into public.fc_test_ctx values ('r1a', r1a::text), ('r1b', r1b::text), ('r2', r2::text), ('i1', i1::text), ('i2', i2::text), ('staff', pg_temp.mkuser(900)::text),
    ('staff2', pg_temp.mkuser(902)::text);
  insert into public.user_roles values (pg_temp.mkuser(902), 'admin');
end $$;

-- Fixture for the parallel claim race in scripts/test-founding-circle-sql.sh: the sending window is open and 30 people are eligible.
update public.fc_email_switch set sending_enabled_until = now() + interval '1 hour';

\echo 'ALL FOUNDING CIRCLE CORE CHECKS PASSED'
