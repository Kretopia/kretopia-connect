-- Declining a message request (20270101120000). Synthetic data only; everything is rolled back.
\set ON_ERROR_STOP on
begin;
insert into auth.users (id, email) values
  ('00000000-0000-4000-8000-00000000e1a1', 'member@example.invalid'), ('00000000-0000-4000-8000-00000000e1a2', 'sender@example.invalid'), ('00000000-0000-4000-8000-00000000e1a3', 'third@example.invalid');
set local session_replication_role = replica; -- a plain row: the message triggers are not what is tested here
insert into public.messages (sender_id, receiver_id, content) values ('00000000-0000-4000-8000-00000000e1a2', '00000000-0000-4000-8000-00000000e1a1', 'Hello');
set local session_replication_role = origin;
create function pg_temp.act(p_uid text) returns void language sql as $$ select set_config('request.jwt.claim.sub', p_uid, true) $$;
grant execute on function pg_temp.act(text) to anon, authenticated;

-- The member declines, then declines a later message: one row, moved forward. The message itself stays.
set local role authenticated; select pg_temp.act('00000000-0000-4000-8000-00000000e1a1');
do $$ begin
  insert into public.message_request_declines values (auth.uid(), '00000000-0000-4000-8000-00000000e1a2', '2027-01-01T10:00:00Z');
  insert into public.message_request_declines values (auth.uid(), '00000000-0000-4000-8000-00000000e1a2', '2027-01-02T10:00:00Z')
    on conflict (user_id, sender_id) do update set user_id = excluded.user_id, sender_id = excluded.sender_id, declined_up_to = excluded.declined_up_to;
  assert (select count(*) = 1 and max(declined_up_to) = '2027-01-02T10:00:00Z' from public.message_request_declines), 'one row per sender, up to the latest declined message';
  assert (select count(*) from public.messages) = 1, 'the message is kept';
end $$;
do $$ begin insert into public.message_request_declines values (auth.uid(), auth.uid(), now()); assert false, 'not oneself'; exception when check_violation then null; end $$;
-- The sender and anybody else see nothing of it and cannot write it for the member.
select pg_temp.act('00000000-0000-4000-8000-00000000e1a2');
do $$ begin
  assert (select count(*) from public.message_request_declines) = 0, 'the sender is not told';
  update public.message_request_declines set declined_up_to = now(); assert not found, 'and cannot change it';
end $$;
do $$ begin insert into public.message_request_declines values ('00000000-0000-4000-8000-00000000e1a1', '00000000-0000-4000-8000-00000000e1a3', now()); assert false, 'not for somebody else'; exception when insufficient_privilege then null; end $$;
do $$ begin delete from public.message_request_declines; assert false, 'no delete'; exception when insufficient_privilege then null; end $$;
set local role anon; select pg_temp.act('');
do $$ begin perform 1 from public.message_request_declines; assert false, 'a visitor cannot read'; exception when insufficient_privilege then null; end $$;
reset role;
delete from auth.users where id = '00000000-0000-4000-8000-00000000e1a2';
do $$ begin assert (select count(*) from public.message_request_declines) = 0, 'the row goes with the account'; end $$;
rollback;
\echo 'message_request_declines: ok'
