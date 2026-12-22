-- Behaviour test for supabase/migrations/20261222140000_segment_email_audience.sql on a throwaway local Postgres (never production), run through
-- scripts/test-segment-email-sql.sh (MIGRATION=<file> points it at a deliberately broken copy). Every check RAISES on failure. Fictional .invalid addresses only.
-- The numbers below (90 days, 40 %, 70 %, 2026-06-01) are TEST values; the migration itself ships every one of them empty.
\set ON_ERROR_STOP on
set timezone = 'UTC';
create schema if not exists auth;
create table auth.users (id uuid primary key, email text, created_at timestamptz, last_sign_in_at timestamptz);
do $$ begin create role anon; exception when duplicate_object then null; end $$;
do $$ begin create role authenticated; exception when duplicate_object then null; end $$;
do $$ begin create role service_role bypassrls; exception when duplicate_object then null; end $$;
grant usage on schema public, auth to anon, authenticated, service_role;
create or replace function public.fc__require_admin() returns uuid language sql as $$ select null::uuid $$;
create table public.profiles (user_id uuid primary key, username text, full_name text, role text, bio text, avatar_url text, location text, professional_skills jsonb, passion_skills jsonb,
  account_type text default 'individual', onboarding_completed boolean default true, updated_at timestamptz default now());
create table public.credits (id uuid primary key default gen_random_uuid(), user_id uuid not null);
create table public.credit_evidence (id uuid primary key default gen_random_uuid(), credit_id uuid, kind text, status text);
create table public.credit_endorsements (id uuid primary key default gen_random_uuid(), credit_id uuid not null, requested_by uuid not null, status text not null default 'pending');
create table public.projects (id uuid primary key default gen_random_uuid(), created_by uuid);
create table public.project_collaborators (id uuid primary key default gen_random_uuid(), project_id uuid, user_id uuid, accepted_at timestamptz);
create table public.email_send_log (id uuid primary key default gen_random_uuid(), message_id text, template_name text not null, recipient_email text not null, status text not null, created_at timestamptz not null default now(), error_message text, metadata jsonb);
create table public.suppressed_emails (id uuid primary key default gen_random_uuid(), email text not null unique, reason text not null, metadata jsonb, created_at timestamptz default now());
create table public.email_unsubscribe_tokens (id uuid primary key default gen_random_uuid(), token text not null unique, email text not null unique, created_at timestamptz default now(), used_at timestamptz);
create table public.notification_preferences (user_id uuid primary key, email_matches boolean default true, email_messages boolean default true, email_projects boolean default true, email_opportunities boolean default true);
create table public.newsletter_subscribers (id uuid primary key default gen_random_uuid(), email text not null unique, unsubscribed_at timestamptz, is_active boolean not null default true);

\i supabase/migrations/20261209160000_founding_circle_email_prep.sql
\i supabase/migrations/20261216100000_founding_circle_email_sender.sql
\i supabase/migrations/20261222100000_bulk_email_safeguards.sql
\i :migration
\i :migration

create or replace function pg_temp.assert(cond boolean, msg text) returns void language plpgsql as $$ begin if cond is not true then raise exception 'FAILED: %', msg; end if; end $$;
create or replace function pg_temp.fails(stmt text, needle text, rolename text default 'service_role') returns void language plpgsql as $$
begin
  begin execute format('set local role %I', rolename); execute stmt;
  exception when others then reset role; if position(needle in sqlerrm) = 0 then raise exception 'FAILED: % answered "%" (wanted "%")', stmt, sqlerrm, needle; end if; return; end;
  reset role; raise exception 'FAILED: % was allowed (wanted "%")', stmt, needle;
end $$;
create or replace function pg_temp.plan(t text) returns jsonb language plpgsql as $$ declare r jsonb; begin set local role service_role; r := public.fc_email_plan(t, 500); reset role; return r; end $$;
create or replace function pg_temp.who(t text) returns text language sql as $$ select coalesce(string_agg(x ->> 'username', ',' order by x ->> 'username'), '') from jsonb_array_elements(pg_temp.plan(t) -> 'rows') x where x ->> 'decision' = 'would_send' $$;
create or replace function pg_temp.why(t text, u text) returns text language sql as $$ select x ->> 'reason' from jsonb_array_elements(pg_temp.plan(t) -> 'rows') x where x ->> 'username' = u $$;
create or replace function pg_temp.seg(u text) returns text language sql as $$ select m.segment from public.segment__members() m join public.profiles p on p.user_id = m.user_id where p.username = u $$;
-- "level" 0..7 = how many of the seven Passport checks are filled (the seventh is a credit)
create or replace function pg_temp.person(n int, u text, seen timestamptz, level int, joined timestamptz default '2026-07-01', acct text default 'individual', onboarded boolean default true) returns uuid language plpgsql as $$
declare i uuid := ('00000000-0000-4000-8000-' || lpad(n::text, 12, '0'))::uuid;
begin
  insert into auth.users values (i, u || '@seg.invalid', joined, seen);
  insert into public.profiles values (i, u, case when level >= 1 then initcap(u) || ' Test' end, case when level >= 2 then 'Producer' end, case when level >= 3 then repeat('b', 21) end,
    case when level >= 4 then 'a.png' end, case when level >= 5 then 'Nowhere' end, case when level >= 6 then '["a","b","c"]'::jsonb end, null, acct, onboarded);
  if level >= 7 then insert into public.credits (user_id) values (i); end if;
  return i;
end $$;

-- 1. As shipped, nothing is configured: every segment template is refused, and the older templates still answer.
do $$ begin
  perform pg_temp.assert((select count(*) from jsonb_each_text(public.segment_email_policy()) where key <> 'status' and value is not null) = 0, 'every decision ships empty');
  perform pg_temp.assert(public.segment_email_policy() ->> 'status' = 'PROPOSED', 'and is marked PROPOSED');
  perform pg_temp.fails($q$select public.fc_email_plan('segment-active', 5)$q$, 'segment_not_configured');
  perform pg_temp.fails($q$select public.fc_email_plan('segment-dormant-thrivein', 5)$q$, 'thrivein_cutover');
  perform pg_temp.fails($q$select public.segment_email_counts()$q$, 'segment_not_configured');
  perform pg_temp.fails($q$select public.fc_email_plan('segment-anything', 5)$q$, 'fc_unknown_template');
  perform pg_temp.assert((pg_temp.plan('fc-update-passport') #>> '{totals,audience}')::int = 0, 'an older template does not need the segment decisions');
end $$;

create or replace function public.segment_email_policy() returns jsonb language sql immutable as $$ select jsonb_build_object('status', 'PROPOSED', 'dormant_days', 90, 'low_passport_pct', 40, 'active_passport_pct', 70, 'thrivein_cutover', null, 'thrivein_signup_allows_email', null) $$;
do $$ begin
  perform pg_temp.fails($q$select public.fc_email_plan('segment-dormant-kretopia', 5)$q$, 'thrivein_cutover');
  perform pg_temp.assert((pg_temp.plan('segment-active') #>> '{totals,audience}')::int = 0, 'the templates that do not state an origin do not need the cutover date');
end $$;
create or replace function public.segment_email_policy() returns jsonb language sql immutable as $$ select jsonb_build_object('status', 'PROPOSED', 'dormant_days', 90, 'low_passport_pct', 40, 'active_passport_pct', 70, 'thrivein_cutover', '2026-06-01', 'thrivein_signup_allows_email', null) $$;

-- 2. One segment each, in the stated order.
do $$
declare r timestamptz := now() - interval '2 days'; o timestamptz := now() - interval '200 days'; i uuid; j uuid; cr uuid;
begin
  i := pg_temp.person(1, 'ada', r, 7);     insert into public.projects (created_by) values (i);
  i := pg_temp.person(2, 'ben', r, 5);     insert into public.credits (id, user_id) values (gen_random_uuid(), i) returning id into cr;                     -- 86 %, co-sign only
                                           insert into public.credit_endorsements (credit_id, requested_by) values (cr, i);
  i := pg_temp.person(3, 'cat', r, 1);                                                                                                                      -- 14 %, nothing done
  i := pg_temp.person(4, 'dov', o, 7);     insert into public.projects (created_by) values (i);                                                            -- did a lot, long gone
  i := pg_temp.person(5, 'eve', o, 1, '2025-01-01');                                                                                                        -- dormant, ThriveIN era
  i := pg_temp.person(6, 'fin', null, 7);  insert into public.projects (created_by) values (i);                                                            -- never signed in
  i := pg_temp.person(7, 'gia', r, 7);                                                                                                                      -- full Passport, no action
  i := pg_temp.person(8, 'hal', r, 1);     insert into public.projects (created_by) values (i);                                                            -- thin Passport, a project
  i := pg_temp.person(9, 'ida', r, 1, onboarded => false);                                                                                                  -- never finished onboarding
  i := pg_temp.person(10, 'jay', r, 1, acct => 'company');
  i := pg_temp.person(11, 'kim', r, 7);    insert into public.project_collaborators (user_id, accepted_at) values (i, null);                                -- a PENDING invite
  j := pg_temp.person(12, 'lou', r, 7);    insert into public.project_collaborators (user_id, accepted_at) values (j, now());                               -- an accepted one
  i := pg_temp.person(13, 'mia', r, 7);    select id into cr from public.credits where user_id = i;                                                        -- asked by someone else, still pending
                                           insert into public.credit_endorsements (credit_id, requested_by, status) values (cr, gen_random_uuid(), 'pending');
  i := pg_temp.person(14, 'ned', r, 7);    select id into cr from public.credits where user_id = i;
                                           insert into public.credit_endorsements (credit_id, requested_by, status) values (cr, gen_random_uuid(), 'accepted');
  i := pg_temp.person(15, 'oli', now() - interval '89 days', 1);
  insert into auth.users values ('00000000-0000-4000-8000-000000000099', 'noprofile@seg.invalid', now(), r);

  perform pg_temp.assert((select string_agg(p.username || ':' || m.segment, ' ' order by p.username) from public.segment__members() m join public.profiles p on p.user_id = m.user_id)
    = 'ada:active ben:active cat:low_activity dov:dormant eve:dormant fin:unknown gia:in_between hal:in_between ida:low_activity jay:low_activity kim:in_between lou:active mia:in_between ned:active oli:low_activity',
    'segments: ' || (select string_agg(p.username || ':' || m.segment, ' ' order by p.username) from public.segment__members() m join public.profiles p on p.user_id = m.user_id));
  perform pg_temp.assert((select segment from public.segment__members() where user_id = '00000000-0000-4000-8000-000000000099') = 'unknown', 'no profile is unknown');
  perform pg_temp.assert((select count(*) = count(distinct user_id) and count(*) = (select count(*) from auth.users) from public.segment__members()), 'every account is in exactly one segment');
  perform pg_temp.assert(public.segment__passport_pct('00000000-0000-4000-8000-000000000099') is null, 'no profile: completion unknown, not zero');
end $$;

-- 3. The audience of each template, and the reasons people are held back.
do $$ begin
  perform pg_temp.assert(pg_temp.who('segment-active') = 'ada,ben,lou,ned', 'active: ' || pg_temp.who('segment-active'));
  perform pg_temp.assert(pg_temp.who('segment-low-activity') = 'cat,ida,oli', 'low activity includes someone who never finished onboarding, not a company: ' || pg_temp.who('segment-low-activity'));
  perform pg_temp.assert(pg_temp.who('segment-dormant-kretopia') = 'dov', 'dormant, Kretopia era');
  perform pg_temp.assert(pg_temp.who('segment-dormant-thrivein') = '' and pg_temp.why('segment-dormant-thrivein', 'eve') = 'old_signup_not_confirmed', 'ThriveIN era is held back until the old signup is confirmed');
  insert into public.suppressed_emails (email, reason) values ('Ada@seg.invalid', 'unsubscribe');
  insert into public.email_unsubscribe_tokens (token, email, used_at) values ('t', 'ben@seg.invalid', now());
  insert into public.newsletter_subscribers (email, unsubscribed_at) values ('LOU@seg.invalid', now());
  insert into public.newsletter_subscribers (email, is_active) values ('cat@seg.invalid', false);
  insert into public.newsletter_subscribers (email) values ('ida@seg.invalid');                                    -- subscribed: not a reason
  insert into public.notification_preferences (user_id, email_matches) select user_id, false from public.profiles where username = 'ned';
  insert into public.email_send_log (template_name, recipient_email, status) values ('segment-low-activity', 'dov@seg.invalid', 'sent'), ('day2-engagement', 'oli@seg.invalid', 'sent');
  perform pg_temp.assert(pg_temp.who('segment-active') = '', 'all four active people are now held back');
  perform pg_temp.assert(pg_temp.plan('segment-active') #> '{totals,excluded}' = '{"suppressed":1,"unsubscribed":1,"newsletter_unsubscribed":1,"email_preferences_off":1}'::jsonb, 'each for its own reason: ' || (pg_temp.plan('segment-active') #>> '{totals,excluded}'));
  perform pg_temp.assert(pg_temp.who('segment-low-activity') = 'ida', 'left: Ida');
  perform pg_temp.assert(pg_temp.why('segment-dormant-kretopia', 'dov') = 'recently_emailed', 'one segment email counts against another');
  perform pg_temp.assert(pg_temp.why('segment-low-activity', 'oli') = 'recently_emailed', 'and so does any other capped email');
  perform pg_temp.assert(pg_temp.plan('segment-low-activity')::text !~ '@seg', 'the preview is masked');
end $$;

-- 4. The safeguard gate knows the four names, so nothing bypasses it, and transactional mail is still untouched.
do $$ declare t text; begin
  foreach t in array array['segment-dormant-thrivein', 'segment-dormant-kretopia', 'segment-low-activity', 'segment-active'] loop
    perform pg_temp.assert(public.bulk_email_gate('ada@seg.invalid', t) = 'suppressed', 'the gate checks ' || t);
  end loop;
  perform pg_temp.assert(public.bulk_email_gate('dov@seg.invalid', 'day2-engagement') = 'recently_emailed', 'a segment email counts in the gate too');
  perform pg_temp.assert(public.bulk_email_gate('ada@seg.invalid', 'welcome') is null, 'transactional mail is not gated');
  perform pg_temp.assert((public.bulk_email_policy() ->> 'cap_days')::int = 30 and (public.fc__email_policy() ->> 'daily_cap')::int = 30, 'the caps are unchanged');
  perform pg_temp.assert(public.bulk_email_policy() -> 'bulk_templates' = public.fc__email_policy() -> 'capped_templates', 'both cap lists are the same');
end $$;

-- 5. Claims: closed window, exact number, once per person.
do $$ declare r jsonb; begin
  perform pg_temp.fails($q$select public.fc_email_claim_batch('segment-low-activity', 1)$q$, 'fc_sending_disabled');
  update public.fc_email_switch set sending_enabled_until = now() + interval '1 hour';
  perform pg_temp.fails($q$select public.fc_email_claim_batch('segment-low-activity', 2)$q$, 'fc_count_mismatch');
  perform pg_temp.fails($q$select public.fc_email_claim_batch('segment-dormant-thrivein', 1)$q$, 'fc_count_mismatch');
  perform pg_temp.assert((select count(*) from public.fc_email_claims) = 0, 'nobody claimed by a refusal');
  r := public.fc_email_claim_batch('segment-low-activity', 1);
  perform pg_temp.assert(r #>> '{rows,0,email}' = 'ida@seg.invalid', 'exactly the approved person');
  perform pg_temp.fails($q$select public.fc_email_claim_batch('segment-low-activity', 1)$q$, 'fc_count_mismatch');
  update public.fc_email_switch set sending_enabled_until = null;
end $$;

-- 6. Who may ask, and counts only.
do $$ declare f text; begin
  foreach f in array array['segment_email_policy()', 'segment__members()', 'segment__audience(''segment-active'')', 'segment__passport_pct(gen_random_uuid())', 'segment__require_config('''')'] loop
    perform pg_temp.fails('select public.' || f, 'permission denied', 'service_role');
    perform pg_temp.fails('select public.' || f, 'permission denied', 'authenticated');
  end loop;
  perform pg_temp.fails('select public.segment_email_counts()', 'permission denied', 'authenticated');
  perform pg_temp.fails('select public.segment_email_counts()', 'permission denied', 'anon');
  perform pg_temp.assert(public.segment_email_counts() - 'policy' = '{"total":16,"unknown":2,"dormant":2,"active":4,"low_activity":4,"in_between":4}'::jsonb, 'counts: ' || (public.segment_email_counts() - 'policy')::text);
end $$;
create or replace function public.segment_email_policy() returns jsonb language sql immutable as $$ select jsonb_build_object('status', 'PROPOSED', 'dormant_days', 90, 'low_passport_pct', 40, 'active_passport_pct', 70, 'thrivein_cutover', '2026-06-01', 'thrivein_signup_allows_email', true) $$;
do $$ begin perform pg_temp.assert(pg_temp.who('segment-dormant-thrivein') = 'eve', 'once confirmed, the ThriveIN-era person is selected'); end $$;
\echo 'ALL SEGMENT AUDIENCE CHECKS PASSED'
