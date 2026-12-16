-- REVIEW FILE: not applied anywhere. SoundStages auditions, proposals P11 and P12 (docs/product/SOUNDSTAGES_AUDITIONS.md, docs/ux/PROPOSALS.md).
-- Paste on the legacy production backend by hand (merging to main deploys nothing there). Additive, with ONE deliberate tightening (section 7).
--
-- WHAT IT ADDS: a HOST-ONLY review mode on top of the existing curated stages (Showcase / Scout), their turns and their recordings. No new streaming
-- infrastructure: the recording stays Daily's one mixed room recording; a candidate's segment is their turn's time in that recording.
--   1. curated_stages.review_enabled           : the host opts a stage into review mode (default off, so existing stages behave exactly as before).
--   2. call_transcripts.recording_started_at   : when the recording began (Daily's start_ts), so a turn can be located inside it. Filled best-effort by the
--                                                recording webhook; null means "unknown" and the review screen says so instead of guessing.
--   3. stage_audition_rubrics / _reviews / _notes : the host's rubric (1-6 criteria, 1-5 scale), per-candidate ratings and decision (undecided, shortlist,
--                                                pass), and private notes with a position in the recording (at_seconds). Host-only: no candidate policy exists.
--   4. stage_audition_consents                 : append-only record that a candidate saw the recording-and-review notice (the wording version) before a turn.
--   5. RPCs                                    : every write goes through a function that checks the caller is the stage's host (or, for consent, the candidate).
--   6. stage_audition_release / _my_result     : the ONLY way a candidate learns anything: the host may release one fixed label ("shortlisted" or
--                                                "not_this_time"); the candidate reads that label and nothing else. Scores, notes and the decision never leave.
--   7. P12: drops the policy that let a candidate SELECT their own curated_stage_turns row (it exposed the host's private note and outcome).
--      Host access to turns is unchanged (the existing "Host can manage turns" policy). Edge functions use the service role and are unaffected; no client
--      code reads this table as a candidate (searched). To restore the old behaviour, see ROLLBACK.
--
-- NOTHING HERE SENDS A NOTIFICATION, CREATES A CONNECTION, A CREDIT OR A CO-SIGN. A decision is a private record. (The live one-tap outcomes in the host
-- console keep their existing behaviour; that is a product decision for the CEO, see the doc.) Nothing here verifies anyone: "shortlist" is the host's opinion.
--
-- PRECHECK (all must be true):
--   select to_regclass('public.curated_stages') is not null as stages, to_regclass('public.curated_stage_turns') is not null as turns,
--          to_regclass('public.call_transcripts') is not null as transcripts, to_regclass('public.profiles') is not null as profiles;                    -- all true
--   select to_regclass('public.stage_audition_reviews') is null as not_yet_applied;                                                                       -- true (re-pasting is safe either way)
--   select policyname from pg_policies where tablename = 'curated_stage_turns';                                    -- shows "Host or applicant can view turn" (dropped by section 7)
--
-- POSTCHECK:
--   select relname, relrowsecurity from pg_class where relname in ('stage_audition_rubrics', 'stage_audition_reviews', 'stage_audition_notes', 'stage_audition_consents') order by 1;   -- four true
--   select policyname from pg_policies where tablename = 'curated_stage_turns';                                    -- only "Host can manage turns"
--   select column_name from information_schema.columns where (table_name, column_name) in (('curated_stages', 'review_enabled'), ('call_transcripts', 'recording_started_at'));   -- two rows
--   select grantee, privilege_type from information_schema.role_table_grants where table_name like 'stage_audition_%' and grantee in ('anon') ;           -- no rows
--   select proname from pg_proc where proname like 'stage_audition_%' and prokind = 'f' order by 1;                                                       -- ten rows
--
-- ROLLBACK (the audition tables hold the host's private reviews: export them first if real ones exist):
--   drop function if exists public.stage_audition_my_result(uuid), public.stage_audition_release(uuid, text), public.stage_audition_delete_note(uuid),
--     public.stage_audition_add_note(uuid, int, text), public.stage_audition_save_review(uuid, text, jsonb), public.stage_audition_queue(uuid),
--     public.stage_audition_set_rubric(uuid, text[]), public.stage_audition_accept_consent(uuid, text), public.stage_audition__host(uuid), public.stage_audition__criteria(uuid);
--   drop table if exists public.stage_audition_notes, public.stage_audition_reviews, public.stage_audition_rubrics, public.stage_audition_consents;
--   alter table public.curated_stages drop column if exists review_enabled;
--   alter table public.call_transcripts drop column if exists recording_started_at;
--   -- P12 rollback only if you really want candidates to read the host's private note and outcome again:
--   create policy "Host or applicant can view turn" on public.curated_stage_turns for select
--     using (applicant_user_id = auth.uid() or exists (select 1 from public.curated_stages s where s.id = stage_id and s.host_user_id = auth.uid()));

-- ── 1 and 2. Two additive columns ─────────────────────────────────────────────────────────────────────────────────────────────────
alter table public.curated_stages add column if not exists review_enabled boolean not null default false;
alter table public.call_transcripts add column if not exists recording_started_at timestamptz;

-- ── 3. The host's rubric, ratings, decision and notes ───────────────────────────────────────────────────────────────────────────────
create table if not exists public.stage_audition_rubrics (
  stage_id   uuid primary key references public.curated_stages(id) on delete cascade,
  criteria   text[] not null check (cardinality(criteria) between 1 and 6),
  updated_at timestamptz not null default now()
);

create table if not exists public.stage_audition_reviews (
  id                uuid primary key default gen_random_uuid(),
  stage_id          uuid not null references public.curated_stages(id) on delete cascade,
  turn_id           uuid not null unique references public.curated_stage_turns(id) on delete cascade,
  candidate_user_id uuid not null,
  decision          text not null default 'undecided' check (decision in ('undecided', 'shortlist', 'pass')),
  scores            jsonb not null default '{}'::jsonb check (jsonb_typeof(scores) = 'object'),   -- {"1": 4, "2": 3}: criterion position -> 1..5; absent = not rated
  decided_at        timestamptz,
  released_label    text check (released_label in ('shortlisted', 'not_this_time')),
  released_at       timestamptz,
  created_at        timestamptz not null default now(),
  updated_at        timestamptz not null default now(),
  check ((released_label is null) = (released_at is null))
);
create index if not exists stage_audition_reviews_stage_idx on public.stage_audition_reviews (stage_id);

create table if not exists public.stage_audition_notes (
  id          uuid primary key default gen_random_uuid(),
  review_id   uuid not null references public.stage_audition_reviews(id) on delete cascade,
  at_seconds  int not null check (at_seconds between 0 and 86400),
  body        text not null check (length(btrim(body)) between 1 and 500),
  created_at  timestamptz not null default now()
);
create index if not exists stage_audition_notes_review_idx on public.stage_audition_notes (review_id, at_seconds);

-- ── 4. Consent: append-only ──────────────────────────────────────────────────────────────────────────────────────────────────────────
create table if not exists public.stage_audition_consents (
  stage_id        uuid not null references public.curated_stages(id) on delete cascade,
  user_id         uuid not null,
  wording_version text not null check (wording_version ~ '^[a-z0-9._-]{1,40}$'),
  accepted_at     timestamptz not null default now(),
  primary key (stage_id, user_id)
);

-- RLS: reviews, rubrics and notes belong to the stage's host and to nobody else. A candidate has no policy at all.
alter table public.stage_audition_rubrics enable row level security;
alter table public.stage_audition_reviews enable row level security;
alter table public.stage_audition_notes enable row level security;
alter table public.stage_audition_consents enable row level security;

drop policy if exists "Host reads rubric" on public.stage_audition_rubrics;
create policy "Host reads rubric" on public.stage_audition_rubrics for select
  using (exists (select 1 from public.curated_stages s where s.id = stage_id and s.host_user_id = auth.uid()));
drop policy if exists "Host reads reviews" on public.stage_audition_reviews;
create policy "Host reads reviews" on public.stage_audition_reviews for select
  using (exists (select 1 from public.curated_stages s where s.id = stage_id and s.host_user_id = auth.uid()));
drop policy if exists "Host reads notes" on public.stage_audition_notes;
create policy "Host reads notes" on public.stage_audition_notes for select
  using (exists (select 1 from public.stage_audition_reviews r join public.curated_stages s on s.id = r.stage_id where r.id = review_id and s.host_user_id = auth.uid()));
drop policy if exists "Candidate or host reads consent" on public.stage_audition_consents;
create policy "Candidate or host reads consent" on public.stage_audition_consents for select
  using (user_id = auth.uid() or exists (select 1 from public.curated_stages s where s.id = stage_id and s.host_user_id = auth.uid()));

-- Table privileges: reads only (through the policies above); every write goes through the functions below. The service role may read consent (edge functions).
revoke all on public.stage_audition_rubrics, public.stage_audition_reviews, public.stage_audition_notes, public.stage_audition_consents from public, anon, authenticated, service_role;
grant select on public.stage_audition_rubrics, public.stage_audition_reviews, public.stage_audition_notes, public.stage_audition_consents to authenticated;
grant select on public.stage_audition_consents to service_role;

-- ── 5. Helpers and RPCs ────────────────────────────────────────────────────────────────────────────────────────────────────────────────
-- The signed-in host of this stage, or an error. Used by every host function.
create or replace function public.stage_audition__host(p_stage uuid) returns uuid
language plpgsql stable security definer set search_path = public, pg_temp as $$
declare me uuid := auth.uid();
begin
  if me is null then raise exception 'sa_not_signed_in: sign in first' using errcode = '28000'; end if;
  if not exists (select 1 from public.curated_stages s where s.id = p_stage and s.host_user_id = me) then
    raise exception 'sa_not_host: only the host of this stage can do this' using errcode = '42501';
  end if;
  return me;
end $$;

-- The stage's criteria, or the default four.
create or replace function public.stage_audition__criteria(p_stage uuid) returns text[]
language sql stable security definer set search_path = public, pg_temp as $$
  select coalesce((select criteria from public.stage_audition_rubrics where stage_id = p_stage), array['Craft', 'Presence', 'Fit', 'Reliability'])
$$;

-- A candidate records that they saw the recording-and-review notice. Once per stage; never updated or deleted.
create or replace function public.stage_audition_accept_consent(p_stage uuid, p_version text) returns jsonb
language plpgsql volatile security definer set search_path = public, pg_temp as $$
declare me uuid := auth.uid(); v_at timestamptz;
begin
  if me is null then raise exception 'sa_not_signed_in: sign in first' using errcode = '28000'; end if;
  if p_version is null or p_version !~ '^[a-z0-9._-]{1,40}$' then raise exception 'sa_bad_version' using errcode = '22023'; end if;
  if not exists (select 1 from public.curated_stages s where s.id = p_stage and s.review_enabled and s.recording_enabled and s.status in ('scheduled', 'live')) then
    raise exception 'sa_not_reviewed: this stage is not recorded and reviewed' using errcode = '22023';
  end if;
  insert into public.stage_audition_consents (stage_id, user_id, wording_version) values (p_stage, me, p_version) on conflict (stage_id, user_id) do nothing;
  select accepted_at into v_at from public.stage_audition_consents where stage_id = p_stage and user_id = me;
  return jsonb_build_object('stage_id', p_stage, 'accepted_at', v_at);
end $$;

-- The host sets the rubric. Locked once any rating exists, so a score never changes meaning.
create or replace function public.stage_audition_set_rubric(p_stage uuid, p_criteria text[]) returns jsonb
language plpgsql volatile security definer set search_path = public, pg_temp as $$
declare me uuid := public.stage_audition__host(p_stage); clean text[]; c text;
begin
  if p_criteria is null or cardinality(p_criteria) not between 1 and 6 then raise exception 'sa_bad_rubric: one to six criteria' using errcode = '22023'; end if;
  foreach c in array p_criteria loop
    c := btrim(coalesce(c, ''));
    if length(c) not between 1 and 40 then raise exception 'sa_bad_rubric: each criterion is 1 to 40 characters' using errcode = '22023'; end if;
    if lower(c) = any (select lower(x) from unnest(coalesce(clean, '{}')) x) then raise exception 'sa_bad_rubric: criteria must differ' using errcode = '22023'; end if;
    clean := array_append(coalesce(clean, '{}'), c);
  end loop;
  if exists (select 1 from public.stage_audition_reviews r where r.stage_id = p_stage and r.scores <> '{}'::jsonb) then
    raise exception 'sa_rubric_locked: ratings already exist for this stage' using errcode = '55000';
  end if;
  insert into public.stage_audition_rubrics (stage_id, criteria) values (p_stage, clean)
    on conflict (stage_id) do update set criteria = excluded.criteria, updated_at = now();
  return jsonb_build_object('stage_id', p_stage, 'criteria', to_jsonb(clean));
end $$;

-- Everything the review screen needs in one read: stage, rubric, and one row per turn with candidate, position in the recording, consent, rating and note count.
create or replace function public.stage_audition_queue(p_stage uuid) returns jsonb
language plpgsql stable security definer set search_path = public, pg_temp as $$
declare me uuid := public.stage_audition__host(p_stage); crit text[] := public.stage_audition__criteria(p_stage); out jsonb;
begin
  select jsonb_build_object(
    'stage', (select jsonb_build_object('id', s.id, 'title', s.title, 'type', s.type, 'status', s.status, 'recording_enabled', s.recording_enabled, 'review_enabled', s.review_enabled) from public.curated_stages s where s.id = p_stage),
    'criteria', to_jsonb(crit),
    'rubric_locked', exists (select 1 from public.stage_audition_reviews r where r.stage_id = p_stage and r.scores <> '{}'::jsonb),
    'rows', coalesce((select jsonb_agg(row_json order by started_at) from (
      select t.started_at,
        jsonb_build_object(
          'turn_id', t.id, 'candidate_user_id', t.applicant_user_id, 'username', p.username, 'full_name', p.full_name, 'avatar_url', p.avatar_url,
          'started_at', t.started_at, 'ended_at', t.ended_at,
          'transcript_id', rec.id, 'recording_status', rec.status,
          'offset_seconds', case when rec.recording_started_at is null then null else greatest(0, floor(extract(epoch from (t.started_at - rec.recording_started_at))))::int end,
          'length_seconds', case when t.ended_at is null then null else greatest(0, floor(extract(epoch from (t.ended_at - t.started_at))))::int end,
          'consent', exists (select 1 from public.stage_audition_consents c where c.stage_id = t.stage_id and c.user_id = t.applicant_user_id),
          'decision', coalesce(r.decision, 'undecided'),
          'scores', coalesce(r.scores, '{}'::jsonb),
          'rated_count', (select count(*) from jsonb_object_keys(coalesce(r.scores, '{}'::jsonb))),
          'total', (select coalesce(sum(v::int), 0) from jsonb_each_text(coalesce(r.scores, '{}'::jsonb)) e(k, v)),
          'released_label', r.released_label,
          'notes', coalesce((select jsonb_agg(jsonb_build_object('id', n.id, 'at_seconds', n.at_seconds, 'body', n.body) order by n.at_seconds, n.created_at) from public.stage_audition_notes n where n.review_id = r.id), '[]'::jsonb)
        ) as row_json
      from public.curated_stage_turns t
      left join public.profiles p on p.user_id = t.applicant_user_id
      left join public.stage_audition_reviews r on r.turn_id = t.id
      left join lateral (
        select c.id, c.status, c.recording_started_at from public.call_transcripts c
         where c.call_kind = 'curated_stage' and c.call_id = t.stage_id and c.recording_started_at is not null
           and t.started_at >= c.recording_started_at and (c.duration_seconds is null or t.started_at <= c.recording_started_at + make_interval(secs => c.duration_seconds))
         order by c.recording_started_at desc limit 1) rec on true
      where t.stage_id = p_stage) q), '[]'::jsonb),
    'recordings_without_start_time', (select count(*) from public.call_transcripts c where c.call_kind = 'curated_stage' and c.call_id = p_stage and c.recording_started_at is null)
  ) into out;
  return out;
end $$;

-- The host's rating and decision for one turn. Partial: a null decision keeps the current one; scores are merged and a null value clears a score.
create or replace function public.stage_audition_save_review(p_turn uuid, p_decision text default null, p_scores jsonb default null) returns jsonb
language plpgsql volatile security definer set search_path = public, pg_temp as $$
declare
  v_stage uuid; v_cand uuid; me uuid; crit text[]; r public.stage_audition_reviews; merged jsonb; k text; v jsonb; bad boolean;
begin
  select stage_id, applicant_user_id into v_stage, v_cand from public.curated_stage_turns where id = p_turn;
  if v_stage is null then raise exception 'sa_no_turn: no such turn' using errcode = 'P0002'; end if;
  me := public.stage_audition__host(v_stage);
  crit := public.stage_audition__criteria(v_stage);
  if p_decision is not null and p_decision not in ('undecided', 'shortlist', 'pass') then raise exception 'sa_bad_decision' using errcode = '22023'; end if;

  insert into public.stage_audition_reviews (stage_id, turn_id, candidate_user_id) values (v_stage, p_turn, v_cand) on conflict (turn_id) do nothing;
  select * into r from public.stage_audition_reviews where turn_id = p_turn for update;

  merged := r.scores;
  if p_scores is not null then
    if jsonb_typeof(p_scores) <> 'object' then raise exception 'sa_bad_scores: an object of criterion number to 1-5' using errcode = '22023'; end if;
    for k, v in select * from jsonb_each(p_scores) loop
      bad := (k !~ '^[1-6]$');
      if not bad then bad := (k::int > cardinality(crit)); end if;
      if bad then raise exception 'sa_bad_scores: unknown criterion %', k using errcode = '22023'; end if;
      if jsonb_typeof(v) = 'null' then merged := merged - k;
      elsif jsonb_typeof(v) = 'number' and (v #>> '{}') ~ '^[1-5]$' then merged := jsonb_set(merged, array[k], v);
      else raise exception 'sa_bad_scores: a score is a whole number from 1 to 5' using errcode = '22023'; end if;
    end loop;
  end if;

  if p_decision is not null and p_decision <> r.decision and r.released_label is not null then
    raise exception 'sa_release_conflict: take back the released result before changing the decision' using errcode = '55000';
  end if;

  update public.stage_audition_reviews set
    scores = merged,
    decision = coalesce(p_decision, decision),
    decided_at = case when p_decision is not null and p_decision <> decision then (case when p_decision = 'undecided' then null else now() end) else decided_at end,
    updated_at = now()
   where id = r.id returning * into r;
  return jsonb_build_object('turn_id', p_turn, 'decision', r.decision, 'scores', r.scores, 'decided_at', r.decided_at, 'released_label', r.released_label);
end $$;

-- A private note at a position in the recording.
create or replace function public.stage_audition_add_note(p_turn uuid, p_at_seconds int, p_body text) returns jsonb
language plpgsql volatile security definer set search_path = public, pg_temp as $$
declare v_stage uuid; v_cand uuid; me uuid; rid uuid; nid uuid; body text := btrim(coalesce(p_body, ''));
begin
  select stage_id, applicant_user_id into v_stage, v_cand from public.curated_stage_turns where id = p_turn;
  if v_stage is null then raise exception 'sa_no_turn: no such turn' using errcode = 'P0002'; end if;
  me := public.stage_audition__host(v_stage);
  if length(body) not between 1 and 500 then raise exception 'sa_bad_note: 1 to 500 characters' using errcode = '22023'; end if;
  if p_at_seconds is null or p_at_seconds not between 0 and 86400 then raise exception 'sa_bad_note: position out of range' using errcode = '22023'; end if;
  insert into public.stage_audition_reviews (stage_id, turn_id, candidate_user_id) values (v_stage, p_turn, v_cand) on conflict (turn_id) do nothing;
  select id into rid from public.stage_audition_reviews where turn_id = p_turn;
  insert into public.stage_audition_notes (review_id, at_seconds, body) values (rid, p_at_seconds, body) returning id into nid;
  return jsonb_build_object('id', nid, 'turn_id', p_turn, 'at_seconds', p_at_seconds, 'body', body);
end $$;

create or replace function public.stage_audition_delete_note(p_note uuid) returns void
language plpgsql volatile security definer set search_path = public, pg_temp as $$
declare v_stage uuid;
begin
  select r.stage_id into v_stage from public.stage_audition_notes n join public.stage_audition_reviews r on r.id = n.review_id where n.id = p_note;
  if v_stage is null then raise exception 'sa_no_note: no such note' using errcode = 'P0002'; end if;
  perform public.stage_audition__host(v_stage);
  delete from public.stage_audition_notes where id = p_note;
end $$;

-- The host's explicit choice to tell ONE candidate ONE fixed thing. Null takes it back. Free text is never released: it could carry a note.
create or replace function public.stage_audition_release(p_turn uuid, p_label text) returns jsonb
language plpgsql volatile security definer set search_path = public, pg_temp as $$
declare v_stage uuid; me uuid; r public.stage_audition_reviews;
begin
  select stage_id into v_stage from public.curated_stage_turns where id = p_turn;
  if v_stage is null then raise exception 'sa_no_turn: no such turn' using errcode = 'P0002'; end if;
  me := public.stage_audition__host(v_stage);
  select * into r from public.stage_audition_reviews where turn_id = p_turn for update;
  if not found then raise exception 'sa_no_review: decide first' using errcode = 'P0002'; end if;
  if p_label is null then
    update public.stage_audition_reviews set released_label = null, released_at = null, updated_at = now() where id = r.id returning * into r;
  else
    if p_label not in ('shortlisted', 'not_this_time') then raise exception 'sa_bad_label' using errcode = '22023'; end if;
    if (p_label = 'shortlisted' and r.decision <> 'shortlist') or (p_label = 'not_this_time' and r.decision <> 'pass') then
      raise exception 'sa_label_mismatch: the label must match the decision' using errcode = '22023';
    end if;
    update public.stage_audition_reviews set released_label = p_label, released_at = now(), updated_at = now() where id = r.id returning * into r;
  end if;
  return jsonb_build_object('turn_id', p_turn, 'released_label', r.released_label, 'released_at', r.released_at);
end $$;

-- What a candidate may know: only a result the host released, and only its label. Never scores, notes or the decision itself.
create or replace function public.stage_audition_my_result(p_stage uuid) returns jsonb
language plpgsql stable security definer set search_path = public, pg_temp as $$
declare me uuid := auth.uid(); res jsonb;
begin
  if me is null then raise exception 'sa_not_signed_in: sign in first' using errcode = '28000'; end if;
  select jsonb_build_object('stage_id', p_stage, 'result', r.released_label, 'released_at', r.released_at) into res
    from public.stage_audition_reviews r where r.stage_id = p_stage and r.candidate_user_id = me and r.released_label is not null
    order by r.released_at desc limit 1;
  return res;   -- null when nothing was released
end $$;

revoke all on function public.stage_audition__host(uuid), public.stage_audition__criteria(uuid), public.stage_audition_accept_consent(uuid, text),
  public.stage_audition_set_rubric(uuid, text[]), public.stage_audition_queue(uuid), public.stage_audition_save_review(uuid, text, jsonb),
  public.stage_audition_add_note(uuid, int, text), public.stage_audition_delete_note(uuid), public.stage_audition_release(uuid, text),
  public.stage_audition_my_result(uuid) from public, anon, authenticated, service_role;
grant execute on function public.stage_audition_accept_consent(uuid, text), public.stage_audition_set_rubric(uuid, text[]), public.stage_audition_queue(uuid),
  public.stage_audition_save_review(uuid, text, jsonb), public.stage_audition_add_note(uuid, int, text), public.stage_audition_delete_note(uuid),
  public.stage_audition_release(uuid, text), public.stage_audition_my_result(uuid) to authenticated;

-- ── 7. P12: a candidate no longer reads the host's private note and outcome ─────────────────────────────────────────────────────────────
drop policy if exists "Host or applicant can view turn" on public.curated_stage_turns;
