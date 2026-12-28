-- Co-Sign, end to end, on a throwaway database holding the migrations: a member saves a credit, asks a member and an outsider,
-- each answers with their own link, and the owner's credit shows it. Synthetic people only. Rolls everything back.
-- Run: psql -v ON_ERROR_STOP=1 -f supabase/tests/cosign_end_to_end.sql
begin;
create function pg_temp.as_member(u text) returns void language plpgsql as $$
begin
  perform set_config('request.jwt.claim.sub', u, true);
  perform set_config('request.jwt.claims', json_build_object('sub', u, 'role', 'authenticated')::text, true);
  set local role authenticated;
end $$;
create function pg_temp.as_visitor() returns void language plpgsql as $$
begin
  perform set_config('request.jwt.claim.sub', '', true);
  perform set_config('request.jwt.claims', '{"role":"anon"}', true);
  set local role anon;
end $$;

set local session_replication_role = replica;
insert into auth.users (id, email) values
  ('00000000-0000-4000-b000-000000000001', 'owner@x.invalid'),
  ('00000000-0000-4000-b000-000000000002', 'member@x.invalid'),
  ('00000000-0000-4000-b000-000000000003', 'stranger@x.invalid');
insert into public.profiles (user_id, full_name, role) values
  ('00000000-0000-4000-b000-000000000001', 'Olive Owner', 'Editor'),
  ('00000000-0000-4000-b000-000000000002', 'Mina Member', 'Colorist'),
  ('00000000-0000-4000-b000-000000000003', 'Sam Stranger', 'Runner');
set local session_replication_role = origin;

do $$
declare
  o constant uuid := '00000000-0000-4000-b000-000000000001';
  m constant uuid := '00000000-0000-4000-b000-000000000002';
  s constant uuid := '00000000-0000-4000-b000-000000000003';
  c uuid; t_member text; t_mail text; n int; r record; said_no boolean := false;
begin
  -- 1. The owner saves the credit and asks two people, exactly as the form does.
  perform pg_temp.as_member(o::text);
  insert into public.credits (user_id, project_name, role, year, source) values (o, 'Harbour Film', 'Editor', 2026, 'manual') returning id into c;
  insert into public.credit_endorsements (credit_id, requested_by, endorser_id, endorser_name, status, relationship)
    values (c, o, m, 'Mina Member', 'pending', 'collaborator') returning token into t_member;
  insert into public.credit_endorsements (credit_id, requested_by, endorser_name, endorser_email, status, relationship)
    values (c, o, 'Ben Outsider', 'ben@x.invalid', 'pending', 'collaborator') returning token into t_mail;
  assert t_member is not null and t_mail is not null and t_member <> t_mail, 'each request has its own link';
  select count(*) into n from public.credits where id = c and coalesce(endorsement_count, 0) = 0 and verification_status is distinct from 'verified';
  assert n = 1, 'nothing is confirmed before an answer';

  -- 2. Someone else cannot read the requests or answer for the member.
  perform pg_temp.as_member(s::text);
  select count(*) into n from public.credit_endorsements where credit_id = c;
  assert n = 0, 'a stranger sees no request';
  begin
    perform public.submit_credit_endorsement_by_token(t_member, true, 'Mina Member', 'collaborator', null);
  exception when others then said_no := true;
  end;
  reset role;
  select count(*) into n from public.credit_endorsements where token = t_member and status = 'accepted';
  assert n = 0, 'a stranger holding the link cannot answer for the member';

  -- 3. The outsider opens the link without an account and confirms.
  perform pg_temp.as_visitor();
  select * into r from public.get_credit_endorsement_by_token(t_mail);
  assert found, 'the link opens without an account';
  perform public.submit_credit_endorsement_by_token(t_mail, true, 'Ben Outsider', 'collaborator', null);

  -- 4. The owner sees it, on the request and on the credit.
  perform pg_temp.as_member(o::text);
  select count(*) into n from public.credit_endorsements where credit_id = c and status = 'accepted' and endorser_email = 'ben@x.invalid';
  assert n = 1, 'the owner sees who confirmed';
  select coalesce(endorsement_count, 0) into n from public.credits where id = c;
  assert n = 1, format('the credit counts one Co-Sign, got %s', n);

  -- 5. Answering twice does not count twice.
  perform pg_temp.as_visitor();
  begin perform public.submit_credit_endorsement_by_token(t_mail, true, 'Ben Outsider', 'collaborator', null); exception when others then null; end;
  reset role;
  select coalesce(endorsement_count, 0) into n from public.credits where id = c;
  assert n = 1, format('one person counts once, got %s', n);

  -- 6. The member declines: recorded, and the count does not move.
  perform pg_temp.as_member(m::text);
  perform public.submit_credit_endorsement_by_token(t_member, false, 'Mina Member', 'collaborator', null);
  reset role;
  select count(*) into n from public.credit_endorsements where token = t_member and status = 'declined';
  assert n = 1, 'a decline is recorded';
  select coalesce(endorsement_count, 0) into n from public.credits where id = c;
  assert n = 1, 'a decline adds nothing';
  raise notice 'cosign_end_to_end: all checks passed';
end $$;
rollback;
