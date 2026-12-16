-- ONBOARDING V2, SLICE 6: server-side onboarding draft (DRAFT, NOT APPLIED).
-- Paste into the legacy production backend SQL editor only after Noé's explicit go. Design: docs/product/ONBOARDING_V2.md (section 13).
-- Additive and non-destructive: creates ONE table, its RLS policies and ONE purge function. Renames, alters or drops NOTHING that exists.
--
-- What it does: keeps what a signed-in person has typed or imported during onboarding, so a refresh, a closed tab or another device resumes
-- where they were (today the draft lives in sessionStorage: one tab only). One row per person, owner-only (RLS). It is NOT a profile and
-- never feeds one: the app writes the profile only on the person's own final save, and deletes the draft right after.
-- NOT built here (needs its own decision, because it needs writes for people with no account): guest-first drafts with owner_session_hash.
--
-- Defaults chosen for the open decisions (Noé can change them before pasting):
--   Retention: 30 days from the last edit (expires_at). The app ignores and deletes an expired draft. Nothing purges abandoned rows by
--   itself: public.purge_expired_onboarding_drafts() exists, is callable by service_role only and is NOT scheduled. Scheduling is Noé's call.
--   Size: payload at most 64 KB. The app skips saving above that and keeps the browser draft.
--   Deleting the account deletes the draft (on delete cascade).
--
-- PRECHECK (expect: true, false):
--   select to_regclass('auth.users') is not null as auth_users, to_regclass('public.onboarding_drafts') is not null as already_there;   -- already_there must be false
-- POSTCHECK (expect: true, true, false, false, false):
--   select (select relrowsecurity from pg_class where oid = 'public.onboarding_drafts'::regclass) as rls_on,
--          (select count(*) = 4 from pg_policies where schemaname = 'public' and tablename = 'onboarding_drafts') as four_policies,
--          has_table_privilege('anon', 'public.onboarding_drafts', 'SELECT') as anon_can_read,
--          has_function_privilege('authenticated', 'public.purge_expired_onboarding_drafts()', 'EXECUTE') as user_can_purge,
--          has_function_privilege('anon', 'public.purge_expired_onboarding_drafts()', 'EXECUTE') as anon_can_purge;
-- ROLLBACK (loses only unsaved onboarding drafts; no profile data is touched):
--   drop function if exists public.purge_expired_onboarding_drafts();
--   drop table if exists public.onboarding_drafts;

create table if not exists public.onboarding_drafts (
  user_id     uuid primary key references auth.users(id) on delete cascade,
  revision    integer not null default 1 check (revision >= 1),
  payload     jsonb not null check (jsonb_typeof(payload) = 'object' and pg_column_size(payload) <= 65536),
  created_at  timestamptz not null default now(),
  updated_at  timestamptz not null default now(),
  expires_at  timestamptz not null default (now() + interval '30 days')
);

alter table public.onboarding_drafts enable row level security;

-- Owner only: nobody reads or writes another person's draft, and nothing is open to anon.
drop policy if exists onboarding_drafts_select_own on public.onboarding_drafts;
create policy onboarding_drafts_select_own on public.onboarding_drafts for select to authenticated using (auth.uid() = user_id);
drop policy if exists onboarding_drafts_insert_own on public.onboarding_drafts;
create policy onboarding_drafts_insert_own on public.onboarding_drafts for insert to authenticated with check (auth.uid() = user_id);
drop policy if exists onboarding_drafts_update_own on public.onboarding_drafts;
create policy onboarding_drafts_update_own on public.onboarding_drafts for update to authenticated using (auth.uid() = user_id) with check (auth.uid() = user_id);
drop policy if exists onboarding_drafts_delete_own on public.onboarding_drafts;
create policy onboarding_drafts_delete_own on public.onboarding_drafts for delete to authenticated using (auth.uid() = user_id);

revoke all on public.onboarding_drafts from public, anon;
grant select, insert, update, delete on public.onboarding_drafts to authenticated;

-- Housekeeping only; not scheduled by this script.
create or replace function public.purge_expired_onboarding_drafts()
returns integer language plpgsql security definer set search_path = public as $$
declare n integer;
begin
  delete from public.onboarding_drafts where expires_at < now();
  get diagnostics n = row_count;
  return n;
end $$;
revoke all on function public.purge_expired_onboarding_drafts() from public, anon, authenticated;
grant execute on function public.purge_expired_onboarding_drafts() to service_role;
