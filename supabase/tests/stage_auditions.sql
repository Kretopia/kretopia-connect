-- Behaviour test for supabase/migrations/20261216110000_stage_audition_review.sql on a throwaway local Postgres (never production), run through
-- scripts/test-stage-auditions-sql.sh. Every check RAISES on failure; the last line is "ALL STAGE AUDITION CHECKS PASSED". Fictional users only.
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
create table public.profiles (user_id uuid primary key, username text, full_name text, avatar_url text);
-- The existing call_transcripts columns the review reads (as in the generated legacy types), before the new column is added.
create table public.call_transcripts (id uuid primary key default gen_random_uuid(), call_kind text not null, call_id uuid not null, recording_id text, duration_seconds int,
  status text not null default 'pending', created_by uuid, created_at timestamptz not null default now());
create function public.update_updated_at_column() returns trigger language plpgsql as $$ begin new.updated_at = now(); return new; end $$;
create publication supabase_realtime;
-- The REAL stage tables and policies, exactly as shipped.
\i supabase/migrations/20260517145121_0a7c99cf-d501-41aa-94c7-c49e14f52bc1.sql
\i supabase/migrations/20261216110000_stage_audition_review.sql
\i supabase/migrations/20261216110000_stage_audition_review.sql

create or replace function pg_temp.assert(cond boolean, msg text) returns void language plpgsql as $$ begin if cond is not true then raise exception 'FAILED: %', msg; end if; end $$;
create or replace function pg_temp.mkuser(n int, uname text default null) returns uuid language plpgsql as $$
declare u uuid := ('00000000-0000-0000-0000-' || lpad(n::text, 12, '0'))::uuid;
begin insert into auth.users values (u) on conflict do nothing; insert into public.profiles values (u, coalesce(uname, 'user' || n), 'Person ' || n, null) on conflict do nothing; return u; end $$;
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

do $$
declare
  host uuid := pg_temp.mkuser(1, 'host'); other_host uuid := pg_temp.mkuser(2, 'otherhost');
  ann uuid := pg_temp.mkuser(11, 'ann'); ben uuid := pg_temp.mkuser(12, 'ben'); cy uuid := pg_temp.mkuser(13, 'cy'); stranger uuid := pg_temp.mkuser(99, 'stranger');
  st uuid; st2 uuid; st_off uuid; t_ann uuid; t_ben uuid; t_cy uuid; r jsonb; q jsonb; rs timestamptz := '2026-12-20 18:00:00+00'; nid uuid; n int; ts1 timestamptz;
begin
  insert into public.curated_stages (host_user_id, type, title, starts_at, status, recording_enabled, review_enabled) values (host, 'scout', 'Scout night', rs, 'live', true, true) returning id into st;
  insert into public.curated_stages (host_user_id, type, title, starts_at, status, recording_enabled, review_enabled) values (other_host, 'showcase', 'Other stage', rs, 'ended', true, true) returning id into st2;
  insert into public.curated_stages (host_user_id, type, title, starts_at, status, recording_enabled, review_enabled) values (host, 'scout', 'Not reviewed', rs, 'scheduled', true, false) returning id into st_off;
  insert into public.curated_stage_turns (stage_id, applicant_user_id, started_at, ended_at, outcome, host_note) values (st, ann, rs + interval '5 minutes', rs + interval '7 minutes', 'followup', 'PRIVATE: loved her tone') returning id into t_ann;
  insert into public.curated_stage_turns (stage_id, applicant_user_id, started_at, ended_at) values (st, ben, rs + interval '10 minutes', rs + interval '12 minutes 30 seconds') returning id into t_ben;
  insert into public.curated_stage_turns (stage_id, applicant_user_id, started_at, ended_at) values (st, cy, rs + interval '20 minutes', rs + interval '22 minutes') returning id into t_cy;

  -- ===== P12: a candidate no longer reads the host's private note and outcome =====
  perform pg_temp.assert(pg_temp.as_q(ann, 'authenticated', 'select count(*)::text from public.curated_stage_turns') = '0', 'P12: a candidate reads no turn row, not even their own');
  perform pg_temp.assert(pg_temp.as_q(host, 'authenticated', 'select count(*)::text from public.curated_stage_turns') = '3', 'P12: the host still reads the turns of their stage');
  perform pg_temp.assert(pg_temp.as_q(other_host, 'authenticated', 'select count(*)::text from public.curated_stage_turns') = '0', 'another host reads nothing of this stage');
  perform pg_temp.as_run(ann, 'authenticated', format($q$update public.curated_stage_turns set host_note = 'tampered', outcome = 'co_sign' where id = %L$q$, t_ann));
  perform pg_temp.assert((select host_note = 'PRIVATE: loved her tone' and outcome = 'followup' from public.curated_stage_turns where id = t_ann), 'a candidate cannot change a turn either');
  perform pg_temp.assert(not exists (select 1 from pg_policies where tablename = 'curated_stage_turns' and policyname = 'Host or applicant can view turn'), 'the applicant policy is gone');

  -- ===== nobody reaches the audition tables except through the policies and functions =====
  perform pg_temp.expect_fail_as(null, 'anon', 'select * from public.stage_audition_reviews', 'permission denied');
  perform pg_temp.expect_fail_as(host, 'authenticated', format($q$insert into public.stage_audition_reviews (stage_id, turn_id, candidate_user_id) values (%L, %L, %L)$q$, st, t_ann, ann), 'permission denied');
  perform pg_temp.expect_fail_as(host, 'authenticated', $q$update public.stage_audition_rubrics set criteria = array['x']$q$, 'permission denied');
  perform pg_temp.expect_fail_as(host, 'authenticated', $q$delete from public.stage_audition_notes$q$, 'permission denied');
  perform pg_temp.expect_fail_as(null, 'anon', format($q$select public.stage_audition_queue(%L)$q$, st), 'permission denied');
  perform pg_temp.expect_fail_as(null, 'service_role', format($q$select public.stage_audition_queue(%L)$q$, st), 'permission denied');

  -- ===== consent: recorded by the candidate, append-only, only for a stage that is recorded and reviewed =====
  perform pg_temp.expect_fail_as(ann, 'authenticated', format($q$select public.stage_audition_accept_consent(%L, 'v1')$q$, st_off), 'sa_not_reviewed');
  perform pg_temp.expect_fail_as(ann, 'authenticated', format($q$select public.stage_audition_accept_consent(%L, 'Bad Version!')$q$, st), 'sa_bad_version');
  perform pg_temp.expect_fail_as(null, 'authenticated', format($q$select public.stage_audition_accept_consent(%L, 'v1')$q$, st), 'sa_not_signed_in');
  r := pg_temp.as_q(ann, 'authenticated', format($q$select public.stage_audition_accept_consent(%L, 'recorded-and-reviewed.v1')::text$q$, st))::jsonb;
  ts1 := (r ->> 'accepted_at')::timestamptz;
  r := pg_temp.as_q(ann, 'authenticated', format($q$select public.stage_audition_accept_consent(%L, 'recorded-and-reviewed.v2')::text$q$, st))::jsonb;
  perform pg_temp.assert((r ->> 'accepted_at')::timestamptz = ts1 and (select wording_version from public.stage_audition_consents where user_id = ann) = 'recorded-and-reviewed.v1', 'a second acceptance changes nothing: the first record stands');
  perform pg_temp.expect_fail_as(ann, 'authenticated', $q$update public.stage_audition_consents set wording_version = 'x'$q$, 'permission denied');
  perform pg_temp.expect_fail_as(ann, 'authenticated', $q$delete from public.stage_audition_consents$q$, 'permission denied');
  perform pg_temp.assert(pg_temp.as_q(ben, 'authenticated', 'select count(*)::text from public.stage_audition_consents') = '0', 'a candidate reads only their own consent');
  perform pg_temp.assert(pg_temp.as_q(host, 'authenticated', 'select count(*)::text from public.stage_audition_consents') = '1', 'the host reads the consents of their stage');
  perform pg_temp.assert(pg_temp.as_q(other_host, 'authenticated', 'select count(*)::text from public.stage_audition_consents') = '0', 'another host reads none');

  -- ===== the rubric: host only, 1 to 6 distinct criteria =====
  perform pg_temp.expect_fail_as(ann, 'authenticated', format($q$select public.stage_audition_set_rubric(%L, array['A'])$q$, st), 'sa_not_host');
  perform pg_temp.expect_fail_as(other_host, 'authenticated', format($q$select public.stage_audition_set_rubric(%L, array['A'])$q$, st), 'sa_not_host');
  perform pg_temp.expect_fail_as(host, 'authenticated', format($q$select public.stage_audition_set_rubric(%L, array['A','B','C','D','E','F','G'])$q$, st), 'sa_bad_rubric');
  perform pg_temp.expect_fail_as(host, 'authenticated', format($q$select public.stage_audition_set_rubric(%L, array['A','a'])$q$, st), 'sa_bad_rubric');
  perform pg_temp.expect_fail_as(host, 'authenticated', format($q$select public.stage_audition_set_rubric(%L, array['  '])$q$, st), 'sa_bad_rubric');
  perform pg_temp.expect_fail_as(host, 'authenticated', format($q$select public.stage_audition_set_rubric(%L, array[]::text[])$q$, st), 'sa_bad_rubric');
  q := pg_temp.as_q(host, 'authenticated', format($q$select public.stage_audition_queue(%L)::text$q$, st))::jsonb;
  perform pg_temp.assert(q -> 'criteria' = '["Craft","Presence","Fit","Reliability"]'::jsonb, 'the default rubric has four criteria');
  perform pg_temp.as_q(host, 'authenticated', format($q$select public.stage_audition_set_rubric(%L, array['Voice','Stage presence','Originality'])::text$q$, st));

  -- ===== the queue: host only; one row per turn; honest about what it cannot know =====
  perform pg_temp.expect_fail_as(ann, 'authenticated', format($q$select public.stage_audition_queue(%L)$q$, st), 'sa_not_host');
  perform pg_temp.expect_fail_as(other_host, 'authenticated', format($q$select public.stage_audition_queue(%L)$q$, st), 'sa_not_host');
  q := pg_temp.as_q(host, 'authenticated', format($q$select public.stage_audition_queue(%L)::text$q$, st))::jsonb;
  perform pg_temp.assert(q -> 'criteria' = '["Voice","Stage presence","Originality"]'::jsonb and jsonb_array_length(q -> 'rows') = 3, 'three candidates, the host''s rubric');
  perform pg_temp.assert((select array_agg(x ->> 'username' order by ord) from jsonb_array_elements(q -> 'rows') with ordinality t(x, ord)) = array['ann', 'ben', 'cy'], 'in the order they went on');
  perform pg_temp.assert((q #> '{rows,0,offset_seconds}') = 'null'::jsonb and (q #> '{rows,0,transcript_id}') = 'null'::jsonb, 'with no known recording start, the position is unknown, never guessed');
  perform pg_temp.assert((q ->> 'recordings_without_start_time')::int = 0, 'no recording yet');
  perform pg_temp.assert((q #>> '{rows,0,consent}') = 'true' and (q #>> '{rows,1,consent}') = 'false', 'consent is shown per candidate');
  perform pg_temp.assert((q #>> '{rows,0,length_seconds}')::int = 120 and (q #>> '{rows,1,length_seconds}')::int = 150, 'turn lengths');
  perform pg_temp.assert((q #>> '{rows,0,decision}') = 'undecided' and (q #>> '{rows,0,rated_count}')::int = 0, 'everyone starts undecided and unrated');

  -- a recording whose start is known: positions inside it; recordings of other stages and later starts are not used
  insert into public.call_transcripts (call_kind, call_id, duration_seconds, created_by) values ('curated_stage', st, 3600, host) returning id into nid;
  q := pg_temp.as_q(host, 'authenticated', format($q$select public.stage_audition_queue(%L)::text$q$, st))::jsonb;
  perform pg_temp.assert((q ->> 'recordings_without_start_time')::int = 1 and (q #> '{rows,0,offset_seconds}') = 'null'::jsonb, 'a recording without a start time is counted and still gives no position');
  update public.call_transcripts set recording_started_at = rs where id = nid;
  insert into public.call_transcripts (call_kind, call_id, duration_seconds, recording_started_at, created_by) values ('curated_stage', st2, 3600, rs, other_host);
  insert into public.call_transcripts (call_kind, call_id, duration_seconds, recording_started_at, created_by) values ('curated_stage', st, 60, rs + interval '3 hours', host);
  q := pg_temp.as_q(host, 'authenticated', format($q$select public.stage_audition_queue(%L)::text$q$, st))::jsonb;
  perform pg_temp.assert((select array_agg((x ->> 'offset_seconds')::int order by ord) from jsonb_array_elements(q -> 'rows') with ordinality t(x, ord)) = array[300, 600, 1200], 'positions: 5, 10 and 20 minutes into the recording');
  perform pg_temp.assert((q #>> '{rows,0,transcript_id}')::uuid = nid and (q #>> '{rows,0,recording_status}') = 'pending', 'each row names the recording it is in');

  -- ===== ratings and decision: partial, validated, host only =====
  perform pg_temp.expect_fail_as(ann, 'authenticated', format($q$select public.stage_audition_save_review(%L, 'shortlist')$q$, t_ann), 'sa_not_host');
  perform pg_temp.expect_fail_as(other_host, 'authenticated', format($q$select public.stage_audition_save_review(%L, 'shortlist')$q$, t_ann), 'sa_not_host');
  perform pg_temp.expect_fail_as(host, 'authenticated', format($q$select public.stage_audition_save_review(%L, 'maybe')$q$, t_ann), 'sa_bad_decision');
  perform pg_temp.expect_fail_as(host, 'authenticated', format($q$select public.stage_audition_save_review(%L, null, '{"1": 6}')$q$, t_ann), 'sa_bad_scores');
  perform pg_temp.expect_fail_as(host, 'authenticated', format($q$select public.stage_audition_save_review(%L, null, '{"1": 0}')$q$, t_ann), 'sa_bad_scores');
  perform pg_temp.expect_fail_as(host, 'authenticated', format($q$select public.stage_audition_save_review(%L, null, '{"1": 3.5}')$q$, t_ann), 'sa_bad_scores');
  perform pg_temp.expect_fail_as(host, 'authenticated', format($q$select public.stage_audition_save_review(%L, null, '{"4": 3}')$q$, t_ann), 'sa_bad_scores');
  perform pg_temp.expect_fail_as(host, 'authenticated', format($q$select public.stage_audition_save_review(%L, null, '{"1": "5"}')$q$, t_ann), 'sa_bad_scores');
  perform pg_temp.expect_fail_as(host, 'authenticated', format($q$select public.stage_audition_save_review(%L, null, '[1,2]')$q$, t_ann), 'sa_bad_scores');
  perform pg_temp.assert(not exists (select 1 from public.stage_audition_reviews where turn_id = t_ann and scores <> '{}'::jsonb), 'a refused rating wrote nothing');
  r := pg_temp.as_q(host, 'authenticated', format($q$select public.stage_audition_save_review(%L, 'shortlist', '{"1": 5, "2": 4}')::text$q$, t_ann))::jsonb;
  perform pg_temp.assert(r ->> 'decision' = 'shortlist' and r -> 'scores' = '{"1": 5, "2": 4}'::jsonb and r ->> 'decided_at' is not null, 'decision and partial ratings saved');
  r := pg_temp.as_q(host, 'authenticated', format($q$select public.stage_audition_save_review(%L, null, '{"3": 2, "2": null}')::text$q$, t_ann))::jsonb;
  perform pg_temp.assert(r ->> 'decision' = 'shortlist' and r -> 'scores' = '{"1": 5, "3": 2}'::jsonb, 'scores merge, null clears one, a null decision keeps the decision');
  q := pg_temp.as_q(host, 'authenticated', format($q$select public.stage_audition_queue(%L)::text$q$, st))::jsonb;
  perform pg_temp.assert((q #>> '{rows,0,total}')::int = 7 and (q #>> '{rows,0,rated_count}')::int = 2 and (q #>> '{rows,1,rated_count}')::int = 0, 'an unrated criterion is "not rated": it is not counted as zero');
  perform pg_temp.assert((q ->> 'rubric_locked')::boolean, 'the rubric locks once ratings exist');
  perform pg_temp.expect_fail_as(host, 'authenticated', format($q$select public.stage_audition_set_rubric(%L, array['New'])$q$, st), 'sa_rubric_locked');
  perform pg_temp.as_q(host, 'authenticated', format($q$select public.stage_audition_save_review(%L, 'pass', '{"1": 2}')::text$q$, t_ben));
  perform pg_temp.as_q(host, 'authenticated', format($q$select public.stage_audition_save_review(%L, 'shortlist')::text$q$, t_cy));
  perform pg_temp.as_q(host, 'authenticated', format($q$select public.stage_audition_save_review(%L, 'undecided')::text$q$, t_cy));
  perform pg_temp.assert((select decided_at is null and decision = 'undecided' from public.stage_audition_reviews where turn_id = t_cy), 'going back to undecided clears the decision time');

  -- ===== timestamped private notes =====
  perform pg_temp.expect_fail_as(ann, 'authenticated', format($q$select public.stage_audition_add_note(%L, 10, 'x')$q$, t_ann), 'sa_not_host');
  perform pg_temp.expect_fail_as(host, 'authenticated', format($q$select public.stage_audition_add_note(%L, 10, '   ')$q$, t_ann), 'sa_bad_note');
  perform pg_temp.expect_fail_as(host, 'authenticated', format($q$select public.stage_audition_add_note(%L, 10, %L)$q$, t_ann, repeat('x', 501)), 'sa_bad_note');
  perform pg_temp.expect_fail_as(host, 'authenticated', format($q$select public.stage_audition_add_note(%L, -1, 'x')$q$, t_ann), 'sa_bad_note');
  perform pg_temp.expect_fail_as(host, 'authenticated', format($q$select public.stage_audition_add_note(%L, 86401, 'x')$q$, t_ann), 'sa_bad_note');
  perform pg_temp.as_q(host, 'authenticated', format($q$select public.stage_audition_add_note(%L, 95, 'Second note, later in the turn')::text$q$, t_ann));
  r := pg_temp.as_q(host, 'authenticated', format($q$select public.stage_audition_add_note(%L, 12, 'Warm opening, a little flat on the bridge')::text$q$, t_ann))::jsonb;
  nid := (r ->> 'id')::uuid;
  q := pg_temp.as_q(host, 'authenticated', format($q$select public.stage_audition_queue(%L)::text$q$, st))::jsonb;
  perform pg_temp.assert((select array_agg((x ->> 'at_seconds')::int) from jsonb_array_elements(q #> '{rows,0,notes}') x) = array[12, 95], 'notes come back in recording order');
  perform pg_temp.expect_fail_as(other_host, 'authenticated', format($q$select public.stage_audition_delete_note(%L)$q$, nid), 'sa_not_host');
  perform pg_temp.expect_fail_as(ann, 'authenticated', format($q$select public.stage_audition_delete_note(%L)$q$, nid), 'sa_not_host');
  perform pg_temp.as_q(host, 'authenticated', format($q$select public.stage_audition_delete_note(%L)::text$q$, nid));
  perform pg_temp.assert((select count(*) from public.stage_audition_notes) = 1, 'the note is deleted');
  perform pg_temp.assert(pg_temp.as_q(ann, 'authenticated', 'select count(*)::text from public.stage_audition_notes') = '0' and pg_temp.as_q(ann, 'authenticated', 'select count(*)::text from public.stage_audition_reviews') = '0', 'a candidate reads no note and no review, including their own');
  perform pg_temp.assert(pg_temp.as_q(other_host, 'authenticated', 'select count(*)::text from public.stage_audition_reviews') = '0', 'another host reads no review of this stage');

  -- ===== release: the only thing a candidate can ever learn =====
  perform pg_temp.assert(pg_temp.as_q(ann, 'authenticated', format($q$select coalesce(public.stage_audition_my_result(%L)::text, 'none')$q$, st)) = 'none', 'nothing released: the candidate learns nothing, not even that a review exists');
  perform pg_temp.expect_fail_as(ann, 'authenticated', format($q$select public.stage_audition_release(%L, 'shortlisted')$q$, t_ann), 'sa_not_host');
  perform pg_temp.expect_fail_as(host, 'authenticated', format($q$select public.stage_audition_release(%L, 'winner')$q$, t_ann), 'sa_bad_label');
  perform pg_temp.expect_fail_as(host, 'authenticated', format($q$select public.stage_audition_release(%L, 'not_this_time')$q$, t_ann), 'sa_label_mismatch');
  perform pg_temp.expect_fail_as(host, 'authenticated', format($q$select public.stage_audition_release(%L, 'shortlisted')$q$, t_cy), 'sa_label_mismatch');
  r := pg_temp.as_q(host, 'authenticated', format($q$select public.stage_audition_release(%L, 'shortlisted')::text$q$, t_ann))::jsonb;
  perform pg_temp.assert(r ->> 'released_label' = 'shortlisted', 'the host released one fixed label');
  r := pg_temp.as_q(ann, 'authenticated', format($q$select public.stage_audition_my_result(%L)::text$q$, st))::jsonb;
  perform pg_temp.assert(r ->> 'result' = 'shortlisted' and (select count(*) from jsonb_object_keys(r)) = 3, 'the candidate gets the label and the time, and nothing else');
  perform pg_temp.assert(r::text !~* 'score|note|decision|PRIVATE|loved|Warm|Second', 'no score, note or private text in what the candidate reads');
  perform pg_temp.assert(pg_temp.as_q(ben, 'authenticated', format($q$select coalesce(public.stage_audition_my_result(%L)::text, 'none')$q$, st)) = 'none', 'another candidate sees nothing of it');
  perform pg_temp.assert(pg_temp.as_q(stranger, 'authenticated', format($q$select coalesce(public.stage_audition_my_result(%L)::text, 'none')$q$, st)) = 'none', 'a stranger sees nothing');
  perform pg_temp.expect_fail_as(host, 'authenticated', format($q$select public.stage_audition_save_review(%L, 'pass')$q$, t_ann), 'sa_release_conflict');
  perform pg_temp.as_q(host, 'authenticated', format($q$select public.stage_audition_release(%L, null)::text$q$, t_ann));
  perform pg_temp.assert(pg_temp.as_q(ann, 'authenticated', format($q$select coalesce(public.stage_audition_my_result(%L)::text, 'none')$q$, st)) = 'none', 'taking it back hides it again');
  perform pg_temp.as_q(host, 'authenticated', format($q$select public.stage_audition_save_review(%L, 'pass')::text$q$, t_ann));
  perform pg_temp.as_q(host, 'authenticated', format($q$select public.stage_audition_release(%L, 'not_this_time')::text$q$, t_ann));
  perform pg_temp.assert((pg_temp.as_q(ann, 'authenticated', format($q$select public.stage_audition_my_result(%L)::text$q$, st))::jsonb ->> 'result') = 'not_this_time', 'a pass can be released as "not this time"');

  -- ===== no side effects: the live turn record is untouched by any review action =====
  perform pg_temp.assert((select host_note = 'PRIVATE: loved her tone' and outcome = 'followup' from public.curated_stage_turns where id = t_ann), 'reviewing never changes a turn''s outcome or note');
  perform pg_temp.assert((select count(*) from public.curated_stage_turns) = 3, 'and creates no turn');
end $$;

\echo 'ALL STAGE AUDITION CHECKS PASSED'
