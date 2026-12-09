-- REVIEW FILE: not applied anywhere. Founding Circle pilot, Step 2: what the review console needs from the database.
-- Paste AFTER 20261209100000_founding_circle_core.sql. Legacy production backend: manual paste (merging to main deploys nothing there).
-- Adds: mission decisions (approve, or reject with the specific list of what is missing), logged exceptions that move a deadline,
-- reviewer / backup / appeal-contact assignment (the appeal contact never decided anything on that candidate), an award gate that
-- needs the missions approved, and two staff-only read functions for the console. It writes no candidate field a candidate could set.
--
-- PRECHECK:
--   select to_regclass('public.fc_candidates') is not null as step1_applied, to_regprocedure('public.fc_award(uuid)') is not null as award_fn;   -- both true
--   select to_regclass('public.profiles') is not null as has_profiles;                    -- true: the console reads user_id, username, full_name, avatar_url
--   select table_name from information_schema.tables where table_schema = 'public' and table_name in ('fc_mission_decisions', 'fc_exceptions');   -- rows = already applied (idempotent)
--
-- POSTCHECK:
--   select relname, relrowsecurity from pg_class where relname in ('fc_mission_decisions', 'fc_exceptions') order by 1;     -- both true
--   select table_name, grantee, privilege_type from information_schema.role_table_grants
--    where table_name in ('fc_mission_decisions', 'fc_exceptions') and grantee in ('anon', 'authenticated');                -- SELECT to authenticated only
--   select proname from pg_proc where proname in ('fc_decide_mission', 'fc_log_exception', 'fc_assign_reviewers', 'fc_set_staff', 'fc_console_overview', 'fc_console_audit') order by 1;   -- six rows
--
-- ROLLBACK (destroys mission decisions and exceptions; export first if real ones exist). This also restores the Step 1 fc_award, so re-run its definition from
-- 20261209100000_founding_circle_core.sql (section 14) afterwards:
--   drop function if exists public.fc_decide_mission(uuid, text, text, text), public.fc_log_exception(uuid, text, text, text, integer, text, boolean),
--     public.fc_assign_reviewers(uuid, uuid, uuid, uuid), public.fc_set_staff(text, text, boolean), public.fc_console_overview(text), public.fc_console_audit(uuid),
--     public.fc__readiness(uuid), public.fc__require_admin(), public.fc__prior_decider(uuid, uuid);
--   drop table if exists public.fc_exceptions, public.fc_mission_decisions cascade;

-- ── 1. Mission decisions: one current decision per candidate and mission; history lives in the audit log ───────────────────────────
create table if not exists public.fc_mission_decisions (
  id            uuid primary key default gen_random_uuid(),
  candidate_id  uuid not null references public.fc_candidates(id),
  mission_id    text not null check (mission_id ~ '^[a-z_]{3,40}$'),
  status        text not null check (status in ('approved', 'rejected')),
  missing_items text,                  -- what is missing, in words the candidate sees (required when rejected)
  decided_by    uuid not null,
  decided_at    timestamptz not null default now(),
  unique (candidate_id, mission_id),
  check (status <> 'rejected' or length(btrim(coalesce(missing_items, ''))) >= 3)
);

-- ── 2. Exceptions: illness, travel, accessibility, outages. Logged with reason and decision; a grant moves the deadline ────────────
create table if not exists public.fc_exceptions (
  id                    uuid primary key default gen_random_uuid(),
  candidate_id          uuid not null references public.fc_candidates(id),
  kind                  text not null check (kind in ('platform_outage', 'illness', 'bereavement', 'accessibility', 'travel', 'other')),
  mission_id            text check (mission_id is null or mission_id ~ '^[a-z_]{3,40}$'),
  reason                text not null check (length(btrim(reason)) >= 3),
  decision              text not null check (decision in ('granted', 'declined')),
  days_extended         integer not null default 0 check (days_extended between 0 and 365),   -- 365 only catches a typo; the real limit is a reviewer's judgement
  agreed_in_writing     boolean not null default false,
  logged_before_deadline boolean not null,
  previous_deadline     timestamptz,
  new_deadline          timestamptz,
  decided_by            uuid not null,
  decided_at            timestamptz not null default now(),
  check (decision = 'granted' or days_extended = 0)
);
create index if not exists fc_exceptions_candidate on public.fc_exceptions (candidate_id, decided_at);

drop trigger if exists fc_guard_writes on public.fc_mission_decisions;
create trigger fc_guard_writes before insert or update or delete on public.fc_mission_decisions for each row execute function public.fc__guard_writes_plain();
drop trigger if exists fc_guard_writes on public.fc_exceptions;
create trigger fc_guard_writes before insert or update or delete on public.fc_exceptions for each row execute function public.fc__guard_writes_plain();

alter table public.fc_mission_decisions enable row level security;
alter table public.fc_exceptions enable row level security;
revoke all on public.fc_mission_decisions, public.fc_exceptions from public, anon, authenticated;
grant select on public.fc_mission_decisions, public.fc_exceptions to authenticated;
-- A candidate reads their own decisions (that is where they find out what is missing). Exceptions can name an illness: staff only.
drop policy if exists fc_decisions_own on public.fc_mission_decisions;
create policy fc_decisions_own on public.fc_mission_decisions for select to authenticated using (
  public.fc_is_staff(auth.uid()) or exists (select 1 from public.fc_candidates c where c.id = candidate_id and c.user_id = auth.uid()));
drop policy if exists fc_exceptions_staff on public.fc_exceptions;
create policy fc_exceptions_staff on public.fc_exceptions for select to authenticated using (public.fc_is_staff(auth.uid()));

-- ── 3. Helpers ──────────────────────────────────────────────────────────────────────────────────────────────────────────────────────
create or replace function public.fc__require_admin() returns uuid language plpgsql stable security definer set search_path = public, pg_temp as $$
declare v uuid := public.fc__me();
begin
  if not public.has_role(v, 'admin') then raise exception 'fc_not_admin: administrators only' using errcode = '42501'; end if;
  return v;
end $$;

-- True when this person already made a decision on this candidate (a move, a mission decision, an exception or a revoke).
create or replace function public.fc__prior_decider(p_candidate uuid, p_user uuid) returns boolean language sql stable security definer set search_path = public, pg_temp as $$
  select p_user is not null and (
    exists (select 1 from public.fc_candidates where id = p_candidate and decided_by = p_user)
    or exists (select 1 from public.fc_mission_decisions where candidate_id = p_candidate and decided_by = p_user)
    or exists (select 1 from public.fc_exceptions where candidate_id = p_candidate and decided_by = p_user)
    or exists (select 1 from public.fc_audit_log where candidate_id = p_candidate and actor_id = p_user and actor_kind = 'staff'
               and action in ('declined', 'award', 'revoke', 'in_challenge', 'mission_approved', 'mission_rejected', 'exception_granted', 'exception_declined')))
$$;

-- What is still missing before an award: every core mission approved, and enough DISTINCT approved impact missions among the open ones.
create or replace function public.fc__readiness(p_candidate uuid) returns jsonb language plpgsql stable security definer set search_path = public, pg_temp as $$
declare r jsonb; c public.fc_candidates; m text; v_missing text[] := '{}'; v_need int; v_have int;
begin
  select * into c from public.fc_candidates where id = p_candidate;
  if not found then return jsonb_build_object('ready', false, 'missing', jsonb_build_array('candidate not found')); end if;
  r := public.fc__rules(c.rules_version);
  for m in select jsonb_array_elements_text(r -> 'core_missions') loop
    if not exists (select 1 from public.fc_mission_decisions where candidate_id = p_candidate and mission_id = m and status = 'approved') then
      v_missing := v_missing || (m || ' not approved');
    end if;
  end loop;
  v_need := (r ->> 'impact_required')::int;
  select count(*) into v_have from public.fc_mission_decisions d
   where d.candidate_id = p_candidate and d.status = 'approved' and coalesce(r #>> array['impact_missions', d.mission_id, 'open'], 'false') = 'true';
  if v_have < v_need then v_missing := v_missing || format('%s more impact mission(s) to approve', v_need - v_have); end if;
  return jsonb_build_object('ready', cardinality(v_missing) = 0, 'missing', to_jsonb(v_missing), 'impact_approved', v_have, 'impact_required', v_need);
end $$;

-- ── 4. Staff list: administrators name who may review ───────────────────────────────────────────────────────────────────────────────
create or replace function public.fc_set_staff(p_username text, p_role text, p_active boolean default true) returns jsonb
language plpgsql security definer set search_path = public, pg_temp as $$
declare me uuid := public.fc__require_admin(); v_user uuid;
begin
  if p_role not in ('reviewer', 'backup', 'appeal_contact') then raise exception 'fc_bad_role: reviewer, backup or appeal_contact' using errcode = '22023'; end if;
  select user_id into v_user from public.profiles where lower(username) = lower(btrim(coalesce(p_username, ''))) limit 1;
  if v_user is null then raise exception 'fc_user_not_found: nobody has the username %', p_username using errcode = 'P0002'; end if;
  insert into public.fc_staff (user_id, staff_role, active) values (v_user, p_role, p_active)
  on conflict (user_id) do update set staff_role = excluded.staff_role, active = excluded.active;
  perform public.fc__audit(null, 'staff', 'staff_set', null, me, null, null, jsonb_build_object('user_id', v_user, 'role', p_role, 'active', p_active));
  return jsonb_build_object('ok', true, 'user_id', v_user, 'role', p_role, 'active', p_active);
end $$;

-- Reviewer, backup and appeal contact are three different people, all on the staff list in the matching role, and the appeal contact has
-- decided nothing on this candidate. Passing null clears a slot.
create or replace function public.fc_assign_reviewers(p_candidate uuid, p_reviewer uuid, p_backup uuid, p_appeal uuid) returns jsonb
language plpgsql security definer set search_path = public, pg_temp as $$
declare me uuid := public.fc__require_admin(); c public.fc_candidates;
begin
  select * into c from public.fc_candidates where id = p_candidate for update;
  if not found then raise exception 'fc_not_found: no such candidate' using errcode = 'P0002'; end if;
  if (p_reviewer is not null and p_reviewer in (p_backup, p_appeal)) or (p_backup is not null and p_backup = p_appeal) then
    raise exception 'fc_same_person: reviewer, backup and appeal contact must be three different people' using errcode = '22023';
  end if;
  if p_reviewer is not null and not exists (select 1 from public.fc_staff where user_id = p_reviewer and staff_role = 'reviewer' and active) then
    raise exception 'fc_not_staff: the reviewer must be an active reviewer on the staff list' using errcode = '42501'; end if;
  if p_backup is not null and not exists (select 1 from public.fc_staff where user_id = p_backup and staff_role = 'backup' and active) then
    raise exception 'fc_not_staff: the backup must be an active backup on the staff list' using errcode = '42501'; end if;
  if p_appeal is not null and not exists (select 1 from public.fc_staff where user_id = p_appeal and staff_role = 'appeal_contact' and active) then
    raise exception 'fc_not_staff: the appeal contact must be an active appeal contact on the staff list' using errcode = '42501'; end if;
  if public.fc__prior_decider(p_candidate, p_appeal) then
    raise exception 'fc_appeal_contact_conflict: this person already made a decision on this candidate' using errcode = '42501'; end if;
  update public.fc_candidates set reviewer_id = p_reviewer, backup_reviewer_id = p_backup, appeal_contact_id = p_appeal where id = p_candidate returning * into c;
  perform public.fc__audit(c.id, 'staff', 'assign_reviewers', c.state, me, c.state, null,
    jsonb_build_object('reviewer', p_reviewer, 'backup', p_backup, 'appeal_contact', p_appeal));
  return public.fc__snapshot(c) || jsonb_build_object('ok', true);
end $$;

-- ── 5. Mission decisions ────────────────────────────────────────────────────────────────────────────────────────────────────────────
create or replace function public.fc_decide_mission(p_candidate uuid, p_mission text, p_decision text, p_missing text default null) returns jsonb
language plpgsql security definer set search_path = public, pg_temp as $$
declare me uuid := public.fc__require_staff(); c public.fc_candidates; r jsonb; v_status text;
begin
  select * into c from public.fc_candidates where id = p_candidate for update;
  if not found then raise exception 'fc_not_found: no such candidate' using errcode = 'P0002'; end if;
  if c.state not in ('accepted', 'in_challenge', 'in_review') then
    raise exception 'fc_illegal_transition: missions are decided while the challenge or review is live, not in %', c.state using errcode = '22023'; end if;
  if p_decision not in ('approve', 'reject') then raise exception 'fc_bad_decision: approve or reject' using errcode = '22023'; end if;
  r := public.fc__rules(c.rules_version);
  if not (((r -> 'core_missions') ? p_mission) or coalesce(r #>> array['impact_missions', p_mission, 'open'], 'false') = 'true') then
    raise exception 'fc_unknown_mission: % is not a core mission or an open impact mission', p_mission using errcode = '22023'; end if;
  if p_decision = 'reject' and length(btrim(coalesce(p_missing, ''))) < 3 then
    raise exception 'fc_reason_required: a rejection lists what is missing' using errcode = '22023'; end if;
  if c.appeal_contact_id is not null and me = c.appeal_contact_id then
    raise exception 'fc_appeal_contact_conflict: the appeal contact cannot make this decision' using errcode = '42501'; end if;
  v_status := case p_decision when 'approve' then 'approved' else 'rejected' end;
  insert into public.fc_mission_decisions (candidate_id, mission_id, status, missing_items, decided_by)
  values (p_candidate, p_mission, v_status, case when v_status = 'rejected' then btrim(p_missing) end, me)
  on conflict (candidate_id, mission_id) do update
    set status = excluded.status, missing_items = excluded.missing_items, decided_by = excluded.decided_by, decided_at = now();
  perform public.fc__audit(c.id, 'staff', 'mission_' || v_status, c.state, me, c.state, case when v_status = 'rejected' then btrim(p_missing) end,
    jsonb_build_object('mission_id', p_mission));
  return public.fc__snapshot(c) || jsonb_build_object('ok', true, 'mission_id', p_mission, 'status', v_status, 'readiness', public.fc__readiness(p_candidate));
end $$;

-- ── 6. Exceptions ───────────────────────────────────────────────────────────────────────────────────────────────────────────────────
create or replace function public.fc_log_exception(p_candidate uuid, p_kind text, p_reason text, p_decision text, p_days integer default 0,
                                                   p_mission text default null, p_agreed_in_writing boolean default false) returns jsonb
language plpgsql security definer set search_path = public, pg_temp as $$
declare me uuid := public.fc__require_staff(); c public.fc_candidates; v_prev timestamptz; v_new timestamptz; v_days int := coalesce(p_days, 0);
begin
  select * into c from public.fc_candidates where id = p_candidate for update;
  if not found then raise exception 'fc_not_found: no such candidate' using errcode = 'P0002'; end if;
  if c.state not in ('accepted', 'in_challenge', 'in_review') then
    raise exception 'fc_illegal_transition: exceptions are logged while the challenge is live, not in %', c.state using errcode = '22023'; end if;
  if p_decision not in ('granted', 'declined') then raise exception 'fc_bad_decision: granted or declined' using errcode = '22023'; end if;
  if length(btrim(coalesce(p_reason, ''))) < 3 then raise exception 'fc_reason_required: an exception is logged with its reason' using errcode = '22023'; end if;
  if p_decision = 'declined' and v_days <> 0 then raise exception 'fc_bad_days: a declined exception moves nothing' using errcode = '22023'; end if;
  if v_days < 0 or v_days > 365 then raise exception 'fc_bad_days: days must be between 0 and 365' using errcode = '22023'; end if;
  if c.appeal_contact_id is not null and me = c.appeal_contact_id then
    raise exception 'fc_appeal_contact_conflict: the appeal contact cannot make this decision' using errcode = '42501'; end if;
  v_prev := c.deadline_at; v_new := v_prev;
  if p_decision = 'granted' and v_days > 0 then
    v_new := v_prev + make_interval(days => v_days);
    update public.fc_candidates set deadline_at = v_new where id = c.id returning * into c;
  end if;
  insert into public.fc_exceptions (candidate_id, kind, mission_id, reason, decision, days_extended, agreed_in_writing, logged_before_deadline,
                                    previous_deadline, new_deadline, decided_by)
  values (c.id, p_kind, p_mission, btrim(p_reason), p_decision, v_days, coalesce(p_agreed_in_writing, false), now() <= v_prev, v_prev, v_new, me);
  perform public.fc__audit(c.id, 'staff', 'exception_' || p_decision, c.state, me, c.state, btrim(p_reason),
    jsonb_build_object('kind', p_kind, 'days', v_days, 'previous_deadline', v_prev, 'new_deadline', v_new, 'mission_id', p_mission));
  return public.fc__snapshot(c) || jsonb_build_object('ok', true);
end $$;

-- ── 7. Award: now needs the missions approved. Replaces the Step 1 definition, otherwise unchanged ─────────────────────────────────
create or replace function public.fc_award(p_candidate uuid) returns jsonb
language plpgsql security definer set search_path = public, pg_temp as $$
declare me uuid := public.fc__require_staff(); c public.fc_candidates; cap public.fc_capacity; v_no integer; v_ready jsonb;
begin
  select * into c from public.fc_candidates where id = p_candidate for update;
  if not found then raise exception 'fc_not_found: no such candidate' using errcode = 'P0002'; end if;
  if c.state <> 'in_review' then raise exception 'fc_illegal_transition: % -> awarded is not a legal move', c.state using errcode = '22023'; end if;
  if c.review_hold then raise exception 'fc_on_hold: clear the hold before awarding' using errcode = '22023'; end if;
  if c.user_id is null then raise exception 'fc_no_account: this candidate no longer has an account' using errcode = '22023'; end if;
  v_ready := public.fc__readiness(p_candidate);
  if (v_ready ->> 'ready')::boolean is not true then
    raise exception 'fc_not_ready: %', array_to_string(array(select jsonb_array_elements_text(v_ready -> 'missing')), '; ') using errcode = '22023'; end if;
  select * into cap from public.fc_capacity where id for update;
  if cap.last_issued >= cap.lifetime_cap then raise exception 'fc_capacity_exhausted: all % numbers have been issued', cap.lifetime_cap using errcode = '53400'; end if;
  v_no := cap.last_issued + 1;
  update public.fc_capacity set last_issued = v_no where id;
  insert into public.fc_memberships (member_no, candidate_id, user_id) values (v_no, c.id, c.user_id);
  c := public.fc__move(p_candidate, 'awarded', me, 'staff', null, 'award');
  perform public.fc__audit(c.id, 'staff', 'number_issued', 'in_review', me, 'awarded', null, jsonb_build_object('member_no', v_no));
  return public.fc__snapshot(c) || jsonb_build_object('ok', true, 'member_no', v_no);
end $$;

-- ── 8. Console reads (staff only) ───────────────────────────────────────────────────────────────────────────────────────────────────
create or replace function public.fc_console_overview(p_cohort text default null) returns jsonb
language plpgsql stable security definer set search_path = public, pg_temp as $$
declare me uuid := public.fc__require_staff(); out jsonb;
begin
  select jsonb_build_object(
    'server_now', now(),
    'me', jsonb_build_object('id', me, 'is_admin', public.has_role(me, 'admin'), 'staff_role', (select staff_role from public.fc_staff where user_id = me and active)),
    'capacity', (select jsonb_build_object('issued', last_issued, 'cap', lifetime_cap) from public.fc_capacity),
    'rules', coalesce((select jsonb_agg(jsonb_build_object('version', version, 'status', status, 'config', config) order by created_at) from public.fc_rules_versions), '[]'::jsonb),
    'cohorts', coalesce((select jsonb_agg(jsonb_build_object(
        'id', k.id, 'name', k.name, 'status', k.status, 'size_cap', k.size_cap, 'rules_version', k.rules_version,
        'held', (select count(*) from public.fc_candidates x where x.cohort_id = k.id and x.state in ('invited', 'accepted', 'in_challenge', 'in_review', 'awarded')))
        order by k.created_at) from public.fc_cohorts k), '[]'::jsonb),
    'staff', coalesce((select jsonb_agg(jsonb_build_object('user_id', s.user_id, 'role', s.staff_role, 'active', s.active,
        'username', to_jsonb(p) ->> 'username', 'name', to_jsonb(p) ->> 'full_name') order by s.added_at)
        from public.fc_staff s left join public.profiles p on p.user_id = s.user_id), '[]'::jsonb),
    'candidates', coalesce((select jsonb_agg(rec order by (rec ->> 'applied_at')) from (
      select jsonb_build_object(
        'id', c.id, 'user_id', c.user_id, 'cohort_id', c.cohort_id, 'state', c.state, 'rules_version', c.rules_version,
        'username', to_jsonb(p) ->> 'username', 'name', to_jsonb(p) ->> 'full_name', 'avatar_url', to_jsonb(p) ->> 'avatar_url',
        'applied_at', c.applied_at, 'invited_at', c.invited_at, 'accept_by', c.accept_by, 'accepted_at', c.accepted_at, 'deadline_at', c.deadline_at,
        'review_started_at', c.review_started_at, 'review_due_at', c.review_due_at, 'review_hold', c.review_hold, 'review_hold_reason', c.review_hold_reason,
        'days_left', case when c.state in ('accepted', 'in_challenge') then ceil(extract(epoch from (c.deadline_at - now())) / 86400.0) end,
        'accept_hours_left', case when c.state = 'invited' then floor(extract(epoch from (c.accept_by - now())) / 3600.0) end,
        'reviewer_id', c.reviewer_id, 'backup_reviewer_id', c.backup_reviewer_id, 'appeal_contact_id', c.appeal_contact_id,
        'decided_by', c.decided_by, 'decided_at', c.decided_at, 'decision_reason', c.decision_reason,
        'member_no', (select m.member_no from public.fc_memberships m where m.candidate_id = c.id),
        'last_activity', greatest(c.state_changed_at,
            coalesce((select max(a.at) from public.fc_audit_log a where a.candidate_id = c.id), c.state_changed_at),
            coalesce((select max(e.occurred_at) from public.fc_mission_evidence e where e.candidate_id = c.id), c.state_changed_at)),
        'readiness', public.fc__readiness(c.id),
        'decisions', coalesce((select jsonb_agg(jsonb_build_object('mission_id', d.mission_id, 'status', d.status, 'missing_items', d.missing_items,
            'decided_by', d.decided_by, 'decided_at', d.decided_at) order by d.mission_id) from public.fc_mission_decisions d where d.candidate_id = c.id), '[]'::jsonb),
        'evidence', coalesce((select jsonb_agg(jsonb_build_object('id', e.id, 'mission_id', e.mission_id, 'event_type', e.event_type, 'source_table', e.source_table,
            'source_id', e.source_id, 'evidence_status', e.evidence_status, 'occurred_at', e.occurred_at, 'flags', to_jsonb(e.flags),
            'related_party', e.related_party, 'review_reason', e.review_reason) order by e.occurred_at desc)
            from (select * from public.fc_mission_evidence x where x.candidate_id = c.id order by x.occurred_at desc limit 200) e), '[]'::jsonb),
        'exceptions', coalesce((select jsonb_agg(jsonb_build_object('id', x.id, 'kind', x.kind, 'mission_id', x.mission_id, 'reason', x.reason, 'decision', x.decision,
            'days_extended', x.days_extended, 'agreed_in_writing', x.agreed_in_writing, 'logged_before_deadline', x.logged_before_deadline,
            'new_deadline', x.new_deadline, 'decided_by', x.decided_by, 'decided_at', x.decided_at) order by x.decided_at) from public.fc_exceptions x where x.candidate_id = c.id), '[]'::jsonb)
      
      ) as rec
      from public.fc_candidates c left join public.profiles p on p.user_id = c.user_id
      where p_cohort is null or c.cohort_id = p_cohort
      order by c.applied_at limit 500) q), '[]'::jsonb)
  ) into out;
  return out;
end $$;

create or replace function public.fc_console_audit(p_candidate uuid) returns jsonb
language plpgsql stable security definer set search_path = public, pg_temp as $$
declare me uuid := public.fc__require_staff();
begin
  return coalesce((select jsonb_agg(jsonb_build_object('id', a.id, 'at', a.at, 'action', a.action, 'actor_kind', a.actor_kind, 'actor_id', a.actor_id,
      'actor_username', to_jsonb(p) ->> 'username', 'from_state', a.from_state, 'to_state', a.to_state, 'reason', a.reason, 'detail', a.detail) order by a.id)
    from public.fc_audit_log a left join public.profiles p on p.user_id = a.actor_id where a.candidate_id = p_candidate), '[]'::jsonb);
end $$;

-- ── 9. Who may call what ────────────────────────────────────────────────────────────────────────────────────────────────────────────
revoke all on function public.fc__require_admin(), public.fc__prior_decider(uuid, uuid), public.fc__readiness(uuid),
  public.fc_set_staff(text, text, boolean), public.fc_assign_reviewers(uuid, uuid, uuid, uuid), public.fc_decide_mission(uuid, text, text, text),
  public.fc_log_exception(uuid, text, text, text, integer, text, boolean), public.fc_award(uuid), public.fc_console_overview(text), public.fc_console_audit(uuid)
  from public, anon, authenticated, service_role;
grant execute on function public.fc_set_staff(text, text, boolean), public.fc_assign_reviewers(uuid, uuid, uuid, uuid), public.fc_decide_mission(uuid, text, text, text),
  public.fc_log_exception(uuid, text, text, text, integer, text, boolean), public.fc_award(uuid), public.fc_console_overview(text), public.fc_console_audit(uuid)
  to authenticated;
