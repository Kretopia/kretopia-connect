-- REVIEW FILE: not applied anywhere. Founding Circle pilot, Step 1: core records, state machine and capacity. SQL only, no UI.
-- Source: Founding Circle Bible v1.1 (05 Dec 2026), pages 13-21. Every programme number lives in ONE versioned config row
-- (public.fc_rules_versions, marked PROPOSED) and is stamped on each candidate as rules_version. Nothing here is switched on:
-- the seeded cohort is 'draft' and the seeded rules are PROPOSED, so fc_apply() refuses until a person approves both.
--
-- This is for the LEGACY production backend, which is changed by a manual paste (merging to main deploys nothing there).
-- It needs: auth.users, public.user_roles, public.has_role(uuid, app_role).
--
-- PRECHECK (run first; all three must hold, and the last must return no rows):
--   select to_regclass('auth.users') is not null as has_auth_users,
--          to_regprocedure('public.has_role(uuid,app_role)') is not null as has_role_fn;
--   select table_name from information_schema.tables where table_schema = 'public' and table_name like 'fc\_%';   -- rows here = already applied (the file is idempotent, but read them)
--
-- POSTCHECK (after the paste):
--   select relname, relrowsecurity from pg_class where relname like 'fc\_%' and relkind = 'r' order by 1;          -- every row: relrowsecurity = true
--   select table_name, privilege_type from information_schema.role_table_grants
--    where table_schema = 'public' and table_name like 'fc\_%' and grantee in ('anon', 'authenticated') order by 1, 2; -- only SELECT, and only to authenticated
--   select version, status from public.fc_rules_versions;            -- v1.1-proposed | PROPOSED
--   select id, status, size_cap from public.fc_cohorts;              -- cohort-001 | draft | 25
--   select lifetime_cap, last_issued from public.fc_capacity;        -- 500 | 0
--
-- ROLLBACK (destroys every Founding Circle row, including the audit log; export first if anything real was entered):
--   drop table if exists public.fc_referrals, public.fc_mission_evidence, public.fc_memberships, public.fc_audit_log, public.fc_candidates,
--     public.fc_capacity, public.fc_cohorts, public.fc_state_moves, public.fc_staff, public.fc_rules_versions cascade;
--   drop function if exists public.fc_apply(text, text), public.fc_accept_invitation(uuid), public.fc_submit_for_review(uuid), public.fc_withdraw(uuid),
--     public.fc_staff_transition(uuid, text, text), public.fc_award(uuid), public.fc_revoke(uuid, text), public.fc_set_hold(uuid, boolean, text),
--     public.fc_expire_due(), public.fc__move(uuid, text, uuid, text, text, text), public.fc__audit(uuid, text, text, text, uuid, text, text, jsonb),
--     public.fc__guard_writes(), public.fc__guard_immutable_membership(), public.fc__guard_audit(), public.fc__guard_rules(), public.fc__guard_referral(),
--     public.fc_is_staff(uuid), public.fc_add_working_days(timestamptz, integer, date[], text), public.fc__rules(text),
--     public.fc__guard_writes_plain(), public.fc__snapshot(public.fc_candidates), public.fc__me(), public.fc__own(uuid), public.fc__require_staff();

-- ── 1. Versioned rules: the only place a Bible number is written down ───────────────────────────────────────────────────────────────
create table if not exists public.fc_rules_versions (
  version    text primary key,
  status     text not null default 'PROPOSED' check (status in ('PROPOSED', 'APPROVED', 'RETIRED')),
  config     jsonb not null,
  note       text,
  created_at timestamptz not null default now()
);

insert into public.fc_rules_versions (version, status, config, note) values (
  'v1.1-proposed', 'PROPOSED',
  jsonb_build_object(
    'timezone', 'Asia/Makassar',
    'cohort_size', 25,                       -- Bible p.13 / p.19: Cohort 001
    'accept_window_hours', 72,               -- p.14
    'challenge_days', 30,                    -- p.14: from ACCEPTANCE
    'review_working_days', 10,               -- p.14: proposed
    'review_holidays', '[]'::jsonb,          -- dates (YYYY-MM-DD) that do not count as working days; the programme owner fills this in
    'lifetime_cap', 500,                     -- p.13: lifetime numbers, never a signup target
    'reminder_days', jsonb_build_array(7, 14, 21, 27),   -- p.17: manual reminders from the CSV export (no automation in the pilot)
    'commitment', jsonb_build_object('block_days', 7, 'blocks', 4, 'grace_days', 2),     -- p.15
    'core_missions', jsonb_build_array('identity', 'credibility', 'connection', 'commitment'),
    'identity', jsonb_build_object('work_records', 3),
    'credibility', jsonb_build_object('new_external_cosigns', 1),
    'connection', jsonb_build_object('relevant_connections', 3, 'peer_critiques', 1, 'cosigns_given', 1, 'choose', 1),
    'impact_required', 2,                    -- p.16: two DISTINCT approved outcomes
    'impact_missions', jsonb_build_object(   -- p.16: only missions marked open are offered
      'collaborator',        jsonb_build_object('open', true),
      'pioneer',             jsonb_build_object('open', true),
      'community_builder',   jsonb_build_object('open', true),
      'opportunity_seeker',  jsonb_build_object('open', false, 'needs', 'live briefs'),
      'opportunity_maker',   jsonb_build_object('open', true),
      'connector',           jsonb_build_object('open', false, 'needs', 'working attribution', 'max_missions', 1, 'max_invites', 3),
      'ambassador',          jsonb_build_object('open', false, 'needs', 'working attribution'),
      'professional',        jsonb_build_object('open', true, 'expected', false)
    ),
    'future_waves', jsonb_build_object('next_wave_max', 75)    -- p.13: only if the pilot passes its gates
  ),
  'PROPOSED: Founding Circle Bible v1.1 p.15-17. Needs founder approval (decision log, p.30). Never edit a version a candidate already uses: add a new row.'
) on conflict (version) do nothing;

-- ── 2. People who may review, plus the legal moves ──────────────────────────────────────────────────────────────────────────────────
create table if not exists public.fc_staff (
  user_id    uuid primary key references auth.users(id) on delete cascade,
  staff_role text not null check (staff_role in ('reviewer', 'backup', 'appeal_contact')),
  active     boolean not null default true,
  added_at   timestamptz not null default now()
);

create table if not exists public.fc_state_moves (
  from_state     text not null,
  to_state       text not null,
  actors         text[] not null,
  requires_reason boolean not null default false,
  primary key (from_state, to_state)
);
insert into public.fc_state_moves (from_state, to_state, actors, requires_reason) values
  ('applied',     'waitlisted',   '{staff}',             false),
  ('applied',     'invited',      '{staff}',             false),
  ('applied',     'declined',     '{staff}',             true),
  ('applied',     'withdrawn',    '{candidate,staff}',   false),
  ('waitlisted',  'invited',      '{staff}',             false),
  ('waitlisted',  'declined',     '{staff}',             true),
  ('waitlisted',  'withdrawn',    '{candidate,staff}',   false),
  ('invited',     'accepted',     '{candidate}',         false),
  ('invited',     'withdrawn',    '{candidate,staff}',   false),
  ('invited',     'declined',     '{staff}',             true),
  ('invited',     'expired',      '{system}',            false),
  ('accepted',    'in_challenge', '{staff,system}',      false),
  ('accepted',    'in_review',    '{candidate,staff}',   false),
  ('accepted',    'withdrawn',    '{candidate,staff}',   false),
  ('accepted',    'declined',     '{staff}',             true),
  ('accepted',    'expired',      '{system}',            false),
  ('in_challenge','in_review',    '{candidate,staff}',   false),
  ('in_challenge','withdrawn',    '{candidate,staff}',   false),
  ('in_challenge','declined',     '{staff}',             true),
  ('in_challenge','expired',      '{system}',            false),
  ('in_review',   'awarded',      '{staff}',             false),
  ('in_review',   'in_challenge', '{staff}',             true),
  ('in_review',   'declined',     '{staff}',             true),
  ('in_review',   'withdrawn',    '{candidate,staff}',   false),
  ('awarded',     'revoked',      '{staff}',             true)
on conflict (from_state, to_state) do nothing;

-- ── 3. Cohorts and the lifetime number counter ──────────────────────────────────────────────────────────────────────────────────────
create table if not exists public.fc_cohorts (
  id            text primary key,
  name          text not null,
  region        text,
  status        text not null default 'draft' check (status in ('draft', 'open', 'closed')),
  size_cap      integer not null check (size_cap > 0),
  rules_version text not null references public.fc_rules_versions(version),
  created_at    timestamptz not null default now()
);
insert into public.fc_cohorts (id, name, region, status, size_cap, rules_version)
select 'cohort-001', 'Cohort 001', 'Bali', 'draft', (config ->> 'cohort_size')::int, version
from public.fc_rules_versions where version = 'v1.1-proposed'
on conflict (id) do nothing;

-- One row. last_issued counts every number ever issued, revoked ones included, so a retired number can never come back.
create table if not exists public.fc_capacity (
  id           boolean primary key default true check (id),
  lifetime_cap integer not null check (lifetime_cap > 0),
  last_issued  integer not null default 0,
  check (last_issued between 0 and lifetime_cap)
);
insert into public.fc_capacity (id, lifetime_cap, last_issued)
select true, (config ->> 'lifetime_cap')::int, 0 from public.fc_rules_versions where version = 'v1.1-proposed'
on conflict (id) do nothing;

-- ── 4. Candidates ───────────────────────────────────────────────────────────────────────────────────────────────────────────────────
create table if not exists public.fc_candidates (
  id                 uuid primary key default gen_random_uuid(),
  user_id            uuid references auth.users(id) on delete set null,   -- a deleted account leaves the row (and any retired number) behind
  cohort_id          text not null references public.fc_cohorts(id),
  state              text not null default 'applied' check (state in
                       ('applied', 'waitlisted', 'invited', 'accepted', 'in_challenge', 'in_review', 'awarded', 'declined', 'expired', 'withdrawn', 'revoked')),
  rules_version      text not null references public.fc_rules_versions(version),
  consent_version    text not null,
  consent_at         timestamptz not null,
  applied_at         timestamptz not null default now(),
  invited_at         timestamptz,
  accept_by          timestamptz,          -- invited_at + accept_window_hours, set by the server
  accepted_at        timestamptz,
  deadline_at        timestamptz,          -- accepted_at + challenge_days, UTC, set by the server
  review_started_at  timestamptz,
  review_due_at      timestamptz,          -- review_working_days from review_started_at
  review_hold        boolean not null default false,
  review_hold_reason text,
  reviewer_id        uuid,
  backup_reviewer_id uuid,
  appeal_contact_id  uuid,
  decided_by         uuid,
  decided_at         timestamptz,
  decision_reason    text,                 -- what is missing, in words the candidate sees
  closed_at          timestamptz,
  state_changed_at   timestamptz not null default now(),
  created_at         timestamptz not null default now(),
  updated_at         timestamptz not null default now(),
  unique (user_id, cohort_id),
  check ((invited_at is null) = (accept_by is null)),
  check ((accepted_at is null) = (deadline_at is null))
);
-- One live candidacy per person, across cohorts: nobody holds two places.
create unique index if not exists fc_candidates_one_live_per_user on public.fc_candidates (user_id)
  where user_id is not null and state in ('applied', 'waitlisted', 'invited', 'accepted', 'in_challenge', 'in_review', 'awarded');
create index if not exists fc_candidates_cohort_state on public.fc_candidates (cohort_id, state);

-- ── 5. Immutable audit log ──────────────────────────────────────────────────────────────────────────────────────────────────────────
create table if not exists public.fc_audit_log (
  id            bigint generated always as identity primary key,
  at            timestamptz not null default now(),
  candidate_id  uuid,
  actor_id      uuid,
  actor_kind    text not null check (actor_kind in ('candidate', 'staff', 'system')),
  action        text not null,
  from_state    text,
  to_state      text,
  reason        text,
  rules_version text,
  detail        jsonb not null default '{}'::jsonb
);
create index if not exists fc_audit_log_candidate on public.fc_audit_log (candidate_id, at);

-- ── 6. Mission evidence: references the existing record, never copies or overwrites it ─────────────────────────────────────────────────
create table if not exists public.fc_mission_evidence (
  id              uuid primary key default gen_random_uuid(),
  candidate_id    uuid not null references public.fc_candidates(id),
  mission_id      text not null check (mission_id ~ '^[a-z_]{3,40}$'),
  event_type      text not null check (event_type ~ '^[a-z_.]{3,60}$'),
  source_table    text,                    -- the existing table the evidence points at (credit_vouches, milestones, ...)
  source_id       text,                    -- that record's id; null only for evidence a reviewer entered by hand
  actor_id        uuid,
  occurred_at     timestamptz not null,
  evidence_status text not null default 'self_reported' check (evidence_status in ('self_reported', 'evidence_linked', 'externally_confirmed', 'rejected')),
  review_reason   text,
  reviewer_id     uuid,
  reviewed_at     timestamptz,
  flags           text[] not null default '{}',   -- e.g. reciprocal_pair, duplicate_account: visible to the reviewer (Step 3)
  related_party   boolean not null default false, -- founder and related-party outcomes are tracked apart from independent evidence
  idempotency_key text not null,
  created_at      timestamptz not null default now(),
  unique (candidate_id, idempotency_key)
);

-- ── 7. Referrals: manual or link attribution, one row per referred person ──────────────────────────────────────────────────────────
create table if not exists public.fc_referrals (
  id                    uuid primary key default gen_random_uuid(),
  referrer_candidate_id uuid not null references public.fc_candidates(id),
  code                  text unique,        -- opaque code; null for a manually documented attribution
  attribution_kind      text not null default 'manual' check (attribution_kind in ('link', 'manual')),
  referred_user_id      uuid unique references auth.users(id) on delete set null,   -- unique: a person can be attributed once
  identity_key          text unique,        -- normalised identity hash for deduplication; filled when known
  attributed_at         timestamptz not null default now(),
  qualifying_source     text,               -- the existing Passport event that qualified them (table:id)
  qualified_at          timestamptz,
  recorded_by           uuid,
  rejected_reason       text,
  created_at            timestamptz not null default now()
);

-- ── 8. Membership: apart from work evidence, and it never changes it ───────────────────────────────────────────────────────────────
create table if not exists public.fc_memberships (
  id                   uuid primary key default gen_random_uuid(),
  member_no            integer not null unique check (member_no >= 1),
  candidate_id         uuid not null unique references public.fc_candidates(id),
  user_id              uuid unique references auth.users(id) on delete set null,
  awarded_at           timestamptz not null default now(),
  status               text not null default 'active' check (status in ('active', 'suspended', 'revoked')),
  visibility_opt_in    boolean not null default false,   -- the Passport owner chooses whether the badge is public
  visibility_set_at    timestamptz,
  revoked_at           timestamptz,
  revoked_by           uuid,
  revoked_reason       text,
  appeal_status        text not null default 'none' check (appeal_status in ('none', 'open', 'upheld', 'dismissed')),
  appeal_opened_at     timestamptz,
  appeal_resolved_at   timestamptz,
  appeal_resolved_by   uuid,
  appeal_outcome       text,
  created_at           timestamptz not null default now()
);

-- ── 9. Guards: nothing but this file's own functions may write ─────────────────────────────────────────────────────────────────────
-- The functions below are SECURITY DEFINER and owned by the table owner, so inside them current_user is the owner. A client, or the
-- service role writing directly, is never the owner: its write is refused here even if a grant or a policy were added by mistake.
create or replace function public.fc__guard_writes() returns trigger language plpgsql set search_path = public, pg_temp as $$
declare v_owner text;
begin
  select pg_get_userbyid(c.relowner) into v_owner from pg_class c where c.oid = tg_relid;
  if current_user <> v_owner then
    raise exception 'fc_server_managed: % on % is only done through the Founding Circle functions', tg_op, tg_table_name using errcode = '42501';
  end if;
  if tg_op = 'DELETE' then return old; end if;
  if tg_op = 'UPDATE' then new.updated_at := now(); end if;
  return new;
end $$;

create or replace function public.fc__guard_writes_plain() returns trigger language plpgsql set search_path = public, pg_temp as $$
declare v_owner text;
begin
  select pg_get_userbyid(c.relowner) into v_owner from pg_class c where c.oid = tg_relid;
  if current_user <> v_owner then
    raise exception 'fc_server_managed: % on % is only done through the Founding Circle functions', tg_op, tg_table_name using errcode = '42501';
  end if;
  if tg_op = 'DELETE' then return old; end if;
  return new;
end $$;

create or replace function public.fc__guard_immutable_membership() returns trigger language plpgsql set search_path = public, pg_temp as $$
begin
  if tg_op = 'DELETE' then
    raise exception 'fc_membership_permanent: a member number is never deleted or reissued' using errcode = '23000';
  end if;
  if new.member_no is distinct from old.member_no or new.candidate_id is distinct from old.candidate_id
     or new.awarded_at is distinct from old.awarded_at then
    raise exception 'fc_membership_immutable: member_no, candidate_id and awarded_at never change' using errcode = '23000';
  end if;
  return new;
end $$;

create or replace function public.fc__guard_audit() returns trigger language plpgsql set search_path = public, pg_temp as $$
begin
  raise exception 'fc_audit_immutable: the audit log is append-only' using errcode = '23000';
end $$;

create or replace function public.fc__guard_rules() returns trigger language plpgsql set search_path = public, pg_temp as $$
begin
  if tg_op = 'DELETE' then
    if exists (select 1 from public.fc_candidates where rules_version = old.version) or exists (select 1 from public.fc_cohorts where rules_version = old.version) then
      raise exception 'fc_rules_in_use: a rules version that a cohort or candidate uses is never deleted' using errcode = '23000';
    end if;
    return old;
  end if;
  if new.config is distinct from old.config and exists (select 1 from public.fc_candidates where rules_version = old.version) then
    raise exception 'fc_rules_in_use: a candidate is stamped with %, add a new version instead of editing it', old.version using errcode = '23000';
  end if;
  return new;
end $$;

create or replace function public.fc__guard_referral() returns trigger language plpgsql set search_path = public, pg_temp as $$
begin
  if new.referred_user_id is not null and new.referred_user_id = (select user_id from public.fc_candidates where id = new.referrer_candidate_id) then
    raise exception 'fc_self_referral: a candidate cannot refer themselves' using errcode = '23000';
  end if;
  return new;
end $$;

do $$
declare t text;
begin
  drop trigger if exists fc_guard_writes on public.fc_candidates;
  create trigger fc_guard_writes before insert or update or delete on public.fc_candidates for each row execute function public.fc__guard_writes();
  foreach t in array array['fc_memberships', 'fc_mission_evidence', 'fc_referrals', 'fc_capacity', 'fc_cohorts', 'fc_staff', 'fc_state_moves', 'fc_rules_versions', 'fc_audit_log'] loop
    execute format('drop trigger if exists fc_guard_writes on public.%I', t);
    execute format('create trigger fc_guard_writes before insert or update or delete on public.%I for each row execute function public.fc__guard_writes_plain()', t);
  end loop;
end $$;
-- Any of these refuses on its own; the order they fire in does not matter.
drop trigger if exists fc_membership_immutable on public.fc_memberships;
create trigger fc_membership_immutable before update or delete on public.fc_memberships for each row execute function public.fc__guard_immutable_membership();
drop trigger if exists fc_audit_append_only on public.fc_audit_log;
create trigger fc_audit_append_only before update or delete on public.fc_audit_log for each row execute function public.fc__guard_audit();
drop trigger if exists fc_audit_no_truncate on public.fc_audit_log;
create trigger fc_audit_no_truncate before truncate on public.fc_audit_log for each statement execute function public.fc__guard_audit();
drop trigger if exists fc_rules_guard on public.fc_rules_versions;
create trigger fc_rules_guard before update or delete on public.fc_rules_versions for each row execute function public.fc__guard_rules();
drop trigger if exists fc_referral_guard on public.fc_referrals;
create trigger fc_referral_guard before insert or update on public.fc_referrals for each row execute function public.fc__guard_referral();

-- ── 10. Row level security and grants ───────────────────────────────────────────────────────────────────────────────────────────────
create or replace function public.fc_is_staff(p_user uuid) returns boolean language sql stable security definer set search_path = public, pg_temp as $$
  select p_user is not null and (public.has_role(p_user, 'admin') or exists (select 1 from public.fc_staff where user_id = p_user and active))
$$;

do $$
declare t text;
begin
  foreach t in array array['fc_rules_versions', 'fc_staff', 'fc_state_moves', 'fc_cohorts', 'fc_capacity', 'fc_candidates', 'fc_audit_log',
                           'fc_mission_evidence', 'fc_referrals', 'fc_memberships'] loop
    execute format('alter table public.%I enable row level security', t);
    execute format('revoke all on public.%I from public, anon, authenticated', t);
  end loop;
end $$;

grant select on public.fc_rules_versions, public.fc_cohorts, public.fc_candidates, public.fc_mission_evidence, public.fc_referrals,
                public.fc_memberships, public.fc_staff, public.fc_audit_log, public.fc_capacity to authenticated;
-- fc_state_moves is not granted to anyone but the owner: it is read only inside the functions.

drop policy if exists fc_rules_read on public.fc_rules_versions;
create policy fc_rules_read on public.fc_rules_versions for select to authenticated using (true);
drop policy if exists fc_cohorts_read on public.fc_cohorts;
create policy fc_cohorts_read on public.fc_cohorts for select to authenticated using (true);
drop policy if exists fc_candidates_own on public.fc_candidates;
create policy fc_candidates_own on public.fc_candidates for select to authenticated using (user_id = auth.uid() or public.fc_is_staff(auth.uid()));
drop policy if exists fc_evidence_own on public.fc_mission_evidence;
create policy fc_evidence_own on public.fc_mission_evidence for select to authenticated using (
  public.fc_is_staff(auth.uid()) or exists (select 1 from public.fc_candidates c where c.id = candidate_id and c.user_id = auth.uid()));
drop policy if exists fc_referrals_own on public.fc_referrals;
create policy fc_referrals_own on public.fc_referrals for select to authenticated using (
  public.fc_is_staff(auth.uid()) or exists (select 1 from public.fc_candidates c where c.id = referrer_candidate_id and c.user_id = auth.uid()));
drop policy if exists fc_memberships_own on public.fc_memberships;
create policy fc_memberships_own on public.fc_memberships for select to authenticated using (user_id = auth.uid() or public.fc_is_staff(auth.uid()));
-- Staff only: who the reviewers are, the audit trail, and the counter. There is deliberately no public "places left" number.
drop policy if exists fc_staff_read on public.fc_staff;
create policy fc_staff_read on public.fc_staff for select to authenticated using (public.fc_is_staff(auth.uid()));
drop policy if exists fc_audit_read on public.fc_audit_log;
create policy fc_audit_read on public.fc_audit_log for select to authenticated using (public.fc_is_staff(auth.uid()));
drop policy if exists fc_capacity_read on public.fc_capacity;
create policy fc_capacity_read on public.fc_capacity for select to authenticated using (public.fc_is_staff(auth.uid()));

-- ── 11. Helpers ─────────────────────────────────────────────────────────────────────────────────────────────────────────────────────
create or replace function public.fc__rules(p_version text) returns jsonb language sql stable set search_path = public, pg_temp as $$
  select config from public.fc_rules_versions where version = p_version
$$;

-- Adds n working days (Monday to Friday, minus the listed holidays) in the programme's time zone, keeping the time of day.
create or replace function public.fc_add_working_days(p_from timestamptz, p_days integer, p_holidays date[], p_tz text)
returns timestamptz language plpgsql stable set search_path = public, pg_temp as $$
declare v_local timestamp := p_from at time zone p_tz; v_left integer := p_days;
begin
  while v_left > 0 loop
    v_local := v_local + interval '1 day';
    if extract(isodow from v_local) < 6 and not (v_local::date = any (coalesce(p_holidays, '{}'))) then v_left := v_left - 1; end if;
  end loop;
  return v_local at time zone p_tz;
end $$;

create or replace function public.fc__audit(p_candidate uuid, p_kind text, p_action text, p_from text, p_actor uuid, p_to text, p_reason text, p_detail jsonb)
returns void language plpgsql security definer set search_path = public, pg_temp as $$
begin
  insert into public.fc_audit_log (candidate_id, actor_id, actor_kind, action, from_state, to_state, reason, rules_version, detail)
  values (p_candidate, p_actor, p_kind, p_action, p_from, p_to, p_reason,
          (select rules_version from public.fc_candidates where id = p_candidate), coalesce(p_detail, '{}'::jsonb));
end $$;

-- ── 12. The state machine: the one function that moves a candidate ─────────────────────────────────────────────────────────────────
-- Locks the candidate row, checks the move against fc_state_moves, then sets every server-side field (accept_by, deadline_at, review
-- clock). The cohort row is locked while a place is reserved, so two invitations for the last place cannot both win.
create or replace function public.fc__move(p_candidate uuid, p_to text, p_actor uuid, p_kind text, p_reason text, p_action text)
returns public.fc_candidates language plpgsql security definer set search_path = public, pg_temp as $$
declare
  c public.fc_candidates;
  m public.fc_state_moves;
  k public.fc_cohorts;
  r jsonb;
  v_now timestamptz := now();
  v_held integer;
  v_decision boolean;
begin
  select * into c from public.fc_candidates where id = p_candidate for update;
  if not found then raise exception 'fc_not_found: no such candidate' using errcode = 'P0002'; end if;
  select * into m from public.fc_state_moves where from_state = c.state and to_state = p_to;
  if not found then raise exception 'fc_illegal_transition: % -> % is not a legal move', c.state, p_to using errcode = '22023'; end if;
  if not (p_kind = any (m.actors)) then raise exception 'fc_not_allowed: a % cannot move % -> %', p_kind, c.state, p_to using errcode = '42501'; end if;
  if m.requires_reason and length(btrim(coalesce(p_reason, ''))) < 3 then
    raise exception 'fc_reason_required: % -> % needs a specific reason', c.state, p_to using errcode = '22023';
  end if;
  r := public.fc__rules(c.rules_version);

  -- a person set as the appeal contact never makes the decision they would hear the appeal of
  v_decision := p_to in ('declined', 'awarded', 'revoked') or (p_to = 'in_challenge' and c.state = 'in_review');
  if p_kind = 'staff' and v_decision and p_actor is not null and p_actor = c.appeal_contact_id then
    raise exception 'fc_appeal_contact_conflict: the appeal contact cannot make this decision' using errcode = '42501';
  end if;

  if p_to = 'invited' then
    select * into k from public.fc_cohorts where id = c.cohort_id for update;
    if k.status <> 'open' then raise exception 'fc_cohort_closed: cohort % is %', k.id, k.status using errcode = '22023'; end if;
    select count(*) into v_held from public.fc_candidates
     where cohort_id = c.cohort_id and id <> c.id and state in ('invited', 'accepted', 'in_challenge', 'in_review', 'awarded');
    if v_held >= k.size_cap then raise exception 'fc_cohort_full: all % places of % are held', k.size_cap, k.id using errcode = '53400'; end if;
    c.invited_at := v_now;
    c.accept_by := v_now + make_interval(hours => (r ->> 'accept_window_hours')::int);
  elsif p_to = 'accepted' then
    if v_now > c.accept_by then raise exception 'fc_invitation_expired: the acceptance window closed at %', c.accept_by using errcode = '22023'; end if;
    c.accepted_at := v_now;
    c.deadline_at := v_now + make_interval(days => (r ->> 'challenge_days')::int);
  elsif p_to = 'in_review' then
    if p_kind = 'candidate' and c.deadline_at is not null and v_now > c.deadline_at then
      raise exception 'fc_deadline_passed: the 30-day window closed at %', c.deadline_at using errcode = '22023';
    end if;
    c.review_started_at := v_now;
    c.review_due_at := public.fc_add_working_days(v_now, (r ->> 'review_working_days')::int,
      coalesce((select array_agg(x::date) from jsonb_array_elements_text(r -> 'review_holidays') x), '{}'), r ->> 'timezone');
  elsif p_to = 'in_challenge' and c.state = 'in_review' then
    if c.deadline_at <= v_now then raise exception 'fc_deadline_passed: extend the deadline before returning this candidate to the challenge' using errcode = '22023'; end if;
    c.review_started_at := null; c.review_due_at := null;
  elsif p_to = 'expired' then
    if c.review_hold then raise exception 'fc_on_hold: a candidate on hold does not expire' using errcode = '22023'; end if;
    if not ((c.state = 'invited' and c.accept_by < v_now) or (c.state in ('accepted', 'in_challenge') and c.deadline_at < v_now)) then
      raise exception 'fc_not_due: nothing has run out for this candidate yet' using errcode = '22023';
    end if;
  end if;

  if v_decision and p_kind = 'staff' then
    c.decided_by := p_actor; c.decided_at := v_now; c.decision_reason := nullif(btrim(coalesce(p_reason, '')), '');
  end if;
  if p_to in ('declined', 'expired', 'withdrawn', 'revoked') then c.closed_at := v_now; end if;

  update public.fc_candidates set
    state = p_to, invited_at = c.invited_at, accept_by = c.accept_by, accepted_at = c.accepted_at, deadline_at = c.deadline_at,
    review_started_at = c.review_started_at, review_due_at = c.review_due_at, decided_by = c.decided_by, decided_at = c.decided_at,
    decision_reason = c.decision_reason, closed_at = c.closed_at, state_changed_at = v_now
  where id = c.id returning * into c;
  perform public.fc__audit(c.id, p_kind, coalesce(p_action, p_to), m.from_state, p_actor, p_to, p_reason, '{}'::jsonb);
  return c;
end $$;

create or replace function public.fc__snapshot(c public.fc_candidates) returns jsonb language sql stable set search_path = public, pg_temp as $$
  select jsonb_build_object('candidate_id', c.id, 'state', c.state, 'accept_by', c.accept_by, 'accepted_at', c.accepted_at,
                            'deadline_at', c.deadline_at, 'review_due_at', c.review_due_at, 'review_hold', c.review_hold)
$$;

create or replace function public.fc__me() returns uuid language plpgsql stable set search_path = public, pg_temp as $$
declare v uuid := auth.uid();
begin
  if v is null then raise exception 'fc_not_authenticated: sign in first' using errcode = '28000'; end if;
  return v;
end $$;

create or replace function public.fc__require_staff() returns uuid language plpgsql stable security definer set search_path = public, pg_temp as $$
declare v uuid := public.fc__me();
begin
  if not public.fc_is_staff(v) then raise exception 'fc_not_staff: reviewers only' using errcode = '42501'; end if;
  return v;
end $$;

-- ── 13. Candidate-facing functions ──────────────────────────────────────────────────────────────────────────────────────────────────
create or replace function public.fc_apply(p_cohort text, p_consent_version text) returns jsonb
language plpgsql security definer set search_path = public, pg_temp as $$
declare me uuid := public.fc__me(); k public.fc_cohorts; rv public.fc_rules_versions; c public.fc_candidates;
begin
  if length(btrim(coalesce(p_consent_version, ''))) = 0 then raise exception 'fc_consent_required: the privacy notice must be accepted' using errcode = '22023'; end if;
  select * into k from public.fc_cohorts where id = p_cohort;
  if not found or k.status <> 'open' then raise exception 'fc_cohort_closed: applications are not open' using errcode = '22023'; end if;
  select * into rv from public.fc_rules_versions where version = k.rules_version;
  if rv.status <> 'APPROVED' then raise exception 'fc_rules_not_approved: the programme rules are not approved yet' using errcode = '22023'; end if;
  begin
    insert into public.fc_candidates (user_id, cohort_id, rules_version, consent_version, consent_at)
    values (me, k.id, k.rules_version, p_consent_version, now()) returning * into c;
  exception when unique_violation then
    raise exception 'fc_already_applied: you already have a Founding Circle application' using errcode = '23505';
  end;
  perform public.fc__audit(c.id, 'candidate', 'apply', null, me, 'applied', null, jsonb_build_object('consent_version', p_consent_version));
  return public.fc__snapshot(c);
end $$;

create or replace function public.fc__own(p_candidate uuid) returns uuid language plpgsql stable security definer set search_path = public, pg_temp as $$
declare me uuid := public.fc__me();
begin
  if not exists (select 1 from public.fc_candidates where id = p_candidate and user_id = me) then
    raise exception 'fc_not_yours: this is not your application' using errcode = '42501';
  end if;
  return me;
end $$;

-- Answers { ok:false, error:'invitation_expired' } instead of raising when the window has closed, because the expiry itself must be saved.
create or replace function public.fc_accept_invitation(p_candidate uuid) returns jsonb
language plpgsql security definer set search_path = public, pg_temp as $$
declare me uuid := public.fc__own(p_candidate); c public.fc_candidates;
begin
  select * into c from public.fc_candidates where id = p_candidate for update;
  if c.state = 'invited' and now() > c.accept_by and not c.review_hold then
    c := public.fc__move(p_candidate, 'expired', null, 'system', 'acceptance window closed', 'expire');
    return public.fc__snapshot(c) || jsonb_build_object('ok', false, 'error', 'invitation_expired');
  end if;
  c := public.fc__move(p_candidate, 'accepted', me, 'candidate', null, 'accept');
  return public.fc__snapshot(c) || jsonb_build_object('ok', true);
end $$;

create or replace function public.fc_submit_for_review(p_candidate uuid) returns jsonb
language plpgsql security definer set search_path = public, pg_temp as $$
declare me uuid := public.fc__own(p_candidate); c public.fc_candidates;
begin
  c := public.fc__move(p_candidate, 'in_review', me, 'candidate', null, 'submit');
  return public.fc__snapshot(c) || jsonb_build_object('ok', true);
end $$;

create or replace function public.fc_withdraw(p_candidate uuid) returns jsonb
language plpgsql security definer set search_path = public, pg_temp as $$
declare me uuid := public.fc__own(p_candidate); c public.fc_candidates;
begin
  c := public.fc__move(p_candidate, 'withdrawn', me, 'candidate', null, 'withdraw');
  return public.fc__snapshot(c) || jsonb_build_object('ok', true);
end $$;

-- ── 14. Reviewer functions ──────────────────────────────────────────────────────────────────────────────────────────────────────────
create or replace function public.fc_staff_transition(p_candidate uuid, p_to text, p_reason text default null) returns jsonb
language plpgsql security definer set search_path = public, pg_temp as $$
declare me uuid := public.fc__require_staff(); c public.fc_candidates;
begin
  if p_to not in ('waitlisted', 'invited', 'declined', 'in_challenge', 'in_review', 'withdrawn') then
    raise exception 'fc_not_allowed: use fc_award, fc_revoke, or the expiry job for %', p_to using errcode = '42501';
  end if;
  c := public.fc__move(p_candidate, p_to, me, 'staff', p_reason, case p_to when 'invited' then 'invite' when 'in_review' then 'move_to_review' else p_to end);
  return public.fc__snapshot(c) || jsonb_build_object('ok', true);
end $$;

-- Atomic approve: the counter row is locked, the next number is taken, the membership is written and the candidate moves, or none of it.
create or replace function public.fc_award(p_candidate uuid) returns jsonb
language plpgsql security definer set search_path = public, pg_temp as $$
declare me uuid := public.fc__require_staff(); c public.fc_candidates; cap public.fc_capacity; v_no integer;
begin
  select * into c from public.fc_candidates where id = p_candidate for update;
  if not found then raise exception 'fc_not_found: no such candidate' using errcode = 'P0002'; end if;
  if c.state <> 'in_review' then raise exception 'fc_illegal_transition: % -> awarded is not a legal move', c.state using errcode = '22023'; end if;
  if c.review_hold then raise exception 'fc_on_hold: clear the hold before awarding' using errcode = '22023'; end if;
  if c.user_id is null then raise exception 'fc_no_account: this candidate no longer has an account' using errcode = '22023'; end if;
  select * into cap from public.fc_capacity where id for update;
  if cap.last_issued >= cap.lifetime_cap then raise exception 'fc_capacity_exhausted: all % numbers have been issued', cap.lifetime_cap using errcode = '53400'; end if;
  v_no := cap.last_issued + 1;
  update public.fc_capacity set last_issued = v_no where id;
  insert into public.fc_memberships (member_no, candidate_id, user_id) values (v_no, c.id, c.user_id);
  c := public.fc__move(p_candidate, 'awarded', me, 'staff', null, 'award');
  perform public.fc__audit(c.id, 'staff', 'number_issued', 'in_review', me, 'awarded', null, jsonb_build_object('member_no', v_no));
  return public.fc__snapshot(c) || jsonb_build_object('ok', true, 'member_no', v_no);
end $$;

-- The number stays on the membership row, marked revoked: it is retired for good and fc_capacity.last_issued never goes down.
create or replace function public.fc_revoke(p_candidate uuid, p_reason text) returns jsonb
language plpgsql security definer set search_path = public, pg_temp as $$
declare me uuid := public.fc__require_staff(); c public.fc_candidates;
begin
  c := public.fc__move(p_candidate, 'revoked', me, 'staff', p_reason, 'revoke');
  update public.fc_memberships set status = 'revoked', revoked_at = now(), revoked_by = me, revoked_reason = btrim(p_reason) where candidate_id = c.id;
  return public.fc__snapshot(c) || jsonb_build_object('ok', true);
end $$;

create or replace function public.fc_set_hold(p_candidate uuid, p_hold boolean, p_reason text default null) returns jsonb
language plpgsql security definer set search_path = public, pg_temp as $$
declare me uuid := public.fc__require_staff(); c public.fc_candidates;
begin
  if p_hold and length(btrim(coalesce(p_reason, ''))) < 3 then raise exception 'fc_reason_required: a hold needs a reason' using errcode = '22023'; end if;
  select * into c from public.fc_candidates where id = p_candidate for update;
  if not found then raise exception 'fc_not_found: no such candidate' using errcode = 'P0002'; end if;
  update public.fc_candidates set review_hold = p_hold, review_hold_reason = case when p_hold then btrim(p_reason) end where id = p_candidate returning * into c;
  perform public.fc__audit(c.id, 'staff', case when p_hold then 'hold_on' else 'hold_off' end, c.state, me, c.state, p_reason, '{}'::jsonb);
  return public.fc__snapshot(c) || jsonb_build_object('ok', true);
end $$;

-- ── 15. Expiry sweep (server only: the scheduler or an admin function calls it) ───────────────────────────────────────────────────
create or replace function public.fc_expire_due() returns integer
language plpgsql security definer set search_path = public, pg_temp as $$
declare r record; n integer := 0;
begin
  for r in select id from public.fc_candidates
            where not review_hold and ((state = 'invited' and accept_by < now()) or (state in ('accepted', 'in_challenge') and deadline_at < now()))
            order by id for update skip locked
  loop
    perform public.fc__move(r.id, 'expired', null, 'system', 'time ran out', 'expire');
    n := n + 1;
  end loop;
  return n;
end $$;

-- ── 16. Who may call what ───────────────────────────────────────────────────────────────────────────────────────────────────────────
revoke all on function public.fc__move(uuid, text, uuid, text, text, text), public.fc__audit(uuid, text, text, text, uuid, text, text, jsonb),
  public.fc__snapshot(public.fc_candidates), public.fc__me(), public.fc__own(uuid), public.fc__require_staff(), public.fc__rules(text),
  public.fc_add_working_days(timestamptz, integer, date[], text), public.fc_is_staff(uuid),
  public.fc_apply(text, text), public.fc_accept_invitation(uuid), public.fc_submit_for_review(uuid), public.fc_withdraw(uuid),
  public.fc_staff_transition(uuid, text, text), public.fc_award(uuid), public.fc_revoke(uuid, text), public.fc_set_hold(uuid, boolean, text),
  public.fc_expire_due() from public, anon, authenticated, service_role;
grant execute on function public.fc_is_staff(uuid), public.fc_apply(text, text), public.fc_accept_invitation(uuid), public.fc_submit_for_review(uuid),
  public.fc_withdraw(uuid), public.fc_staff_transition(uuid, text, text), public.fc_award(uuid), public.fc_revoke(uuid, text),
  public.fc_set_hold(uuid, boolean, text) to authenticated;
grant execute on function public.fc_expire_due() to service_role;
