-- Claiming a profile is a request an admin decides (20261226090000). Synthetic data only; everything is rolled back.
\set ON_ERROR_STOP on
begin;
insert into auth.users (id, email) values
  ('00000000-0000-4000-8000-00000000c1a1', 'member@example.invalid'), ('00000000-0000-4000-8000-00000000c1a2', 'other@example.invalid'), ('00000000-0000-4000-8000-00000000c1a3', 'admin@example.invalid');
set local session_replication_role = replica; -- plain rows: the profile triggers are not what is tested here
insert into public.profiles (user_id, full_name, role, is_claimed, claim_token) values
  ('00000000-0000-4000-8000-00000000c1a1', 'Member', 'Editor', true, null), ('00000000-0000-4000-8000-00000000c1a2', 'Other', 'Editor', true, null),
  ('00000000-0000-4000-8000-00000000c1a3', 'Admin', 'Editor', true, null), ('00000000-0000-4000-8000-00000000c1af', 'Imported Person', 'Director', false, 'claim_test');
insert into public.user_roles (user_id, role) values ('00000000-0000-4000-8000-00000000c1a3', 'admin');

create function pg_temp.act(p_uid text) returns void language sql as $$ select set_config('request.jwt.claim.sub', p_uid, true) $$;
grant execute on function pg_temp.act(text) to anon, authenticated;

-- A member: the claim files one pending request and gives nothing.
set local role authenticated; select pg_temp.act('00000000-0000-4000-8000-00000000c1a1');
do $$ begin
  assert public.finalize_unclaimed_profile_claim('00000000-0000-4000-8000-00000000c1af'), 'the request is filed';
  assert public.finalize_unclaimed_profile_claim('00000000-0000-4000-8000-00000000c1af'), 'asking twice is answered';
  assert not public.finalize_unclaimed_profile_claim('00000000-0000-4000-8000-00000000c1a1'), 'not your own profile';
  assert not public.finalize_unclaimed_profile_claim('00000000-0000-4000-8000-00000000c1a2'), 'not a profile that has an owner';
  assert not public.claim_profile('claim_test', '00000000-0000-4000-8000-00000000c1a1'), 'the link alone does not hand the profile over';
  assert not public.claim_profile('claim_test', '00000000-0000-4000-8000-00000000c1a2'), 'nor to somebody else';
  assert (select count(*) = 1 and bool_and(status = 'pending' and claimant_email = 'member@example.invalid') from public.profile_claim_requests), 'one pending request, with the account email';
end $$;
do $$ begin perform public.claim_profile_impl('claim_test', auth.uid()); assert false, 'the internal function is closed'; exception when insufficient_privilege then null; end $$;
do $$ begin insert into public.profile_claim_requests (profile_id, claimant_user_id, claimant_email, verification_method, status) values ('00000000-0000-4000-8000-00000000c1af', auth.uid(), 'x@example.invalid', 'email', 'approved'); assert false, 'a member cannot file an approved request'; exception when insufficient_privilege then null; end $$;
do $$ begin insert into public.profile_claim_requests (profile_id, claimant_user_id, claimant_email, verification_method, admin_notes) values ('00000000-0000-4000-8000-00000000c1af', auth.uid(), 'x@example.invalid', 'email', 'ok'); assert false, 'nor write the admin note'; exception when insufficient_privilege then null; end $$;
do $$ begin insert into public.profile_claim_requests (profile_id, claimant_user_id, claimant_email, verification_method) values ('00000000-0000-4000-8000-00000000c1af', '00000000-0000-4000-8000-00000000c1a2', 'x@example.invalid', 'email'); assert false, 'nor file for somebody else'; exception when insufficient_privilege then null; end $$;
insert into public.profile_claim_requests (profile_id, claimant_user_id, claimant_email, verification_method) values ('00000000-0000-4000-8000-00000000c1af', auth.uid(), 'work@example.invalid', 'email'); -- the claim page's own form
update public.profile_claim_requests set status = 'approved';
reset role;
do $$ begin
  assert (select count(*) from public.profile_claim_requests where status = 'pending') = 2, 'a member cannot approve';
  assert (select is_claimed = false and claimed_by is null from public.profiles where user_id = '00000000-0000-4000-8000-00000000c1af'), 'the profile is still unclaimed';
  assert (select verification_tier is distinct from 'industry' and full_name = 'Member' from public.profiles where user_id = '00000000-0000-4000-8000-00000000c1a1'), 'no badge, profile untouched';
end $$;

-- A visitor: none of the functions.
set local role anon; select pg_temp.act('');
do $$ begin perform public.finalize_unclaimed_profile_claim('00000000-0000-4000-8000-00000000c1af'); assert false, 'closed to visitors'; exception when insufficient_privilege then null; end $$;
do $$ begin perform public.claim_profile('claim_test', '00000000-0000-4000-8000-00000000c1a1'); assert false, 'closed to visitors'; exception when insufficient_privilege then null; end $$;
reset role;

-- An admin: the existing screen's two steps still work, once, and give no badge.
set local role authenticated; select pg_temp.act('00000000-0000-4000-8000-00000000c1a3');
do $$ begin
  assert public.claim_profile('claim_test', '00000000-0000-4000-8000-00000000c1a1'), 'an admin hands the profile over';
  assert not public.claim_profile('claim_test', '00000000-0000-4000-8000-00000000c1a2'), 'only once';
end $$;
update public.profile_claim_requests set status = 'approved', reviewed_at = now();
reset role;
do $$ begin
  assert (select claimed_by = '00000000-0000-4000-8000-00000000c1a1' and is_claimed from public.profiles where user_id = '00000000-0000-4000-8000-00000000c1af'), 'claimed by the member';
  assert (select full_name = 'Imported Person' and verification_tier is distinct from 'industry' from public.profiles where user_id = '00000000-0000-4000-8000-00000000c1a1'), 'data handed over, no badge';
  assert (select count(*) from public.profile_claim_requests where status = 'approved') = 2, 'the admin decides';
end $$;
\echo profile_claim_review: all checks passed
rollback;
