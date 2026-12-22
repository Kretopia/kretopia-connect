-- Behaviour test for supabase/migrations/20261222100000_bulk_email_safeguards.sql on a throwaway local Postgres (never production), run through
-- scripts/test-bulk-email-sql.sh (which can point MIGRATION at a deliberately broken copy for the mutation checks). Every check RAISES on failure; the
-- last line is "ALL BULK EMAIL CHECKS PASSED". Fictional addresses on the reserved .invalid domain only.
\set ON_ERROR_STOP on
\if :{?migration}
\else
  \set migration supabase/migrations/20261222100000_bulk_email_safeguards.sql
\endif
set timezone = 'UTC';
create schema if not exists auth; create table auth.users (id uuid primary key, email text);
do $$ begin create role anon; exception when duplicate_object then null; end $$;
do $$ begin create role authenticated; exception when duplicate_object then null; end $$;
do $$ begin create role service_role bypassrls; exception when duplicate_object then null; end $$;
grant usage on schema public, auth to anon, authenticated, service_role;
-- What the migration depends on, shaped as in supabase/migrations/20260413000526_email_infra.sql and the notification_preferences migration.
create table public.suppressed_emails (id uuid primary key default gen_random_uuid(), email text not null, reason text not null check (reason in ('unsubscribe', 'bounce', 'complaint')), metadata jsonb, created_at timestamptz not null default now(), unique (email));
create table public.email_unsubscribe_tokens (id uuid primary key default gen_random_uuid(), token text not null unique, email text not null unique, created_at timestamptz not null default now(), used_at timestamptz);
create table public.email_send_log (id uuid primary key default gen_random_uuid(), message_id text, template_name text not null, recipient_email text not null, status text not null check (status in ('pending','sent','suppressed','failed','bounced','complained','dlq')), error_message text, metadata jsonb, created_at timestamptz not null default now());
create table public.notification_preferences (user_id uuid primary key, email_matches boolean default true, email_messages boolean default true, email_projects boolean default true, email_opportunities boolean default true);

\i :migration
\i :migration

create or replace function pg_temp.assert(cond boolean, msg text) returns void language plpgsql as $$ begin if cond is not true then raise exception 'FAILED: %', msg; end if; end $$;
create or replace function pg_temp.gate(e text, t text default 're-engagement', m text default null) returns text language plpgsql as $$
declare r text; begin set local role service_role; r := public.bulk_email_gate(e, t, m); reset role; return r; end $$;
create or replace function pg_temp.optout(e text, s text) returns void language plpgsql as $$
begin set local role service_role; perform public.bulk_email_record_optout(e, s); reset role; end $$;
create or replace function pg_temp.expect_denied(stmt text, rolename text) returns void language plpgsql as $$
begin
  begin execute 'set local role ' || quote_ident(rolename); execute stmt; reset role;
  exception when insufficient_privilege then reset role; return; end;
  raise exception 'FAILED: % could run: %', rolename, stmt;
end $$;

-- 0. The policy: the bulk list is the five kinds the existing 30-day cap already covers, and nothing is marked approved.
select pg_temp.assert((public.bulk_email_policy() ->> 'status') = 'PROPOSED', 'policy is PROPOSED, not approved');
select pg_temp.assert((select string_agg(t, ',' order by t) from jsonb_array_elements_text(public.bulk_email_policy() -> 'bulk_templates') t) = 'day2-engagement,fc-request-cosign,fc-update-passport,onboarding-reminder,re-engagement', 'bulk template list');
select pg_temp.assert((public.bulk_email_policy() ->> 'optout_honour_max_hours')::int = 48, 'two days = 48 hours');

-- 1. A clean address passes; a template outside the list is never gated, even for a suppressed address.
select pg_temp.assert(pg_temp.gate('clean@example.invalid') is null, 'clean address passes');
insert into public.suppressed_emails (email, reason) values ('blocked@example.invalid', 'unsubscribe');
select pg_temp.assert(pg_temp.gate('blocked@example.invalid') = 'suppressed', 'suppressed address is refused');
select pg_temp.assert(pg_temp.gate('blocked@example.invalid', 'welcome') is null, 'a transactional template is not gated');
select pg_temp.assert(pg_temp.gate('blocked@example.invalid', null) is null, 'a null template is not gated');

-- 2. Normalisation: case and spaces in either the stored or the asked address do not hide a suppression.
select pg_temp.assert(pg_temp.gate('  BLOCKED@Example.Invalid ') = 'suppressed', 'asked address is normalised');
insert into public.suppressed_emails (email, reason) values ('MixedCase@Example.Invalid', 'complaint');
select pg_temp.assert(pg_temp.gate('mixedcase@example.invalid') = 'suppressed', 'stored address is compared lower-cased');

-- 3. Nothing to send to.
select pg_temp.assert(pg_temp.gate('') = 'no_email' and pg_temp.gate(null) = 'no_email' and pg_temp.gate('no-at-sign') = 'no_email', 'empty / null / malformed address');

-- 4. Unsubscribe token: used = refused, unused = fine.
insert into public.email_unsubscribe_tokens (token, email, used_at) values ('t1', 'used@example.invalid', now()), ('t2', 'unused@example.invalid', null);
select pg_temp.assert(pg_temp.gate('used@example.invalid') = 'unsubscribed', 'used token refuses');
select pg_temp.assert(pg_temp.gate('unused@example.invalid') is null, 'unused token does not refuse');

-- 5. Preferences: any email category off refuses; no row means no refusal; all on is fine.
insert into auth.users values ('00000000-0000-0000-0000-000000000001', 'prefsoff@example.invalid'), ('00000000-0000-0000-0000-000000000002', 'prefson@example.invalid'), ('00000000-0000-0000-0000-000000000003', 'norow@example.invalid');
insert into public.notification_preferences (user_id, email_projects) values ('00000000-0000-0000-0000-000000000001', false);
insert into public.notification_preferences (user_id) values ('00000000-0000-0000-0000-000000000002');
select pg_temp.assert(pg_temp.gate('prefsoff@example.invalid') = 'email_preferences_off', 'a category switched off refuses');
select pg_temp.assert(pg_temp.gate('prefson@example.invalid') is null and pg_temp.gate('norow@example.invalid') is null, 'defaults and no row do not refuse');

-- 6. Frequency: one bulk email per person per cap_days, across ALL bulk templates; only delivered or pending count; a retry does not count against itself.
insert into public.email_send_log (message_id, template_name, recipient_email, status, created_at) values
  ('m-old', 'day2-engagement', 'cap-old@example.invalid', 'sent', now() - interval '31 days'),
  ('m-new', 'day2-engagement', 'cap-new@example.invalid', 'sent', now() - interval '5 days'),
  ('m-pend', 'onboarding-reminder', 'cap-pend@example.invalid', 'pending', now() - interval '1 hour'),
  ('m-fail', 'day2-engagement', 'cap-fail@example.invalid', 'failed', now() - interval '1 day'),
  ('m-supp', 'day2-engagement', 'cap-supp@example.invalid', 'suppressed', now() - interval '1 day'),
  ('m-tx',  'welcome', 'cap-tx@example.invalid', 'sent', now() - interval '1 day'),
  ('m-self', 're-engagement', 'cap-self@example.invalid', 'pending', now());
select pg_temp.assert(pg_temp.gate('cap-old@example.invalid') is null, 'a bulk email older than the cap does not count');
select pg_temp.assert(pg_temp.gate('cap-new@example.invalid') = 'recently_emailed', 'a different bulk template within the cap counts');
select pg_temp.assert(pg_temp.gate('cap-new@example.invalid', 'fc-update-passport') = 'recently_emailed', 'the cap spans templates');
select pg_temp.assert(pg_temp.gate('cap-pend@example.invalid') = 'recently_emailed', 'a pending bulk email counts');
select pg_temp.assert(pg_temp.gate('cap-fail@example.invalid') is null and pg_temp.gate('cap-supp@example.invalid') is null, 'failed and suppressed rows never reached the person');
select pg_temp.assert(pg_temp.gate('cap-tx@example.invalid') is null, 'a transactional email does not use up the cap');
select pg_temp.assert(pg_temp.gate('cap-self@example.invalid') = 'recently_emailed', 'without a message id the pending row counts');
select pg_temp.assert(pg_temp.gate('cap-self@example.invalid', 're-engagement', 'm-self') is null, 'the same message asking again does not block itself');
select pg_temp.assert(pg_temp.gate('cap-new@example.invalid', 're-engagement', 'other-id') = 'recently_emailed', 'a different message id does not excuse the cap');

-- 7. Order of reasons: an opt-out is reported before the frequency.
insert into public.suppressed_emails (email, reason) values ('both@example.invalid', 'unsubscribe');
insert into public.email_send_log (message_id, template_name, recipient_email, status) values ('m-both', 'day2-engagement', 'both@example.invalid', 'sent');
select pg_temp.assert(pg_temp.gate('both@example.invalid') = 'suppressed', 'suppression wins over frequency');

-- 8. Who may call: only the service role. Not anyone signed in, not anonymous visitors.
select pg_temp.expect_denied($$select public.bulk_email_gate('x@example.invalid', 're-engagement', null)$$, 'anon');
select pg_temp.expect_denied($$select public.bulk_email_gate('x@example.invalid', 're-engagement', null)$$, 'authenticated');
select pg_temp.expect_denied($$select public.bulk_email_record_optout('x@example.invalid', 'reply')$$, 'anon');
select pg_temp.expect_denied($$select public.bulk_email_record_optout('x@example.invalid', 'reply')$$, 'authenticated');

-- 9. Recording an opt-out that arrived outside the link: suppresses, marks the token, is idempotent and never downgrades a bounce.
insert into public.email_unsubscribe_tokens (token, email) values ('t3', 'reply@example.invalid');
select pg_temp.assert(pg_temp.gate('reply@example.invalid') is null, 'before the opt-out the address is fine');
select pg_temp.optout('  Reply@Example.Invalid ', 'reply'); select pg_temp.optout('reply@example.invalid', 'reply');
select pg_temp.assert(pg_temp.gate('reply@example.invalid') = 'suppressed', 'after the opt-out the address is refused');
select pg_temp.assert((select count(*) from public.suppressed_emails where lower(email) = 'reply@example.invalid') = 1, 'recording twice makes one row');
select pg_temp.assert((select used_at is not null from public.email_unsubscribe_tokens where token = 't3'), 'the token is marked used');
select pg_temp.assert((select metadata ->> 'source' from public.suppressed_emails where email = 'reply@example.invalid') = 'reply', 'the source is kept');
insert into public.suppressed_emails (email, reason) values ('bounced@example.invalid', 'bounce');
select pg_temp.optout('bounced@example.invalid', 'reply');
select pg_temp.assert((select reason from public.suppressed_emails where email = 'bounced@example.invalid') = 'bounce', 'a bounce is not downgraded');
do $$ begin
  begin set local role service_role; perform public.bulk_email_record_optout('not-an-address', 'reply'); reset role;
  exception when others then reset role; if sqlerrm like 'optout_bad_email%' then return; end if; raise; end;
  raise exception 'FAILED: a malformed address was accepted';
end $$;

-- 10. Nothing was added to tables the migration does not own.
select pg_temp.assert((select count(*) from information_schema.tables where table_schema = 'public' and table_name like 'bulk_email%') = 0, 'no new tables');

select 'ALL BULK EMAIL CHECKS PASSED';
