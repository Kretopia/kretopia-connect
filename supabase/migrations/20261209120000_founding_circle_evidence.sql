-- REVIEW FILE: not applied anywhere. Founding Circle pilot, Step 3: mission evidence recording.
-- Paste AFTER 20261209100000_founding_circle_core.sql and 20261209110000_founding_circle_review.sql. Legacy production backend: manual paste.
-- Adds: fc_sync_evidence (a candidate for their own application, or staff), fc_sync_all_evidence (staff), fc_record_manual_evidence and
-- fc_review_evidence (staff). Evidence is READ from existing records and POINTS at them (source_table, source_id); no existing table is
-- written, no trigger is added to one, and sign-ins and clicks are never read. Every call is idempotent: the same event is never recorded
-- twice, and a repeat never changes a status a reviewer set. Flags are only ever added, never removed.
--
-- WHAT IS READ (all by exact column, from the generated legacy types; the PRECHECK proves the live database has them):
--   credits (identity: work records; commitment)            credit_evidence kind endorsement/vouch, status confirmed (Co-Signs, both directions)
--   connections status accepted (connection; commitment)    applications (commitment)
--   projects, project_collaborators, milestones (collaborator impact mission, commitment)
-- NOT AUTOMATIC (a reviewer enters these by hand with fc_record_manual_evidence): peer critique, Pioneer, Community Builder,
-- Opportunity Maker, Professional. Opportunity Seeker, Connector and Ambassador stay closed by the rules and record nothing.
--
-- PRECHECK (every row must say true):
--   select to_regclass('public.fc_mission_evidence') is not null as step1, to_regprocedure('public.fc_decide_mission(uuid,text,text,text)') is not null as step2;
--   select t.table_name, bool_and(c.column_name is not null) as all_columns_present from (values
--     ('credits', array['id','user_id','created_at','verification_status','verification_url','source_url','url','verified_by_user_id','verified_by_name']),
--     ('credit_evidence', array['credit_id','kind','status','actor_user_id','created_at','id']),
--     ('connections', array['id','user_id','connected_user_id','status','created_at']),
--     ('applications', array['id','applicant_id','created_at']),
--     ('projects', array['id','created_by','created_at']),
--     ('project_collaborators', array['id','project_id','user_id','status','accepted_at','invited_by']),
--     ('milestones', array['id','project_id','created_by','created_at'])) as t(table_name, cols)
--     cross join lateral unnest(t.cols) as want(col)
--     left join information_schema.columns c on c.table_schema = 'public' and c.table_name = t.table_name and c.column_name = want.col
--     group by t.table_name order by 1;                                                    -- all_columns_present = true on all seven rows
--   select exists (select 1 from information_schema.columns where table_schema = 'auth' and table_name = 'users' and column_name = 'email') as auth_email;   -- true
--
-- POSTCHECK:
--   select proname from pg_proc where proname in ('fc_sync_evidence','fc_sync_all_evidence','fc_record_manual_evidence','fc_review_evidence') order by 1;     -- four rows
--   select grantee, routine_name from information_schema.routine_privileges where routine_name like 'fc_%evidence%' and grantee in ('anon','public');         -- no rows
--
-- ROLLBACK (removes the functions only; evidence rows already written stay, they are records):
--   drop function if exists public.fc_sync_evidence(uuid), public.fc_sync_all_evidence(), public.fc_record_manual_evidence(uuid, text, text, text, text, text, boolean),
--     public.fc_review_evidence(uuid, text, text), public.fc__sync_evidence(uuid, uuid, text);

-- ── 1. The recorder (internal): reads the existing events for one candidate and inserts what is new ───────────────────────────────────
-- Window = accepted_at .. deadline_at (an extension moves the end). Existing legitimate records count for Identity; the new Co-Sign and the
-- weekly activity must fall inside the window, so a Co-Sign outside it is recorded as REJECTED with the reason, where the reviewer can see it.
create or replace function public.fc__sync_evidence(p_candidate uuid, p_actor uuid, p_actor_kind text) returns jsonb
language plpgsql security definer set search_path = public, pg_temp as $$
declare
  c public.fc_candidates; r jsonb; v_start timestamptz; v_end timestamptz; v_email text;
  v_new integer := 0; v_flagged integer := 0; v_by jsonb;
begin
  select * into c from public.fc_candidates where id = p_candidate;
  if not found then raise exception 'fc_not_found: no such candidate' using errcode = 'P0002'; end if;
  if c.state not in ('accepted', 'in_challenge', 'in_review') then
    raise exception 'fc_illegal_transition: evidence is recorded while the challenge or review is live, not in %', c.state using errcode = '22023'; end if;
  if c.user_id is null then raise exception 'fc_no_account: this candidate no longer has an account' using errcode = '22023'; end if;
  r := public.fc__rules(c.rules_version);
  v_start := c.accepted_at; v_end := c.deadline_at;
  select lower(btrim(u.email)) into v_email from auth.users u where u.id = c.user_id;

  with raw as (
    -- Identity: every work record the person has (existing legitimate records count), newest 50
    select 'identity'::text as mission, 'work_record'::text as event_type, 'credits'::text as source_table, cr.id::text as source_id, cr.user_id as actor_id,
           cr.created_at as occurred_at,
           case when cr.verification_status = 'verified' and ((cr.verified_by_user_id is not null and cr.verified_by_user_id <> cr.user_id) or cr.verified_by_name is not null) then 'externally_confirmed'
                when coalesce(nullif(btrim(cr.verification_url), ''), nullif(btrim(cr.source_url), ''), nullif(btrim(cr.url), '')) is not null then 'evidence_linked'
                else 'self_reported' end as evidence_status,
           null::text as review_reason, '{}'::text[] as flags
      from (select * from public.credits where user_id = c.user_id order by created_at desc limit 50) cr
    union all
    -- Commitment: the same work record, but only if it was added inside the window
    select 'commitment', 'commitment.work_record', 'credits', cr.id::text, cr.user_id, cr.created_at, 'evidence_linked', null, '{}'::text[]
      from (select * from public.credits where user_id = c.user_id and created_at between v_start and v_end order by created_at desc limit 50) cr
    union all
    -- Credibility: Co-Signs received on this person's own work records (confirmed endorsements and vouches), newest 100
    select 'credibility', 'cosign.received', coalesce(ce.source_table, 'credit_evidence'), coalesce(ce.source_id::text, ce.id::text), ce.actor_user_id, ce.created_at,
           case when s.is_self then 'rejected' when not s.in_window then 'rejected' when ce.actor_user_id is null then 'evidence_linked' else 'externally_confirmed' end,
           case when s.is_self then 'self_confirmation' when not s.in_window then 'outside_challenge_window' end,
           array_remove(array[
             case when s.is_self then 'self_confirmation' end,
             case when not s.in_window then 'outside_window' end,
             case when ce.actor_user_id is null then 'unauthenticated_confirmer' end,
             case when s.reciprocal and not s.is_self then 'reciprocal_pair' end,
             case when s.other_is_candidate and not s.is_self then 'both_candidates' end,
             case when s.repeat_confirmer and not s.is_self then 'repeat_confirmer' end], null)
      from (select e.* from public.credit_evidence e join public.credits k on k.id = e.credit_id
             where k.user_id = c.user_id and e.kind in ('endorsement', 'vouch') and e.status = 'confirmed' order by e.created_at desc limit 100) ce
      cross join lateral (select
          (ce.actor_user_id = c.user_id or (v_email is not null and exists (select 1 from auth.users u where u.id = ce.actor_user_id and lower(btrim(u.email)) = v_email))) as is_self,
          (ce.created_at between v_start and v_end) as in_window,
          exists (select 1 from public.credit_evidence g join public.credits gk on gk.id = g.credit_id
                   where g.actor_user_id = c.user_id and gk.user_id = ce.actor_user_id and g.kind in ('endorsement', 'vouch') and g.status = 'confirmed') as reciprocal,
          exists (select 1 from public.fc_candidates o where o.user_id = ce.actor_user_id and o.state in ('applied', 'waitlisted', 'invited', 'accepted', 'in_challenge', 'in_review', 'awarded')) as other_is_candidate,
          exists (select 1 from public.credit_evidence p join public.credits pk on pk.id = p.credit_id
                   where pk.user_id = c.user_id and p.actor_user_id = ce.actor_user_id and p.kind in ('endorsement', 'vouch') and p.status = 'confirmed'
                     and (p.created_at, p.id::text) < (ce.created_at, ce.id::text)) as repeat_confirmer) s
    union all
    -- Commitment: a Co-Sign received inside the window that is not a self-confirmation
    select 'commitment', 'commitment.cosign_received', coalesce(ce.source_table, 'credit_evidence'), coalesce(ce.source_id::text, ce.id::text), ce.actor_user_id, ce.created_at, 'evidence_linked', null, '{}'::text[]
      from public.credit_evidence ce join public.credits k on k.id = ce.credit_id
     where k.user_id = c.user_id and ce.kind in ('endorsement', 'vouch') and ce.status = 'confirmed' and ce.created_at between v_start and v_end
       and ce.actor_user_id is distinct from c.user_id
       and not (v_email is not null and exists (select 1 from auth.users u where u.id = ce.actor_user_id and lower(btrim(u.email)) = v_email))
    union all
    -- Connection and Commitment: a Co-Sign GIVEN to someone else inside the window
    select m.mission, m.event_type, coalesce(ce.source_table, 'credit_evidence'), coalesce(ce.source_id::text, ce.id::text), ce.actor_user_id, ce.created_at, 'evidence_linked', null,
           array_remove(array[
             case when exists (select 1 from public.credit_evidence g join public.credits gk on gk.id = g.credit_id
                                where g.actor_user_id = k.user_id and gk.user_id = c.user_id and g.kind in ('endorsement', 'vouch') and g.status = 'confirmed') then 'reciprocal_pair' end,
             case when exists (select 1 from public.fc_candidates o where o.user_id = k.user_id and o.state in ('applied', 'waitlisted', 'invited', 'accepted', 'in_challenge', 'in_review', 'awarded')) then 'both_candidates' end], null)
      from public.credit_evidence ce join public.credits k on k.id = ce.credit_id
      cross join (values ('connection', 'cosign.given'), ('commitment', 'commitment.cosign_given')) as m(mission, event_type)
     where ce.actor_user_id = c.user_id and k.user_id <> c.user_id and ce.kind in ('endorsement', 'vouch') and ce.status = 'confirmed' and ce.created_at between v_start and v_end
    union all
    -- Connection and Commitment: accepted connections made inside the window. A connection is stored as two rows, so one row per other person.
    select m.mission, m.event_type, 'connections', x.id::text, c.user_id, x.created_at, 'evidence_linked', null,
           case when exists (select 1 from public.fc_candidates o where o.user_id = x.other and o.state in ('applied', 'waitlisted', 'invited', 'accepted', 'in_challenge', 'in_review', 'awarded'))
                then array['both_candidates'] else '{}'::text[] end
      from (select distinct on (other) * from (
              select cn.id, cn.created_at, case when cn.user_id = c.user_id then cn.connected_user_id else cn.user_id end as other
                from public.connections cn
               where cn.status = 'accepted' and (cn.user_id = c.user_id or cn.connected_user_id = c.user_id) and cn.user_id <> cn.connected_user_id
                 and cn.created_at between v_start and v_end) q order by other, created_at, id) x
      cross join (values ('connection', 'connection.accepted'), ('commitment', 'commitment.connection')) as m(mission, event_type)
    union all
    -- Commitment: an application submitted inside the window
    select 'commitment', 'commitment.application', 'applications', a.id::text, a.applicant_id, a.created_at, 'evidence_linked', null, '{}'::text[]
      from (select * from public.applications where applicant_id = c.user_id and created_at between v_start and v_end order by created_at desc limit 50) a
    union all
    -- Collaborator (an open impact mission): a Studio project created or joined inside the window, and its documented milestones
    select 'collaborator', 'project.created', 'projects', p.id::text, p.created_by, p.created_at, 'self_reported', null, '{}'::text[]
      from public.projects p where p.created_by = c.user_id and p.created_at between v_start and v_end
    union all
    select 'collaborator', 'project.joined', 'project_collaborators', pc.id::text, pc.user_id, coalesce(pc.accepted_at, pc.created_at), 'evidence_linked', null, '{}'::text[]
      from public.project_collaborators pc
     where pc.user_id = c.user_id and pc.status = 'accepted' and pc.invited_by is distinct from c.user_id and coalesce(pc.accepted_at, pc.created_at) between v_start and v_end
    union all
    select 'collaborator', 'project.milestone', 'milestones', ms.id::text, ms.created_by, ms.created_at, 'evidence_linked', null, '{}'::text[]
      from public.milestones ms
     where ms.created_at between v_start and v_end
       and (ms.project_id in (select p.id from public.projects p where p.created_by = c.user_id)
            or ms.project_id in (select pc.project_id from public.project_collaborators pc where pc.user_id = c.user_id and pc.status = 'accepted'))
    union all
    -- Commitment: a project milestone this person documented inside the window
    select 'commitment', 'commitment.milestone', 'milestones', ms.id::text, ms.created_by, ms.created_at, 'evidence_linked', null, '{}'::text[]
      from public.milestones ms where ms.created_by = c.user_id and ms.created_at between v_start and v_end
  ), wanted as (
    -- Only missions the rules know about: a core mission, or an impact mission marked open. Closed missions record nothing.
    select distinct on (idem) * from (select raw.*, raw.mission || ':' || raw.event_type || ':' || raw.source_table || ':' || raw.source_id as idem from raw) d
     where d.source_id is not null and d.occurred_at is not null
       and ((r -> 'core_missions') ? d.mission or coalesce(r #>> array['impact_missions', d.mission, 'open'], 'false') = 'true')
     order by idem
  ), ins as (
    insert into public.fc_mission_evidence as e (candidate_id, mission_id, event_type, source_table, source_id, actor_id, occurred_at, evidence_status, review_reason, flags, idempotency_key)
    select c.id, w.mission, w.event_type, w.source_table, w.source_id, w.actor_id, w.occurred_at, w.evidence_status, w.review_reason,
           (select coalesce(array_agg(f order by f), '{}') from unnest(w.flags) f), w.idem from wanted w
    on conflict (candidate_id, idempotency_key) do update
      set flags = (select coalesce(array_agg(distinct f order by f), '{}') from unnest(e.flags || excluded.flags) f)
      where not (e.flags @> excluded.flags)
    returning e.mission_id, (xmax = 0) as inserted
  )
  select count(*) filter (where inserted), count(*) filter (where not inserted),
         (select coalesce(jsonb_object_agg(z.m, z.n), '{}'::jsonb) from (select mission_id as m, count(*) as n from ins where inserted group by mission_id) z)
    into v_new, v_flagged, v_by from ins;

  if v_new > 0 or v_flagged > 0 then
    perform public.fc__audit(c.id, p_actor_kind, 'evidence_synced', c.state, p_actor, c.state, null,
      jsonb_build_object('recorded', v_new, 'flags_added_to', v_flagged, 'by_mission', v_by));
  end if;
  return jsonb_build_object('ok', true, 'candidate_id', c.id, 'recorded', v_new, 'flags_added_to', v_flagged);
end $$;

-- ── 2. Entry points ─────────────────────────────────────────────────────────────────────────────────────────────────────────────────
-- A candidate refreshes their own record; staff refresh anyone's. Nothing here can lower or raise a status: it only records what exists.
create or replace function public.fc_sync_evidence(p_candidate uuid) returns jsonb
language plpgsql security definer set search_path = public, pg_temp as $$
declare me uuid := public.fc__me(); v_staff boolean := public.fc_is_staff(me);
begin
  if not v_staff and not exists (select 1 from public.fc_candidates where id = p_candidate and user_id = me) then
    raise exception 'fc_not_yours: this is not your application' using errcode = '42501'; end if;
  return public.fc__sync_evidence(p_candidate, me, case when v_staff then 'staff' else 'candidate' end);
end $$;

create or replace function public.fc_sync_all_evidence() returns jsonb
language plpgsql security definer set search_path = public, pg_temp as $$
declare me uuid := public.fc__require_staff(); r record; v_total integer := 0; v_cands integer := 0; v_res jsonb;
begin
  for r in select id from public.fc_candidates where state in ('accepted', 'in_challenge', 'in_review') and user_id is not null order by applied_at loop
    v_res := public.fc__sync_evidence(r.id, me, 'staff');
    v_total := v_total + (v_res ->> 'recorded')::int; v_cands := v_cands + 1;
  end loop;
  return jsonb_build_object('ok', true, 'candidates', v_cands, 'recorded', v_total);
end $$;

-- ── 3. Evidence a reviewer enters by hand (peer critique, Pioneer, Community Builder, Opportunity Maker, Professional, anything else) ──
-- It is stored beside the automatic evidence, with no source record, the reviewer's name, and the reason they gave. It cannot be entered for a mission
-- the rules have closed, and "externally confirmed" needs a source (a link or a record reference) to point at.
create or replace function public.fc_record_manual_evidence(p_candidate uuid, p_mission text, p_event_type text, p_status text, p_note text,
                                                            p_source text default null, p_related_party boolean default false) returns jsonb
language plpgsql security definer set search_path = public, pg_temp as $$
declare me uuid := public.fc__require_staff(); c public.fc_candidates; r jsonb; v_id uuid;
begin
  select * into c from public.fc_candidates where id = p_candidate for update;
  if not found then raise exception 'fc_not_found: no such candidate' using errcode = 'P0002'; end if;
  if c.state not in ('accepted', 'in_challenge', 'in_review') then
    raise exception 'fc_illegal_transition: evidence is recorded while the challenge or review is live, not in %', c.state using errcode = '22023'; end if;
  r := public.fc__rules(c.rules_version);
  if not (((r -> 'core_missions') ? p_mission) or coalesce(r #>> array['impact_missions', p_mission, 'open'], 'false') = 'true') then
    raise exception 'fc_unknown_mission: % is not a core mission or an open impact mission', p_mission using errcode = '22023'; end if;
  if p_event_type is null or p_event_type !~ '^[a-z_.]{3,60}$' then raise exception 'fc_bad_event: lower-case letters, dots and underscores, 3 to 60 characters' using errcode = '22023'; end if;
  if p_status not in ('self_reported', 'evidence_linked', 'externally_confirmed') then raise exception 'fc_bad_status: self_reported, evidence_linked or externally_confirmed' using errcode = '22023'; end if;
  if length(btrim(coalesce(p_note, ''))) < 3 then raise exception 'fc_reason_required: say what this evidence is and how you checked it' using errcode = '22023'; end if;
  if p_status <> 'self_reported' and length(btrim(coalesce(p_source, ''))) = 0 then
    raise exception 'fc_source_required: linked or confirmed evidence needs a link or record to point at' using errcode = '22023'; end if;
  if c.appeal_contact_id is not null and me = c.appeal_contact_id then
    raise exception 'fc_appeal_contact_conflict: the appeal contact cannot make this decision' using errcode = '42501'; end if;
  insert into public.fc_mission_evidence (candidate_id, mission_id, event_type, source_table, source_id, actor_id, occurred_at, evidence_status, review_reason, reviewer_id, reviewed_at,
                                          related_party, idempotency_key)
  values (c.id, p_mission, p_event_type, null, nullif(btrim(p_source), ''), me, now(), p_status, btrim(p_note), me, now(), coalesce(p_related_party, false),
          'manual:' || gen_random_uuid()::text)
  returning id into v_id;
  perform public.fc__audit(c.id, 'staff', 'evidence_manual', c.state, me, c.state, btrim(p_note),
    jsonb_build_object('evidence_id', v_id, 'mission_id', p_mission, 'event_type', p_event_type, 'status', p_status, 'related_party', coalesce(p_related_party, false)));
  return jsonb_build_object('ok', true, 'evidence_id', v_id);
end $$;

-- ── 4. A reviewer's call on one piece of evidence: confirm it, link it, or reject it with the reason ─────────────────────────────────────
-- Only status, reason and the reviewer change. The record it points at is never touched. A later automatic refresh never overwrites this.
create or replace function public.fc_review_evidence(p_evidence uuid, p_status text, p_reason text) returns jsonb
language plpgsql security definer set search_path = public, pg_temp as $$
declare me uuid := public.fc__require_staff(); e public.fc_mission_evidence; c public.fc_candidates; v_old text;
begin
  select * into e from public.fc_mission_evidence where id = p_evidence for update;
  if not found then raise exception 'fc_not_found: no such evidence' using errcode = 'P0002'; end if;
  select * into c from public.fc_candidates where id = e.candidate_id for update;
  if c.state not in ('accepted', 'in_challenge', 'in_review') then
    raise exception 'fc_illegal_transition: evidence is reviewed while the challenge or review is live, not in %', c.state using errcode = '22023'; end if;
  if p_status not in ('self_reported', 'evidence_linked', 'externally_confirmed', 'rejected') then raise exception 'fc_bad_status: self_reported, evidence_linked, externally_confirmed or rejected' using errcode = '22023'; end if;
  if length(btrim(coalesce(p_reason, ''))) < 3 then raise exception 'fc_reason_required: a review is recorded with its reason' using errcode = '22023'; end if;
  if c.appeal_contact_id is not null and me = c.appeal_contact_id then
    raise exception 'fc_appeal_contact_conflict: the appeal contact cannot make this decision' using errcode = '42501'; end if;
  v_old := e.evidence_status;
  update public.fc_mission_evidence set evidence_status = p_status, review_reason = btrim(p_reason), reviewer_id = me, reviewed_at = now() where id = e.id;
  perform public.fc__audit(c.id, 'staff', 'evidence_reviewed', c.state, me, c.state, btrim(p_reason),
    jsonb_build_object('evidence_id', e.id, 'mission_id', e.mission_id, 'event_type', e.event_type, 'from', v_old, 'to', p_status));
  return jsonb_build_object('ok', true, 'evidence_id', e.id, 'status', p_status);
end $$;

-- ── 5. Who may call what ────────────────────────────────────────────────────────────────────────────────────────────────────────────
revoke all on function public.fc__sync_evidence(uuid, uuid, text), public.fc_sync_evidence(uuid), public.fc_sync_all_evidence(),
  public.fc_record_manual_evidence(uuid, text, text, text, text, text, boolean), public.fc_review_evidence(uuid, text, text)
  from public, anon, authenticated, service_role;
grant execute on function public.fc_sync_evidence(uuid), public.fc_sync_all_evidence(), public.fc_record_manual_evidence(uuid, text, text, text, text, text, boolean),
  public.fc_review_evidence(uuid, text, text) to authenticated;
