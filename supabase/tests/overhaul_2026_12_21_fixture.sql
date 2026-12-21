-- Throwaway-database fixture for docs/security/overhaul-2026-12-21 (run by scripts/test-overhaul-sql.sh, never production).
-- The smallest copy of what the nine lots expect to find in production, with the definitions they replace. Fictional users only.
\set ON_ERROR_STOP on
set timezone = 'UTC';
create schema auth; create table auth.users(id uuid primary key);
create function auth.uid() returns uuid language sql stable as $$ select nullif(current_setting('app.uid', true),'')::uuid $$;
do $$ begin create role anon; exception when duplicate_object then null; end $$;
do $$ begin create role authenticated; exception when duplicate_object then null; end $$;
do $$ begin create role service_role bypassrls; exception when duplicate_object then null; end $$;
alter default privileges in schema public grant all on tables to anon, authenticated, service_role;
alter default privileges in schema public grant all on functions to anon, authenticated, service_role;
grant usage on schema public, auth to anon, authenticated, service_role;
grant execute on function auth.uid() to anon, authenticated, service_role;

-- meetings (migration 20260512184606)
create table public.meetings (id uuid primary key default gen_random_uuid(), host_id uuid not null references auth.users(id) on delete cascade,
  share_token text not null default replace(gen_random_uuid()::text, '-', ''), profile_booking_id uuid null, title text);
create table public.meeting_participants (id uuid primary key default gen_random_uuid(), meeting_id uuid not null references public.meetings(id) on delete cascade,
  user_id uuid null references auth.users(id) on delete cascade, role text not null default 'attendee' check (role in ('host','cohost','attendee','guest')),
  status text not null default 'invited' check (status in ('invited','knocking','joined','left','denied','removed')));
create function public.is_meeting_member(_meeting_id uuid, _user_id uuid) returns boolean language sql stable security definer set search_path = public as $$
  select exists (select 1 from public.meetings m where m.id = _meeting_id and m.host_id = _user_id)
      or exists (select 1 from public.meeting_participants p where p.meeting_id = _meeting_id and p.user_id = _user_id); $$;
create function public.is_meeting_host(_meeting_id uuid, _user_id uuid) returns boolean language sql stable security definer set search_path = public as $$
  select exists (select 1 from public.meetings m where m.id = _meeting_id and m.host_id = _user_id); $$;
alter table public.meetings enable row level security; alter table public.meeting_participants enable row level security;
create policy "Hosts manage their meetings" on public.meetings for all to authenticated using (host_id = auth.uid()) with check (host_id = auth.uid());
create policy "Members can view meetings" on public.meetings for select to authenticated using (public.is_meeting_member(id, auth.uid()));
create policy "Hosts manage participants" on public.meeting_participants for all to authenticated
  using (public.is_meeting_host(meeting_id, auth.uid())) with check (public.is_meeting_host(meeting_id, auth.uid()));
create policy "Members view participants" on public.meeting_participants for select to authenticated using (public.is_meeting_member(meeting_id, auth.uid()));
create policy "User updates own participant row" on public.meeting_participants for update to authenticated using (user_id = auth.uid()) with check (user_id = auth.uid());

-- Kreto memory (migration 20260504115911; the embedding is text here, the lot never reads it)
create table public.copilot_memories (id uuid primary key default gen_random_uuid(), user_id uuid not null, content text, last_used_at timestamptz, use_count int not null default 0);
alter table public.copilot_memories enable row level security;
create function public.match_copilot_memories(p_user_id uuid, p_query_embedding text, p_match_count int default 6, p_min_similarity real default 0.55)
  returns table (id uuid, content text) language sql stable security definer set search_path = public as $$
  select m.id, m.content from public.copilot_memories m where m.user_id = p_user_id limit p_match_count; $$;
create function public.touch_copilot_memory(p_memory_id uuid) returns void language sql security definer set search_path = public as $$
  update public.copilot_memories set last_used_at = now(), use_count = use_count + 1 where id = p_memory_id; $$;

-- profile_account (migration 20260910160000)
create table public.profile_account (user_id uuid primary key, bio text, subscription_tier text, verification_status text, payment_verified boolean);
alter table public.profile_account enable row level security;
create policy "Own row" on public.profile_account for all to authenticated using (user_id = auth.uid()) with check (user_id = auth.uid());

-- events (migration 20260508013501)
create table public.profiles (id uuid primary key);
create table public.projects (id uuid primary key default gen_random_uuid(), event_id uuid, created_by uuid not null);
create table public.project_collaborators (project_id uuid not null references public.projects(id), user_id uuid not null, status text not null default 'invited');
create table public.event_guest_matches (id uuid primary key default gen_random_uuid(), event_id uuid not null, user_a uuid not null, user_b uuid not null);
alter table public.event_guest_matches enable row level security;
create function public.is_event_project_member(_event_id uuid, _user_id uuid) returns boolean language sql stable security definer set search_path = public as $$
  select exists (select 1 from public.projects p left join public.project_collaborators pc on pc.project_id = p.id
                  where p.event_id = _event_id and (p.created_by = _user_id or pc.user_id = _user_id)); $$;
create policy "Hosts can view event matches" on public.event_guest_matches for select to authenticated using (public.is_event_project_member(event_id, auth.uid()));
create policy "Users can view their own matches" on public.event_guest_matches for select to authenticated using (auth.uid() = user_a or auth.uid() = user_b);
create policy "Hosts can manage matches" on public.event_guest_matches for all to authenticated
  using (public.is_event_project_member(event_id, auth.uid())) with check (public.is_event_project_member(event_id, auth.uid()));

-- People: 1 ann (host), 2 ben, 3 cat, 4 dan, 5 eve, 6 fay, 7 pat (partner), 8 quinn (partner)
insert into auth.users select ('00000000-0000-0000-0000-' || lpad(n::text, 12, '0'))::uuid from generate_series(1, 8) n;
insert into public.meetings (id, host_id) values ('10000000-0000-0000-0000-000000000001', '00000000-0000-0000-0000-000000000001');
insert into public.meeting_participants (meeting_id, user_id, status) values
  ('10000000-0000-0000-0000-000000000001', '00000000-0000-0000-0000-000000000002', 'joined'),
  ('10000000-0000-0000-0000-000000000001', '00000000-0000-0000-0000-000000000003', 'removed'),
  ('10000000-0000-0000-0000-000000000001', '00000000-0000-0000-0000-000000000004', 'invited');
insert into public.copilot_memories (id, user_id, content) values ('20000000-0000-0000-0000-000000000001', '00000000-0000-0000-0000-000000000001', 'm');
insert into public.projects (id, event_id, created_by) values ('30000000-0000-0000-0000-000000000001', '40000000-0000-0000-0000-000000000001', '00000000-0000-0000-0000-000000000001');
insert into public.project_collaborators values ('30000000-0000-0000-0000-000000000001', '00000000-0000-0000-0000-000000000005', 'invited'),
  ('30000000-0000-0000-0000-000000000001', '00000000-0000-0000-0000-000000000006', 'accepted');
insert into public.event_guest_matches (event_id, user_a, user_b) values ('40000000-0000-0000-0000-000000000001', '00000000-0000-0000-0000-000000000007', '00000000-0000-0000-0000-000000000008');
