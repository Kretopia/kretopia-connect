-- Behaviour test for supabase/migrations/20261209100000_founding_circle_core.sql, on a throwaway local Postgres (never production).
-- Run through scripts/test-founding-circle-sql.sh (it also runs the parallel races). Every check RAISES on failure; the last line is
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

\i supabase/migrations/20261209100000_founding_circle_core.sql
\i supabase/migrations/20261209100000_founding_circle_core.sql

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
-- Gets a fresh person through apply, invite, accept and submit (the real functions), so a test starts where it needs to.
create or replace function pg_temp.apply_as(n int, cohort text default 'cohort-001') returns uuid language plpgsql as $$
declare u uuid := pg_temp.mkuser(n);
begin perform pg_temp.as_run(u, 'authenticated', format($q$select public.fc_apply(%L, 'privacy-draft-1')$q$, cohort)); return pg_temp.cand(u); end $$;
create or replace function pg_temp.to_review(n int, cohort text default 'cohort-001') returns uuid language plpgsql as $$
declare u uuid := pg_temp.mkuser(n); s uuid := pg_temp.mkuser(900); c uuid := pg_temp.apply_as(n, cohort);
begin
  perform pg_temp.as_run(s, 'authenticated', format($q$select public.fc_staff_transition(%L, 'invited')$q$, c));
  perform pg_temp.as_run(u, 'authenticated', format($q$select public.fc_accept_invitation(%L)$q$, c));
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
  perform pg_temp.assert(pg_temp.audit_actions(c1) = 'apply,waitlisted,invite,accept,submit,hold_on,hold_off,award,number_issued', 'the whole path is in the audit log: ' || coalesce(pg_temp.audit_actions(c1), 'null'));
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

\echo 'ALL FOUNDING CIRCLE CORE CHECKS PASSED'
