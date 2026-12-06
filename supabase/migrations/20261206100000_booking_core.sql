-- Service booking, part 1 of 4: services (versioned), resources and hours, clients, the activity log.
-- REVIEW FILE: not applied anywhere. Paste first. Additive only. Rollback: drop the objects this file creates (reverse order).
--
-- Kretopia's booking module lets a professional (tattoo first; hair & makeup and photography are only templates of the same tables) sell
-- time and work to clients. Tenancy is the workspace owner: every row carries owner_id and no function ever joins across owners.
--   * a service is edited by adding a NEW immutable version; a project always points at the version the client actually saw;
--   * availability is expressed in the resource's own IANA zone (Bali: Asia/Makassar), never in the server's zone;
--   * people read their own rows; every state change goes through a function that holds the rules (parts 2-4).
-- Guests never touch these tables: a server function (service role) calls SECURITY DEFINER functions after proving access.

create extension if not exists btree_gist;

create or replace function public.booking_refuse_change() returns trigger language plpgsql as $$
begin raise exception 'booking: % on % is not allowed (this record is append-only; add a new version or a reversal)', tg_op, tg_table_name using errcode = '42501'; end $$;

create or replace function public.booking_valid_tz(p_tz text) returns boolean language sql stable as $$
  select exists (select 1 from pg_timezone_names where name = p_tz) $$;

-- The caller must be the workspace owner. A signed-in person (auth.uid() set) can only act as themselves; the service role (auth.uid() is
-- null) is trusted server code that has already authenticated the owner, so it passes the owner explicitly.
create or replace function public.booking_assert_owner(p_owner uuid) returns void language plpgsql stable as $$
begin
  if p_owner is null then raise exception 'booking: owner required' using errcode = '42501'; end if;
  if auth.uid() is not null and auth.uid() <> p_owner then raise exception 'booking: not_owner' using errcode = '42501'; end if;
end $$;

-- ── services, versioned ──────────────────────────────────────────────────────────────────────────────────────────────────
create table if not exists public.booking_services (
  id uuid primary key default gen_random_uuid(),
  owner_id uuid not null references auth.users(id),
  slug text not null check (slug ~ '^[a-z0-9]+(-[a-z0-9]+)*$' and length(slug) between 2 and 60),
  vertical text not null check (vertical in ('tattoo','hair_makeup','photography','other')),
  kind text not null check (kind in ('fixed','quote')),
  status text not null default 'draft' check (status in ('draft','published','archived')),
  published_version_id uuid,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  unique (owner_id, slug)
);

create table if not exists public.booking_service_versions (
  id uuid primary key default gen_random_uuid(),
  service_id uuid not null references public.booking_services(id),
  owner_id uuid not null references auth.users(id),
  version integer not null check (version >= 1),
  title text not null check (length(btrim(title)) between 1 and 120),
  description text check (description is null or length(description) <= 4000),
  duration_minutes integer not null check (duration_minutes between 10 and 720),
  buffer_before_minutes integer not null default 0 check (buffer_before_minutes between 0 and 240),
  buffer_after_minutes integer not null default 0 check (buffer_after_minutes between 0 and 240),
  price_idr bigint check (price_idr is null or price_idr >= 0),      -- the fixed price, or the "from" estimate of a quoted service
  price_is_from boolean not null default false,
  deposit_idr bigint not null default 0 check (deposit_idr >= 0),
  cancellation_policy text not null default '' check (length(cancellation_policy) <= 4000),
  hold_minutes integer not null default 15 check (hold_minutes between 5 and 1440),
  template jsonb not null default '{}'::jsonb,                        -- vertical template: a configuration, not a fork
  created_at timestamptz not null default now(),
  unique (service_id, version),
  check (price_idr is null or deposit_idr <= price_idr)
);
-- (the deferred FK lets a service point at its newest version without an insert-order problem)
alter table public.booking_services drop constraint if exists booking_services_published_fk;
alter table public.booking_services add constraint booking_services_published_fk foreign key (published_version_id) references public.booking_service_versions(id) deferrable initially deferred;
-- A version is numbered by the database (so two tabs cannot collide), takes its owner from the service, and can never change.
-- A version is numbered by the database (so two tabs cannot collide), takes its owner from the service, and can never change.
create or replace function public.booking_version_assign() returns trigger language plpgsql as $$
declare s public.booking_services%rowtype;
begin
  select * into s from public.booking_services where id = new.service_id for update;
  if not found then raise exception 'booking: service not found' using errcode = '23503'; end if;
  new.owner_id := s.owner_id;
  new.version := coalesce((select max(version) from public.booking_service_versions where service_id = new.service_id), 0) + 1;
  return new;
end $$;
drop trigger if exists booking_service_versions_assign on public.booking_service_versions;
create trigger booking_service_versions_assign before insert on public.booking_service_versions for each row execute function public.booking_version_assign();
drop trigger if exists booking_service_versions_immutable on public.booking_service_versions;
create trigger booking_service_versions_immutable before update or delete on public.booking_service_versions for each row execute function public.booking_refuse_change();

-- A service can only be published on one of its own versions; its owner and slug are fixed once created.
create or replace function public.booking_service_guard() returns trigger language plpgsql as $$
begin
  if tg_op = 'UPDATE' and (new.owner_id <> old.owner_id or new.kind <> old.kind or new.vertical <> old.vertical) then
    raise exception 'booking: owner, kind and vertical of a service cannot change (make a new service)' using errcode = '23514';
  end if;
  if new.status = 'published' then
    if new.published_version_id is null then raise exception 'booking: publish needs a version' using errcode = '23514'; end if;
    if not exists (select 1 from public.booking_service_versions v where v.id = new.published_version_id and v.service_id = new.id) then
      raise exception 'booking: the published version must be a version of this service' using errcode = '23514';
    end if;
  elsif new.published_version_id is not null and not exists (select 1 from public.booking_service_versions v where v.id = new.published_version_id and v.service_id = new.id) then
    raise exception 'booking: the published version must be a version of this service' using errcode = '23514';
  end if;
  new.updated_at := now();
  return new;
end $$;
drop trigger if exists booking_services_guard on public.booking_services;
create trigger booking_services_guard before insert or update on public.booking_services for each row execute function public.booking_service_guard();

-- ── resources and availability (local time, in the resource's own zone) ─────────────────────────────────────────────────
create table if not exists public.booking_resources (
  id uuid primary key default gen_random_uuid(),
  owner_id uuid not null references auth.users(id),
  name text not null check (length(btrim(name)) between 1 and 80),
  timezone text not null default 'Asia/Makassar',                     -- Bali time
  active boolean not null default true,
  created_at timestamptz not null default now()
);
create or replace function public.booking_resource_guard() returns trigger language plpgsql as $$
begin
  if not public.booking_valid_tz(new.timezone) then raise exception 'booking: unknown time zone %', new.timezone using errcode = '22023'; end if;
  if tg_op = 'UPDATE' and new.owner_id <> old.owner_id then raise exception 'booking: owner cannot change' using errcode = '23514'; end if;
  return new;
end $$;
drop trigger if exists booking_resources_guard on public.booking_resources;
create trigger booking_resources_guard before insert or update on public.booking_resources for each row execute function public.booking_resource_guard();

create table if not exists public.booking_availability_rules (
  id uuid primary key default gen_random_uuid(),
  owner_id uuid not null references auth.users(id),
  resource_id uuid not null references public.booking_resources(id) on delete cascade,
  weekday smallint not null check (weekday between 0 and 6),          -- 0 = Sunday, in the resource's zone
  start_minute integer not null check (start_minute between 0 and 1439),
  end_minute integer not null check (end_minute between 1 and 1440),
  active boolean not null default true,
  created_at timestamptz not null default now(),
  check (end_minute > start_minute)
);
create index if not exists booking_availability_rules_resource on public.booking_availability_rules (resource_id, weekday);
create or replace function public.booking_rule_guard() returns trigger language plpgsql as $$
begin
  if not exists (select 1 from public.booking_resources r where r.id = new.resource_id and r.owner_id = new.owner_id) then
    raise exception 'booking: the resource belongs to someone else' using errcode = '42501';
  end if;
  return new;
end $$;
drop trigger if exists booking_availability_rules_guard on public.booking_availability_rules;
create trigger booking_availability_rules_guard before insert or update on public.booking_availability_rules for each row execute function public.booking_rule_guard();

-- Is [start, end) inside the resource's open hours, on one local day? Pure and stable: it reads the rules, it changes nothing.
create or replace function public.booking_inside_availability(p_resource uuid, p_start timestamptz, p_end timestamptz) returns boolean language plpgsql stable as $$
declare tz text; s timestamp; e timestamp; sm integer; em integer;
begin
  select timezone into tz from public.booking_resources where id = p_resource and active;
  if tz is null then return false; end if;
  s := p_start at time zone tz; e := p_end at time zone tz;
  if e::date <> s::date and not (e::time = time '00:00' and e::date = s::date + 1) then return false; end if;   -- one local day
  sm := extract(hour from s)::int * 60 + extract(minute from s)::int;
  em := case when e::date <> s::date then 1440 else extract(hour from e)::int * 60 + extract(minute from e)::int end;
  return exists (select 1 from public.booking_availability_rules r
                 where r.resource_id = p_resource and r.active and r.weekday = extract(dow from s)::int and r.start_minute <= sm and r.end_minute >= em);
end $$;

-- ── clients: one tenant's address book, never merged across tenants ──────────────────────────────────────────────────────
create table if not exists public.booking_clients (
  id uuid primary key default gen_random_uuid(),
  owner_id uuid not null references auth.users(id),
  display_name text not null check (length(btrim(display_name)) between 1 and 120),
  email text check (email is null or (length(email) <= 254 and email = lower(btrim(email)))),
  phone text check (phone is null or length(phone) <= 32),
  email_verified_at timestamptz,
  user_id uuid references auth.users(id),                              -- set only when the client claims an account later
  marketing_opt_in boolean not null default false,                     -- separate from any review or credit permission
  private_notes text check (private_notes is null or length(private_notes) <= 4000),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  check (email is not null or phone is not null)
);
-- Within one workspace a verified-or-given email is one person. Across workspaces they are different rows by construction: there is no
-- merge function and no cross-owner key, so two tenants can never be silently joined.
create unique index if not exists booking_clients_owner_email on public.booking_clients (owner_id, email) where email is not null;

-- ── activity log: append-only, no raw personal or receipt content ───────────────────────────────────────────────────────
create table if not exists public.booking_activity_events (
  id bigint generated always as identity primary key,
  owner_id uuid not null references auth.users(id),
  project_id uuid,
  session_id uuid,
  actor_type text not null check (actor_type in ('owner','client','system')),
  event text not null check (event ~ '^[a-z][a-z_]{2,60}$'),
  metadata jsonb not null default '{}'::jsonb check (not (metadata ?| array['email','phone','reference','proof','account_number','receipt','name','notes','merchant_name'])),
  created_at timestamptz not null default now()
);
create index if not exists booking_activity_events_owner on public.booking_activity_events (owner_id, created_at desc);
drop trigger if exists booking_activity_immutable on public.booking_activity_events;
create trigger booking_activity_immutable before update or delete on public.booking_activity_events for each row execute function public.booking_refuse_change();
drop trigger if exists booking_activity_no_truncate on public.booking_activity_events;
create trigger booking_activity_no_truncate before truncate on public.booking_activity_events for each statement execute function public.booking_refuse_change();

create or replace function public.booking_log(p_owner uuid, p_project uuid, p_session uuid, p_actor text, p_event text, p_meta jsonb default '{}'::jsonb) returns void language sql security definer set search_path = public as $$
  insert into public.booking_activity_events (owner_id, project_id, session_id, actor_type, event, metadata) values (p_owner, p_project, p_session, p_actor, p_event, coalesce(p_meta, '{}'::jsonb)) $$;

-- ── access: people read their own rows; they write only the simple configuration tables ─────────────────────────────────
alter table public.booking_services enable row level security;
alter table public.booking_service_versions enable row level security;
alter table public.booking_resources enable row level security;
alter table public.booking_availability_rules enable row level security;
alter table public.booking_clients enable row level security;
alter table public.booking_activity_events enable row level security;

drop policy if exists booking_services_owner_select on public.booking_services;
create policy booking_services_owner_select on public.booking_services for select to authenticated using (owner_id = auth.uid());
drop policy if exists booking_services_owner_insert on public.booking_services;
create policy booking_services_owner_insert on public.booking_services for insert to authenticated with check (owner_id = auth.uid());
drop policy if exists booking_services_owner_update on public.booking_services;
create policy booking_services_owner_update on public.booking_services for update to authenticated using (owner_id = auth.uid()) with check (owner_id = auth.uid());

drop policy if exists booking_versions_owner_select on public.booking_service_versions;
create policy booking_versions_owner_select on public.booking_service_versions for select to authenticated using (owner_id = auth.uid());
drop policy if exists booking_versions_owner_insert on public.booking_service_versions;
create policy booking_versions_owner_insert on public.booking_service_versions for insert to authenticated
  with check (exists (select 1 from public.booking_services s where s.id = service_id and s.owner_id = auth.uid()));

drop policy if exists booking_resources_owner_all on public.booking_resources;
create policy booking_resources_owner_all on public.booking_resources for all to authenticated using (owner_id = auth.uid()) with check (owner_id = auth.uid());
drop policy if exists booking_rules_owner_all on public.booking_availability_rules;
create policy booking_rules_owner_all on public.booking_availability_rules for all to authenticated using (owner_id = auth.uid()) with check (owner_id = auth.uid());

drop policy if exists booking_clients_owner_select on public.booking_clients;
create policy booking_clients_owner_select on public.booking_clients for select to authenticated using (owner_id = auth.uid());
drop policy if exists booking_clients_owner_insert on public.booking_clients;
create policy booking_clients_owner_insert on public.booking_clients for insert to authenticated with check (owner_id = auth.uid());
drop policy if exists booking_clients_owner_update on public.booking_clients;
create policy booking_clients_owner_update on public.booking_clients for update to authenticated using (owner_id = auth.uid()) with check (owner_id = auth.uid());

drop policy if exists booking_activity_owner_select on public.booking_activity_events;
create policy booking_activity_owner_select on public.booking_activity_events for select to authenticated using (owner_id = auth.uid());

revoke all on public.booking_services, public.booking_service_versions, public.booking_resources, public.booking_availability_rules, public.booking_clients, public.booking_activity_events from public, anon, authenticated;
grant select on public.booking_services, public.booking_service_versions, public.booking_resources, public.booking_availability_rules, public.booking_clients, public.booking_activity_events to authenticated;
grant insert on public.booking_services, public.booking_service_versions, public.booking_resources, public.booking_availability_rules, public.booking_clients to authenticated;
grant update (slug, status, published_version_id) on public.booking_services to authenticated;
grant update (name, timezone, active) on public.booking_resources to authenticated;
grant update (weekday, start_minute, end_minute, active) on public.booking_availability_rules to authenticated;
grant delete on public.booking_availability_rules to authenticated;
grant update (display_name, phone, marketing_opt_in, private_notes) on public.booking_clients to authenticated;
grant all on public.booking_services, public.booking_service_versions, public.booking_resources, public.booking_availability_rules, public.booking_clients, public.booking_activity_events to service_role;
revoke all on function public.booking_log(uuid,uuid,uuid,text,text,jsonb) from public, anon, authenticated;
grant execute on function public.booking_log(uuid,uuid,uuid,text,text,jsonb) to service_role;
grant execute on function public.booking_assert_owner(uuid), public.booking_valid_tz(text), public.booking_inside_availability(uuid,timestamptz,timestamptz) to authenticated, service_role;
