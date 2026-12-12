-- MANAGER MODE V2, SLICE 3: managed job proposals (DRAFT, NOT APPLIED). Requires MANAGER_V2_PASTE.sql to be applied first.
-- Paste into the legacy production backend SQL editor only after Noé's explicit go. Design: docs/ux/MANAGER_MODE_V2.md (F6), proposal P6 in docs/ux/PROPOSALS.md.
-- Additive and non-destructive: creates 1 table and 5 functions. Renames, alters or drops NOTHING that exists, and does not touch any payment function.
--
-- What it does: a manager proposes a job for one represented talent (for one of the manager's own clients). The talent sees the split computed from
-- the terms that were in force when the proposal was made, and accepts or declines. ONLY ON ACCEPT does the database create the Studio project
-- (created_by = the manager, the talent added as an accepted 'creative' collaborator) and the project_management_links row that snapshots those terms.
-- Nothing here creates, captures, holds or pays any money: the agreed amount lives on the proposal; the project's money columns (client_price,
-- creative_payout, margin_*) are never written. The commission ledger is still fed by nothing.
--
-- Defaults chosen for the open decisions (Ethan can change them before pasting):
--   D1/D3 are those of MANAGER_V2_PASTE.sql (bearer talent, cap 20%); D7 minimum: mv2_manager_is_eligible(). At most 20 open proposals per representation.
--   Who may tag a project: only this function, and only for a project it creates itself, so a manager can never link a project they do not own.
--
-- Things that can only be verified on the real backend (the throwaway test uses stubs of projects and project_collaborators with the real column names):
--   NOT NULL / CHECK constraints, triggers and RLS on projects and project_collaborators. If the insert is refused, respond_managed_job fails as a whole and
--   nothing is half-created (one transaction). See docs/ux/MANAGER_V2_SMOKE_CHECKLIST.md.
--
-- PRECHECK (expect: true, true, true, false):
--   select to_regclass('public.manager_representations') is not null as v2_applied, to_regclass('public.projects') is not null as projects,
--          to_regclass('public.project_collaborators') is not null as collaborators, to_regclass('public.managed_job_proposals') is not null as already_there;   -- already_there must be false
-- POSTCHECK (expect: true, true, false, false):
--   select (select relrowsecurity from pg_class where oid = 'public.managed_job_proposals'::regclass) as rls_on,
--          has_function_privilege('authenticated', 'public.propose_managed_job(uuid, uuid, text, text, bigint, text, date)', 'EXECUTE') as user_can_propose,
--          has_function_privilege('anon', 'public.respond_managed_job(uuid, boolean)', 'EXECUTE') as anon_can_respond,
--          has_table_privilege('authenticated', 'public.managed_job_proposals', 'INSERT') as user_can_insert_directly;
-- ROLLBACK (loses only the proposals; projects already created stay, as ordinary projects):
--   drop table if exists public.managed_job_proposals cascade;
--   drop function if exists public.propose_managed_job(uuid, uuid, text, text, bigint, text, date), public.withdraw_managed_job(uuid),
--     public.respond_managed_job(uuid, boolean), public.get_my_managed_jobs(), public.mv2_split_minor(bigint, integer, text);

-- ---------------------------------------------------------------------------------------------------------------------------------
-- The split, computed once in the database so the screen shows exactly what a later ledger line will record (same half-even rounding).
-- ---------------------------------------------------------------------------------------------------------------------------------
create or replace function public.mv2_split_minor(p_amount bigint, p_bps integer, p_bearer text)
returns table (talent_minor bigint, manager_minor bigint, client_extra_minor bigint)
language sql stable security definer set search_path = public as $$
  select case when p_bearer = 'talent' then p_amount - public.mv2_round_bps(p_amount, p_bps) else p_amount end,
         public.mv2_round_bps(p_amount, p_bps),
         case when p_bearer = 'talent' then 0::bigint else public.mv2_round_bps(p_amount, p_bps) end
$$;

create table if not exists public.managed_job_proposals (
  id                uuid primary key default gen_random_uuid(),
  manager_id        uuid not null references public.talent_managers(id) on delete cascade,
  representation_id uuid not null references public.manager_representations(id),
  talent_user_id    uuid not null references auth.users(id) on delete cascade,
  client_id         uuid references public.manager_clients(id) on delete set null,
  terms_id          uuid not null references public.representation_terms(id),   -- the snapshot the talent is shown and the link will carry
  title             text not null check (char_length(title) between 1 and 120),
  brief             text check (brief is null or char_length(brief) <= 2000),
  amount_minor      bigint not null check (amount_minor > 0 and amount_minor <= 100000000000),   -- the talent's rate before the agency commission
  currency          text not null check (currency ~ '^[A-Z]{3}$'),
  deadline          date,
  status            text not null default 'proposed' check (status in ('proposed', 'accepted', 'declined', 'withdrawn')),
  project_id        uuid references public.projects(id) on delete set null,
  created_at        timestamptz not null default now(),
  decided_at        timestamptz,
  constraint mv2_job_decided check ((status = 'proposed') = (decided_at is null)),
  constraint mv2_job_project check (project_id is null or status = 'accepted')   -- a project exists only for an accepted job (it may later be deleted: set null)
);
create index if not exists mv2_job_manager_idx on public.managed_job_proposals (manager_id, created_at desc);
create index if not exists mv2_job_talent_idx on public.managed_job_proposals (talent_user_id, created_at desc);

alter table public.managed_job_proposals enable row level security;
drop policy if exists mv2_job_read on public.managed_job_proposals;
create policy mv2_job_read on public.managed_job_proposals for select to authenticated
  using (talent_user_id = auth.uid() or public.mv2_owns_manager(manager_id));
revoke all on public.managed_job_proposals from anon, authenticated, public;
grant select on public.managed_job_proposals to authenticated;

-- ---------------------------------------------------------------------------------------------------------------------------------
-- Manager proposes. Nothing is created except the proposal.
-- ---------------------------------------------------------------------------------------------------------------------------------
create or replace function public.propose_managed_job(p_representation uuid, p_client uuid, p_title text, p_brief text, p_amount_minor bigint,
                                                      p_currency text, p_deadline date default null) returns uuid
language plpgsql security definer set search_path = public as $$
declare uid uuid := auth.uid(); r public.manager_representations; c public.manager_clients; t public.representation_terms; pid uuid; open_n integer;
begin
  if uid is null then raise exception 'not_authenticated' using errcode = '28000'; end if;
  if not public.mv2_manager_is_eligible(uid) then raise exception 'not_eligible' using errcode = '42501'; end if;
  select * into r from public.manager_representations x where x.id = p_representation for share;
  if not found or not public.mv2_owns_manager(r.manager_id) then raise exception 'representation_not_found' using errcode = 'P0002'; end if;
  if r.status <> 'active' then raise exception 'representation_not_live' using errcode = '22023'; end if;   -- paused or ended: no new jobs
  if p_client is null then raise exception 'client_required' using errcode = '22023'; end if;
  select * into c from public.manager_clients x where x.id = p_client and x.manager_id = r.manager_id;
  if not found then raise exception 'client_not_found' using errcode = 'P0002'; end if;
  if p_currency is null or p_currency !~ '^[A-Z]{3}$' then raise exception 'bad_currency' using errcode = '22023'; end if;
  if c.currency is not null and c.currency <> p_currency then raise exception 'currency_mismatch' using errcode = '22023'; end if;
  if p_amount_minor is null or p_amount_minor <= 0 or p_amount_minor > 100000000000 then raise exception 'bad_amount' using errcode = '22023'; end if;
  if p_title is null or char_length(btrim(p_title)) = 0 or char_length(p_title) > 120 then raise exception 'bad_title' using errcode = '22023'; end if;
  if p_brief is not null and char_length(p_brief) > 2000 then raise exception 'bad_title' using errcode = '22023'; end if;
  select * into t from public.representation_terms x where x.representation_id = r.id and x.accepted_at is not null order by x.version desc limit 1;
  if not found then raise exception 'terms_not_found' using errcode = 'P0002'; end if;
  select count(*) into open_n from public.managed_job_proposals j where j.representation_id = r.id and j.status = 'proposed';
  if open_n >= 20 then raise exception 'too_many_open_proposals' using errcode = '54000'; end if;
  insert into public.managed_job_proposals (manager_id, representation_id, talent_user_id, client_id, terms_id, title, brief, amount_minor, currency, deadline)
    values (r.manager_id, r.id, r.talent_user_id, c.id, t.id, btrim(p_title), nullif(btrim(coalesce(p_brief, '')), ''), p_amount_minor, p_currency, p_deadline)
    returning id into pid;
  return pid;
end $$;

create or replace function public.withdraw_managed_job(p_job uuid) returns void
language plpgsql security definer set search_path = public as $$
begin
  update public.managed_job_proposals j set status = 'withdrawn', decided_at = now()
   where j.id = p_job and j.status = 'proposed' and public.mv2_owns_manager(j.manager_id);
  if not found then raise exception 'job_not_found' using errcode = 'P0002'; end if;
end $$;

-- ---------------------------------------------------------------------------------------------------------------------------------
-- Talent answers. Accepting creates the project and the link in ONE transaction; declining creates nothing.
-- ---------------------------------------------------------------------------------------------------------------------------------
create or replace function public.respond_managed_job(p_job uuid, p_accept boolean) returns uuid
language plpgsql security definer set search_path = public as $$
declare uid uuid := auth.uid(); j public.managed_job_proposals; r public.manager_representations; mgr_user uuid; c public.manager_clients; pid uuid;
begin
  if uid is null then raise exception 'not_authenticated' using errcode = '28000'; end if;
  select * into j from public.managed_job_proposals x where x.id = p_job for update;
  if not found or j.talent_user_id <> uid then raise exception 'job_not_found' using errcode = 'P0002'; end if;
  if j.status <> 'proposed' then raise exception 'job_closed' using errcode = '22023'; end if;
  if not p_accept then
    update public.managed_job_proposals set status = 'declined', decided_at = now() where id = j.id;
    return null;
  end if;
  select * into r from public.manager_representations x where x.id = j.representation_id for share;
  if r.status <> 'active' then raise exception 'representation_not_live' using errcode = '22023'; end if;   -- ended or paused since the proposal
  select m.manager_user_id into mgr_user from public.talent_managers m where m.id = j.manager_id and m.is_active;
  if mgr_user is null then raise exception 'manager_inactive' using errcode = '22023'; end if;
  select * into c from public.manager_clients x where x.id = j.client_id;

  insert into public.projects (title, description, created_by, status, deal_type, currency, deadline, client_name, setup_completed)
    values (j.title, j.brief, mgr_user, 'active', 'paid', j.currency, j.deadline, c.name, false)
    returning id into pid;
  insert into public.project_collaborators (project_id, user_id, email, invited_by, role, agent_role, status, accepted_at)
    values (pid, j.talent_user_id, null, mgr_user, 'creative', 'creative', 'accepted', now());
  insert into public.project_management_links (project_id, manager_id, representation_id, talent_user_id, client_id, terms_id, source)
    values (pid, j.manager_id, j.representation_id, j.talent_user_id, j.client_id, j.terms_id, 'own_client');
  update public.managed_job_proposals set status = 'accepted', project_id = pid, decided_at = now() where id = j.id;
  return pid;
end $$;

-- Talent's own list, with the split computed by the database from the snapshot terms. Agency fields are public-safe only.
create or replace function public.get_my_managed_jobs()
returns table (id uuid, status text, title text, brief text, amount_minor bigint, currency text, deadline date, created_at timestamptz, decided_at timestamptz,
               project_id uuid, manager_name text, organization text, commission_bps integer, bearer text, base text, terms_version integer,
               talent_minor bigint, manager_minor bigint, client_extra_minor bigint)
language sql stable security definer set search_path = public as $$
  select j.id, j.status, j.title, j.brief, j.amount_minor, j.currency, j.deadline, j.created_at, j.decided_at, j.project_id,
         m.display_name, m.organization, t.commission_bps, t.bearer, t.base, t.version, s.talent_minor, s.manager_minor, s.client_extra_minor
    from public.managed_job_proposals j
    join public.talent_managers m on m.id = j.manager_id
    join public.representation_terms t on t.id = j.terms_id
    cross join lateral public.mv2_split_minor(j.amount_minor, t.commission_bps, t.bearer) s
   where j.talent_user_id = auth.uid()
   order by j.created_at desc
   limit 100
$$;

revoke all on function public.mv2_split_minor(bigint, integer, text), public.propose_managed_job(uuid, uuid, text, text, bigint, text, date),
  public.withdraw_managed_job(uuid), public.respond_managed_job(uuid, boolean), public.get_my_managed_jobs() from public, anon, authenticated;
grant execute on function public.mv2_split_minor(bigint, integer, text) to authenticated, service_role;
grant execute on function public.propose_managed_job(uuid, uuid, text, text, bigint, text, date), public.withdraw_managed_job(uuid),
  public.respond_managed_job(uuid, boolean), public.get_my_managed_jobs() to authenticated;
