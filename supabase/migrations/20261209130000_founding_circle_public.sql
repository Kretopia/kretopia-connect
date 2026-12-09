-- REVIEW FILE: not applied anywhere. Founding Circle pilot, Step 4: what the public page, the application form, the invitation page and the
-- candidate's own status view need from the database.
-- Paste AFTER 20261209100000 (core), 20261209110000 (review) and 20261209120000 (evidence). Legacy production backend: manual paste.
-- (fc_public_status returns the open cohort's id so the form can apply to it; that id is not sensitive.)
-- Adds: fc_candidates.application (the short form's answers), fc_submit_application (validated answers + the existing fc_apply, one transaction),
-- fc_public_status (anyone: only "are applications open", never a count), fc_my_status (the signed-in candidate's OWN record: clocks computed by
-- the server, what each mission needs and whether it is decided, never reviewer names, flags or hold reasons), fc_console_application (staff).
-- Nothing here counts places or publishes how many are left.
--
-- PRECHECK:
--   select to_regprocedure('public.fc_apply(text,text)') is not null as step1, to_regprocedure('public.fc_decide_mission(uuid,text,text,text)') is not null as step2;   -- both true
--   select column_name from information_schema.columns where table_name = 'fc_candidates' and column_name = 'application';   -- a row = already applied (idempotent)
--
-- POSTCHECK:
--   select proname from pg_proc where proname in ('fc_submit_application', 'fc_public_status', 'fc_my_status', 'fc_console_application') order by 1;     -- four rows
--   select routine_name, grantee from information_schema.routine_privileges where routine_name in ('fc_public_status', 'fc_my_status', 'fc_submit_application', 'fc_console_application') and grantee in ('anon', 'authenticated', 'public') order by 1, 2;
--     -- fc_public_status: anon and authenticated. The other three: authenticated only. No 'public' row.
--
-- ROLLBACK (the answers column is dropped with its data; export first if real applications exist):
--   drop function if exists public.fc_submit_application(text, text, jsonb), public.fc_public_status(), public.fc_my_status(), public.fc_console_application(uuid), public.fc__validate_application(jsonb);
--   alter table public.fc_candidates drop column if exists application;

alter table public.fc_candidates add column if not exists application jsonb not null default '{}'::jsonb;

-- ── 1. The short form: five known fields, each trimmed and bounded; anything else is refused ──────────────────────────────────────────
create or replace function public.fc__validate_application(p jsonb) returns jsonb language plpgsql immutable set search_path = public, pg_temp as $$
declare k text; out jsonb := '{}'::jsonb; v text;
begin
  if p is null or jsonb_typeof(p) <> 'object' then raise exception 'fc_bad_answers: the application answers must be an object' using errcode = '22023'; end if;
  for k in select jsonb_object_keys(p) loop
    if k not in ('discipline', 'based_in', 'availability', 'work_link', 'why') then raise exception 'fc_bad_answers: unknown field %', left(k, 40) using errcode = '22023'; end if;
    if jsonb_typeof(p -> k) <> 'string' then raise exception 'fc_bad_answers: % must be text', k using errcode = '22023'; end if;
  end loop;
  v := btrim(coalesce(p ->> 'discipline', ''));
  if length(v) < 2 or length(v) > 80 then raise exception 'fc_bad_answers: say what you do, in 2 to 80 characters' using errcode = '22023'; end if;
  out := out || jsonb_build_object('discipline', v);
  v := btrim(coalesce(p ->> 'based_in', ''));
  if length(v) < 2 or length(v) > 80 then raise exception 'fc_bad_answers: say where you are based, in 2 to 80 characters' using errcode = '22023'; end if;
  out := out || jsonb_build_object('based_in', v);
  v := btrim(coalesce(p ->> 'availability', ''));
  if v not in ('full_time', 'part_time', 'evenings_weekends') then raise exception 'fc_bad_answers: choose full time, part time, or evenings and weekends' using errcode = '22023'; end if;
  out := out || jsonb_build_object('availability', v);
  v := btrim(coalesce(p ->> 'work_link', ''));
  if v <> '' then
    if v !~* '^https://[^[:space:]]{3,250}$' then raise exception 'fc_bad_answers: the link to your work must start with https://' using errcode = '22023'; end if;
    out := out || jsonb_build_object('work_link', v);
  end if;
  v := btrim(coalesce(p ->> 'why', ''));
  if length(v) > 500 then raise exception 'fc_bad_answers: keep it to 500 characters' using errcode = '22023'; end if;
  if v <> '' then out := out || jsonb_build_object('why', v); end if;
  return out;
end $$;

-- The form's answers are checked BEFORE anything is created, then the existing fc_apply does every check it always did (cohort open, rules
-- approved, consent, one live place per person) and the audit entry. Both happen in this one transaction: no half-applied candidate.
create or replace function public.fc_submit_application(p_cohort text, p_consent_version text, p_answers jsonb) returns jsonb
language plpgsql security definer set search_path = public, pg_temp as $$
declare me uuid := public.fc__me(); v_ans jsonb := public.fc__validate_application(p_answers); r jsonb; c public.fc_candidates;
begin
  r := public.fc_apply(p_cohort, p_consent_version);
  update public.fc_candidates set application = v_ans where id = (r ->> 'candidate_id')::uuid and user_id = me returning * into c;
  return r;
end $$;

-- ── 2. Anyone may ask one question: can people apply right now, and to which cohort? No counts, no names. ──────────────────────────────────────────
create or replace function public.fc_public_status() returns jsonb language sql stable security definer set search_path = public, pg_temp as $$
  select jsonb_build_object('applications_open', o.id is not null, 'cohort_id', o.id)
    from (select 1) x left join lateral (
      select k.id from public.fc_cohorts k join public.fc_rules_versions v on v.version = k.rules_version
       where k.status = 'open' and v.status = 'APPROVED' order by k.created_at limit 1) o on true
$$;

-- ── 3. The signed-in person's OWN record ─────────────────────────────────────────────────────────────────────────────────────────────
-- Clocks are computed here, in seconds, so the page never trusts the device clock. Nothing a reviewer writes for other reviewers is returned:
-- no reviewer identities, no evidence flags, no hold reason. What is missing is the sentence the reviewer wrote for the candidate.
create or replace function public.fc_my_status() returns jsonb language plpgsql stable security definer set search_path = public, pg_temp as $$
declare me uuid := public.fc__me(); c public.fc_candidates; r jsonb; k public.fc_cohorts; v_missions jsonb; v_no integer;
begin
  select * into c from public.fc_candidates where user_id = me
   order by (state in ('applied', 'waitlisted', 'invited', 'accepted', 'in_challenge', 'in_review', 'awarded')) desc, applied_at desc limit 1;
  if not found then return jsonb_build_object('candidate', null, 'applications_open', (public.fc_public_status() ->> 'applications_open')::boolean); end if;
  r := public.fc__rules(c.rules_version);
  select * into k from public.fc_cohorts where id = c.cohort_id;
  select coalesce(jsonb_agg(jsonb_build_object(
      'id', m.id, 'kind', m.kind,
      'decision', d.status, 'missing', case when d.status = 'rejected' then d.missing_items end,
      'evidence_count', (select count(*) from public.fc_mission_evidence e where e.candidate_id = c.id and e.mission_id = m.id and e.evidence_status <> 'rejected')
    ) order by m.ord), '[]'::jsonb) into v_missions
    from (select value as id, 'core'::text as kind, ordinality as ord from jsonb_array_elements_text(r -> 'core_missions') with ordinality
          union all
          select key, 'impact', 100 + row_number() over (order by key) from jsonb_each(r -> 'impact_missions') where (value ->> 'open') = 'true') m
    left join public.fc_mission_decisions d on d.candidate_id = c.id and d.mission_id = m.id;
  select m.member_no into v_no from public.fc_memberships m where m.candidate_id = c.id and m.status = 'active';
  return jsonb_build_object(
    'applications_open', (public.fc_public_status() ->> 'applications_open')::boolean,
    'candidate', jsonb_build_object(
      'id', c.id, 'state', c.state, 'cohort', k.name, 'rules_version', c.rules_version,
      'applied_at', c.applied_at, 'invited_at', c.invited_at, 'accept_by', c.accept_by, 'accepted_at', c.accepted_at, 'deadline_at', c.deadline_at,
      'review_started_at', c.review_started_at, 'review_due_at', c.review_due_at,
      'accept_seconds_left', case when c.state = 'invited' then greatest(0, floor(extract(epoch from (c.accept_by - now()))))::bigint end,
      'challenge_seconds_left', case when c.state in ('accepted', 'in_challenge') then greatest(0, floor(extract(epoch from (c.deadline_at - now()))))::bigint end,
      'in_review_paused', c.review_hold,
      'what_is_missing', case when c.state in ('in_challenge', 'declined') then c.decision_reason end,
      'member_no', v_no,
      'missions', v_missions),
    'rules', jsonb_build_object('accept_window_hours', r -> 'accept_window_hours', 'challenge_days', r -> 'challenge_days', 'review_working_days', r -> 'review_working_days',
                                'reminder_days', r -> 'reminder_days', 'impact_required', r -> 'impact_required'));
end $$;

-- ── 4. Reviewers see what the candidate wrote on the form ────────────────────────────────────────────────────────────────────────────
create or replace function public.fc_console_application(p_candidate uuid) returns jsonb language plpgsql stable security definer set search_path = public, pg_temp as $$
declare me uuid := public.fc__require_staff(); c public.fc_candidates;
begin
  select * into c from public.fc_candidates where id = p_candidate;
  if not found then raise exception 'fc_not_found: no such candidate' using errcode = 'P0002'; end if;
  return jsonb_build_object('application', c.application, 'consent_version', c.consent_version, 'consent_at', c.consent_at);
end $$;

-- ── 5. Who may call what ────────────────────────────────────────────────────────────────────────────────────────────────────────────
revoke all on function public.fc__validate_application(jsonb), public.fc_submit_application(text, text, jsonb), public.fc_public_status(), public.fc_my_status(),
  public.fc_console_application(uuid) from public, anon, authenticated, service_role;
grant execute on function public.fc_public_status() to anon, authenticated;
grant execute on function public.fc_submit_application(text, text, jsonb), public.fc_my_status(), public.fc_console_application(uuid) to authenticated;
