-- Service booking, part 2 of 4: projects, quotes, sessions, holds and the slot rules.
-- REVIEW FILE: not applied anywhere. Paste after part 1. Additive only. Rollback: drop the objects this file creates (reverse order).
--
-- The database itself enforces the state machines and the scheduling rules, so no caller can forget them:
--   * project:  REQUESTED -> QUOTED -> ACCEPTED -> DEPOSIT_DUE -> CONFIRMED -> IN_PROGRESS -> DELIVERED -> CLOSED
--               (a fixed-price service may go REQUESTED -> ACCEPTED; CANCELLED / DECLINED / EXPIRED end it early)
--   * session:  PROPOSED -> HELD -> CONFIRMED -> ATTENDED | NO_SHOW | CANCELLED   (a hold is its timer; HELD and CONFIRMED occupy time)
--   * two active sessions can never overlap on one resource, buffers included (an exclusion constraint: exactly one of two parallel
--     requests wins); the slot is rechecked at quote acceptance, booking confirmation and reschedule; a reschedule is one statement.

-- ── projects: one client, one project, many sessions ───────────────────────────────────────────────────────────────────
create table if not exists public.booking_projects (
  id uuid primary key default gen_random_uuid(),
  owner_id uuid not null references auth.users(id),
  client_id uuid not null references public.booking_clients(id),
  service_id uuid not null references public.booking_services(id),
  service_version_id uuid not null references public.booking_service_versions(id),   -- the snapshot the client saw
  kind text not null check (kind in ('fixed','quote')),
  status text not null default 'REQUESTED' check (status in ('REQUESTED','QUOTED','ACCEPTED','DEPOSIT_DUE','CONFIRMED','IN_PROGRESS','DELIVERED','CLOSED','CANCELLED','DECLINED','EXPIRED')),
  title text not null check (length(btrim(title)) between 1 and 160),
  scope jsonb not null default '{}'::jsonb,
  total_idr bigint check (total_idr is null or total_idr >= 0),
  deposit_due_idr bigint not null default 0 check (deposit_due_idr >= 0),
  accepted_quote_id uuid,
  policy_accepted_at timestamptz,
  policy_snapshot text,
  source text not null default 'own_link' check (source in ('own_link','manual','scout','consultation')),
  studio_project_id uuid,                                                      -- the Studio project this expands into (part of the Studio step; no FK)
  idempotency_key text check (idempotency_key is null or length(idempotency_key) between 8 and 120),
  review_invited_at timestamptz,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  closed_at timestamptz,
  check (total_idr is null or deposit_due_idr <= total_idr)
);
create unique index if not exists booking_projects_idempotency on public.booking_projects (owner_id, idempotency_key) where idempotency_key is not null;
create index if not exists booking_projects_owner_status on public.booking_projects (owner_id, status);

-- Sessions come before quotes because a quote proposes one.
create table if not exists public.booking_sessions (
  id uuid primary key default gen_random_uuid(),
  owner_id uuid not null references auth.users(id),
  project_id uuid not null references public.booking_projects(id),
  resource_id uuid not null references public.booking_resources(id),
  status text not null default 'PROPOSED' check (status in ('PROPOSED','HELD','CONFIRMED','ATTENDED','NO_SHOW','CANCELLED')),
  start_at timestamptz not null,
  end_at timestamptz not null,
  time_zone text not null,                                                     -- the IANA zone the slot was meant in
  buffer_before_minutes integer not null default 0 check (buffer_before_minutes between 0 and 240),
  buffer_after_minutes integer not null default 0 check (buffer_after_minutes between 0 and 240),
  occupied tstzrange not null,                                                 -- start/end plus buffers; set by a trigger
  rescheduled_count integer not null default 0,
  cancel_reason text,
  cancelled_at timestamptz,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  check (end_at > start_at and end_at - start_at <= interval '16 hours'),
  constraint booking_no_double_booking exclude using gist (resource_id with =, occupied with &&) where (status in ('HELD','CONFIRMED'))
);
create index if not exists booking_sessions_project on public.booking_sessions (project_id);
create index if not exists booking_sessions_owner_start on public.booking_sessions (owner_id, start_at);

create table if not exists public.booking_holds (
  id uuid primary key default gen_random_uuid(),
  session_id uuid not null references public.booking_sessions(id),
  owner_id uuid not null references auth.users(id),
  status text not null default 'active' check (status in ('active','consumed','expired','released')),
  expires_at timestamptz not null,
  created_at timestamptz not null default now()
);
create unique index if not exists booking_holds_one_active on public.booking_holds (session_id) where status = 'active';
create index if not exists booking_holds_expiry on public.booking_holds (expires_at) where status = 'active';

create table if not exists public.booking_quote_versions (
  id uuid primary key default gen_random_uuid(),
  project_id uuid not null references public.booking_projects(id),
  owner_id uuid not null references auth.users(id),
  version integer not null check (version >= 1),
  amount_idr bigint not null check (amount_idr > 0),
  deposit_idr bigint not null default 0 check (deposit_idr >= 0 and deposit_idr <= amount_idr),
  line_items jsonb not null default '[]'::jsonb,
  scope_summary text not null check (length(btrim(scope_summary)) > 0),
  policy_snapshot text not null,
  valid_until timestamptz not null,
  proposed_session_id uuid references public.booking_sessions(id),
  status text not null default 'sent' check (status in ('sent','accepted','declined','superseded','expired')),
  accepted_at timestamptz,
  created_at timestamptz not null default now(),
  unique (project_id, version),
  check ((status = 'accepted') = (accepted_at is not null))
);
alter table public.booking_projects drop constraint if exists booking_projects_quote_fk;
alter table public.booking_projects add constraint booking_projects_quote_fk foreign key (accepted_quote_id) references public.booking_quote_versions(id) deferrable initially deferred;

-- ── consistency: a project's client, service, sessions and quotes all belong to the same owner ──────────────────────────
create or replace function public.booking_project_guard() returns trigger language plpgsql as $$
declare v_svc public.booking_services%rowtype; v_ver public.booking_service_versions%rowtype;
begin
  if tg_op = 'INSERT' then
    if not exists (select 1 from public.booking_clients c where c.id = new.client_id and c.owner_id = new.owner_id) then
      raise exception 'booking: the client belongs to someone else' using errcode = '42501'; end if;
    select * into v_svc from public.booking_services where id = new.service_id and owner_id = new.owner_id;
    if not found then raise exception 'booking: the service belongs to someone else' using errcode = '42501'; end if;
    select * into v_ver from public.booking_service_versions where id = new.service_version_id and service_id = new.service_id;
    if not found then raise exception 'booking: the version is not a version of this service' using errcode = '23514'; end if;
    if new.kind <> v_svc.kind then raise exception 'booking: the project kind must match the service' using errcode = '23514'; end if;
    new.status := 'REQUESTED';
    new.accepted_quote_id := null;
    new.closed_at := null;
    return new;
  end if;
  if new.owner_id <> old.owner_id or new.client_id <> old.client_id or new.service_id <> old.service_id or new.service_version_id <> old.service_version_id
     or new.kind <> old.kind or new.source <> old.source then
    raise exception 'booking: the owner, client, service and kind of a project cannot change' using errcode = '23514';
  end if;
  new.updated_at := now();
  return new;
end $$;
drop trigger if exists booking_projects_guard on public.booking_projects;
create trigger booking_projects_guard before insert or update on public.booking_projects for each row execute function public.booking_project_guard();
drop trigger if exists booking_projects_no_delete on public.booking_projects;
create trigger booking_projects_no_delete before delete on public.booking_projects for each row execute function public.booking_refuse_change();

-- A session takes its zone from its resource and its occupied range from its own time plus the buffers, so a caller cannot misstate either.
create or replace function public.booking_session_prepare() returns trigger language plpgsql as $$
declare v_tz text;
begin
  if tg_op = 'INSERT' then
    if not exists (select 1 from public.booking_projects p where p.id = new.project_id and p.owner_id = new.owner_id) then
      raise exception 'booking: the project belongs to someone else' using errcode = '42501'; end if;
    select timezone into v_tz from public.booking_resources r where r.id = new.resource_id and r.owner_id = new.owner_id and r.active;
    if v_tz is null then raise exception 'booking: the resource belongs to someone else or is not active' using errcode = '42501'; end if;
    new.time_zone := v_tz;
    new.status := 'PROPOSED';
  else
    if new.owner_id <> old.owner_id or new.project_id <> old.project_id or new.resource_id <> old.resource_id then
      raise exception 'booking: a session keeps its owner, project and resource' using errcode = '23514'; end if;
    if new.time_zone <> old.time_zone then raise exception 'booking: a session keeps its time zone' using errcode = '23514'; end if;
    new.updated_at := now();
  end if;
  new.occupied := tstzrange(new.start_at - make_interval(mins => new.buffer_before_minutes), new.end_at + make_interval(mins => new.buffer_after_minutes), '[)');
  return new;
end $$;
drop trigger if exists booking_sessions_prepare on public.booking_sessions;
create trigger booking_sessions_prepare before insert or update on public.booking_sessions for each row execute function public.booking_session_prepare();
drop trigger if exists booking_sessions_no_delete on public.booking_sessions;
create trigger booking_sessions_no_delete before delete on public.booking_sessions for each row execute function public.booking_refuse_change();

-- A quote is a new version each time. Sending one retires the previous open quote; an old quote never changes (only its status moves).
create or replace function public.booking_quote_guard() returns trigger language plpgsql as $$
begin
  if tg_op = 'INSERT' then
    if not exists (select 1 from public.booking_projects p where p.id = new.project_id and p.owner_id = new.owner_id and p.kind = 'quote') then
      raise exception 'booking: the project belongs to someone else or is not a quote project' using errcode = '42501'; end if;
    if new.proposed_session_id is not null and not exists (select 1 from public.booking_sessions s where s.id = new.proposed_session_id and s.project_id = new.project_id) then
      raise exception 'booking: the proposed session belongs to another project' using errcode = '42501'; end if;
    new.version := coalesce((select max(version) from public.booking_quote_versions where project_id = new.project_id), 0) + 1;
    new.status := 'sent'; new.accepted_at := null;
    update public.booking_quote_versions set status = 'superseded' where project_id = new.project_id and status = 'sent';
    return new;
  end if;
  if new.project_id <> old.project_id or new.owner_id <> old.owner_id or new.version <> old.version or new.amount_idr <> old.amount_idr or new.deposit_idr <> old.deposit_idr
     or new.scope_summary <> old.scope_summary or new.policy_snapshot <> old.policy_snapshot or new.line_items <> old.line_items or new.valid_until <> old.valid_until
     or new.proposed_session_id is distinct from old.proposed_session_id then
    raise exception 'booking: a sent quote cannot be edited (send a new version)' using errcode = '42501'; end if;
  if new.status <> old.status and old.status <> 'sent' then raise exception 'booking: a quote that is %, cannot become %', old.status, new.status using errcode = '23514'; end if;
  if new.status = 'accepted' and new.valid_until <= now() then raise exception 'booking: quote_expired' using errcode = '23514'; end if;
  return new;
end $$;
drop trigger if exists booking_quotes_guard on public.booking_quote_versions;
create trigger booking_quotes_guard before insert or update on public.booking_quote_versions for each row execute function public.booking_quote_guard();
drop trigger if exists booking_quotes_no_delete on public.booking_quote_versions;
create trigger booking_quotes_no_delete before delete on public.booking_quote_versions for each row execute function public.booking_refuse_change();

-- ── money seen from the project (defined in part 3; declared here so the rules can ask) ─────────────────────────────────
-- Net received = merchant-confirmed receipts minus reversals. Part 3 replaces this with the real ledger sum; until then it is zero.
create or replace function public.booking_net_received_idr(p_project uuid) returns bigint language sql stable as $$ select 0::bigint $$;
create or replace function public.booking_deposit_reconciled(p_project uuid) returns boolean language sql stable as $$
  select public.booking_net_received_idr(p_project) >= coalesce((select deposit_due_idr from public.booking_projects where id = p_project), 0) $$;

-- ── project state machine ───────────────────────────────────────────────────────────────────────────────────────────────
create or replace function public.booking_project_transition_ok(p_from text, p_to text, p_kind text) returns boolean language sql immutable as $$
  select case p_from
    when 'REQUESTED'   then p_to in ('DECLINED','CANCELLED','EXPIRED') or (p_to = 'QUOTED' and p_kind = 'quote') or (p_to = 'ACCEPTED' and p_kind = 'fixed')
    when 'QUOTED'      then p_to in ('ACCEPTED','DECLINED','CANCELLED','EXPIRED')
    when 'ACCEPTED'    then p_to in ('DEPOSIT_DUE','CONFIRMED','CANCELLED','EXPIRED')
    when 'DEPOSIT_DUE' then p_to in ('CONFIRMED','CANCELLED','EXPIRED')
    when 'CONFIRMED'   then p_to in ('IN_PROGRESS','CANCELLED')
    when 'IN_PROGRESS' then p_to in ('DELIVERED','CANCELLED')
    when 'DELIVERED'   then p_to in ('CLOSED')
    else false end $$;

create or replace function public.booking_project_status_guard() returns trigger language plpgsql as $$
begin
  if new.status = old.status then return new; end if;
  if not public.booking_project_transition_ok(old.status, new.status, new.kind) then
    raise exception 'booking: a project cannot go from % to %', old.status, new.status using errcode = '23514';
  end if;
  if new.status = 'QUOTED' and not exists (select 1 from public.booking_quote_versions q where q.project_id = new.id and q.status = 'sent') then
    raise exception 'booking: QUOTED needs a sent quote' using errcode = '23514'; end if;
  if new.status = 'ACCEPTED' then
    if new.kind = 'fixed' and (new.policy_accepted_at is null) then raise exception 'booking: ACCEPTED needs the policy accepted' using errcode = '23514'; end if;
    if new.kind = 'quote' and not exists (select 1 from public.booking_quote_versions q where q.id = new.accepted_quote_id and q.project_id = new.id and q.status = 'accepted') then
      raise exception 'booking: ACCEPTED needs an accepted quote' using errcode = '23514'; end if;
  end if;
  if new.status = 'DEPOSIT_DUE' and new.deposit_due_idr <= 0 then raise exception 'booking: DEPOSIT_DUE needs a deposit' using errcode = '23514'; end if;
  if new.status = 'CONFIRMED' then
    if not public.booking_deposit_reconciled(new.id) then raise exception 'booking: deposit_not_reconciled' using errcode = '23514'; end if;
    if not exists (select 1 from public.booking_sessions s where s.project_id = new.id and s.status = 'CONFIRMED') then raise exception 'booking: CONFIRMED needs a confirmed session' using errcode = '23514'; end if;
  end if;
  if new.status = 'DELIVERED' and exists (select 1 from public.booking_sessions s where s.project_id = new.id and s.status in ('PROPOSED','HELD','CONFIRMED')) then
    raise exception 'booking: sessions are still open' using errcode = '23514'; end if;
  if new.status = 'CLOSED' then
    if coalesce(new.total_idr, 0) > public.booking_net_received_idr(new.id) then raise exception 'booking: balance_not_reconciled' using errcode = '23514'; end if;
    new.closed_at := now();
  end if;
  return new;
end $$;
drop trigger if exists booking_projects_status_guard on public.booking_projects;
create trigger booking_projects_status_guard before update of status on public.booking_projects for each row execute function public.booking_project_status_guard();

-- When a project ends early its open sessions go with it: holds are released and the time is free again.
create or replace function public.booking_project_release_sessions() returns trigger language plpgsql as $$
begin
  if new.status in ('CANCELLED','DECLINED','EXPIRED') and old.status <> new.status then
    update public.booking_holds set status = 'released' where status = 'active' and session_id in (select id from public.booking_sessions where project_id = new.id);
    update public.booking_sessions set status = 'CANCELLED', cancel_reason = coalesce(cancel_reason, 'project_' || lower(new.status)), cancelled_at = now()
      where project_id = new.id and status in ('PROPOSED','HELD','CONFIRMED');
    update public.booking_quote_versions set status = 'expired' where project_id = new.id and status = 'sent';
  end if;
  return null;
end $$;
drop trigger if exists booking_projects_release_sessions on public.booking_projects;
create trigger booking_projects_release_sessions after update of status on public.booking_projects for each row execute function public.booking_project_release_sessions();

-- ── session state machine ───────────────────────────────────────────────────────────────────────────────────────────────
create or replace function public.booking_session_transition_ok(p_from text, p_to text) returns boolean language sql immutable as $$
  select case p_from
    when 'PROPOSED'  then p_to in ('HELD','CANCELLED')
    when 'HELD'      then p_to in ('CONFIRMED','CANCELLED')
    when 'CONFIRMED' then p_to in ('ATTENDED','NO_SHOW','CANCELLED')
    else false end $$;

create or replace function public.booking_session_status_guard() returns trigger language plpgsql as $$
begin
  if new.status = old.status then return new; end if;
  if not public.booking_session_transition_ok(old.status, new.status) then
    raise exception 'booking: a session cannot go from % to %', old.status, new.status using errcode = '23514';
  end if;
  if new.status in ('ATTENDED','NO_SHOW') and new.start_at > now() then
    raise exception 'booking: a session that has not started cannot be marked %', new.status using errcode = '23514'; end if;
  if new.status = 'CANCELLED' then new.cancelled_at := now(); end if;
  return new;
end $$;
drop trigger if exists booking_sessions_status_guard on public.booking_sessions;
create trigger booking_sessions_status_guard before update of status on public.booking_sessions for each row execute function public.booking_session_status_guard();

-- ── scheduling functions (service role, or the owner for their own) ────────────────────────────────────────────────────
-- Propose a slot (does not occupy time). The slot must be in the future and inside the resource's open hours.
create or replace function public.booking_propose_session(p_owner uuid, p_project uuid, p_resource uuid, p_start timestamptz, p_end timestamptz, p_buf_before integer default 0, p_buf_after integer default 0)
returns uuid language plpgsql security definer set search_path = public as $$
declare v_id uuid; v_status text;
begin
  perform public.booking_assert_owner(p_owner);
  select status into v_status from public.booking_projects where id = p_project and owner_id = p_owner;
  if v_status is null then raise exception 'booking: project not found' using errcode = 'P0002'; end if;
  if v_status not in ('REQUESTED','QUOTED','ACCEPTED','DEPOSIT_DUE','CONFIRMED','IN_PROGRESS') then raise exception 'booking: project is %', v_status using errcode = '23514'; end if;
  if p_start <= now() then raise exception 'booking: slot_in_the_past' using errcode = '23514'; end if;
  if not public.booking_inside_availability(p_resource, p_start, p_end) then raise exception 'booking: slot_outside_availability' using errcode = '23514'; end if;
  insert into public.booking_sessions (owner_id, project_id, resource_id, start_at, end_at, time_zone, buffer_before_minutes, buffer_after_minutes, occupied)
    values (p_owner, p_project, p_resource, p_start, p_end, 'UTC', p_buf_before, p_buf_after, tstzrange(p_start, p_end)) returning id into v_id;
  return v_id;
end $$;

-- Is this session's time still valid right now? Used before accepting a quote, confirming and rescheduling.
create or replace function public.booking_recheck_slot(p_session uuid) returns void language plpgsql stable as $$
declare s public.booking_sessions%rowtype;
begin
  select * into s from public.booking_sessions where id = p_session;
  if not found then raise exception 'booking: session not found' using errcode = 'P0002'; end if;
  if s.status not in ('PROPOSED','HELD','CONFIRMED') then raise exception 'booking: session_not_open' using errcode = '23514'; end if;
  if s.status <> 'CONFIRMED' and s.start_at <= now() then raise exception 'booking: slot_in_the_past' using errcode = '23514'; end if;
  if not public.booking_inside_availability(s.resource_id, s.start_at, s.end_at) then raise exception 'booking: slot_outside_availability' using errcode = '23514'; end if;
end $$;

-- Hold a proposed slot for a while. Idempotent: holding again returns the same hold. Exactly one of two parallel holds wins.
create or replace function public.booking_hold_session(p_owner uuid, p_session uuid, p_minutes integer default 15)
returns uuid language plpgsql security definer set search_path = public as $$
declare s public.booking_sessions%rowtype; v_hold uuid;
begin
  perform public.booking_assert_owner(p_owner);
  select * into s from public.booking_sessions where id = p_session and owner_id = p_owner for update;
  if not found then raise exception 'booking: session not found' using errcode = 'P0002'; end if;
  if s.status = 'HELD' then
    select id into v_hold from public.booking_holds where session_id = p_session and status = 'active';
    if v_hold is not null then return v_hold; end if;
  end if;
  if s.status <> 'PROPOSED' then raise exception 'booking: session_not_open' using errcode = '23514'; end if;
  perform public.booking_recheck_slot(p_session);
  insert into public.booking_holds (session_id, owner_id, expires_at) values (p_session, p_owner, now() + make_interval(mins => greatest(least(p_minutes, 1440), 5))) returning id into v_hold;
  begin
    update public.booking_sessions set status = 'HELD' where id = p_session;
  exception when exclusion_violation then
    raise exception 'booking: slot_taken' using errcode = '23P01';
  end;
  perform public.booking_log(p_owner, s.project_id, p_session, 'system', 'slot_hold_created', jsonb_build_object('minutes', p_minutes));
  return v_hold;
end $$;

-- The server job: holds past their time become expired and free the slot. A claim already waiting for review is NOT touched (part 3).
create or replace function public.booking_expire_holds() returns integer language plpgsql security definer set search_path = public as $$
declare n integer := 0; r record;
begin
  for r in select h.id, h.session_id, h.owner_id, s.project_id from public.booking_holds h join public.booking_sessions s on s.id = h.session_id
           where h.status = 'active' and h.expires_at <= now() order by h.expires_at for update of h, s skip locked loop
    update public.booking_holds set status = 'expired' where id = r.id;
    update public.booking_sessions set status = 'CANCELLED', cancel_reason = 'hold_expired' where id = r.session_id and status = 'HELD';
    perform public.booking_log(r.owner_id, r.project_id, r.session_id, 'system', 'slot_hold_expired', '{}'::jsonb);
    n := n + 1;
  end loop;
  return n;
end $$;

-- Reschedule is ONE statement: either the whole session moves or nothing changes. The new time is rechecked.
create or replace function public.booking_reschedule_session(p_owner uuid, p_session uuid, p_start timestamptz, p_end timestamptz, p_actor text default 'owner')
returns void language plpgsql security definer set search_path = public as $$
declare s public.booking_sessions%rowtype;
begin
  perform public.booking_assert_owner(p_owner);
  if p_actor not in ('owner','client') then raise exception 'booking: bad actor' using errcode = '22023'; end if;
  select * into s from public.booking_sessions where id = p_session and owner_id = p_owner for update;
  if not found then raise exception 'booking: session not found' using errcode = 'P0002'; end if;
  if s.status not in ('HELD','CONFIRMED') then raise exception 'booking: session_not_open' using errcode = '23514'; end if;
  if p_start <= now() then raise exception 'booking: slot_in_the_past' using errcode = '23514'; end if;
  if not public.booking_inside_availability(s.resource_id, p_start, p_end) then raise exception 'booking: slot_outside_availability' using errcode = '23514'; end if;
  begin
    update public.booking_sessions set start_at = p_start, end_at = p_end, rescheduled_count = rescheduled_count + 1 where id = p_session;
  exception when exclusion_violation then
    raise exception 'booking: slot_taken' using errcode = '23P01';
  end;
  perform public.booking_log(p_owner, s.project_id, p_session, p_actor, 'session_rescheduled', jsonb_build_object('from', s.start_at, 'to', p_start));
end $$;

-- Cancel one session (owner or, through the service role, the client). Its hold is released.
create or replace function public.booking_cancel_session(p_owner uuid, p_session uuid, p_reason text, p_actor text default 'owner')
returns void language plpgsql security definer set search_path = public as $$
declare s public.booking_sessions%rowtype;
begin
  perform public.booking_assert_owner(p_owner);
  select * into s from public.booking_sessions where id = p_session and owner_id = p_owner for update;
  if not found then raise exception 'booking: session not found' using errcode = 'P0002'; end if;
  update public.booking_holds set status = 'released' where session_id = p_session and status = 'active';
  update public.booking_sessions set status = 'CANCELLED', cancel_reason = left(coalesce(nullif(btrim(p_reason), ''), 'cancelled'), 120) where id = p_session;
  perform public.booking_log(p_owner, s.project_id, p_session, p_actor, 'booking_cancelled', '{}'::jsonb);
end $$;

-- Owner marks a past, confirmed session as attended or a no-show.
create or replace function public.booking_complete_session(p_owner uuid, p_session uuid, p_outcome text)
returns void language plpgsql security definer set search_path = public as $$
declare s public.booking_sessions%rowtype;
begin
  perform public.booking_assert_owner(p_owner);
  if p_outcome not in ('ATTENDED','NO_SHOW') then raise exception 'booking: outcome must be ATTENDED or NO_SHOW' using errcode = '22023'; end if;
  select * into s from public.booking_sessions where id = p_session and owner_id = p_owner for update;
  if not found then raise exception 'booking: session not found' using errcode = 'P0002'; end if;
  update public.booking_sessions set status = p_outcome where id = p_session;
  perform public.booking_log(p_owner, s.project_id, p_session, 'owner', case p_outcome when 'ATTENDED' then 'session_completed' else 'booking_no_show' end, '{}'::jsonb);
end $$;

-- Confirm the booking: the slot is rechecked, the hold must still be live, and the deposit must be reconciled (a merchant-confirmed
-- receipt, part 3). The money check and this step are separate on purpose, so an expired hold or a late proof lands in triage, not in a
-- silent confirmation.
create or replace function public.booking_confirm_booking(p_owner uuid, p_session uuid)
returns void language plpgsql security definer set search_path = public as $$
declare s public.booking_sessions%rowtype; p public.booking_projects%rowtype;
begin
  perform public.booking_assert_owner(p_owner);
  select * into s from public.booking_sessions where id = p_session and owner_id = p_owner for update;
  if not found then raise exception 'booking: session not found' using errcode = 'P0002'; end if;
  select * into p from public.booking_projects where id = s.project_id for update;
  if s.status <> 'HELD' then raise exception 'booking: session_not_held' using errcode = '23514'; end if;
  perform public.booking_recheck_slot(p_session);
  if not exists (select 1 from public.booking_holds h where h.session_id = p_session and h.status = 'active' and h.expires_at > now()) then raise exception 'booking: hold_expired' using errcode = '23514'; end if;
  if not public.booking_deposit_reconciled(s.project_id) then raise exception 'booking: deposit_not_reconciled' using errcode = '23514'; end if;
  update public.booking_holds set status = 'consumed' where session_id = p_session and status = 'active';
  update public.booking_sessions set status = 'CONFIRMED' where id = p_session;
  if p.status in ('ACCEPTED','DEPOSIT_DUE') then update public.booking_projects set status = 'CONFIRMED' where id = p.id; end if;
  perform public.booking_log(p_owner, p.id, p_session, 'owner', 'booking_confirmed', '{}'::jsonb);
end $$;

-- Owner moves their own project along (start, deliver, close, cancel, decline). Accept / deposit / confirm have their own functions.
create or replace function public.booking_transition_project(p_owner uuid, p_project uuid, p_to text)
returns void language plpgsql security definer set search_path = public as $$
declare v_status text;
begin
  perform public.booking_assert_owner(p_owner);
  if p_to not in ('IN_PROGRESS','DELIVERED','CLOSED','CANCELLED','DECLINED') then raise exception 'booking: % is not an owner action', p_to using errcode = '42501'; end if;
  select status into v_status from public.booking_projects where id = p_project and owner_id = p_owner for update;
  if v_status is null then raise exception 'booking: project not found' using errcode = 'P0002'; end if;
  update public.booking_projects set status = p_to where id = p_project;
  perform public.booking_log(p_owner, p_project, null, 'owner', case p_to when 'DELIVERED' then 'project_delivered' when 'CLOSED' then 'project_closed' when 'CANCELLED' then 'booking_cancelled' else 'project_updated' end, jsonb_build_object('to', lower(p_to)));
end $$;

-- Send a quote: a new version, one proposed slot (not yet occupying time), the project becomes QUOTED. Owner only.
create or replace function public.booking_send_quote(p_owner uuid, p_project uuid, p_amount bigint, p_deposit bigint, p_scope text, p_policy text, p_valid_until timestamptz, p_line_items jsonb default '[]'::jsonb, p_resource uuid default null, p_start timestamptz default null, p_end timestamptz default null)
returns uuid language plpgsql security definer set search_path = public as $$
declare v_session uuid; v_quote uuid; v_status text;
begin
  perform public.booking_assert_owner(p_owner);
  select status into v_status from public.booking_projects where id = p_project and owner_id = p_owner and kind = 'quote' for update;
  if v_status is null then raise exception 'booking: quote project not found' using errcode = 'P0002'; end if;
  if v_status not in ('REQUESTED','QUOTED') then raise exception 'booking: project is %', v_status using errcode = '23514'; end if;
  if p_valid_until <= now() then raise exception 'booking: valid_until must be in the future' using errcode = '22023'; end if;
  if p_start is not null then v_session := public.booking_propose_session(p_owner, p_project, p_resource, p_start, p_end); end if;
  insert into public.booking_quote_versions (project_id, owner_id, version, amount_idr, deposit_idr, line_items, scope_summary, policy_snapshot, valid_until, proposed_session_id)
    values (p_project, p_owner, 1, p_amount, p_deposit, p_line_items, p_scope, p_policy, p_valid_until, v_session) returning id into v_quote;
  update public.booking_projects set total_idr = p_amount, deposit_due_idr = p_deposit where id = p_project;
  if v_status = 'REQUESTED' then update public.booking_projects set status = 'QUOTED' where id = p_project; end if;
  perform public.booking_log(p_owner, p_project, v_session, 'owner', 'quote_sent', '{}'::jsonb);
  return v_quote;
end $$;

-- The client accepts the latest quote and its policy (the service role, after the guest portal verified them). The slot is rechecked
-- and held; no money is requested before this point.
create or replace function public.booking_accept_quote(p_owner uuid, p_quote uuid, p_hold_minutes integer default 60)
returns void language plpgsql security definer set search_path = public as $$
declare q public.booking_quote_versions%rowtype;
begin
  select * into q from public.booking_quote_versions where id = p_quote and owner_id = p_owner for update;
  if not found then raise exception 'booking: quote not found' using errcode = 'P0002'; end if;
  if q.status <> 'sent' then raise exception 'booking: quote_not_open' using errcode = '23514'; end if;
  if q.valid_until <= now() then update public.booking_quote_versions set status = 'expired' where id = p_quote; raise exception 'booking: quote_expired' using errcode = '23514'; end if;
  if q.proposed_session_id is not null then
    perform public.booking_recheck_slot(q.proposed_session_id);
    perform public.booking_hold_session(p_owner, q.proposed_session_id, p_hold_minutes);
  end if;
  update public.booking_quote_versions set status = 'accepted', accepted_at = now() where id = p_quote;
  update public.booking_projects set accepted_quote_id = p_quote, policy_accepted_at = now(), policy_snapshot = q.policy_snapshot, total_idr = q.amount_idr, deposit_due_idr = q.deposit_idr where id = q.project_id;
  update public.booking_projects set status = 'ACCEPTED' where id = q.project_id;
  perform public.booking_log(p_owner, q.project_id, q.proposed_session_id, 'client', 'quote_accepted', '{}'::jsonb);
end $$;

-- ── access ──────────────────────────────────────────────────────────────────────────────────────────────────────────────
alter table public.booking_projects enable row level security;
alter table public.booking_sessions enable row level security;
alter table public.booking_holds enable row level security;
alter table public.booking_quote_versions enable row level security;
drop policy if exists booking_projects_owner_select on public.booking_projects;
create policy booking_projects_owner_select on public.booking_projects for select to authenticated using (owner_id = auth.uid());
drop policy if exists booking_projects_owner_insert on public.booking_projects;
create policy booking_projects_owner_insert on public.booking_projects for insert to authenticated with check (owner_id = auth.uid());
drop policy if exists booking_projects_owner_update on public.booking_projects;
create policy booking_projects_owner_update on public.booking_projects for update to authenticated using (owner_id = auth.uid()) with check (owner_id = auth.uid());
drop policy if exists booking_sessions_owner_select on public.booking_sessions;
create policy booking_sessions_owner_select on public.booking_sessions for select to authenticated using (owner_id = auth.uid());
drop policy if exists booking_holds_owner_select on public.booking_holds;
create policy booking_holds_owner_select on public.booking_holds for select to authenticated using (owner_id = auth.uid());
drop policy if exists booking_quotes_owner_select on public.booking_quote_versions;
create policy booking_quotes_owner_select on public.booking_quote_versions for select to authenticated using (owner_id = auth.uid());

revoke all on public.booking_projects, public.booking_sessions, public.booking_holds, public.booking_quote_versions from public, anon, authenticated;
grant select on public.booking_projects, public.booking_sessions, public.booking_holds, public.booking_quote_versions to authenticated;
-- an owner may draw up a project by hand (a walk-in) and edit its descriptive fields; the status, money and times move only through the functions
grant insert (id, owner_id, client_id, service_id, service_version_id, kind, title, scope, source) on public.booking_projects to authenticated;
grant update (title, scope) on public.booking_projects to authenticated;
grant all on public.booking_projects, public.booking_sessions, public.booking_holds, public.booking_quote_versions to service_role;

revoke all on function public.booking_propose_session(uuid,uuid,uuid,timestamptz,timestamptz,integer,integer), public.booking_hold_session(uuid,uuid,integer), public.booking_expire_holds(),
  public.booking_accept_quote(uuid,uuid,integer), public.booking_recheck_slot(uuid) from public, anon, authenticated;
grant execute on function public.booking_propose_session(uuid,uuid,uuid,timestamptz,timestamptz,integer,integer), public.booking_hold_session(uuid,uuid,integer), public.booking_expire_holds(),
  public.booking_accept_quote(uuid,uuid,integer), public.booking_recheck_slot(uuid) to service_role;
revoke all on function public.booking_reschedule_session(uuid,uuid,timestamptz,timestamptz,text), public.booking_cancel_session(uuid,uuid,text,text), public.booking_complete_session(uuid,uuid,text),
  public.booking_confirm_booking(uuid,uuid), public.booking_transition_project(uuid,uuid,text), public.booking_send_quote(uuid,uuid,bigint,bigint,text,text,timestamptz,jsonb,uuid,timestamptz,timestamptz) from public, anon;
grant execute on function public.booking_reschedule_session(uuid,uuid,timestamptz,timestamptz,text), public.booking_cancel_session(uuid,uuid,text,text), public.booking_complete_session(uuid,uuid,text),
  public.booking_confirm_booking(uuid,uuid), public.booking_transition_project(uuid,uuid,text), public.booking_send_quote(uuid,uuid,bigint,bigint,text,text,timestamptz,jsonb,uuid,timestamptz,timestamptz) to authenticated, service_role;
