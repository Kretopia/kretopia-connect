-- Behaviour + cross-tenant test for MANAGER_V2_JOBS_PASTE.sql on a THROWAWAY local PostgreSQL (never production). Run:
--   psql -v ON_ERROR_STOP=1 -d <scratch db> -f docs/security/MANAGER_V2_JOBS_TEST.sql      (or scripts/test-manager-v2-sql.sh)
-- Stubs the pieces the scripts need: roles, auth.users, auth.uid(), talent_managers, and projects / project_collaborators with the REAL column names
-- (legacyTypes.ts). The real constraints, triggers and RLS of those two tables are NOT reproduced: only the smoke test on the real backend can show them.
-- !!! TEST FILE, NOT A PASTE SCRIPT. Never paste this into Supabase or any real database: it creates roles, an auth schema and a stub projects table,
-- and uses psql's \i. The scripts to paste are docs/security/MANAGER_V2_PASTE.sql and MANAGER_V2_JOBS_PASTE.sql. This guard refuses to run on a Supabase-like database.
do $$ begin
  if exists (select 1 from pg_namespace where nspname in ('storage', 'realtime', 'supabase_migrations', 'extensions', 'graphql_public')) then
    raise exception 'STOP: this is a test file for a throwaway local PostgreSQL, not a paste script';
  end if;
end $$;
do $$ begin  -- roles are cluster-wide: another test file may have made them already
  if not exists (select 1 from pg_roles where rolname = 'anon') then create role anon nologin; end if;
  if not exists (select 1 from pg_roles where rolname = 'authenticated') then create role authenticated nologin; end if;
  if not exists (select 1 from pg_roles where rolname = 'service_role') then create role service_role nologin; end if;
end $$;
create schema auth;
create table auth.users (id uuid primary key);
create function auth.uid() returns uuid language sql stable as $$ select nullif(current_setting('request.jwt.claim.sub', true), '')::uuid $$;
grant usage on schema auth to anon, authenticated, service_role; grant execute on function auth.uid() to anon, authenticated, service_role;
grant usage on schema public to anon, authenticated, service_role;
create table public.talent_managers (id uuid primary key default gen_random_uuid(), manager_user_id uuid not null, display_name text, organization text, is_active boolean not null default true);
alter table public.talent_managers enable row level security;
create policy tm_own on public.talent_managers for all to authenticated using (manager_user_id = auth.uid()) with check (manager_user_id = auth.uid());
grant select, insert, update, delete on public.talent_managers to authenticated;
create table public.projects (
  id uuid primary key default gen_random_uuid(), title text not null, description text, created_by uuid not null, status text default 'active',
  workspace_type text not null default 'general', deal_type text not null default 'personal', currency text not null default 'USD', deadline date, budget text,
  client_name text, client_price numeric, creative_payout numeric, margin_type text, margin_value numeric, setup_completed boolean not null default false,
  track_as_credit boolean not null default false, agent_mode boolean not null default false, recap_published boolean not null default false,
  created_at timestamptz default now(), updated_at timestamptz default now(),
  constraint stub_no_boom check (title <> 'BOOM'));   -- lets the test force a failing project insert
create table public.project_collaborators (
  id uuid primary key default gen_random_uuid(), project_id uuid not null references public.projects(id) on delete cascade, user_id uuid, email text, invited_by uuid not null,
  role text not null, agent_role text, status text not null default 'pending', invited_at timestamptz not null default now(), accepted_at timestamptz,
  created_at timestamptz not null default now(), updated_at timestamptz not null default now());
\i docs/security/MANAGER_V2_PASTE.sql
\i docs/security/MANAGER_V2_JOBS_PASTE.sql

grant all on all tables in schema public to service_role;
alter role service_role bypassrls;
create table public.res (name text, ok boolean, detail text);
grant all on public.res to public;
create function public.t_try(q text) returns text language plpgsql as $$ begin execute q; return 'ok'; exception when others then return sqlstate || ':' || sqlerrm; end $$;
grant execute on function public.t_try(text) to public;

insert into auth.users values ('00000000-0000-0000-0000-0000000000a1'),('00000000-0000-0000-0000-0000000000a2'),
  ('00000000-0000-0000-0000-0000000000b1'),('00000000-0000-0000-0000-0000000000b2'),('00000000-0000-0000-0000-0000000000c1');
insert into public.talent_managers (id, manager_user_id, display_name, organization) values
  ('aaaaaaaa-0000-0000-0000-00000000000a', '00000000-0000-0000-0000-0000000000a1', 'Ana Agency', 'Ana Agency Ltd'),
  ('bbbbbbbb-0000-0000-0000-00000000000b', '00000000-0000-0000-0000-0000000000a2', 'Bo Bookings', null);

do $$
declare
  mA uuid := '00000000-0000-0000-0000-0000000000a1'; mB uuid := '00000000-0000-0000-0000-0000000000a2';
  t1 uuid := '00000000-0000-0000-0000-0000000000b1'; t2 uuid := '00000000-0000-0000-0000-0000000000b2'; x uuid := '00000000-0000-0000-0000-0000000000c1';
  mgrA uuid := 'aaaaaaaa-0000-0000-0000-00000000000a';
  tok text; repA uuid; repB uuid; clA uuid; clA_eur uuid; clB uuid; j1 uuid; j2 uuid; j3 uuid; pid uuid; r record; n int; tv2 uuid; link_terms uuid; v1_terms uuid; i int;
begin
  -- setup: Ana represents t1 at 10% (bearer talent), Bo represents t2 at 15% (bearer client)
  set local role authenticated; perform set_config('request.jwt.claim.sub', mA::text, false);
  select i2.token into tok from public.manager_create_invitation(1000) i2;
  perform set_config('request.jwt.claim.sub', t1::text, false); repA := public.accept_manager_invitation(tok);
  perform set_config('request.jwt.claim.sub', mB::text, false);
  select i2.token into tok from public.manager_create_invitation(1500, 'talent_net', 'client') i2;
  perform set_config('request.jwt.claim.sub', t2::text, false); repB := public.accept_manager_invitation(tok);
  perform set_config('request.jwt.claim.sub', mA::text, false);
  insert into public.manager_clients (manager_id, name, currency) values (mgrA, 'Acme', 'USD') returning id into clA;
  insert into public.manager_clients (manager_id, name, currency) values (mgrA, 'Euro Co', 'EUR') returning id into clA_eur;
  perform set_config('request.jwt.claim.sub', mB::text, false);
  insert into public.manager_clients (manager_id, name) values ('bbbbbbbb-0000-0000-0000-00000000000b', 'Bo client') returning id into clB;
  reset role;
  select id into v1_terms from public.representation_terms where representation_id = repA and version = 1;

  -- ---------- proposing ----------
  set local role authenticated; perform set_config('request.jwt.claim.sub', mA::text, false);
  j1 := public.propose_managed_job(repA, clA, '  Brand film  ', 'Two-day shoot', 100000, 'USD', null);
  reset role;
  insert into res values ('manager proposes a job: only a proposal exists, no project yet',
    (select status from public.managed_job_proposals where id = j1) = 'proposed' and (select count(*) from public.projects) = 0 and (select count(*) from public.project_management_links) = 0, '');
  insert into res values ('title is trimmed and the terms snapshot is v1', (select title = 'Brand film' and terms_id = v1_terms from public.managed_job_proposals where id = j1), '');

  set local role authenticated; perform set_config('request.jwt.claim.sub', x::text, false);
  insert into res values ('a non-manager cannot propose', public.t_try(format('select public.propose_managed_job(%L, %L, ''T'', null, 100, ''USD'')', repA, clA)) like '42501%', '');
  perform set_config('request.jwt.claim.sub', mB::text, false);
  insert into res values ('another manager cannot propose on someone else''s representation', public.t_try(format('select public.propose_managed_job(%L, %L, ''T'', null, 100, ''USD'')', repA, clB)) like 'P0002%', '');
  perform set_config('request.jwt.claim.sub', mA::text, false);
  insert into res values ('cannot use another manager''s client', public.t_try(format('select public.propose_managed_job(%L, %L, ''T'', null, 100, ''USD'')', repA, clB)) like 'P0002%', '');
  insert into res values ('a client is required', public.t_try(format('select public.propose_managed_job(%L, null, ''T'', null, 100, ''USD'')', repA)) like '22023%', '');
  insert into res values ('currency must match the client''s', public.t_try(format('select public.propose_managed_job(%L, %L, ''T'', null, 100, ''USD'')', repA, clA_eur)) like '22023%', '');
  insert into res values ('amount 0 refused', public.t_try(format('select public.propose_managed_job(%L, %L, ''T'', null, 0, ''USD'')', repA, clA)) like '22023%', '');
  insert into res values ('negative amount refused', public.t_try(format('select public.propose_managed_job(%L, %L, ''T'', null, -5, ''USD'')', repA, clA)) like '22023%', '');
  insert into res values ('lower-case currency refused', public.t_try(format('select public.propose_managed_job(%L, %L, ''T'', null, 100, ''usd'')', repA, clA)) like '22023%', '');
  insert into res values ('empty title refused', public.t_try(format('select public.propose_managed_job(%L, %L, ''   '', null, 100, ''USD'')', repA, clA)) like '22023%', '');
  reset role;

  -- ---------- who can read what ----------
  set local role authenticated; perform set_config('request.jwt.claim.sub', mB::text, false);
  select count(*) into n from public.managed_job_proposals;
  insert into res values ('another manager reads none of Ana''s proposals (RLS)', n = 0, n::text);
  perform set_config('request.jwt.claim.sub', t2::text, false);
  select count(*) into n from public.managed_job_proposals;
  insert into res values ('another talent reads none', n = 0 and (select count(*) from public.get_my_managed_jobs()) = 0, '');
  perform set_config('request.jwt.claim.sub', mA::text, false);
  select count(*) into n from public.managed_job_proposals;
  insert into res values ('the manager reads their own proposals', n = 1, '');
  insert into res values ('no direct insert by a user', public.t_try(format('insert into public.managed_job_proposals (manager_id, representation_id, talent_user_id, terms_id, title, amount_minor, currency) values (%L, %L, %L, %L, ''x'', 1, ''USD'')', mgrA, repA, t1, v1_terms)) like '42501%', '');
  insert into res values ('no direct update by a user', public.t_try(format('update public.managed_job_proposals set status = ''accepted'' where id = %L', j1)) like '42501%', '');
  insert into res values ('no direct delete by a user', public.t_try('delete from public.managed_job_proposals') like '42501%', '');
  reset role;

  -- ---------- the talent sees the split computed by the database ----------
  set local role authenticated; perform set_config('request.jwt.claim.sub', t1::text, false);
  select * into r from public.get_my_managed_jobs() limit 1;
  insert into res values ('talent sees 100000 at 10% (talent bears): 90000 / 10000 / 0 extra', r.talent_minor = 90000 and r.manager_minor = 10000 and r.client_extra_minor = 0 and r.commission_bps = 1000 and r.manager_name = 'Ana Agency', row_to_json(r)::text);
  insert into res values ('split for the client-bears case: 100000 at 15% = 100000 / 15000 / 15000 extra',
    (select talent_minor = 100000 and manager_minor = 15000 and client_extra_minor = 15000 from public.mv2_split_minor(100000, 1500, 'client')), '');
  insert into res values ('split uses half-even: 15 at 10% = 2 (1.5 -> 2), talent 13', (select manager_minor = 2 and talent_minor = 13 from public.mv2_split_minor(15, 1000, 'talent')), '');
  reset role;

  -- ---------- a manager cannot answer for the talent ----------
  set local role authenticated; perform set_config('request.jwt.claim.sub', mA::text, false);
  insert into res values ('the manager cannot accept their own proposal', public.t_try(format('select public.respond_managed_job(%L, true)', j1)) like 'P0002%', '');
  reset role;
  insert into res values ('...and no project appeared', (select count(*) from public.projects) = 0, '');

  -- ---------- terms snapshot survives a later change ----------
  set local role authenticated; perform set_config('request.jwt.claim.sub', mA::text, false);
  tv2 := public.propose_representation_terms(repA, 1500);
  perform set_config('request.jwt.claim.sub', t1::text, false); perform public.accept_representation_terms(tv2);
  reset role;
  set local role authenticated; perform set_config('request.jwt.claim.sub', t1::text, false);
  pid := public.respond_managed_job(j1, true);
  reset role;
  select terms_id into link_terms from public.project_management_links where project_id = pid;
  insert into res values ('accept creates the project owned by the manager', (select created_by = mA and title = 'Brand film' and currency = 'USD' and client_name = 'Acme' from public.projects where id = pid), '');
  insert into res values ('...never writes the money columns', (select client_price is null and creative_payout is null and margin_type is null and margin_value is null and budget is null from public.projects where id = pid), '');
  insert into res values ('...adds the talent as an accepted creative collaborator', (select count(*) from public.project_collaborators where project_id = pid and user_id = t1 and status = 'accepted' and role = 'creative' and invited_by = mA and accepted_at is not null) = 1, '');
  insert into res values ('...links the project with the terms as they were at proposal time (v1, 10%), not the newer 15%', link_terms = v1_terms and (select count(*) from public.project_management_links where project_id = pid and source = 'own_client' and revoked_at is null and manager_id = mgrA and talent_user_id = t1) = 1, '');
  insert into res values ('...marks the proposal accepted with its project', (select status = 'accepted' and project_id = pid and decided_at is not null from public.managed_job_proposals where id = j1), '');
  set local role authenticated; perform set_config('request.jwt.claim.sub', t1::text, false);
  insert into res values ('answering twice is refused', public.t_try(format('select public.respond_managed_job(%L, true)', j1)) like '22023%', '');
  reset role;
  insert into res values ('...and made no second project', (select count(*) from public.projects) = 1, '');

  -- ---------- decline, withdraw ----------
  set local role authenticated; perform set_config('request.jwt.claim.sub', mA::text, false);
  j2 := public.propose_managed_job(repA, clA, 'Remix', null, 50000, 'USD');
  j3 := public.propose_managed_job(repA, clA, 'Teaser', null, 20000, 'USD');
  perform set_config('request.jwt.claim.sub', t1::text, false);
  perform public.respond_managed_job(j2, false);
  reset role;
  insert into res values ('decline closes the proposal and creates nothing', (select status = 'declined' and project_id is null from public.managed_job_proposals where id = j2) and (select count(*) from public.projects) = 1, '');
  set local role authenticated; perform set_config('request.jwt.claim.sub', mB::text, false);
  insert into res values ('another manager cannot withdraw it', public.t_try(format('select public.withdraw_managed_job(%L)', j3)) like 'P0002%', '');
  perform set_config('request.jwt.claim.sub', mA::text, false);
  perform public.withdraw_managed_job(j3);
  perform set_config('request.jwt.claim.sub', t1::text, false);
  insert into res values ('a withdrawn proposal can no longer be accepted', public.t_try(format('select public.respond_managed_job(%L, true)', j3)) like '22023%', '');
  reset role;

  -- ---------- pause and end ----------
  set local role authenticated; perform set_config('request.jwt.claim.sub', mA::text, false);
  j2 := public.propose_managed_job(repA, clA, 'Photo set', null, 30000, 'USD');
  perform set_config('request.jwt.claim.sub', t1::text, false);
  perform public.set_representation_paused(repA, true);
  insert into res values ('a paused representation cannot accept a job', public.t_try(format('select public.respond_managed_job(%L, true)', j2)) like '22023%', '');
  perform set_config('request.jwt.claim.sub', mA::text, false);
  insert into res values ('a paused representation takes no new proposal', public.t_try(format('select public.propose_managed_job(%L, %L, ''T'', null, 100, ''USD'')', repA, clA)) like '22023%', '');
  perform set_config('request.jwt.claim.sub', t1::text, false);
  perform public.set_representation_paused(repA, false);
  perform public.end_representation(repA, 'test');
  insert into res values ('an ended representation cannot accept a job', public.t_try(format('select public.respond_managed_job(%L, true)', j2)) like '22023%', '');
  perform set_config('request.jwt.claim.sub', mA::text, false);
  insert into res values ('an ended representation takes no new proposal', public.t_try(format('select public.propose_managed_job(%L, %L, ''T'', null, 100, ''USD'')', repA, clA)) like '22023%', '');
  reset role;
  insert into res values ('the already-linked job survives the end of the representation', (select count(*) from public.project_management_links where project_id = pid and revoked_at is null) = 1, '');
  insert into res values ('ending created no project', (select count(*) from public.projects) = 1, '');

  -- ---------- cap on open proposals, atomic failure ----------
  set local role authenticated; perform set_config('request.jwt.claim.sub', mB::text, false);
  for i in 1..20 loop perform public.propose_managed_job(repB, clB, 'Job ' || i, null, 1000, 'USD'); end loop;
  insert into res values ('21st open proposal refused', public.t_try(format('select public.propose_managed_job(%L, %L, ''One too many'', null, 1000, ''USD'')', repB, clB)) like '54000%', '');
  reset role;
  reset role;
  insert into public.managed_job_proposals (manager_id, representation_id, talent_user_id, client_id, terms_id, title, amount_minor, currency)
    select manager_id, representation_id, talent_user_id, client_id, terms_id, 'BOOM', 100, 'USD' from public.managed_job_proposals where title = 'Job 1' limit 1 returning id into j2;
  set local role authenticated; perform set_config('request.jwt.claim.sub', t2::text, false);
  insert into res values ('a failing project insert makes accept fail as a whole', public.t_try(format('select public.respond_managed_job(%L, true)', j2)) <> 'ok', '');
  reset role;
  insert into res values ('...leaving the proposal open and no project, collaborator or link behind',
    (select status from public.managed_job_proposals where id = j2) = 'proposed'
    and (select count(*) from public.projects where title = 'BOOM') = 0
    and (select count(*) from public.project_management_links where talent_user_id = t2) = 0
    and (select count(*) from public.project_collaborators where user_id = t2) = 0, '');

  -- ---------- grants ----------
  insert into res values ('anon cannot execute any job function',
    not has_function_privilege('anon', 'public.propose_managed_job(uuid, uuid, text, text, bigint, text, date)', 'EXECUTE')
    and not has_function_privilege('anon', 'public.respond_managed_job(uuid, boolean)', 'EXECUTE')
    and not has_function_privilege('anon', 'public.get_my_managed_jobs()', 'EXECUTE')
    and not has_function_privilege('anon', 'public.withdraw_managed_job(uuid)', 'EXECUTE'), '');
  insert into res values ('anon has no table access', not has_table_privilege('anon', 'public.managed_job_proposals', 'SELECT'), '');
  insert into res values ('RLS is on', (select relrowsecurity from pg_class where oid = 'public.managed_job_proposals'::regclass), '');
end $$;

select case when ok then 'PASS' else 'FAIL' end as result, name, case when ok then '' else detail end as detail from public.res order by ok, name;
select count(*) filter (where ok) as passed, count(*) filter (where not ok) as failed from public.res;
