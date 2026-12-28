-- A connection request, end to end, on a throwaway database holding the migrations: one member asks, only the other can accept, and
-- both then see the connection. Synthetic people only. Rolls everything back.
-- Run: psql -v ON_ERROR_STOP=1 -f supabase/tests/connection_request_answer.sql
begin;
-- As Supabase defines it: the caller's role comes from their token, also inside a security definer function.
create or replace function auth.role() returns text language sql stable as $$ select nullif(current_setting('request.jwt.claim.role', true), '')::text $$;
create function pg_temp.as_member(u uuid) returns void language plpgsql as $$
begin
  perform set_config('request.jwt.claim.sub', u::text, true);
  perform set_config('request.jwt.claim.role', 'authenticated', true);
  perform set_config('request.jwt.claims', json_build_object('sub', u, 'role', 'authenticated')::text, true);
  set local role authenticated;
end $$;

set local session_replication_role = replica;
insert into auth.users (id, email) values
  ('00000000-0000-4000-b000-000000000011', 'asker@x.invalid'), ('00000000-0000-4000-b000-000000000012', 'asked@x.invalid'), ('00000000-0000-4000-b000-000000000013', 'other@x.invalid');
insert into public.profiles (user_id, full_name, role) values
  ('00000000-0000-4000-b000-000000000011', 'Ada Asker', 'Editor'), ('00000000-0000-4000-b000-000000000012', 'Bo Asked', 'Colorist'), ('00000000-0000-4000-b000-000000000013', 'Cy Other', 'Runner');
set local session_replication_role = origin;

do $$
declare
  a constant uuid := '00000000-0000-4000-b000-000000000011';
  b constant uuid := '00000000-0000-4000-b000-000000000012';
  c constant uuid := '00000000-0000-4000-b000-000000000013';
  n int; refused boolean := false;
begin
  -- Pressing Connect while signed out goes through this function once signed in: it records a request, not a connection.
  perform pg_temp.as_member(a);
  perform public.create_bidirectional_connection(a, b, 'accepted');
  select count(*) into n from public.connections where user_id = a and connected_user_id = b and status = 'pending';
  assert n = 1, 'a request, waiting for the other person';

  -- The person who asked cannot accept for the other.
  begin update public.connections set status = 'accepted' where user_id = a and connected_user_id = b; exception when others then refused := true; end;
  assert refused, 'the asker cannot accept their own request';

  -- Somebody else neither sees nor answers it.
  perform pg_temp.as_member(c);
  update public.connections set status = 'accepted' where user_id = a and connected_user_id = b;
  get diagnostics n = row_count;
  assert n = 0, 'a third person cannot answer it';

  -- The person asked declines another request, with the status the app writes.
  insert into public.connections (user_id, connected_user_id, status) values (c, b, 'pending');
  perform pg_temp.as_member(b);
  update public.connections set status = 'rejected', declined_at = now() where user_id = c and connected_user_id = b and status = 'pending';
  get diagnostics n = row_count;
  assert n = 1, 'a request can be declined';

  -- They accept the first one, and the other direction is added.
  update public.connections set status = 'accepted' where user_id = a and connected_user_id = b and status = 'pending';
  get diagnostics n = row_count;
  assert n = 1, 'the person asked can accept';
  perform public.create_bidirectional_connection(b, a, 'accepted');
  select count(*) into n from public.connections where status = 'accepted' and ((user_id = a and connected_user_id = b) or (user_id = b and connected_user_id = a));
  assert n = 2, 'connected in both directions';

  perform pg_temp.as_member(a);
  select count(*) into n from public.connections where status = 'accepted' and connected_user_id = b;
  assert n = 1, 'the person who asked sees the connection';
  reset role;
  select count(*) into n from public.notifications where user_id = b and type = 'connection';
  assert n = 2, format('each request notifies the person asked once, got %s', n);
  raise notice 'connection_request_answer: all checks passed';
end $$;
rollback;
