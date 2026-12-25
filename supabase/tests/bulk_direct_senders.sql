-- Behaviour test for supabase/migrations/20261225120000_bulk_direct_senders.sql on a throwaway local Postgres, run by scripts/test-bulk-email-sql.sh after
-- bulk_email_safeguards.sql in the same database. Every check RAISES on failure. Fictional addresses on the reserved .invalid domain only.
\set ON_ERROR_STOP on
-- Without the Founding Circle policy, which is optional. The bulk list is still completed, and the missing function is not created.
begin;
\i :direct
do $$ begin
  if not public.bulk_email_policy() -> 'bulk_templates' ?& array['broadcast', 'drip-campaign'] then raise exception 'FAILED: without the Founding Circle policy the bulk list is not completed'; end if;
  if to_regprocedure('public.fc__email_policy()') is not null then raise exception 'FAILED: the missing Founding Circle policy was created'; end if;
end $$;
rollback;
-- A stand-in for the Founding Circle policy, closed to everybody as its migration does.
create function public.fc__email_policy() returns jsonb language sql immutable as $$ select '{"status":"PROPOSED","daily_cap":30,"capped_templates":["re-engagement"]}'::jsonb $$;
revoke all on function public.fc__email_policy() from public, anon, authenticated, service_role;
create temp table before as select public.bulk_email_policy() bulk, public.fc__email_policy() fc;
grant select on before to service_role;
create function pg_temp.ok(cond boolean, msg text) returns void language plpgsql as $$ begin if cond is not true then raise exception 'FAILED: %', msg; end if; end $$;
create function pg_temp.ask(e text, t text, m text default null) returns text language plpgsql as $$ declare r text; begin set local role service_role; r := public.bulk_email_gate(e, t, m); reset role; return r; end $$;

insert into public.suppressed_emails (email, reason) values ('direct-out@example.invalid', 'unsubscribe');
select pg_temp.ok(pg_temp.ask('direct-out@example.invalid', 'broadcast') is null, 'before: the gate does not know this kind and lets it through (why the senders check the list first)');
\i :direct
\i :direct
select pg_temp.ok(public.bulk_email_policy() - 'bulk_templates' = (select bulk - 'bulk_templates' from before), 'no other value of the bulk policy moved');
select pg_temp.ok(public.fc__email_policy() - 'capped_templates' = (select fc - 'capped_templates' from before), 'no other value of the Founding Circle policy moved');
select pg_temp.ok(public.bulk_email_policy() -> 'bulk_templates' = (select bulk -> 'bulk_templates' from before) || '["broadcast", "drip-campaign"]', 'two names appended once, the others kept in order');
select pg_temp.ok(public.fc__email_policy() -> 'capped_templates' = '["re-engagement", "broadcast", "drip-campaign"]', 'and in the Founding Circle list');
select pg_temp.ok(not has_function_privilege('service_role', 'public.fc__email_policy()', 'execute') and not has_function_privilege('anon', 'public.fc__email_policy()', 'execute'), 'grants are kept');
select pg_temp.ok(has_function_privilege('service_role', 'public.bulk_email_policy()', 'execute'), 'the server can read the list');

select pg_temp.ok(pg_temp.ask('direct-out@example.invalid', 'broadcast') = 'suppressed' and pg_temp.ask('direct-out@example.invalid', 'drip-campaign') = 'suppressed', 'an opt-out stops both');
select pg_temp.ok(pg_temp.ask('direct-new@example.invalid', 'broadcast') is null, 'someone new gets the broadcast');
insert into public.email_send_log (message_id, template_name, recipient_email, status) values ('d1', 'broadcast', 'direct-new@example.invalid', 'pending');
select pg_temp.ok(pg_temp.ask('direct-new@example.invalid', 'broadcast', 'd1') is null, 'the same message does not count against itself');
select pg_temp.ok(pg_temp.ask('direct-new@example.invalid', 'drip-campaign') = 'recently_emailed' and pg_temp.ask('direct-new@example.invalid', 're-engagement') = 'recently_emailed', 'a broadcast counts for the other bulk emails');
update public.email_send_log set status = 'failed' where message_id = 'd1';
select pg_temp.ok(pg_temp.ask('direct-new@example.invalid', 'broadcast') is null, 'a failed one does not count');
select pg_temp.ok(pg_temp.ask('direct-out@example.invalid', 'welcome') is null, 'ordinary emails are still not gated');
select 'ALL DIRECT SENDER CHECKS PASSED';
