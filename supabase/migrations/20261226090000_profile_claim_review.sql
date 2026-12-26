-- Claiming an unclaimed profile becomes a request that an admin decides (Admin > Unclaimed profiles), as role claims already work.
--   * finalize_unclaimed_profile_claim: same name and signature, so an open tab is answered, but it only files a request. No badge, nothing marked as claimed.
--   * claim_profile: the step that hands a profile over. Admins and the server only; anyone else gets false, which the claim page answers with the review form.
--   * profile_claim_requests: a member files their own request, as pending. Only an admin decides it.
-- One transaction, safe to run twice. It stops without changing anything if the database is not in one of the states it knows.
begin;

do $do$
declare v text;
begin
  if to_regprocedure('public.finalize_unclaimed_profile_claim(uuid)') is null or to_regprocedure('public.claim_profile(text, uuid)') is null then
    raise exception 'STOP: a claim function is missing. Nothing was changed.';
  end if;
  -- Where the original function still carries the public name, keep its body under _impl, as 20261009090000 does.
  if to_regprocedure('public.claim_profile_impl(text, uuid)') is null then
    select prosrc into v from pg_proc where oid = 'public.claim_profile(text, uuid)'::regprocedure;
    if v !~* 'claimed_by\s*=\s*p_user_id' then raise exception 'STOP: claim_profile is not the version expected. Nothing was changed.'; end if;
    alter function public.claim_profile(text, uuid) rename to claim_profile_impl;
  end if;
end $do$;

create or replace function public.claim_profile(p_claim_token text, p_user_id uuid) returns boolean
language plpgsql security definer set search_path = public as $fn$
begin
  if (auth.uid() is not null or coalesce(auth.role(), '') in ('anon', 'authenticated')) and not public.has_role(auth.uid(), 'admin'::public.app_role) then return false; end if;
  return public.claim_profile_impl(p_claim_token, p_user_id);
end $fn$;

create or replace function public.finalize_unclaimed_profile_claim(p_unclaimed_user_id uuid) returns boolean
language plpgsql security definer set search_path = public as $fn$
declare v_uid uuid := auth.uid();
begin
  if v_uid is null then raise exception 'auth required'; end if;
  if p_unclaimed_user_id = v_uid then return false; end if;
  -- The lock makes two quick clicks file one request.
  perform 1 from public.profiles where user_id = p_unclaimed_user_id and coalesce(is_claimed, false) = false for update;
  if not found then return false; end if;
  if not exists (select 1 from public.profile_claim_requests where profile_id = p_unclaimed_user_id and claimant_user_id = v_uid and status = 'pending') then
    insert into public.profile_claim_requests (profile_id, claimant_user_id, claimant_email, verification_method, status)
    values (p_unclaimed_user_id, v_uid, coalesce((select email from auth.users where id = v_uid), ''), 'admin', 'pending');
  end if;
  return true; -- the request is filed; nothing is claimed yet
end $fn$;

revoke all on function public.claim_profile_impl(text, uuid) from public, anon, authenticated;
revoke all on function public.claim_profile(text, uuid) from public, anon;
revoke all on function public.finalize_unclaimed_profile_claim(uuid) from public, anon;
grant execute on function public.claim_profile_impl(text, uuid) to service_role;
grant execute on function public.claim_profile(text, uuid), public.finalize_unclaimed_profile_claim(uuid) to authenticated, service_role;

drop policy if exists "Anyone can create claim requests" on public.profile_claim_requests;
drop policy if exists "Authenticated users create own claim requests" on public.profile_claim_requests;
create policy "Authenticated users create own claim requests" on public.profile_claim_requests for insert to authenticated with check (
  claimant_user_id = (select auth.uid()) and status = 'pending' and num_nonnulls(reviewed_by, reviewed_at, admin_notes) = 0);

do $do$
declare v text;
begin
  select string_agg(policyname, '; ') into v from pg_policies
   where schemaname = 'public' and tablename = 'profile_claim_requests' and permissive = 'PERMISSIVE' and cmd in ('INSERT', 'UPDATE', 'ALL')
     and not roles <@ '{service_role}' and policyname <> 'Authenticated users create own claim requests' and coalesce(qual, with_check, '') !~ 'has_role';
  if v is not null then raise exception 'STOP: another rule lets members write claim requests (%). Nothing was changed.', v; end if;
end $do$;

commit;
