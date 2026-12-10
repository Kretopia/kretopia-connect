-- MANAGER MODE V2, SLICE 1: representations, versioned terms, invitations, clients, management links, commission ledger (DRAFT, NOT APPLIED).
-- Paste into the legacy production backend SQL editor only after Noé's explicit go. Design: docs/ux/MANAGER_MODE_V2.md.
-- Additive and non-destructive: creates 7 tables, 3 guard functions, helpers and RPCs. Renames, alters or drops NOTHING that exists.
-- It does not touch talent_managers, talent_referrals, referral_commissions, milestone_commission_transfers or any payment function:
-- v1 keeps running unchanged, and NOTHING here moves or charges money. The ledger only RECORDS what the terms say.
--
-- Defaults used for the open decisions (change them BEFORE pasting, see mv2_max_commission_bps()):
--   D3 cap 20% (2000 bps), one ACTIVE manager per talent (D4), base 'talent_net', bearer 'talent' (D1 recommendation B), ledger only (D9).
--   D7 eligibility is the minimum today: an ACTIVE talent_managers row. Payout-account and complete-profile checks are NOT in this script
--   (their table/columns are not known here): extend mv2_manager_is_eligible() once Noé/Ethan decide.
--
-- Safety design:
--  * No table grants to anon or authenticated beyond what RLS allows. Writes go ONLY through the RPCs below, except manager_clients
--    (owner-only CRUD under RLS). Ledger and terms are append-only (triggers refuse UPDATE/DELETE/TRUNCATE; terms allow one acceptance stamp).
--  * Ledger rows are written only by service_role functions (record_managed_payment, record_managed_reversal), meant to be called by the
--    payment edge function with the service key. A manager cannot forge an accrual.
--  * Integer minor units, one currency per row, half-even rounding, rate and base snapshotted on every row. Test rows (livemode=false)
--    are stored but the app must never show them as earnings.
--
-- PRECHECK (expect: talent_managers, projects, milestones exist; none of the 8 new tables exist):
--   select to_regclass('public.talent_managers') is not null as tm, to_regclass('public.projects') is not null as p,
--          (select count(*) from pg_class where relnamespace = 'public'::regnamespace and relname in ('manager_representations','representation_terms',
--            'manager_invitations','manager_clients','project_management_links','commission_ledger','commission_disputes')) as already_there;   -- expect true, true, 0
-- POSTCHECK (expect: 7 tables all with RLS on; the functions exist; anon cannot execute any of them):
--   select count(*) filter (where c.relrowsecurity) as rls_on, count(*) as tables from pg_class c where c.relnamespace = 'public'::regnamespace
--     and c.relname in ('manager_representations','representation_terms','manager_invitations','manager_clients','project_management_links','commission_ledger','commission_disputes');  -- expect 7, 7
--   select has_function_privilege('anon', 'public.accept_manager_invitation(text)', 'EXECUTE') as anon_can_accept,
--          has_function_privilege('authenticated', 'public.record_managed_payment(uuid,uuid,bigint,text,text,boolean)', 'EXECUTE') as user_can_write_ledger;   -- expect false, false
-- ROLLBACK (loses only v2 rows; v1 data is untouched):
--   drop table if exists public.commission_disputes, public.commission_ledger, public.project_management_links, public.manager_clients,
--     public.manager_invitations, public.representation_terms, public.manager_representations cascade;
--   drop function if exists public.mv2_max_commission_bps(), public.mv2_owns_manager(uuid), public.mv2_manager_is_eligible(uuid), public.mv2_round_bps(bigint, integer),
--     public.mv2_terms_guard(), public.mv2_ledger_guard(), public.mv2_ledger_no_truncate(), public.manager_create_invitation(integer, text, text, text, uuid, integer),
--     public.manager_revoke_invitation(uuid), public.get_manager_invitation(text), public.accept_manager_invitation(text), public.decline_manager_invitation(text),
--     public.end_representation(uuid, text), public.set_representation_paused(uuid, boolean), public.propose_representation_terms(uuid, integer, text, text, text),
--     public.accept_representation_terms(uuid), public.get_my_representation(), public.record_managed_payment(uuid, uuid, bigint, text, text, boolean),
--     public.record_managed_reversal(uuid, text, bigint, text), public.mark_commission_paid_external(uuid, text), public.raise_commission_dispute(uuid, text);

-- ---------------------------------------------------------------------------------------------------------------------------------
-- Configuration and helpers
-- ---------------------------------------------------------------------------------------------------------------------------------
create or replace function public.mv2_max_commission_bps() returns integer language sql immutable as $$ select 2000 $$;   -- D3: 20%. Ethan decides.

create or replace function public.mv2_owns_manager(p_manager uuid) returns boolean
language sql stable security definer set search_path = public as $$
  select exists (select 1 from public.talent_managers m where m.id = p_manager and m.manager_user_id = auth.uid())
$$;

-- D7 minimum for now: an active manager profile. Extend here (payout account, complete profile) once decided.
create or replace function public.mv2_manager_is_eligible(p_user uuid) returns boolean
language sql stable security definer set search_path = public as $$
  select exists (select 1 from public.talent_managers m where m.manager_user_id = p_user and m.is_active)
$$;

-- Half-even rounding of base * bps / 10000 on integers (sign-safe). 5 x 10% = 0.5 -> 0; 15 x 10% = 1.5 -> 2; 25 x 10% = 2.5 -> 2.
create or replace function public.mv2_round_bps(p_base bigint, p_bps integer) returns bigint language plpgsql immutable as $$
declare n numeric := abs(p_base)::numeric * p_bps; q bigint := floor(n / 10000); r numeric := n - q * 10000;
begin
  if r * 2 > 10000 or (r * 2 = 10000 and q % 2 = 1) then q := q + 1; end if;
  return case when p_base < 0 then -q else q end;
end $$;

-- ---------------------------------------------------------------------------------------------------------------------------------
-- Tables
-- ---------------------------------------------------------------------------------------------------------------------------------
create table if not exists public.manager_representations (
  id             uuid primary key default gen_random_uuid(),
  manager_id     uuid not null references public.talent_managers(id) on delete cascade,
  talent_user_id uuid not null references auth.users(id) on delete cascade,
  status         text not null default 'active' check (status in ('invited', 'active', 'paused', 'ended')),
  invited_at     timestamptz not null default now(),
  accepted_at    timestamptz,
  ended_at       timestamptz,
  ended_by       uuid,
  end_reason     text check (end_reason is null or char_length(end_reason) <= 500),
  created_at     timestamptz not null default now(),
  constraint mv2_rep_end_consistent check ((status = 'ended') = (ended_at is not null))
);
-- D4: one live representation per talent, and one per (manager, talent).
create unique index if not exists mv2_rep_one_live_per_talent on public.manager_representations (talent_user_id) where status in ('invited', 'active', 'paused');
create index if not exists mv2_rep_manager_idx on public.manager_representations (manager_id, status);

create table if not exists public.representation_terms (
  id                uuid primary key default gen_random_uuid(),
  representation_id uuid not null references public.manager_representations(id) on delete cascade,
  version           integer not null check (version >= 1),
  commission_bps    integer not null check (commission_bps between 0 and 10000),
  base              text not null default 'talent_net' check (base in ('talent_net', 'gross')),
  bearer            text not null default 'talent' check (bearer in ('talent', 'client')),
  scope             text not null default 'managed_jobs' check (scope in ('managed_jobs', 'all_jobs')),
  proposed_by       uuid not null,
  proposed_at       timestamptz not null default now(),
  accepted_at       timestamptz,
  effective_from    timestamptz,
  unique (representation_id, version),
  constraint mv2_terms_accept_pair check ((accepted_at is null) = (effective_from is null))
);
create unique index if not exists mv2_terms_one_pending on public.representation_terms (representation_id) where accepted_at is null;

create table if not exists public.manager_invitations (
  id                         uuid primary key default gen_random_uuid(),
  manager_id                 uuid not null references public.talent_managers(id) on delete cascade,
  token_hash                 text not null unique,
  invitee_user_id            uuid references auth.users(id) on delete cascade,   -- null = anyone with the link
  commission_bps             integer not null check (commission_bps between 0 and 10000),
  base                       text not null default 'talent_net' check (base in ('talent_net', 'gross')),
  bearer                     text not null default 'talent' check (bearer in ('talent', 'client')),
  scope                      text not null default 'managed_jobs' check (scope in ('managed_jobs', 'all_jobs')),
  expires_at                 timestamptz not null,
  revoked_at                 timestamptz,
  declined_at                timestamptz,
  accepted_representation_id uuid references public.manager_representations(id),
  created_at                 timestamptz not null default now()
);
create index if not exists mv2_inv_manager_idx on public.manager_invitations (manager_id, created_at desc);

create table if not exists public.manager_clients (
  id         uuid primary key default gen_random_uuid(),
  manager_id uuid not null references public.talent_managers(id) on delete cascade,
  name       text not null check (char_length(name) between 1 and 120),
  company    text check (company is null or char_length(company) <= 120),
  email      text check (email is null or char_length(email) <= 254),
  currency   text check (currency is null or currency ~ '^[A-Z]{3}$'),
  notes      text check (notes is null or char_length(notes) <= 2000),
  created_at timestamptz not null default now()
);
create index if not exists mv2_clients_manager_idx on public.manager_clients (manager_id, created_at desc);

create table if not exists public.project_management_links (
  id                uuid primary key default gen_random_uuid(),
  project_id        uuid not null references public.projects(id) on delete cascade,
  manager_id        uuid not null references public.talent_managers(id) on delete cascade,
  representation_id uuid not null references public.manager_representations(id),
  talent_user_id    uuid not null,
  client_id         uuid references public.manager_clients(id) on delete set null,
  terms_id          uuid not null references public.representation_terms(id),   -- the snapshot that applies to this job
  source            text not null check (source in ('own_client', 'opportunity', 'smart_match', 'browse')),
  created_at        timestamptz not null default now(),
  revoked_at        timestamptz
);
create unique index if not exists mv2_link_one_live on public.project_management_links (project_id, talent_user_id) where revoked_at is null;
create index if not exists mv2_link_manager_idx on public.project_management_links (manager_id);

create table if not exists public.commission_ledger (
  id                uuid primary key default gen_random_uuid(),
  manager_id        uuid not null references public.talent_managers(id),
  talent_user_id    uuid not null,
  representation_id uuid not null references public.manager_representations(id),
  terms_id          uuid not null references public.representation_terms(id),
  project_id        uuid not null,
  milestone_id      uuid not null,
  payment_ref       text,
  livemode          boolean not null,
  kind              text not null check (kind in ('accrual', 'reversal', 'paid_external')),
  related_id        uuid references public.commission_ledger(id),   -- the accrual a reversal or an external payout refers to
  currency          text not null check (currency ~ '^[A-Z]{3}$'),
  base_minor        bigint not null,
  rate_bps          integer not null check (rate_bps between 0 and 10000),
  commission_minor  bigint not null,
  recorded_at       timestamptz not null default now(),
  recorded_by       uuid,
  note              text check (note is null or char_length(note) <= 500),
  constraint mv2_ledger_related check ((kind = 'accrual') = (related_id is null)),
  constraint mv2_ledger_sign check (
    (kind = 'accrual' and base_minor >= 0 and commission_minor >= 0) or
    (kind = 'reversal' and base_minor <= 0 and commission_minor <= 0) or
    (kind = 'paid_external' and base_minor = 0 and commission_minor >= 0))
);
create unique index if not exists mv2_ledger_one_accrual on public.commission_ledger (milestone_id, talent_user_id) where kind = 'accrual';
create unique index if not exists mv2_ledger_one_payout on public.commission_ledger (related_id) where kind = 'paid_external';
create unique index if not exists mv2_ledger_one_ref on public.commission_ledger (kind, payment_ref) where payment_ref is not null;
create index if not exists mv2_ledger_manager_idx on public.commission_ledger (manager_id, recorded_at desc);
create index if not exists mv2_ledger_talent_idx on public.commission_ledger (talent_user_id, recorded_at desc);

create table if not exists public.commission_disputes (
  id          uuid primary key default gen_random_uuid(),
  ledger_id   uuid not null references public.commission_ledger(id),
  raised_by   uuid not null references auth.users(id),
  reason      text not null check (char_length(reason) between 3 and 1000),
  status      text not null default 'open' check (status in ('open', 'resolved', 'rejected')),
  resolved_by uuid,
  resolved_at timestamptz,
  created_at  timestamptz not null default now()
);
create unique index if not exists mv2_dispute_one_open on public.commission_disputes (ledger_id) where status = 'open';

-- ---------------------------------------------------------------------------------------------------------------------------------
-- Guards: terms are immutable except the one acceptance stamp; the ledger is append-only; the cap lives in the database.
-- ---------------------------------------------------------------------------------------------------------------------------------
create or replace function public.mv2_terms_guard() returns trigger language plpgsql set search_path = public as $$
begin
  if tg_op = 'DELETE' then raise exception 'representation_terms are immutable' using errcode = '42501'; end if;
  if tg_op = 'INSERT' then
    if new.commission_bps > public.mv2_max_commission_bps() then
      raise exception 'commission above the allowed cap' using errcode = '23514';
    end if;
    return new;
  end if;
  -- UPDATE: only the one-time acceptance stamp
  if old.accepted_at is null and new.accepted_at is not null
     and (new.id, new.representation_id, new.version, new.commission_bps, new.base, new.bearer, new.scope, new.proposed_by, new.proposed_at)
       = (old.id, old.representation_id, old.version, old.commission_bps, old.base, old.bearer, old.scope, old.proposed_by, old.proposed_at) then
    return new;
  end if;
  raise exception 'representation_terms are immutable' using errcode = '42501';
end $$;
drop trigger if exists mv2_terms_guard_trg on public.representation_terms;
create trigger mv2_terms_guard_trg before insert or update or delete on public.representation_terms for each row execute function public.mv2_terms_guard();

create or replace function public.mv2_ledger_guard() returns trigger language plpgsql set search_path = public as $$
begin raise exception 'commission_ledger is append-only' using errcode = '42501'; end $$;
create or replace function public.mv2_ledger_no_truncate() returns trigger language plpgsql set search_path = public as $$
begin raise exception 'commission_ledger is append-only' using errcode = '42501'; end $$;
drop trigger if exists mv2_ledger_guard_trg on public.commission_ledger;
create trigger mv2_ledger_guard_trg before update or delete on public.commission_ledger for each row execute function public.mv2_ledger_guard();
drop trigger if exists mv2_ledger_truncate_trg on public.commission_ledger;
create trigger mv2_ledger_truncate_trg before truncate on public.commission_ledger for each statement execute function public.mv2_ledger_no_truncate();

-- ---------------------------------------------------------------------------------------------------------------------------------
-- RLS: reads only; every write goes through an RPC. manager_clients is owner-only CRUD.
-- ---------------------------------------------------------------------------------------------------------------------------------
alter table public.manager_representations enable row level security;
alter table public.representation_terms enable row level security;
alter table public.manager_invitations enable row level security;
alter table public.manager_clients enable row level security;
alter table public.project_management_links enable row level security;
alter table public.commission_ledger enable row level security;
alter table public.commission_disputes enable row level security;

drop policy if exists mv2_rep_read on public.manager_representations;
create policy mv2_rep_read on public.manager_representations for select to authenticated
  using (talent_user_id = auth.uid() or public.mv2_owns_manager(manager_id));

drop policy if exists mv2_terms_read on public.representation_terms;
create policy mv2_terms_read on public.representation_terms for select to authenticated
  using (exists (select 1 from public.manager_representations r where r.id = representation_id
                 and (r.talent_user_id = auth.uid() or public.mv2_owns_manager(r.manager_id))));

drop policy if exists mv2_inv_read on public.manager_invitations;
create policy mv2_inv_read on public.manager_invitations for select to authenticated using (public.mv2_owns_manager(manager_id));

drop policy if exists mv2_clients_all on public.manager_clients;
create policy mv2_clients_all on public.manager_clients for all to authenticated
  using (public.mv2_owns_manager(manager_id)) with check (public.mv2_owns_manager(manager_id));

drop policy if exists mv2_link_read on public.project_management_links;
create policy mv2_link_read on public.project_management_links for select to authenticated
  using (talent_user_id = auth.uid() or public.mv2_owns_manager(manager_id));

drop policy if exists mv2_ledger_read on public.commission_ledger;
create policy mv2_ledger_read on public.commission_ledger for select to authenticated
  using (talent_user_id = auth.uid() or public.mv2_owns_manager(manager_id));

drop policy if exists mv2_dispute_read on public.commission_disputes;
create policy mv2_dispute_read on public.commission_disputes for select to authenticated
  using (raised_by = auth.uid() or exists (select 1 from public.commission_ledger l where l.id = ledger_id and public.mv2_owns_manager(l.manager_id)));

revoke all on public.manager_representations, public.representation_terms, public.manager_invitations, public.manager_clients,
  public.project_management_links, public.commission_ledger, public.commission_disputes from anon, authenticated, public;
grant select on public.manager_representations, public.representation_terms, public.manager_invitations,
  public.project_management_links, public.commission_ledger, public.commission_disputes to authenticated;
grant select, insert, update, delete on public.manager_clients to authenticated;

-- ---------------------------------------------------------------------------------------------------------------------------------
-- RPCs (all SECURITY DEFINER with a fixed search_path; each checks auth.uid())
-- ---------------------------------------------------------------------------------------------------------------------------------
-- Manager: create an invitation (link or for one profile). The raw token is returned ONCE; only its hash is stored.
create or replace function public.manager_create_invitation(p_commission_bps integer, p_base text default 'talent_net', p_bearer text default 'talent',
  p_scope text default 'managed_jobs', p_invitee uuid default null, p_ttl_days integer default 14)
returns table (invitation_id uuid, token text, expires_at timestamptz)
language plpgsql security definer set search_path = public as $$
declare uid uuid := auth.uid(); mid uuid; tok text; iid uuid; exp timestamptz;
begin
  if uid is null then raise exception 'not_authenticated' using errcode = '28000'; end if;
  if not public.mv2_manager_is_eligible(uid) then raise exception 'not_eligible' using errcode = '42501'; end if;
  select m.id into mid from public.talent_managers m where m.manager_user_id = uid and m.is_active;
  if p_commission_bps is null or p_commission_bps < 0 or p_commission_bps > public.mv2_max_commission_bps() then raise exception 'commission_out_of_range' using errcode = '23514'; end if;
  if p_ttl_days is null or p_ttl_days < 1 or p_ttl_days > 60 then raise exception 'bad_expiry' using errcode = '22023'; end if;
  if p_invitee is not null and p_invitee = uid then raise exception 'cannot_invite_self' using errcode = '22023'; end if;
  tok := replace(gen_random_uuid()::text || gen_random_uuid()::text, '-', '');
  exp := now() + make_interval(days => p_ttl_days);
  insert into public.manager_invitations (manager_id, token_hash, invitee_user_id, commission_bps, base, bearer, scope, expires_at)
    values (mid, encode(sha256(convert_to(tok, 'utf8')), 'hex'), p_invitee, p_commission_bps, p_base, p_bearer, p_scope, exp) returning id into iid;
  return query select iid, tok, exp;
end $$;

create or replace function public.manager_revoke_invitation(p_invitation uuid) returns void
language plpgsql security definer set search_path = public as $$
begin
  update public.manager_invitations i set revoked_at = now()
   where i.id = p_invitation and public.mv2_owns_manager(i.manager_id) and i.revoked_at is null and i.accepted_representation_id is null;
  if not found then raise exception 'invitation_not_found' using errcode = 'P0002'; end if;
end $$;

-- Talent: preview what an invitation offers (public-safe: agency name, terms, expiry; never the manager's other data).
create or replace function public.get_manager_invitation(p_token text)
returns table (state text, manager_name text, organization text, commission_bps integer, base text, bearer text, scope text, expires_at timestamptz)
language plpgsql stable security definer set search_path = public as $$
declare r public.manager_invitations; m public.talent_managers;
begin
  if auth.uid() is null then raise exception 'not_authenticated' using errcode = '28000'; end if;
  select * into r from public.manager_invitations i where i.token_hash = encode(sha256(convert_to(p_token, 'utf8')), 'hex');
  if not found or (r.invitee_user_id is not null and r.invitee_user_id <> auth.uid()) then
    return query select 'not_found'::text, null::text, null::text, null::integer, null::text, null::text, null::text, null::timestamptz; return;
  end if;
  select * into m from public.talent_managers x where x.id = r.manager_id;
  return query select case when r.accepted_representation_id is not null then 'used'
                           when r.revoked_at is not null then 'revoked' when r.declined_at is not null then 'declined'
                           when r.expires_at <= now() then 'expired' else 'open' end,
    m.display_name, m.organization, r.commission_bps, r.base, r.bearer, r.scope, r.expires_at;
end $$;

create or replace function public.accept_manager_invitation(p_token text) returns uuid
language plpgsql security definer set search_path = public as $$
declare uid uuid := auth.uid(); r public.manager_invitations; rid uuid; tid uuid; mgr_user uuid;
begin
  if uid is null then raise exception 'not_authenticated' using errcode = '28000'; end if;
  select * into r from public.manager_invitations i where i.token_hash = encode(sha256(convert_to(p_token, 'utf8')), 'hex') for update;
  if not found or (r.invitee_user_id is not null and r.invitee_user_id <> uid) then raise exception 'invitation_not_found' using errcode = 'P0002'; end if;
  if r.accepted_representation_id is not null then raise exception 'invitation_used' using errcode = '22023'; end if;
  if r.revoked_at is not null or r.declined_at is not null then raise exception 'invitation_closed' using errcode = '22023'; end if;
  if r.expires_at <= now() then raise exception 'invitation_expired' using errcode = '22023'; end if;
  select m.manager_user_id into mgr_user from public.talent_managers m where m.id = r.manager_id and m.is_active;
  if mgr_user is null then raise exception 'manager_inactive' using errcode = '22023'; end if;
  if mgr_user = uid then raise exception 'cannot_represent_self' using errcode = '22023'; end if;
  if exists (select 1 from public.manager_representations x where x.talent_user_id = uid and x.status in ('invited', 'active', 'paused')) then
    raise exception 'already_represented' using errcode = '23505';
  end if;
  insert into public.manager_representations (manager_id, talent_user_id, status, accepted_at) values (r.manager_id, uid, 'active', now()) returning id into rid;
  insert into public.representation_terms (representation_id, version, commission_bps, base, bearer, scope, proposed_by, accepted_at, effective_from)
    values (rid, 1, r.commission_bps, r.base, r.bearer, r.scope, mgr_user, now(), now()) returning id into tid;
  update public.manager_invitations set accepted_representation_id = rid where id = r.id;
  return rid;
end $$;

create or replace function public.decline_manager_invitation(p_token text) returns void
language plpgsql security definer set search_path = public as $$
begin
  if auth.uid() is null then raise exception 'not_authenticated' using errcode = '28000'; end if;
  update public.manager_invitations i set declined_at = now()
   where i.token_hash = encode(sha256(convert_to(p_token, 'utf8')), 'hex') and i.invitee_user_id = auth.uid()
     and i.accepted_representation_id is null and i.declined_at is null and i.revoked_at is null;
  if not found then raise exception 'invitation_not_found' using errcode = 'P0002'; end if;
end $$;

-- Either side ends a representation. Past ledger rows and already-linked jobs are untouched (they keep their snapshot).
create or replace function public.end_representation(p_representation uuid, p_reason text default null) returns void
language plpgsql security definer set search_path = public as $$
declare uid uuid := auth.uid(); r public.manager_representations;
begin
  if uid is null then raise exception 'not_authenticated' using errcode = '28000'; end if;
  select * into r from public.manager_representations x where x.id = p_representation for update;
  if not found or not (r.talent_user_id = uid or public.mv2_owns_manager(r.manager_id)) then raise exception 'representation_not_found' using errcode = 'P0002'; end if;
  if r.status = 'ended' then return; end if;
  update public.manager_representations set status = 'ended', ended_at = now(), ended_by = uid, end_reason = left(p_reason, 500) where id = r.id;
end $$;

create or replace function public.set_representation_paused(p_representation uuid, p_paused boolean) returns void
language plpgsql security definer set search_path = public as $$
begin
  update public.manager_representations r set status = case when p_paused then 'paused' else 'active' end
   where r.id = p_representation and r.talent_user_id = auth.uid() and r.status in ('active', 'paused');
  if not found then raise exception 'representation_not_found' using errcode = 'P0002'; end if;
end $$;

-- Manager proposes version n+1; it applies only after the talent accepts it, and only prospectively.
create or replace function public.propose_representation_terms(p_representation uuid, p_commission_bps integer, p_base text default 'talent_net',
  p_bearer text default 'talent', p_scope text default 'managed_jobs') returns uuid
language plpgsql security definer set search_path = public as $$
declare r public.manager_representations; v integer; tid uuid;
begin
  select * into r from public.manager_representations x where x.id = p_representation;
  if not found or not public.mv2_owns_manager(r.manager_id) then raise exception 'representation_not_found' using errcode = 'P0002'; end if;
  if r.status not in ('active', 'paused') then raise exception 'representation_not_live' using errcode = '22023'; end if;
  select coalesce(max(t.version), 0) + 1 into v from public.representation_terms t where t.representation_id = r.id;
  insert into public.representation_terms (representation_id, version, commission_bps, base, bearer, scope, proposed_by)
    values (r.id, v, p_commission_bps, p_base, p_bearer, p_scope, auth.uid()) returning id into tid;   -- the unique pending index allows only one open proposal
  return tid;
end $$;

create or replace function public.accept_representation_terms(p_terms uuid) returns void
language plpgsql security definer set search_path = public as $$
declare t public.representation_terms; r public.manager_representations;
begin
  select * into t from public.representation_terms x where x.id = p_terms;
  if not found then raise exception 'terms_not_found' using errcode = 'P0002'; end if;
  select * into r from public.manager_representations x where x.id = t.representation_id;
  if r.talent_user_id <> coalesce(auth.uid(), '00000000-0000-0000-0000-000000000000'::uuid) then raise exception 'terms_not_found' using errcode = 'P0002'; end if;
  if r.status not in ('active', 'paused') then raise exception 'representation_not_live' using errcode = '22023'; end if;
  if t.accepted_at is not null then return; end if;
  update public.representation_terms set accepted_at = now(), effective_from = now() where id = t.id;
end $$;

-- Talent's own view: who represents me, on which accepted terms, plus a proposal waiting for me. Public-safe agency fields only.
create or replace function public.get_my_representation()
returns table (representation_id uuid, status text, manager_name text, organization text, accepted_at timestamptz,
               terms_id uuid, version integer, commission_bps integer, base text, bearer text, scope text, effective_from timestamptz,
               pending_terms_id uuid, pending_commission_bps integer, pending_base text, pending_bearer text)
language sql stable security definer set search_path = public as $$
  select r.id, r.status, m.display_name, m.organization, r.accepted_at,
         ct.id, ct.version, ct.commission_bps, ct.base, ct.bearer, ct.scope, ct.effective_from,
         pt.id, pt.commission_bps, pt.base, pt.bearer
    from public.manager_representations r
    join public.talent_managers m on m.id = r.manager_id
    left join lateral (select * from public.representation_terms t where t.representation_id = r.id and t.accepted_at is not null order by t.version desc limit 1) ct on true
    left join lateral (select * from public.representation_terms t where t.representation_id = r.id and t.accepted_at is null limit 1) pt on true
   where r.talent_user_id = auth.uid() and r.status in ('active', 'paused')
$$;

-- SERVICE ROLE ONLY: record what a captured payment owes a manager under the job's snapshot terms. Never moves money.
-- Returns the ledger id, or NULL when the project has no live management link (nothing is written). Idempotent per (milestone, talent).
create or replace function public.record_managed_payment(p_project uuid, p_milestone uuid, p_base_minor bigint, p_currency text, p_payment_ref text, p_livemode boolean)
returns uuid language plpgsql security definer set search_path = public as $$
declare l public.project_management_links; t public.representation_terms; c bigint; lid uuid;
begin
  if p_base_minor is null or p_base_minor < 0 then raise exception 'bad_amount' using errcode = '22023'; end if;
  select * into l from public.project_management_links x where x.project_id = p_project and x.revoked_at is null order by x.created_at limit 1;
  if not found then return null; end if;
  select * into t from public.representation_terms x where x.id = l.terms_id;
  c := public.mv2_round_bps(p_base_minor, t.commission_bps);
  insert into public.commission_ledger (manager_id, talent_user_id, representation_id, terms_id, project_id, milestone_id, payment_ref, livemode, kind, currency, base_minor, rate_bps, commission_minor)
    values (l.manager_id, l.talent_user_id, l.representation_id, t.id, p_project, p_milestone, p_payment_ref, coalesce(p_livemode, false), 'accrual', upper(p_currency), p_base_minor, t.commission_bps, c)
    on conflict do nothing returning id into lid;
  if lid is null then select id into lid from public.commission_ledger where milestone_id = p_milestone and talent_user_id = l.talent_user_id and kind = 'accrual'; end if;
  return lid;
end $$;

-- SERVICE ROLE ONLY: a refund or lost dispute. Proportional to the original accrual; total reversals can never exceed it.
create or replace function public.record_managed_reversal(p_milestone uuid, p_payment_ref text, p_reversed_base_minor bigint, p_note text default null)
returns uuid language plpgsql security definer set search_path = public as $$
declare a public.commission_ledger; already_base bigint; already_comm bigint; c bigint; lid uuid;
begin
  if p_payment_ref is null or p_reversed_base_minor is null or p_reversed_base_minor <= 0 then raise exception 'bad_amount' using errcode = '22023'; end if;
  select * into a from public.commission_ledger x where x.milestone_id = p_milestone and x.kind = 'accrual' order by x.recorded_at limit 1;
  if not found then return null; end if;
  select coalesce(-sum(base_minor), 0), coalesce(-sum(commission_minor), 0) into already_base, already_comm
    from public.commission_ledger x where x.related_id = a.id and x.kind = 'reversal';
  if already_base + p_reversed_base_minor > a.base_minor then raise exception 'reversal_exceeds_accrual' using errcode = '22023'; end if;
  -- the last reversal takes the exact remainder, so the rows always add up to the accrual (no rounding drift)
  if already_base + p_reversed_base_minor = a.base_minor then c := a.commission_minor - already_comm;
  else c := least(public.mv2_round_bps(p_reversed_base_minor, a.rate_bps), a.commission_minor - already_comm); end if;
  insert into public.commission_ledger (manager_id, talent_user_id, representation_id, terms_id, project_id, milestone_id, payment_ref, livemode, kind, related_id, currency, base_minor, rate_bps, commission_minor, note)
    values (a.manager_id, a.talent_user_id, a.representation_id, a.terms_id, a.project_id, a.milestone_id, p_payment_ref, a.livemode, 'reversal', a.id, a.currency, -p_reversed_base_minor, a.rate_bps, -c, left(p_note, 500))
    on conflict do nothing returning id into lid;
  if lid is null then select id into lid from public.commission_ledger where kind = 'reversal' and payment_ref = p_payment_ref; end if;
  return lid;
end $$;

-- Manager records that an accrual was settled OUTSIDE Kretopia (bank transfer etc.). A record, not a payment.
create or replace function public.mark_commission_paid_external(p_accrual uuid, p_reference text) returns uuid
language plpgsql security definer set search_path = public as $$
declare a public.commission_ledger; lid uuid;
begin
  if p_reference is null or char_length(btrim(p_reference)) < 2 then raise exception 'reference_required' using errcode = '22023'; end if;
  select * into a from public.commission_ledger x where x.id = p_accrual and x.kind = 'accrual';
  if not found or not public.mv2_owns_manager(a.manager_id) then raise exception 'ledger_not_found' using errcode = 'P0002'; end if;
  insert into public.commission_ledger (manager_id, talent_user_id, representation_id, terms_id, project_id, milestone_id, livemode, kind, related_id, currency, base_minor, rate_bps, commission_minor, recorded_by, note)
    values (a.manager_id, a.talent_user_id, a.representation_id, a.terms_id, a.project_id, a.milestone_id, a.livemode, 'paid_external', a.id, a.currency, 0, a.rate_bps,
            a.commission_minor + coalesce((select sum(commission_minor) from public.commission_ledger x where x.related_id = a.id and x.kind = 'reversal'), 0),
            auth.uid(), left(btrim(p_reference), 500))
    on conflict do nothing returning id into lid;
  if lid is null then select id into lid from public.commission_ledger where related_id = a.id and kind = 'paid_external'; end if;
  return lid;
end $$;

-- Talent flags a commission line. Resolution is by support (service role), never automatic.
create or replace function public.raise_commission_dispute(p_ledger uuid, p_reason text) returns uuid
language plpgsql security definer set search_path = public as $$
declare l public.commission_ledger; did uuid;
begin
  select * into l from public.commission_ledger x where x.id = p_ledger;
  if not found or l.talent_user_id <> coalesce(auth.uid(), '00000000-0000-0000-0000-000000000000'::uuid) then raise exception 'ledger_not_found' using errcode = 'P0002'; end if;
  insert into public.commission_disputes (ledger_id, raised_by, reason) values (l.id, auth.uid(), p_reason) returning id into did;
  return did;
end $$;

-- ---------------------------------------------------------------------------------------------------------------------------------
-- Execute grants: nothing for anon/public; users get only the RPCs meant for them; the ledger writers are service_role only.
-- ---------------------------------------------------------------------------------------------------------------------------------
revoke all on function public.mv2_owns_manager(uuid), public.mv2_manager_is_eligible(uuid), public.mv2_round_bps(bigint, integer), public.mv2_max_commission_bps(),
  public.manager_create_invitation(integer, text, text, text, uuid, integer), public.manager_revoke_invitation(uuid), public.get_manager_invitation(text),
  public.accept_manager_invitation(text), public.decline_manager_invitation(text), public.end_representation(uuid, text), public.set_representation_paused(uuid, boolean),
  public.propose_representation_terms(uuid, integer, text, text, text), public.accept_representation_terms(uuid), public.get_my_representation(),
  public.record_managed_payment(uuid, uuid, bigint, text, text, boolean), public.record_managed_reversal(uuid, text, bigint, text),
  public.mark_commission_paid_external(uuid, text), public.raise_commission_dispute(uuid, text) from public, anon, authenticated;
grant execute on function public.mv2_owns_manager(uuid), public.manager_create_invitation(integer, text, text, text, uuid, integer), public.manager_revoke_invitation(uuid),
  public.get_manager_invitation(text), public.accept_manager_invitation(text), public.decline_manager_invitation(text), public.end_representation(uuid, text),
  public.set_representation_paused(uuid, boolean), public.propose_representation_terms(uuid, integer, text, text, text), public.accept_representation_terms(uuid),
  public.get_my_representation(), public.mark_commission_paid_external(uuid, text), public.raise_commission_dispute(uuid, text) to authenticated;
grant execute on function public.record_managed_payment(uuid, uuid, bigint, text, text, boolean), public.record_managed_reversal(uuid, text, bigint, text),
  public.mv2_round_bps(bigint, integer), public.mv2_max_commission_bps(), public.mv2_manager_is_eligible(uuid) to service_role;
