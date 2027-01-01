-- A member can ask an admin to review their identity, from their own Passport. One open request at a time, no document, nothing granted by asking.
--   * verification_requests.source: 'member' when the member asked. Empty for every older row, which the member did not ask for here.
--   * my_verification_request(): what the signed-in member may read about their own request.
--   * request_profile_verification(): files the request. The decision stays with admin_verify_profile_identity, unchanged.
-- One transaction, safe to run twice. It stops without changing anything if members could write to the request table by another route.
begin;

do $do$
declare v text;
begin
  if to_regclass('public.verification_requests') is null or to_regprocedure('public.admin_verify_profile_identity(uuid, boolean, text)') is null then
    raise exception 'STOP: the verification table or the admin function is missing. Nothing was changed.';
  end if;
  select string_agg(policyname, '; ') into v from pg_policies
   where schemaname = 'public' and tablename = 'verification_requests' and permissive = 'PERMISSIVE' and cmd in ('INSERT', 'UPDATE', 'DELETE', 'ALL')
     and not roles <@ '{service_role}' and concat(qual, ' ', with_check) !~* 'has_role|is_admin';
  if v is not null then raise exception 'STOP: a rule lets members write verification requests (%). Nothing was changed.', v; end if;
end $do$;

alter table public.verification_requests add column if not exists source text;
alter table public.verification_requests drop constraint if exists verification_requests_source_check;
alter table public.verification_requests add constraint verification_requests_source_check check (source is null or source = 'member');
comment on column public.verification_requests.source is 'member: the member asked from their Passport. Empty: the row was created by something else.';
create unique index if not exists verification_requests_one_open_per_member
  on public.verification_requests (user_id) where source = 'member' and status in ('pending', 'flagged', 'appealed');

-- state: approved (an admin approved the identity), requested (waiting for an admin), declined (an admin said no), none.
create or replace function public.my_verification_request() returns jsonb
language plpgsql stable security definer set search_path = public as $fn$
declare r public.verification_requests%rowtype;
begin
  if auth.uid() is null then raise exception 'auth required'; end if;
  if exists (select 1 from public.profiles where user_id = auth.uid() and id_verified) then return jsonb_build_object('state', 'approved'); end if;
  select * into r from public.verification_requests where user_id = auth.uid() and source = 'member'
   order by (status in ('pending', 'flagged', 'appealed')) desc, created_at desc limit 1;
  if r.status in ('pending', 'flagged', 'appealed') then
    return jsonb_build_object('state', 'requested', 'requested_at', r.created_at);
  elsif r.status = 'rejected' and r.reviewed_by is not null then
    return jsonb_build_object('state', 'declined', 'requested_at', r.created_at, 'decided_at', r.reviewed_at, 'reason', r.rejection_reason);
  end if;
  return jsonb_build_object('state', 'none');
end $fn$;

create or replace function public.request_profile_verification() returns jsonb
language plpgsql security definer set search_path = public as $fn$
begin
  if auth.uid() is null then raise exception 'auth required'; end if;
  -- The lock makes two quick clicks file one request.
  perform 1 from public.profiles where user_id = auth.uid() for update;
  if not found then raise exception 'profile required'; end if;
  if public.my_verification_request() ->> 'state' in ('none', 'declined') then
    -- profile_data is required by the table and stays empty: the admin reads the live Passport, not a copy of it.
    insert into public.verification_requests (user_id, status, source, profile_data) values (auth.uid(), 'pending', 'member', '{}'::jsonb);
  end if;
  return public.my_verification_request();
end $fn$;

revoke all on function public.my_verification_request(), public.request_profile_verification() from public, anon;
grant execute on function public.my_verification_request(), public.request_profile_verification() to authenticated;

commit;
