-- REVIEW FILE: not applied anywhere. Kreto as Executive Producer, slice C5, proposal P9 (docs/ux/PROPOSALS.md, docs/product/KRETO_EXECUTIVE_PRODUCER.md 3.2).
-- Paste on the legacy production backend by hand (merging to main deploys nothing there). Purely additive: no existing object is renamed, altered or dropped.
--
-- WHAT IT ADDS: a way to measure whether Kreto's proposals are useful, without ever storing what they said.
--   1. kreto_proposal_events   : append-only, one row per thing that happened to a proposal (shown, opened, drafted, edited, accepted, dismissed, completed).
--                                Enumerated values and two numbers only: NO text, NO content, NO names, NO ids of other records. The owner can read their own
--                                rows; nobody can write or delete a row directly (the owner's rows go only with the account).
--   2. log_kreto_event(...)    : the ONE way a row is written (security definer, enums and numbers only, bounded per hour, repeated "shown" ignored).
--                                The 3-argument call the app already makes (p_kind, p_surface, p_event) keeps working; the new arguments are optional.
--   3. kreto_time_estimates    : a fixed "minutes saved per accepted proposal" table. Rows start UNAPPROVED; the report counts a kind only once an administrator
--                                has approved its figure (Jeff's table), and lists the accepted kinds it could not count, so a missing figure is never a silent zero.
--   4. kreto_usefulness_report : administrators only. Counts per kind and event, rates only where the denominator is not zero (null = not enough data), average
--                                edit ratio, Kreto approvals by status from orch_actions (so "completed" is what the orchestrator recorded, not a client claim), and the
--                                estimated minutes, labelled estimated.
--   5. kreto_approve_time_estimate(kind, minutes) : administrators only; stamps who approved and when.
--
-- NOT IN THIS SCRIPT (needs its own go): cost per run. That needs nullable run_id / profile / effort columns on ai_model_calls AND the function that writes the row to
-- send them (writing a column that does not exist would fail the call), so it is a separate, ordered change.
--
-- NOTHING HERE SENDS, CREATES OR CHANGES anything for anyone else. Measurement never blocks the screen: the app ignores a failed or missing call.
--
-- PRECHECK (all must be true):
--   select to_regclass('auth.users') is not null as users, to_regclass('public.orch_actions') is not null as orch_actions,
--          to_regprocedure('public.has_role(uuid, public.app_role)') is not null as has_role;                                                         -- all true
--   select to_regclass('public.kreto_proposal_events') is null as not_yet_applied;                                                                   -- true (re-pasting is safe either way)
--   select count(*) = 0 as no_other_log_function from pg_proc where proname = 'log_kreto_event' and pronargs <> 5;                                   -- true (the app's 3-argument call must resolve to the new one)
--
-- POSTCHECK:
--   select relname, relrowsecurity from pg_class where relname in ('kreto_proposal_events', 'kreto_time_estimates') order by 1;                       -- two true
--   select policyname, cmd from pg_policies where tablename in ('kreto_proposal_events', 'kreto_time_estimates');                                     -- one SELECT policy (owner) on events, none on estimates
--   select grantee, privilege_type from information_schema.role_table_grants where table_name = 'kreto_proposal_events' and grantee in ('anon', 'authenticated');   -- authenticated SELECT only
--   select proname from pg_proc where proname in ('log_kreto_event', 'kreto_usefulness_report', 'kreto_approve_time_estimate') order by 1;           -- three rows
--   select count(*) as seeded, count(*) filter (where approved_at is null) as unapproved from public.kreto_time_estimates;                            -- 8 and 8
--   -- as a signed-in user:  select public.log_kreto_event('passport_gap', 'kreto_page', 'shown');  -- true; select count(*) from public.kreto_proposal_events;   -- your own rows only
--   -- as an administrator:  select public.kreto_usefulness_report(30);
--
-- ROLLBACK (loses the measurements already collected):
--   drop function if exists public.kreto_approve_time_estimate(text, integer), public.kreto_usefulness_report(integer),
--     public.log_kreto_event(text, text, text, boolean, numeric);
--   drop table if exists public.kreto_time_estimates, public.kreto_proposal_events;

-- ── 1. The events ─────────────────────────────────────────────────────────────────────────────────────────────────────────────────
create table if not exists public.kreto_proposal_events (
  id            uuid primary key default gen_random_uuid(),
  user_id       uuid not null references auth.users(id) on delete cascade,
  kind          text not null check (kind in ('cosign_to_answer', 'enquiry_to_answer', 'session_soon', 'passport_gap', 'intent_step', 'ask_cosign', 'application_draft', 'collab_brief_draft')),
  surface       text not null check (surface in ('kreto_page', 'scout', 'collab_request')),
  event         text not null check (event in ('shown', 'opened', 'drafted', 'edited', 'accepted', 'dismissed', 'completed')),
  draft_changed boolean,                                                      -- null = not applicable or unknown; never defaulted to false
  edit_ratio    numeric(4, 3) check (edit_ratio is null or (edit_ratio >= 0 and edit_ratio <= 1)),   -- 0 = used as drafted, 1 = fully rewritten; computed in the browser
  created_at    timestamptz not null default now()
);
create index if not exists kreto_proposal_events_user_idx on public.kreto_proposal_events (user_id, created_at desc);
create index if not exists kreto_proposal_events_report_idx on public.kreto_proposal_events (created_at desc, kind, event);

alter table public.kreto_proposal_events enable row level security;
drop policy if exists "Owner reads own proposal events" on public.kreto_proposal_events;
create policy "Owner reads own proposal events" on public.kreto_proposal_events for select using (user_id = auth.uid());
-- No insert, update or delete policy and no such grant: every write goes through log_kreto_event.
revoke all on public.kreto_proposal_events from public, anon, authenticated, service_role;
grant select on public.kreto_proposal_events to authenticated, service_role;

-- ── 2. The one write path ─────────────────────────────────────────────────────────────────────────────────────────────────────────
create or replace function public.log_kreto_event(
  p_kind text, p_surface text, p_event text, p_draft_changed boolean default null, p_edit_ratio numeric default null
) returns boolean
language plpgsql volatile security definer set search_path = public, pg_temp as $$
declare me uuid := auth.uid();
begin
  if me is null then raise exception 'ke_not_signed_in: sign in first' using errcode = '28000'; end if;
  if p_kind is null or p_kind not in ('cosign_to_answer', 'enquiry_to_answer', 'session_soon', 'passport_gap', 'intent_step', 'ask_cosign', 'application_draft', 'collab_brief_draft')
    then raise exception 'ke_bad_kind' using errcode = '22023'; end if;
  if p_surface is null or p_surface not in ('kreto_page', 'scout', 'collab_request') then raise exception 'ke_bad_surface' using errcode = '22023'; end if;
  if p_event is null or p_event not in ('shown', 'opened', 'drafted', 'edited', 'accepted', 'dismissed', 'completed') then raise exception 'ke_bad_event' using errcode = '22023'; end if;
  if p_edit_ratio is not null and (p_edit_ratio < 0 or p_edit_ratio > 1) then raise exception 'ke_bad_ratio' using errcode = '22023'; end if;
  -- A ratio only means something once a draft was used or edited.
  if p_edit_ratio is not null and p_event not in ('edited', 'accepted') then raise exception 'ke_bad_ratio' using errcode = '22023'; end if;

  -- A flood is dropped, not an error: measurement must never get in the way. 300 events an hour is far above any real use.
  if (select count(*) from public.kreto_proposal_events e where e.user_id = me and e.created_at > now() - interval '1 hour') >= 300 then return false; end if;
  -- "shown" is sent once per visit by the app; a repeat within 30 minutes of the same proposal is the same impression.
  if p_event = 'shown' and exists (select 1 from public.kreto_proposal_events e where e.user_id = me and e.kind = p_kind and e.surface = p_surface and e.event = 'shown' and e.created_at > now() - interval '30 minutes')
    then return false; end if;

  insert into public.kreto_proposal_events (user_id, kind, surface, event, draft_changed, edit_ratio)
    values (me, p_kind, p_surface, p_event, p_draft_changed, case when p_edit_ratio is null then null else round(p_edit_ratio, 3) end);
  return true;
end $$;

-- ── 3. Minutes saved per accepted proposal: a fixed table an administrator approves ───────────────────────────────────────────────
create table if not exists public.kreto_time_estimates (
  kind        text primary key check (kind in ('cosign_to_answer', 'enquiry_to_answer', 'session_soon', 'passport_gap', 'intent_step', 'ask_cosign', 'application_draft', 'collab_brief_draft')),
  minutes     integer not null check (minutes between 0 and 120),
  approved_by uuid,
  approved_at timestamptz,
  check ((approved_by is null) = (approved_at is null))
);
alter table public.kreto_time_estimates enable row level security;      -- no policy: only the administrator functions below read or write it
revoke all on public.kreto_time_estimates from public, anon, authenticated, service_role;
-- PROPOSED figures, all unapproved: they count for nothing until an administrator approves them (kreto_approve_time_estimate).
insert into public.kreto_time_estimates (kind, minutes) values
  ('application_draft', 5), ('collab_brief_draft', 5), ('cosign_to_answer', 2), ('enquiry_to_answer', 3),
  ('passport_gap', 5), ('intent_step', 2), ('ask_cosign', 3), ('session_soon', 1)
on conflict (kind) do nothing;

create or replace function public.kreto_approve_time_estimate(p_kind text, p_minutes integer) returns jsonb
language plpgsql volatile security definer set search_path = public, pg_temp as $$
declare me uuid := auth.uid();
begin
  if me is null or not public.has_role(me, 'admin') then raise exception 'ke_not_admin: administrators only' using errcode = '42501'; end if;
  if p_minutes is null or p_minutes not between 0 and 120 then raise exception 'ke_bad_minutes' using errcode = '22023'; end if;
  update public.kreto_time_estimates set minutes = p_minutes, approved_by = me, approved_at = now() where kind = p_kind;
  if not found then raise exception 'ke_bad_kind' using errcode = '22023'; end if;
  return jsonb_build_object('kind', p_kind, 'minutes', p_minutes, 'approved_at', now());
end $$;

-- ── 4. The administrators' report ─────────────────────────────────────────────────────────────────────────────────────────────────
create or replace function public.kreto_usefulness_report(p_days integer default 30) returns jsonb
language plpgsql stable security definer set search_path = public, pg_temp as $$
declare
  me uuid := auth.uid(); since timestamptz; kinds jsonb; actions jsonb; est numeric := 0; uncounted jsonb; people int; total int;
begin
  if me is null or not public.has_role(me, 'admin') then raise exception 'ke_not_admin: administrators only' using errcode = '42501'; end if;
  if p_days is null or p_days not between 1 and 365 then raise exception 'ke_bad_window: 1 to 365 days' using errcode = '22023'; end if;
  since := now() - make_interval(days => p_days);

  with c as (
    select e.kind,
      count(*) filter (where e.event = 'shown')     as shown,
      count(*) filter (where e.event = 'opened')    as opened,
      count(*) filter (where e.event = 'drafted')   as drafted,
      count(*) filter (where e.event = 'edited')    as edited,
      count(*) filter (where e.event = 'accepted')  as accepted,
      count(*) filter (where e.event = 'dismissed') as dismissed,
      count(*) filter (where e.event = 'completed') as completed,
      count(*) filter (where e.event = 'accepted' and e.draft_changed is true)  as accepted_changed,
      count(*) filter (where e.event = 'accepted' and e.draft_changed is false) as accepted_as_drafted,
      round(avg(e.edit_ratio) filter (where e.event = 'accepted'), 3) as avg_edit_ratio
    from public.kreto_proposal_events e where e.created_at >= since group by e.kind
  )
  select coalesce(jsonb_agg(jsonb_build_object(
      'kind', c.kind, 'shown', c.shown, 'opened', c.opened, 'drafted', c.drafted, 'edited', c.edited, 'accepted', c.accepted, 'dismissed', c.dismissed, 'completed', c.completed,
      'accepted_changed', c.accepted_changed, 'accepted_as_drafted', c.accepted_as_drafted, 'avg_edit_ratio', c.avg_edit_ratio,
      -- null = the denominator is zero: not enough data, never shown as 0%.
      'open_rate', case when c.shown > 0 then round(c.opened::numeric / c.shown, 3) end,
      'dismiss_rate', case when c.shown > 0 then round(c.dismissed::numeric / c.shown, 3) end,
      'accept_rate_of_drafts', case when c.drafted > 0 then round(c.accepted::numeric / c.drafted, 3) end,
      'edit_rate_of_drafts', case when c.drafted > 0 then round(c.edited::numeric / c.drafted, 3) end
    ) order by c.kind), '[]'::jsonb)
    into kinds from c;

  select count(distinct e.user_id), count(*) into people, total from public.kreto_proposal_events e where e.created_at >= since;

  -- What the orchestrator itself recorded for Kreto's approvals: this, not a client event, is what "completed" means for an action.
  select coalesce(jsonb_object_agg(s.status, s.n), '{}'::jsonb) into actions
    from (select a.status::text as status, count(*) as n from public.orch_actions a where a.proposed_at >= since group by a.status) s;

  -- Estimated minutes saved: accepted proposals x an APPROVED figure. A kind with accepts but no approved figure is listed, not counted as zero.
  select coalesce(sum(t.minutes * a.n) filter (where t.approved_at is not null), 0),
         coalesce(jsonb_agg(a.kind order by a.kind) filter (where t.approved_at is null), '[]'::jsonb)
    into est, uncounted
    from (select e.kind, count(*) as n from public.kreto_proposal_events e where e.created_at >= since and e.event = 'accepted' group by e.kind) a
    join public.kreto_time_estimates t on t.kind = a.kind;

  return jsonb_build_object(
    'window_days', p_days, 'people', people, 'events', total, 'by_kind', kinds, 'orchestrator_actions_by_status', actions,
    'estimated_minutes_saved', est, 'estimate_label', 'estimated from an approved fixed table, not measured',
    'accepted_kinds_without_approved_figure', uncounted
  );
end $$;

revoke all on function public.log_kreto_event(text, text, text, boolean, numeric), public.kreto_approve_time_estimate(text, integer), public.kreto_usefulness_report(integer)
  from public, anon, authenticated, service_role;
grant execute on function public.log_kreto_event(text, text, text, boolean, numeric), public.kreto_approve_time_estimate(text, integer), public.kreto_usefulness_report(integer) to authenticated;
