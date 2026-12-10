-- LIVE ATTENDANCE: our own join/leave record for Sound Stages (DRAFT, NOT APPLIED).
-- Paste into the legacy production backend SQL editor only after Noé's explicit go (new table + RLS + RPCs + retention).
-- Additive and non-destructive: creates one table and four functions. Renames or drops nothing.
--
-- Why: Daily's presence/analytics do not reliably show a large audience (viewers are minted with hasPresence:false, and the
-- provider's participant data starts ~10 s after join and has no documented retention). This table is our source of truth;
-- Daily's data stays a cross-check.
--
-- Privacy by design:
--  * No direct table access for API roles (RLS on, zero policies, grants revoked). Everything goes through the RPCs below.
--  * The host receives AGGREGATES only (counts, peak, average, 5-minute timeline). Identities are not returned by any function.
--    Showing names to the host needs an in-room notice first: separate decision, not in this script.
--  * Rows are deleted with the account (ON DELETE CASCADE) and by purge_stage_attendance() (retention, not scheduled here).
--  * Only SIGNED-IN joins are recorded (the stage join requires an account today). Guest/anonymous viewers are NOT counted and
--    the host numbers say so.
--
-- PRECHECK (expect: sound_stages exists, stage_attendance does not):
--   select to_regclass('public.sound_stages') is not null as stages_ok, to_regclass('public.stage_attendance') is null as not_yet;
-- POSTCHECK (expect: table present, RLS on, 4 functions, anon cannot execute):
--   select c.relrowsecurity, (select count(*) from pg_proc p where p.pronamespace = 'public'::regnamespace and (p.proname like 'stage_attendance%' or p.proname in ('stage_host_stats', 'purge_stage_attendance'))) as fns   -- expect true, 4
--     from pg_class c where c.oid = 'public.stage_attendance'::regclass;
--   select has_function_privilege('anon', 'public.stage_host_stats(uuid)', 'EXECUTE');   -- expect false
-- ROLLBACK (data loss only for this feature's rows):
--   drop function if exists public.stage_attendance_join(uuid, text), public.stage_attendance_ping(uuid, boolean),
--     public.stage_host_stats(uuid), public.purge_stage_attendance(interval);
--   drop table if exists public.stage_attendance;

create table if not exists public.stage_attendance (
  id           uuid primary key default gen_random_uuid(),
  stage_id     uuid not null references public.sound_stages(id) on delete cascade,
  user_id      uuid not null references auth.users(id) on delete cascade,
  role         text not null check (role in ('host', 'speaker', 'audience', 'viewer')),
  joined_at    timestamptz not null default now(),
  last_seen_at timestamptz not null default now(),
  left_at      timestamptz,
  constraint stage_attendance_time_order check (last_seen_at >= joined_at and (left_at is null or left_at >= joined_at))
);
create index if not exists stage_attendance_stage_joined_idx on public.stage_attendance (stage_id, joined_at);
create index if not exists stage_attendance_user_idx on public.stage_attendance (user_id);

alter table public.stage_attendance enable row level security;
revoke all on public.stage_attendance from public, anon, authenticated;
-- No policies on purpose: deny-all for API roles; the SECURITY DEFINER functions below are the only door.

-- Join: one open row per user and stage (a refresh within 2 minutes continues the same row).
create or replace function public.stage_attendance_join(p_stage_id uuid, p_role text default 'audience')
returns uuid
language plpgsql security definer set search_path = public
as $$
declare
  v_uid uuid := auth.uid();
  v_host uuid;
  v_live boolean;
  v_role text;
  v_id uuid;
begin
  if v_uid is null then raise exception 'Sign in required' using errcode = '28000'; end if;
  select host_user_id, is_live into v_host, v_live from public.sound_stages where id = p_stage_id;
  if not found or v_live is not true then raise exception 'Stage not live' using errcode = 'P0002'; end if;
  v_role := case when v_host = v_uid then 'host' when p_role in ('speaker', 'viewer') then p_role else 'audience' end;

  select id into v_id from public.stage_attendance
   where stage_id = p_stage_id and user_id = v_uid and left_at is null and last_seen_at > now() - interval '2 minutes'
   order by joined_at desc limit 1;
  if v_id is not null then
    update public.stage_attendance set last_seen_at = now(), role = v_role where id = v_id;
    return v_id;
  end if;
  insert into public.stage_attendance (stage_id, user_id, role) values (p_stage_id, v_uid, v_role) returning id into v_id;
  return v_id;
end $$;

-- Heartbeat / leave: own rows only. A row never gets a left_at earlier than its last heartbeat.
create or replace function public.stage_attendance_ping(p_id uuid, p_left boolean default false)
returns void
language plpgsql security definer set search_path = public
as $$
begin
  if auth.uid() is null then raise exception 'Sign in required' using errcode = '28000'; end if;
  update public.stage_attendance
     set last_seen_at = greatest(last_seen_at, now()),
         left_at = case when p_left then greatest(last_seen_at, now()) else left_at end
   where id = p_id and user_id = auth.uid() and left_at is null;
end $$;

-- Host aggregates. The host's own rows are excluded from the audience numbers.
create or replace function public.stage_host_stats(p_stage_id uuid)
returns jsonb
language plpgsql security definer stable set search_path = public
as $$
declare
  v_stage record;
  v_total int; v_unique int; v_peak int; v_avg numeric; v_timeline jsonb; v_first timestamptz;
begin
  select id, host_user_id, created_at, coalesce(ended_at, now()) as until into v_stage from public.sound_stages where id = p_stage_id;
  if not found or v_stage.host_user_id is distinct from auth.uid() then
    raise exception 'Only the host can see these numbers' using errcode = '42501';
  end if;

  select count(*), count(distinct user_id), avg(extract(epoch from (coalesce(left_at, last_seen_at) - joined_at)))
    into v_total, v_unique, v_avg
    from public.stage_attendance where stage_id = p_stage_id and role <> 'host';

  if v_total = 0 then
    -- Zero rows is only a real zero if tracking existed while this stage ran.
    select min(joined_at) into v_first from public.stage_attendance;
    if v_first is null or v_first > v_stage.until then
      return jsonb_build_object('tracking', 'not_available');
    end if;
  end if;

  with ev as (
    select joined_at as t, 1 as d from public.stage_attendance where stage_id = p_stage_id and role <> 'host'
    union all
    select coalesce(left_at, last_seen_at), -1 from public.stage_attendance where stage_id = p_stage_id and role <> 'host'
  ), run as (
    select sum(d) over (order by t, d rows unbounded preceding) as c from ev
  )
  select coalesce(max(c), 0) into v_peak from run;

  with b as (
    select date_bin('5 minutes', joined_at, '2000-01-01'::timestamptz) as t, 1 as j, 0 as l
      from public.stage_attendance where stage_id = p_stage_id and role <> 'host'
    union all
    select date_bin('5 minutes', coalesce(left_at, last_seen_at), '2000-01-01'::timestamptz), 0, 1
      from public.stage_attendance where stage_id = p_stage_id and role <> 'host'
  )
  select coalesce(jsonb_agg(jsonb_build_object('t', t, 'joins', j, 'leaves', l) order by t), '[]'::jsonb)
    into v_timeline from (select t, sum(j)::int as j, sum(l)::int as l from b group by t) x;

  return jsonb_build_object(
    'tracking', 'available',
    'total_joins', v_total,
    'unique_viewers', v_unique,
    'peak_concurrent', v_peak,
    'avg_watch_seconds', case when v_total = 0 then null else round(v_avg) end,
    'timeline', v_timeline
  );
end $$;

-- Retention: deletes attendance rows older than the interval. Service role only. NOT scheduled by this script.
-- Decision needed (Ethan/Noé): how long to keep (proposal: 12 months for aggregates, rows 90 days). Then schedule with pg_cron.
create or replace function public.purge_stage_attendance(p_older_than interval default interval '90 days')
returns bigint
language plpgsql security definer set search_path = public
as $$
declare n bigint;
begin
  if p_older_than < interval '7 days' then raise exception 'Refusing to purge rows younger than 7 days'; end if;
  delete from public.stage_attendance where joined_at < now() - p_older_than;
  get diagnostics n = row_count;
  return n;
end $$;

revoke all on function public.stage_attendance_join(uuid, text), public.stage_attendance_ping(uuid, boolean),
  public.stage_host_stats(uuid), public.purge_stage_attendance(interval) from public, anon;
grant execute on function public.stage_attendance_join(uuid, text), public.stage_attendance_ping(uuid, boolean),
  public.stage_host_stats(uuid) to authenticated;
revoke all on function public.purge_stage_attendance(interval) from authenticated;
grant execute on function public.purge_stage_attendance(interval) to service_role;
