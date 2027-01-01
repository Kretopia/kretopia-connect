-- A member asks for an identity review; only an admin decides (20270101090000). Synthetic data only; everything is rolled back.
\set ON_ERROR_STOP on
begin;
insert into auth.users (id, email) values
  ('00000000-0000-4000-8000-00000000d1a1', 'member@example.invalid'), ('00000000-0000-4000-8000-00000000d1a2', 'other@example.invalid'),
  ('00000000-0000-4000-8000-00000000d1a3', 'admin@example.invalid'), ('00000000-0000-4000-8000-00000000d1a4', 'noprofile@example.invalid');
set local session_replication_role = replica; -- plain rows: the profile triggers are not what is tested here
insert into public.profiles (user_id, full_name, role) values
  ('00000000-0000-4000-8000-00000000d1a1', 'Member', 'Editor'), ('00000000-0000-4000-8000-00000000d1a2', 'Other', 'Editor'), ('00000000-0000-4000-8000-00000000d1a3', 'Admin', 'Editor');
insert into public.user_roles (user_id, role) values ('00000000-0000-4000-8000-00000000d1a3', 'admin');
-- A row the member never asked for, as the earlier clean-up created.
insert into public.verification_requests (user_id, status, profile_data, ai_reasoning) values ('00000000-0000-4000-8000-00000000d1a1', 'pending', '{}', 'older row');
create temp table before_profile on commit drop as select to_jsonb(p) j from public.profiles p where user_id = '00000000-0000-4000-8000-00000000d1a1';

create function pg_temp.act(p_uid text) returns void language sql as $$ select set_config('request.jwt.claim.sub', p_uid, true) $$;
grant execute on function pg_temp.act(text) to anon, authenticated;

-- A member: nothing asked yet, whatever older rows say; asking files one request and changes nothing on the profile.
set local role authenticated; select pg_temp.act('00000000-0000-4000-8000-00000000d1a1');
do $$ begin
  assert public.my_verification_request() = '{"state": "none"}', 'an older row is not a request by the member';
  assert public.request_profile_verification() ->> 'state' = 'requested', 'the request is filed and read back';
  assert public.request_profile_verification() ->> 'state' = 'requested', 'asking twice is answered';
  assert public.my_verification_request() ->> 'requested_at' is not null, 'with its date';
  assert (select count(*) from public.verification_requests where source = 'member') = 1, 'one open request';
  assert (select bool_and(status = 'pending' and profile_data = '{}' and num_nonnulls(reviewed_by, reviewed_at, ai_score, ai_reasoning) = 0) from public.verification_requests where source = 'member'), 'no copy of the profile, no score, no decision';
end $$;
-- A member cannot write, decide or approve by any other route.
do $$ begin insert into public.verification_requests (user_id, status, source, profile_data) values (auth.uid(), 'approved', 'member', '{}'); assert false, 'a member cannot insert'; exception when insufficient_privilege then null; end $$;
update public.verification_requests set status = 'approved';
delete from public.verification_requests;
do $$ begin perform public.admin_verify_profile_identity(auth.uid(), true); assert false, 'a member cannot approve'; exception when raise_exception then null; end $$;
-- Another member sees nothing of it.
select pg_temp.act('00000000-0000-4000-8000-00000000d1a2');
do $$ begin
  assert public.my_verification_request() = '{"state": "none"}', 'each member reads only their own request';
  assert (select count(*) from public.verification_requests) = 0, 'and no row of somebody else';
end $$;
-- An account without a profile is refused.
select pg_temp.act('00000000-0000-4000-8000-00000000d1a4');
do $$ begin perform public.request_profile_verification(); assert false, 'a profile is required'; exception when raise_exception then null; end $$;
reset role;
do $$ begin
  assert (select count(*) from public.verification_requests where status = 'pending') = 2, 'the older row and the request are both still pending';
  assert (select to_jsonb(p) - 'updated_at' from public.profiles p where user_id = '00000000-0000-4000-8000-00000000d1a1') = (select j - 'updated_at' from before_profile), 'asking changes nothing on the profile';
end $$;

-- A visitor: neither function. A missing session under the member role is refused too.
set local role anon; select pg_temp.act('');
do $$ begin perform public.request_profile_verification(); assert false, 'closed to visitors'; exception when insufficient_privilege then null; end $$;
do $$ begin perform public.my_verification_request(); assert false, 'closed to visitors'; exception when insufficient_privilege then null; end $$;
set local role authenticated;
do $$ begin perform public.request_profile_verification(); assert false, 'no session'; exception when raise_exception then null; end $$;

-- An admin declines with a reason, as the Admin screen does; the member reads the reason and may ask again.
select pg_temp.act('00000000-0000-4000-8000-00000000d1a3');
select public.admin_verify_profile_identity('00000000-0000-4000-8000-00000000d1a1', false, 'Name does not match');
update public.verification_requests set status = 'rejected', reviewed_by = auth.uid(), reviewed_at = now(), rejection_reason = 'Name does not match' where source = 'member';
select pg_temp.act('00000000-0000-4000-8000-00000000d1a1');
do $$ begin
  assert public.my_verification_request() @> '{"state": "declined", "reason": "Name does not match"}', 'the member reads the reason';
  assert public.request_profile_verification() ->> 'state' = 'requested', 'and may ask again';
end $$;
reset role;
set local role authenticated;
do $$ begin assert (select count(*) from public.verification_requests where source = 'member') = 2, 'the earlier decision is kept'; end $$;

-- An admin approves: the state follows the profile, and there is nothing left to ask.
select pg_temp.act('00000000-0000-4000-8000-00000000d1a3');
select public.admin_verify_profile_identity('00000000-0000-4000-8000-00000000d1a1', true);
update public.verification_requests set status = 'approved', reviewed_by = auth.uid(), reviewed_at = now() where source = 'member' and status = 'pending';
select pg_temp.act('00000000-0000-4000-8000-00000000d1a1');
do $$ begin
  assert public.my_verification_request() = '{"state": "approved"}', 'approved';
  assert public.request_profile_verification() = '{"state": "approved"}', 'asking again files nothing';
  assert (select count(*) from public.verification_requests where source = 'member') = 2, 'no third request';
end $$;
reset role;

-- A rejection with no admin behind it (the closed automatic check wrote those) is never shown as a decision.
insert into public.verification_requests (user_id, status, profile_data, source) values ('00000000-0000-4000-8000-00000000d1a2', 'rejected', '{}', 'member');
set local role authenticated; select pg_temp.act('00000000-0000-4000-8000-00000000d1a2');
do $$ begin assert public.my_verification_request() = '{"state": "none"}', 'no admin, no decision'; end $$;
reset role;
\echo profile_verification_requests: all checks passed
rollback;
