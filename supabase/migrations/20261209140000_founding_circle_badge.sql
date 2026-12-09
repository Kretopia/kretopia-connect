-- REVIEW FILE: not applied anywhere. Founding Circle pilot, Step 5: the Passport badge, from the membership record only.
-- Paste AFTER 20261209100000 (core). The other Founding Circle migrations are independent of this one. Legacy production backend: manual paste.
-- The badge is the owner's choice (fc_memberships.visibility_opt_in, default false). Anyone may ask whether a Passport shows one (fc_badge_for); the
-- answer is the member number ONLY when the membership is active AND the owner opted in, and otherwise null, so a hidden, suspended or revoked
-- membership cannot be told apart from no membership. Nothing here reads or writes a work record, a Co-Sign or any evidence.
--
-- PRECHECK:
--   select to_regclass('public.fc_memberships') is not null as step1;     -- true
--   select column_name from information_schema.columns where table_name = 'fc_memberships' and column_name in ('visibility_opt_in', 'visibility_set_at', 'status') order by 1;   -- three rows
--
-- POSTCHECK:
--   select proname from pg_proc where proname in ('fc_badge_for', 'fc_my_badge', 'fc_set_badge_visibility') order by 1;     -- three rows
--   select routine_name, grantee from information_schema.routine_privileges where routine_name in ('fc_badge_for', 'fc_my_badge', 'fc_set_badge_visibility') and grantee in ('anon', 'authenticated', 'public') order by 1, 2;
--     -- fc_badge_for: anon and authenticated. The other two: authenticated only. No 'public' row.
--
-- ROLLBACK (functions only; no data is touched, and the stored opt-in choices stay):
--   drop function if exists public.fc_badge_for(uuid), public.fc_my_badge(), public.fc_set_badge_visibility(boolean);

-- Whether to show a badge on this person's public Passport, and which number. Null means "show nothing", for every reason.
create or replace function public.fc_badge_for(p_user uuid) returns jsonb language sql stable security definer set search_path = public, pg_temp as $$
  select jsonb_build_object('member_no', m.member_no)
    from public.fc_memberships m
   where m.user_id = p_user and m.status = 'active' and m.visibility_opt_in
$$;

-- The owner's own view: their number, their choice and their standing, so the owner can see a badge that is not public and why.
create or replace function public.fc_my_badge() returns jsonb language plpgsql stable security definer set search_path = public, pg_temp as $$
declare me uuid := public.fc__me(); m public.fc_memberships;
begin
  select * into m from public.fc_memberships where user_id = me;
  if not found then return null; end if;
  return jsonb_build_object('member_no', m.member_no, 'visible', m.visibility_opt_in, 'status', m.status);
end $$;

-- Only the owner, only for an active membership. The choice is recorded in the audit log with the candidate it belongs to.
create or replace function public.fc_set_badge_visibility(p_visible boolean) returns jsonb language plpgsql security definer set search_path = public, pg_temp as $$
declare me uuid := public.fc__me(); m public.fc_memberships;
begin
  if p_visible is null then raise exception 'fc_bad_choice: choose show or hide' using errcode = '22023'; end if;
  select * into m from public.fc_memberships where user_id = me for update;
  if not found or m.status <> 'active' then raise exception 'fc_not_member: there is no active membership on this account' using errcode = '42501'; end if;
  update public.fc_memberships set visibility_opt_in = p_visible, visibility_set_at = now() where id = m.id returning * into m;
  perform public.fc__audit(m.candidate_id, 'candidate', case when p_visible then 'badge_shown' else 'badge_hidden' end, 'awarded', me, 'awarded', null, '{}'::jsonb);
  return jsonb_build_object('ok', true, 'member_no', m.member_no, 'visible', m.visibility_opt_in);
end $$;

revoke all on function public.fc_badge_for(uuid), public.fc_my_badge(), public.fc_set_badge_visibility(boolean) from public, anon, authenticated, service_role;
grant execute on function public.fc_badge_for(uuid) to anon, authenticated;
grant execute on function public.fc_my_badge(), public.fc_set_badge_visibility(boolean) to authenticated;
