-- Behaviour test for LIVE_ATTENDANCE_PASTE.sql on a THROWAWAY local PostgreSQL (never production). Run:
--   psql -v ON_ERROR_STOP=1 -d <scratch db> -f docs/security/LIVE_ATTENDANCE_TEST.sql
-- It stubs the Supabase pieces the script needs (roles, auth.users, auth.uid(), public.sound_stages).
create role anon nologin; create role authenticated nologin; create role service_role nologin;
create schema auth;
create table auth.users (id uuid primary key);
create function auth.uid() returns uuid language sql stable as $$ select nullif(current_setting('request.jwt.claim.sub', true), '')::uuid $$;
create table public.sound_stages (id uuid primary key default gen_random_uuid(), host_user_id uuid, is_live boolean default true, created_at timestamptz default now(), ended_at timestamptz);
\i docs/security/LIVE_ATTENDANCE_PASTE.sql

insert into auth.users values ('00000000-0000-0000-0000-00000000000a'),('00000000-0000-0000-0000-00000000000b'),('00000000-0000-0000-0000-00000000000c'),('00000000-0000-0000-0000-00000000000d');
insert into public.sound_stages (id, host_user_id) values ('11111111-1111-1111-1111-111111111111', '00000000-0000-0000-0000-00000000000a');
-- a stage that ended before any attendance existed
insert into public.sound_stages (id, host_user_id, is_live, created_at, ended_at) values ('22222222-2222-2222-2222-222222222222', '00000000-0000-0000-0000-00000000000a', false, now() - interval '3 days', now() - interval '3 days');

create temp table res (name text, ok boolean, detail text);
create or replace function pg_temp.as_user(u text) returns void language sql as $$ select set_config('request.jwt.claim.sub', u, false) $$;

do $$
declare
  host uuid := '00000000-0000-0000-0000-00000000000a'; b uuid := '00000000-0000-0000-0000-00000000000b';
  c uuid := '00000000-0000-0000-0000-00000000000c'; d uuid := '00000000-0000-0000-0000-00000000000d';
  st uuid := '11111111-1111-1111-1111-111111111111'; old uuid := '22222222-2222-2222-2222-222222222222';
  idb uuid; idc uuid; idd uuid; r jsonb; ok boolean;
begin
  -- not tracked: stage that ended before the first attendance row ever existed (no rows at all yet)
  perform set_config('request.jwt.claim.sub', host::text, false);
  r := public.stage_host_stats(old);
  insert into res values ('stage before tracking -> not_available', r->>'tracking' = 'not_available', r::text);

  perform set_config('request.jwt.claim.sub', host::text, false); idb := public.stage_attendance_join(st, 'audience');
  insert into res values ('host row is role host', (select role from public.stage_attendance where id = idb) = 'host', '');
  perform set_config('request.jwt.claim.sub', b::text, false); idb := public.stage_attendance_join(st, 'viewer');
  perform set_config('request.jwt.claim.sub', c::text, false); idc := public.stage_attendance_join(st, 'audience');
  perform set_config('request.jwt.claim.sub', d::text, false); idd := public.stage_attendance_join(st, 'host');   -- cannot claim host
  insert into res values ('cannot self-assign host role', (select role from public.stage_attendance where id = idd) = 'audience', '');
  perform set_config('request.jwt.claim.sub', b::text, false); insert into res values ('rejoin within 2 min reuses the row', public.stage_attendance_join(st, 'viewer') = idb, '');

  -- shape the timeline deterministically: b 10:00-10:30, c 10:10-10:20, d 10:25-10:45 (host excluded)
  update public.stage_attendance set joined_at = '2026-12-10 10:00+00', last_seen_at = '2026-12-10 10:30+00', left_at = '2026-12-10 10:30+00' where id = idb;
  update public.stage_attendance set joined_at = '2026-12-10 10:10+00', last_seen_at = '2026-12-10 10:20+00', left_at = '2026-12-10 10:20+00' where id = idc;
  update public.stage_attendance set joined_at = '2026-12-10 10:25+00', last_seen_at = '2026-12-10 10:45+00', left_at = null where id = idd;   -- never sent leave: ends at last heartbeat
  perform set_config('request.jwt.claim.sub', host::text, false);
  r := public.stage_host_stats(st);
  insert into res values ('total joins = 3', (r->>'total_joins')::int = 3, r::text);
  insert into res values ('unique = 3', (r->>'unique_viewers')::int = 3, '');
  insert into res values ('peak concurrent = 2', (r->>'peak_concurrent')::int = 2, r->>'peak_concurrent');
  insert into res values ('avg watch = (30+10+20)/3 = 20 min', (r->>'avg_watch_seconds')::int = 1200, r->>'avg_watch_seconds');
  insert into res values ('timeline present', jsonb_array_length(r->'timeline') > 0, '');
  insert into res values ('no identities in output', r::text !~ '0000000', '');

  -- non-host cannot read stats
  perform set_config('request.jwt.claim.sub', b::text, false);
  begin perform public.stage_host_stats(st); ok := false; exception when insufficient_privilege then ok := true; end;
  insert into res values ('non-host refused', ok, '');
  -- cannot ping someone else's row
  perform set_config('request.jwt.claim.sub', c::text, false); perform public.stage_attendance_ping(idd, true);
  insert into res values ('cannot close another user''s row', (select left_at from public.stage_attendance where id = idd) is null, '');
  -- anonymous refused
  perform set_config('request.jwt.claim.sub', '', false);
  begin perform public.stage_attendance_join(st, 'audience'); ok := false; exception when others then ok := true; end;
  insert into res values ('no session refused', ok, '');
  -- not live refused
  perform set_config('request.jwt.claim.sub', b::text, false);
  begin perform public.stage_attendance_join(old, 'audience'); ok := false; exception when others then ok := true; end;
  insert into res values ('ended stage refused', ok, '');
  -- privileges
  insert into res values ('anon cannot execute stats', not has_function_privilege('anon', 'public.stage_host_stats(uuid)', 'execute'), '');
  insert into res values ('authenticated cannot read table', not has_table_privilege('authenticated', 'public.stage_attendance', 'select'), '');
  insert into res values ('authenticated cannot purge', not has_function_privilege('authenticated', 'public.purge_stage_attendance(interval)', 'execute'), '');
  insert into res values ('service_role can purge', has_function_privilege('service_role', 'public.purge_stage_attendance(interval)', 'execute'), '');
  -- retention
  begin perform public.purge_stage_attendance(interval '1 day'); ok := false; exception when others then ok := true; end;
  insert into res values ('purge refuses <7 days', ok, '');
  update public.stage_attendance set joined_at = joined_at - interval '200 days', last_seen_at = last_seen_at - interval '200 days', left_at = left_at - interval '200 days' where id in (idb, idc);
  insert into res values ('purge removes old rows only', public.purge_stage_attendance(interval '90 days') = 2 and (select count(*) from public.stage_attendance) = 2, '');
  -- user deletion cascades
  delete from auth.users where id = host;
  insert into res values ('account deletion removes attendance', (select count(*) from public.stage_attendance where user_id = host) = 0, '');
end $$;
select case when ok then 'PASS' else 'FAIL' end as result, name, detail from res order by ok, name;
