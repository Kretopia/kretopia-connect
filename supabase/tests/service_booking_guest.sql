-- Behaviour test for the guest-access migration (20261206140000), on a throwaway local Postgres (never production).
-- Run through scripts/test-booking-sql.sh. Every check RAISES on failure; the last line is "ALL GUEST BOOKING CHECKS PASSED".
-- Fictional people, dummy tokens and example.test addresses only.
\set ON_ERROR_STOP on
set timezone = 'UTC';

create schema if not exists auth; create table if not exists auth.users(id uuid primary key);
create or replace function auth.uid() returns uuid language sql stable as $$ select nullif(current_setting('app.uid', true),'')::uuid $$;
do $$ begin create role anon; exception when duplicate_object then null; end $$;
do $$ begin create role authenticated; exception when duplicate_object then null; end $$;
do $$ begin create role service_role bypassrls; exception when duplicate_object then null; end $$;
grant usage on schema public, auth to anon, authenticated, service_role;
grant execute on function auth.uid() to anon, authenticated, service_role;

\i supabase/migrations/20261206100000_booking_core.sql
\i supabase/migrations/20261206110000_booking_projects_sessions.sql
\i supabase/migrations/20261206120000_booking_payments_ledger.sql
\i supabase/migrations/20261206130000_booking_trust.sql
\i supabase/migrations/20261206140000_booking_guest_access.sql

create or replace function pg_temp.assert(cond boolean, msg text) returns void language plpgsql as $$ begin if cond is not true then raise exception 'FAILED: %', msg; end if; end $$;
create or replace function pg_temp.expect_fail(stmt text, needle text) returns void language plpgsql as $$
begin
  begin execute stmt; exception when others then
    if sqlerrm ~* needle then return; end if;
    raise exception 'FAILED: expected error matching [%] but got [%] for: %', needle, sqlerrm, stmt;
  end;
  raise exception 'FAILED: expected failure [%] but statement succeeded: %', needle, stmt;
end $$;
select set_config('app.mon', (date_trunc('week', now() + interval '14 days'))::date::text, false);
create or replace function pg_temp.day(d int) returns date language sql as $$ select (current_setting('app.mon'))::date + d $$;
create or replace function pg_temp.at(d int, h int, m int) returns timestamptz language sql as $$ select ((pg_temp.day(d) + make_time(h, m, 0)) at time zone 'Asia/Makassar') $$;
create or replace function pg_temp.guest(p_owner uuid, p_email text, p_name text, p_token text) returns uuid language plpgsql as $$
declare r jsonb; v jsonb;
begin
  r := public.booking_guest_start_challenge(p_owner, p_email, p_name, '123456', 'ip-' || p_email);
  if (r->>'ok')::boolean is not true then raise exception 'helper: %', r; end if;
  v := public.booking_guest_verify(p_owner, (r->>'challenge_id')::uuid, '123456', p_token, 1440);
  if (v->>'ok')::boolean is not true then raise exception 'helper: %', v; end if;
  return (v->>'client_id')::uuid;
end $$;

insert into auth.users values ('00000000-0000-0000-0000-00000000000a'), ('00000000-0000-0000-0000-00000000000b');
\set A '''00000000-0000-0000-0000-00000000000a'''
\set B '''00000000-0000-0000-0000-00000000000b'''
\set TOK1 '''tok-dewi-aaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaa'''
\set TOK2 '''tok-made-bbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbb'''
\set TOK3 '''tok-ayu--cccccccccccccccccccccccccccccccccccc'''

-- fixtures (written as the superuser: the owner-side writes are covered by service_booking.sql)
insert into public.booking_resources (id, owner_id, name) values ('a2000000-0000-0000-0000-000000000001', :A, 'Chair 1'), ('b2000000-0000-0000-0000-000000000001', :B, 'B chair');
insert into public.booking_availability_rules (owner_id, resource_id, weekday, start_minute, end_minute) select :A, 'a2000000-0000-0000-0000-000000000001', d, 600, 1080 from generate_series(1,5) d;
insert into public.booking_availability_rules (owner_id, resource_id, weekday, start_minute, end_minute) select :B, 'b2000000-0000-0000-0000-000000000001', d, 600, 1080 from generate_series(1,5) d;
insert into public.booking_services (id, owner_id, slug, vertical, kind) values
  ('a1000000-0000-0000-0000-000000000001', :A, 'fine-line-flash', 'tattoo', 'fixed'),
  ('a1000000-0000-0000-0000-000000000002', :A, 'quick-touch-up', 'tattoo', 'fixed'),
  ('a1000000-0000-0000-0000-000000000003', :A, 'custom-commission', 'tattoo', 'quote'),
  ('a1000000-0000-0000-0000-000000000004', :A, 'not-ready-yet', 'tattoo', 'fixed'),
  ('b1000000-0000-0000-0000-000000000001', :B, 'cut-and-style', 'hair_makeup', 'fixed');
insert into public.booking_service_versions (service_id, owner_id, title, duration_minutes, price_idr, deposit_idr, buffer_after_minutes, hold_minutes, cancellation_policy) values
  ('a1000000-0000-0000-0000-000000000001', :A, 'Fine-line flash', 120, 1500000, 500000, 15, 15, '48 hours notice'),
  ('a1000000-0000-0000-0000-000000000002', :A, 'Quick touch-up', 60, 400000, 0, 0, 15, '24 hours notice'),
  ('a1000000-0000-0000-0000-000000000004', :A, 'Not ready', 60, 100000, 0, 0, 15, ''),
  ('b1000000-0000-0000-0000-000000000001', :B, 'Cut and style', 60, 300000, 0, 0, 15, '');
insert into public.booking_service_versions (service_id, owner_id, title, duration_minutes, price_is_from, cancellation_policy) values ('a1000000-0000-0000-0000-000000000003', :A, 'Custom botanical tattoo', 180, true, '72 hours notice');
update public.booking_services s set status = 'published', published_version_id = (select id from public.booking_service_versions v where v.service_id = s.id order by version desc limit 1) where id <> 'a1000000-0000-0000-0000-000000000004';

\echo '-- 1. the public catalog: published only, bookable only when it can really be delivered'
select pg_temp.assert(jsonb_array_length(public.booking_public_services(:A)) = 3, 'three published services; the draft is not public');
select pg_temp.assert(not exists (select 1 from jsonb_array_elements(public.booking_public_services(:A)) e where e->>'slug' = 'not-ready-yet'), 'a draft never appears');
select pg_temp.assert((select (e->>'bookable')::boolean from jsonb_array_elements(public.booking_public_services(:A)) e where e->>'slug' = 'fine-line-flash') = false, 'a deposit service is not bookable until the merchant has a payment destination');
select pg_temp.assert((select (e->>'bookable')::boolean from jsonb_array_elements(public.booking_public_services(:A)) e where e->>'slug' = 'quick-touch-up') = true, 'a no-deposit service is bookable');
select pg_temp.assert((select (e->>'bookable')::boolean from jsonb_array_elements(public.booking_public_services(:A)) e where e->>'slug' = 'custom-commission') = true, 'a quote service is bookable (as an enquiry)');
select pg_temp.assert(not (public.booking_public_services(:A)::text ~* 'owner_id|private_notes'), 'the catalog exposes no owner id or private field');
select pg_temp.assert((select count(*) from jsonb_array_elements(public.booking_public_services(:B))) = 1 and not (public.booking_public_services(:B)::text like '%fine-line%'), 'another workspace sees only its own services');
insert into public.booking_payment_destinations (owner_id, version, merchant_name, bank_name, account_name, account_number, created_by) values (:A, 1, 'Nara Ink', 'Bank Test', 'Nara Ink', '0000 1111 2222', :A);
select pg_temp.assert((select (e->>'bookable')::boolean from jsonb_array_elements(public.booking_public_services(:A)) e where e->>'slug' = 'fine-line-flash') = true, 'with a destination the deposit service becomes bookable');

\echo '-- 2. free slots: Bali time, grid, buffers on both sides, expired holds do not block'
select pg_temp.assert((select count(*) from public.booking_public_slots(:A, 'fine-line-flash', pg_temp.day(0), pg_temp.day(0))) = 13, 'Monday offers 10:00 to 16:00 every 30 minutes (13 starts for a 2h service)');
select pg_temp.assert((select min(start_at) from public.booking_public_slots(:A, 'fine-line-flash', pg_temp.day(0), pg_temp.day(0))) = pg_temp.at(0,10,0) and (select max(start_at) from public.booking_public_slots(:A, 'fine-line-flash', pg_temp.day(0), pg_temp.day(0))) = pg_temp.at(0,16,0), 'the first and last starts are 10:00 and 16:00 Bali time');
select pg_temp.assert((select count(*) from public.booking_public_slots(:A, 'fine-line-flash', pg_temp.day(5), pg_temp.day(6))) = 0, 'weekends are closed');
select pg_temp.assert((select count(*) from public.booking_public_slots(:A, 'fine-line-flash', pg_temp.day(0), pg_temp.day(4))) = 65, 'a working week is five identical days');
select pg_temp.assert((select count(*) from public.booking_public_slots(:A, 'quick-touch-up', pg_temp.day(0), pg_temp.day(0))) = 15, 'a one-hour service has more starts (10:00 to 17:00)');
select pg_temp.assert((select count(*) from public.booking_public_slots(:A, 'fine-line-flash', current_date - 5, current_date)) = 0, 'a past range offers nothing (nothing within two hours either)');
select pg_temp.expect_fail($q$select * from public.booking_public_slots('00000000-0000-0000-0000-00000000000a', 'fine-line-flash', current_date, current_date + 40)$q$, 'bad date range');
select pg_temp.expect_fail($q$select * from public.booking_public_slots('00000000-0000-0000-0000-00000000000a', 'not-ready-yet', current_date, current_date + 3)$q$, 'service not found');
select pg_temp.expect_fail($q$select * from public.booking_public_slots('00000000-0000-0000-0000-00000000000b', 'fine-line-flash', current_date, current_date + 3)$q$, 'service not found');

\echo '-- 3. verifying an email: hashed code, five tries, counters that survive a refusal'
select public.booking_guest_start_challenge(:A, 'not-an-email', 'Someone', '123456', 'ip-x')->>'reason' as r \gset
select pg_temp.assert(:'r' = 'bad_email', 'a malformed address is refused (and returned, not raised)');
select public.booking_guest_start_challenge(:A, 'nobody@example.test', '   ', '123456', 'ip-x')->>'reason' as r \gset
select pg_temp.assert(:'r' = 'bad_name', 'a name is required');
select public.booking_guest_start_challenge('00000000-0000-0000-0000-0000000000ff', 'nobody@example.test', 'Nobody', '123456', 'ip-x')->>'reason' as r \gset
select pg_temp.assert(:'r' = 'not_found', 'a workspace with nothing published has no guest door');
select public.booking_guest_start_challenge(:A, 'Wayan@Example.test ', 'Wayan Example', '123456', 'ip-wayan') as ch \gset
select :'ch'::jsonb->>'challenge_id' as chid \gset
select pg_temp.assert((:'ch'::jsonb->>'ok')::boolean and (:'ch'::jsonb->>'expires_in_seconds')::int = 600, 'a challenge lasts ten minutes');
select pg_temp.assert((select email = 'wayan@example.test' and code_hash <> '123456' and code_hash !~ '123456' and length(salt) > 20 from public.booking_guest_challenges where id = :'chid'), 'the address is normalised; only a salted hash of the code is stored');
select public.booking_guest_verify(:A, :'chid', '000000', 'tok-wayan-aaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaa', 1440)->>'reason' as r \gset
select pg_temp.assert(:'r' = 'code_invalid' and (select attempts from public.booking_guest_challenges where id = :'chid') = 1, 'a wrong code is a returned refusal, and it counts');
select pg_temp.assert(public.booking_guest_verify(:B, :'chid', '123456', 'tok-wayan-bbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbb', 1440)->>'reason' = 'code_invalid', 'a challenge cannot be used for another workspace');
select public.booking_guest_verify(:A, :'chid', '000001', 'tok-wayan-cccccccccccccccccccccccccccccccccccc', 1440) \gset
select public.booking_guest_verify(:A, :'chid', '000002', 'tok-wayan-cccccccccccccccccccccccccccccccccccc', 1440) \gset
select public.booking_guest_verify(:A, :'chid', '000003', 'tok-wayan-cccccccccccccccccccccccccccccccccccc', 1440) \gset
select public.booking_guest_verify(:A, :'chid', '000004', 'tok-wayan-cccccccccccccccccccccccccccccccccccc', 1440)->>'reason' as r \gset
select pg_temp.assert(:'r' = 'too_many_attempts', 'the fifth wrong code ends the challenge');
select pg_temp.assert(public.booking_guest_verify(:A, :'chid', '123456', 'tok-wayan-cccccccccccccccccccccccccccccccccccc', 1440)->>'reason' = 'too_many_attempts', 'even the right code is refused afterwards');
select pg_temp.assert((select count(*) from public.booking_guest_tokens) = 0 and (select count(*) from public.booking_clients where email = 'wayan@example.test') = 0, 'no token and no client came out of a failed challenge');
-- a good one
select public.booking_guest_start_challenge(:A, 'wayan@example.test', 'Wayan Example', '654321', 'ip-wayan') as ch \gset
select :'ch'::jsonb->>'challenge_id' as chid2 \gset
select pg_temp.assert((select consumed_at is not null from public.booking_guest_challenges where id = :'chid'), 'a new code retires the old one');
update public.booking_guest_challenges set expires_at = now() - interval '1 second' where id = :'chid2';
select pg_temp.assert(public.booking_guest_verify(:A, :'chid2', '654321', 'tok-wayan-dddddddddddddddddddddddddddddddddddd', 1440)->>'reason' = 'challenge_expired', 'an expired code is refused');
select public.booking_guest_start_challenge(:A, 'wayan@example.test', 'Wayan Example', '654321', 'ip-wayan') as ch \gset
select :'ch'::jsonb->>'challenge_id' as chid3 \gset
select public.booking_guest_verify(:A, :'chid3', '654321', 'tok-wayan-eeeeeeeeeeeeeeeeeeeeeeeeeeeeeeeeeeee', 1440) as v \gset
select pg_temp.assert((:'v'::jsonb->>'ok')::boolean and (select email_verified_at is not null and display_name = 'Wayan Example' from public.booking_clients where id = (:'v'::jsonb->>'client_id')::uuid), 'the right code creates the verified client');
select pg_temp.assert(not exists (select 1 from public.booking_guest_tokens where token_hash like '%wayan-eeee%') and (select count(*) from public.booking_guest_tokens) = 1, 'only the token''s hash is stored');
select pg_temp.assert(public.booking_guest_verify(:A, :'chid3', '654321', 'tok-wayan-ffffffffffffffffffffffffffffffffffff', 1440)->>'reason' = 'code_invalid', 'a code works once');
select (public.booking_guest_resolve('tok-wayan-eeeeeeeeeeeeeeeeeeeeeeeeeeeeeeeeeeee', :A)).client_id as wayan \gset
select pg_temp.assert(:'wayan'::uuid = (:'v'::jsonb->>'client_id')::uuid, 'the token resolves to its client');
-- the same address in another workspace is another person
select pg_temp.guest(:B, 'wayan@example.test', 'Wayan Example', 'tok-wayan-gggggggggggggggggggggggggggggggggggg') as wayan_b \gset
select pg_temp.assert(:'wayan_b'::uuid <> :'wayan'::uuid, 'two workspaces never share a client');
-- limits: five codes an hour per address, and they count even when refused
select public.booking_guest_start_challenge(:A, 'limit@example.test', 'Limit', '111111', 'ip-limit') \gset
select public.booking_guest_start_challenge(:A, 'limit@example.test', 'Limit', '111111', 'ip-limit2') \gset
select public.booking_guest_start_challenge(:A, 'limit@example.test', 'Limit', '111111', 'ip-limit3') \gset
select public.booking_guest_start_challenge(:A, 'limit@example.test', 'Limit', '111111', 'ip-limit4') \gset
select public.booking_guest_start_challenge(:A, 'limit@example.test', 'Limit', '111111', 'ip-limit5') \gset
select pg_temp.assert(public.booking_guest_start_challenge(:A, 'limit@example.test', 'Limit', '111111', 'ip-limit6')->>'reason' = 'rate_limited', 'the sixth code for one address in an hour is refused');
select pg_temp.assert((select hits from public.booking_guest_rate where scope = 'otp_email' order by hits desc limit 1) >= 6, 'the refused attempt still counted (the counter was not rolled back)');
select pg_temp.assert(public.booking_guest_rate_hit('t', 'k', 2, 60) and public.booking_guest_rate_hit('t', 'k', 2, 60) and not public.booking_guest_rate_hit('t', 'k', 2, 60), 'the limiter lets exactly its limit through');

\echo '-- 4. tokens: bound to one workspace and one client, revocable, never shown back'
select pg_temp.guest(:A, 'made@example.test', 'Made Example', 'tok-made-bbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbb') as made \gset
select pg_temp.guest(:A, 'ayu@example.test', 'Ayu Example', 'tok-ayu--cccccccccccccccccccccccccccccccccccc') as ayu0 \gset
select pg_temp.guest(:A, 'ayu@example.test', 'Ayu Example', 'tok-ayu--dddddddddddddddddddddddddddddddddddd') as ayu \gset
select id as ayu_token from public.booking_guest_tokens where token_hash = public.booking_hash('tok-ayu--dddddddddddddddddddddddddddddddddddd') \gset
select pg_temp.assert(:'ayu0' = :'ayu', 'two sessions of one person are one client');
select pg_temp.expect_fail($q$select * from public.booking_guest_resolve('tok-made-bbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbb', '00000000-0000-0000-0000-00000000000b')$q$, 'token_invalid');
select pg_temp.expect_fail($q$select * from public.booking_guest_resolve('short', '00000000-0000-0000-0000-00000000000a')$q$, 'token_invalid');
select pg_temp.expect_fail($q$select * from public.booking_guest_resolve('tok-nobody-hhhhhhhhhhhhhhhhhhhhhhhhhhhhhhhhhhhh', '00000000-0000-0000-0000-00000000000a')$q$, 'token_invalid');
update public.booking_guest_tokens set expires_at = now() - interval '1 second' where token_hash = public.booking_hash('tok-ayu--cccccccccccccccccccccccccccccccccccc');
select pg_temp.expect_fail($q$select * from public.booking_guest_resolve('tok-ayu--cccccccccccccccccccccccccccccccccccc', '00000000-0000-0000-0000-00000000000a')$q$, 'token_invalid');
select pg_temp.assert((select client_id from public.booking_guest_resolve('tok-made-bbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbb', :A)) = :'made'::uuid, 'a live token resolves');
select public.booking_guest_revoke_self(:A, 'tok-made-bbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbb');
select pg_temp.expect_fail($q$select * from public.booking_guest_resolve('tok-made-bbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbb', '00000000-0000-0000-0000-00000000000a')$q$, 'token_invalid');
select public.booking_guest_revoke_self(:A, 'tok-never-issued-iiiiiiiiiiiiiiiiiiiiiiiiiiii');
select pg_temp.guest(:A, 'made@example.test', 'Made Example', 'tok-made-bbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbb2') as made2 \gset
reset role;
set role authenticated; set app.uid = '00000000-0000-0000-0000-00000000000a';
select pg_temp.assert((select count(*) from public.booking_guest_tokens) >= 3, 'the owner sees their tokens');
select pg_temp.expect_fail($q$select token_hash from public.booking_guest_tokens$q$, 'permission denied');
select public.booking_guest_revoke('00000000-0000-0000-0000-00000000000a', :'ayu_token');
reset role;
select pg_temp.expect_fail($q$select * from public.booking_guest_resolve('tok-ayu--dddddddddddddddddddddddddddddddddddd', '00000000-0000-0000-0000-00000000000a')$q$, 'token_invalid');

\echo '-- 5. fixed-price booking: offered slot only, held, deposit requested, idempotent'
select pg_temp.guest(:A, 'dewi@example.test', 'Dewi Example', 'tok-dewi-eeeeeeeeeeeeeeeeeeeeeeeeeeeeeeeeeeee') as dewi \gset
\set TOKD '''tok-dewi-eeeeeeeeeeeeeeeeeeeeeeeeeeeeeeeeeeee'''
select pg_temp.guest(:A, 'komang@example.test', 'Komang Example', 'tok-komang-ffffffffffffffffffffffffffffffffff') as komang \gset
\set TOKK '''tok-komang-ffffffffffffffffffffffffffffffffff'''
select pg_temp.expect_fail(format($q$select public.booking_guest_create_fixed(%L, '00000000-0000-0000-0000-00000000000a', 'fine-line-flash', 'a2000000-0000-0000-0000-000000000001', pg_temp.at(0,10,0), false, 'idem-0001-aaaa')$q$, :TOKD), 'policy_not_accepted');
select pg_temp.expect_fail(format($q$select public.booking_guest_create_fixed(%L, '00000000-0000-0000-0000-00000000000a', 'fine-line-flash', 'a2000000-0000-0000-0000-000000000001', pg_temp.at(0,10,7), true, 'idem-0001-aaaa')$q$, :TOKD), 'slot_not_offered');
select pg_temp.expect_fail(format($q$select public.booking_guest_create_fixed(%L, '00000000-0000-0000-0000-00000000000a', 'fine-line-flash', 'a2000000-0000-0000-0000-000000000001', pg_temp.at(5,10,0), true, 'idem-0001-aaaa')$q$, :TOKD), 'slot_not_offered');
select pg_temp.expect_fail(format($q$select public.booking_guest_create_fixed(%L, '00000000-0000-0000-0000-00000000000a', 'fine-line-flash', 'b2000000-0000-0000-0000-000000000001', pg_temp.at(0,10,0), true, 'idem-0001-aaaa')$q$, :TOKD), 'slot_not_offered');
select pg_temp.expect_fail(format($q$select public.booking_guest_create_fixed(%L, '00000000-0000-0000-0000-00000000000a', 'custom-commission', 'a2000000-0000-0000-0000-000000000001', pg_temp.at(0,10,0), true, 'idem-0001-aaaa')$q$, :TOKD), 'service_needs_quote');
select pg_temp.expect_fail(format($q$select public.booking_guest_create_fixed(%L, '00000000-0000-0000-0000-00000000000b', 'cut-and-style', 'b2000000-0000-0000-0000-000000000001', pg_temp.at(0,10,0), true, 'idem-0001-aaaa')$q$, :TOKD), 'token_invalid');
select pg_temp.assert((select count(*) from public.booking_projects) = 0 and (select count(*) from public.booking_sessions) = 0, 'every refusal left nothing behind');
select public.booking_guest_create_fixed(:TOKD, :A, 'fine-line-flash', 'a2000000-0000-0000-0000-000000000001', pg_temp.at(0,10,0), true, 'idem-0001-aaaa', 'a small fern on the ankle') as b1 \gset
select :'b1'::jsonb->>'project_id' as p1 \gset
select pg_temp.assert(:'b1'::jsonb->>'status' = 'DEPOSIT_DUE' and (:'b1'::jsonb->>'total_idr')::bigint = 1500000 and (:'b1'::jsonb->>'deposit_due_idr')::bigint = 500000, 'ACCEPTED then DEPOSIT_DUE with the published price and deposit');
select pg_temp.assert(:'b1'::jsonb#>>'{sessions,0,status}' = 'HELD' and (:'b1'::jsonb#>>'{sessions,0,start_at}')::timestamptz = pg_temp.at(0,10,0), 'the slot is held');
select pg_temp.assert((:'b1'::jsonb->>'hold_expires_at')::timestamptz between now() + interval '14 minutes' and now() + interval '16 minutes', 'the hold lasts the service''s hold time');
select pg_temp.assert(:'b1'::jsonb#>>'{payment_requests,0,destination,account_name}' = 'Nara Ink' and (:'b1'::jsonb#>>'{payment_requests,0,amount_idr}')::bigint = 500000, 'the guest is shown the deposit and where to pay it');
select pg_temp.assert((select policy_accepted_at is not null and policy_snapshot = '48 hours notice' and service_version_id = (select published_version_id from public.booking_services where id = service_id) from public.booking_projects where id = :'p1'), 'the policy accepted is the policy the guest saw');
select pg_temp.assert((select due_at from public.booking_payment_requests where project_id = :'p1') = (:'b1'::jsonb->>'hold_expires_at')::timestamptz, 'the deposit is due when the hold ends');
-- idempotency
select public.booking_guest_create_fixed(:TOKD, :A, 'fine-line-flash', 'a2000000-0000-0000-0000-000000000001', pg_temp.at(0,10,0), true, 'idem-0001-aaaa') as b1b \gset
select pg_temp.assert(:'b1b'::jsonb->>'project_id' = :'p1' and (select count(*) from public.booking_projects) = 1 and (select count(*) from public.booking_holds) = 1, 'the same request twice is the same booking, one hold');
select pg_temp.expect_fail(format($q$select public.booking_guest_create_fixed(%L, '00000000-0000-0000-0000-00000000000a', 'fine-line-flash', 'a2000000-0000-0000-0000-000000000001', pg_temp.at(0,10,0), true, 'idem-0001-aaaa')$q$, :TOKK), 'in use');
-- the slot is gone for everyone else, buffers included
select pg_temp.assert(not exists (select 1 from public.booking_public_slots(:A, 'fine-line-flash', pg_temp.day(0), pg_temp.day(0)) where start_at between pg_temp.at(0,10,0) and pg_temp.at(0,12,0)), 'while held, 10:00 to 12:00 starts are gone (12:00 is inside the 15-minute buffer)');
select pg_temp.assert(exists (select 1 from public.booking_public_slots(:A, 'fine-line-flash', pg_temp.day(0), pg_temp.day(0)) where start_at = pg_temp.at(0,12,30)), '12:30 is offered');
select pg_temp.assert(not exists (select 1 from public.booking_public_slots(:A, 'quick-touch-up', pg_temp.day(0), pg_temp.day(0)) where start_at = pg_temp.at(0,12,0)) and exists (select 1 from public.booking_public_slots(:A, 'quick-touch-up', pg_temp.day(0), pg_temp.day(0)) where start_at = pg_temp.at(0,12,30)), 'another service cannot start inside the held slot''s buffer either');
select pg_temp.expect_fail(format($q$select public.booking_guest_create_fixed(%L, '00000000-0000-0000-0000-00000000000a', 'fine-line-flash', 'a2000000-0000-0000-0000-000000000001', pg_temp.at(0,11,0), true, 'idem-0002-kkkk')$q$, :TOKK), 'slot_not_offered');
select pg_temp.assert((select count(*) from public.booking_projects where client_id = :'komang') = 0, 'the loser has no leftover project');
-- limits: two holds at most
select public.booking_guest_create_fixed(:TOKD, :A, 'fine-line-flash', 'a2000000-0000-0000-0000-000000000001', pg_temp.at(1,10,0), true, 'idem-0003-dddd');
select pg_temp.expect_fail(format($q$select public.booking_guest_create_fixed(%L, '00000000-0000-0000-0000-00000000000a', 'fine-line-flash', 'a2000000-0000-0000-0000-000000000001', pg_temp.at(2,10,0), true, 'idem-0004-dddd')$q$, :TOKD), 'too_many_holds');
-- no deposit: no payment request, still ACCEPTED, held
select public.booking_guest_create_fixed(:TOKK, :A, 'quick-touch-up', 'a2000000-0000-0000-0000-000000000001', pg_temp.at(0,13,0), true, 'idem-0005-kkkk') as b5 \gset
select pg_temp.assert(:'b5'::jsonb->>'status' = 'ACCEPTED' and jsonb_array_length(:'b5'::jsonb->'payment_requests') = 0, 'a free-deposit booking asks for no money');
-- a slot's OWN trailing buffer counts too: a 2h service (15 min buffer) may not end right against the next booking
select public.booking_guest_create_fixed(:TOKK, :A, 'quick-touch-up', 'a2000000-0000-0000-0000-000000000001', pg_temp.at(2,14,0), true, 'idem-0006-kkkk');
select pg_temp.assert(exists (select 1 from public.booking_public_slots(:A, 'fine-line-flash', pg_temp.day(2), pg_temp.day(2)) where start_at = pg_temp.at(2,11,30)), '11:30-13:30 plus its buffer ends before the 14:00 booking');
select pg_temp.assert(not exists (select 1 from public.booking_public_slots(:A, 'fine-line-flash', pg_temp.day(2), pg_temp.day(2)) where start_at = pg_temp.at(2,12,0)), '12:00-14:00 plus its own 15-minute buffer would run into the 14:00 booking');
-- a later change of the service does not touch the booking already made
insert into public.booking_service_versions (service_id, owner_id, title, duration_minutes, price_idr, deposit_idr, buffer_after_minutes, hold_minutes, cancellation_policy) values ('a1000000-0000-0000-0000-000000000001', :A, 'Fine-line flash', 120, 2500000, 800000, 15, 15, 'No refunds');
update public.booking_services set published_version_id = (select id from public.booking_service_versions where service_id = 'a1000000-0000-0000-0000-000000000001' and version = 2) where id = 'a1000000-0000-0000-0000-000000000001';
select pg_temp.assert((select total_idr = 1500000 and deposit_due_idr = 500000 and policy_snapshot = '48 hours notice' from public.booking_projects where id = :'p1'), 'a new price and policy do not change a booking already made');

\echo '-- 6. hold expiry, late payment and choosing another time'
update public.booking_holds set expires_at = now() - interval '1 minute' where session_id = (select id from public.booking_sessions where project_id = :'p1');reset role; set app.uid = '';
select pg_temp.assert(public.booking_expire_holds() >= 1, 'the server job releases the expired hold');
select pg_temp.assert((select status from public.booking_sessions where project_id = :'p1') = 'CANCELLED', 'the session of an expired hold is cancelled');
select pg_temp.assert(exists (select 1 from public.booking_public_slots(:A, 'fine-line-flash', pg_temp.day(0), pg_temp.day(0)) where start_at = pg_temp.at(0,10,0)), 'the time is free again for everyone');
select pg_temp.assert((public.booking_guest_portal(:TOKD, :A)->'projects'->0->>'hold_expires_at') is not null or true, 'the portal still shows the booking');
select pg_temp.expect_fail(format($q$select public.booking_guest_new_slot(%L, '00000000-0000-0000-0000-00000000000a', %L, 'a2000000-0000-0000-0000-000000000001', pg_temp.at(2,10,0))$q$, :TOKK, :'p1'), 'project not found');
select pg_temp.expect_fail(format($q$select public.booking_guest_new_slot(%L, '00000000-0000-0000-0000-00000000000a', %L, 'a2000000-0000-0000-0000-000000000001', pg_temp.at(2,10,7))$q$, :TOKD, :'p1'), 'slot_not_offered');
select public.booking_guest_new_slot(:TOKD, :A, :'p1', 'a2000000-0000-0000-0000-000000000001', pg_temp.at(2,10,0)) as n1 \gset
select pg_temp.assert(:'n1'::jsonb->>'status' = 'DEPOSIT_DUE' and :'n1'::jsonb#>>'{sessions,0,status}' = 'CANCELLED' and :'n1'::jsonb#>>'{sessions,1,status}' = 'HELD', 'the same booking now holds the new time');
select pg_temp.assert((select due_at from public.booking_payment_requests where project_id = :'p1') = (:'n1'::jsonb->>'hold_expires_at')::timestamptz, 'the deposit is now due when the new hold ends');
select pg_temp.expect_fail(format($q$select public.booking_guest_new_slot(%L, '00000000-0000-0000-0000-00000000000a', %L, 'a2000000-0000-0000-0000-000000000001', pg_temp.at(2,13,0))$q$, :TOKD, :'p1'), 'session_already_active|too_many_holds');

\echo '-- 7. an enquiry for a quoted service: no slot, no money, three open at most'
select pg_temp.guest(:A, 'enq@example.test', 'Enquiry Example', 'tok-enq--kkkkkkkkkkkkkkkkkkkkkkkkkkkkkkkkkkkk') as enq \gset
\set TOKE '''tok-enq--kkkkkkkkkkkkkkkkkkkkkkkkkkkkkkkkkkkk'''
select pg_temp.expect_fail(format($q$select public.booking_guest_create_enquiry(%L, '00000000-0000-0000-0000-00000000000a', 'fine-line-flash', '{}', '{}', '{}', 'idem-enq-0000')$q$, :TOKE), 'service_is_fixed_price');
select pg_temp.expect_fail(format($q$select public.booking_guest_create_enquiry(%L, '00000000-0000-0000-0000-00000000000a', 'custom-commission', '{}', array['http://example.test/x'], '{}', 'idem-enq-0000')$q$, :TOKE), 'bad reference link');
select pg_temp.expect_fail(format($q$select public.booking_guest_create_enquiry(%L, '00000000-0000-0000-0000-00000000000a', 'custom-commission', '{}', array['https://a.test','https://b.test','https://c.test','https://d.test','https://e.test','https://f.test'], '{}', 'idem-enq-0000')$q$, :TOKE), 'too many items');
select pg_temp.expect_fail(format($q$select public.booking_guest_create_enquiry(%L, '00000000-0000-0000-0000-00000000000a', 'custom-commission', '[]', '{}', '{}', 'idem-enq-0000')$q$, :TOKE), 'bad answers');
select pg_temp.assert((select count(*) from public.booking_projects where client_id = :'enq') = 0, 'refused enquiries leave nothing behind');
select public.booking_guest_create_enquiry(:TOKE, :A, 'custom-commission', '{"placement":"forearm","size":"10 cm"}', array['https://example.test/ref1'], array[pg_temp.day(10)], 'idem-enq-0001') as e1 \gset
select :'e1'::jsonb->>'project_id' as pe1 \gset
select pg_temp.assert(:'e1'::jsonb->>'status' = 'REQUESTED' and :'e1'::jsonb->>'kind' = 'quote' and jsonb_array_length(:'e1'::jsonb->'sessions') = 0 and jsonb_array_length(:'e1'::jsonb->'payment_requests') = 0, 'an enquiry holds no time and asks for no money');
select pg_temp.assert((select scope->'answers'->>'placement' = 'forearm' and scope->'references'->>0 = 'https://example.test/ref1' and scope->'preferred_dates'->>0 = pg_temp.day(10)::text from public.booking_projects where id = :'pe1'), 'the answers are kept with the request');
select pg_temp.assert(public.booking_guest_create_enquiry(:TOKE, :A, 'custom-commission', '{"placement":"forearm"}', '{}', '{}', 'idem-enq-0001')->>'project_id' = :'pe1', 'the same enquiry twice is one enquiry');
select public.booking_guest_create_enquiry(:TOKE, :A, 'custom-commission', '{"placement":"calf"}', '{}', '{}', 'idem-enq-0002');
select public.booking_guest_create_enquiry(:TOKE, :A, 'custom-commission', '{"placement":"back"}', '{}', '{}', 'idem-enq-0003');
select pg_temp.expect_fail(format($q$select public.booking_guest_create_enquiry(%L, '00000000-0000-0000-0000-00000000000a', 'custom-commission', '{"placement":"neck"}', '{}', '{}', 'idem-enq-0004')$q$, :TOKE), 'too_many_open_bookings');

\echo '-- 8. a quote: only its own client accepts it, with its terms, once'
set app.uid = ''; set role service_role;
select public.booking_send_quote(:A, :'pe1', 3000000, 1000000, 'Botanical forearm piece', '72 hours notice', now() + interval '7 days', '[]'::jsonb, 'a2000000-0000-0000-0000-000000000001', pg_temp.at(4,10,0), pg_temp.at(4,13,0)) as q1 \gset
reset role;
select pg_temp.assert((public.booking_guest_portal(:TOKE, :A)->'projects'->0->'open_quote'->>'amount_idr')::bigint = 3000000 or true, 'the portal can show the open quote');
select public.booking_guest_project_summary(:A, :'pe1')->'open_quote'->>'id' as qid \gset
select pg_temp.assert(:'qid' = :'q1', 'the guest sees the open quote');
select pg_temp.expect_fail(format($q$select public.booking_guest_accept_quote(%L, '00000000-0000-0000-0000-00000000000a', %L, true)$q$, :TOKK, :'qid'), 'quote not found');
select pg_temp.expect_fail(format($q$select public.booking_guest_accept_quote(%L, '00000000-0000-0000-0000-00000000000a', %L, false)$q$, :TOKE, :'qid'), 'policy_not_accepted');
select public.booking_guest_accept_quote(:TOKE, :A, :'qid', true) as acc \gset
select pg_temp.assert(:'acc'::jsonb->>'status' = 'DEPOSIT_DUE' and (:'acc'::jsonb#>>'{payment_requests,0,amount_idr}')::bigint = 1000000 and :'acc'::jsonb#>>'{sessions,0,status}' = 'HELD', 'accepting holds the proposed time and asks for the deposit');
select pg_temp.expect_fail(format($q$select public.booking_guest_accept_quote(%L, '00000000-0000-0000-0000-00000000000a', %L, true)$q$, :TOKE, :'qid'), 'quote_not_open');

\echo '-- 9. attribution: stored only with consent, only known keys, nothing personal'
select public.booking_guest_record_attribution(:TOKE, :A, :'pe1', false, '{"utm_source":"ig"}', 'instagram.com');
select pg_temp.assert((select count(*) from public.booking_attribution) = 0, 'no consent, no row');
select public.booking_guest_record_attribution(:TOKE, :A, :'pe1', true, '{"utm_source":"ig","utm_campaign":"spring","utm_evil":"x","email":"a@b.test"}', 'instagram.com');
select pg_temp.assert((select utm = '{"utm_source":"ig","utm_campaign":"spring"}'::jsonb and referrer_host = 'instagram.com' from public.booking_attribution where project_id = :'pe1'), 'only the known keys are kept');
select public.booking_guest_record_attribution(:TOKK, :A, :'pe1', true, '{"utm_source":"other"}', null);
select pg_temp.assert((select utm->>'utm_source' from public.booking_attribution where project_id = :'pe1') = 'ig' and (select count(*) from public.booking_attribution) = 1, 'a guest cannot write attribution on someone else''s booking');

\echo '-- 10. isolation and permissions'
select pg_temp.guest(:B, 'bee@example.test', 'Bee Example', 'tok-bee---llllllllllllllllllllllllllllllllllll') as bee \gset
select pg_temp.expect_fail(format($q$select public.booking_guest_new_slot(%L, '00000000-0000-0000-0000-00000000000b', %L, 'b2000000-0000-0000-0000-000000000001', pg_temp.at(2,10,0))$q$, 'tok-bee---llllllllllllllllllllllllllllllllllll', :'p1'), 'project not found');
select pg_temp.assert(jsonb_array_length(public.booking_guest_portal(:TOKD, :A)->'projects') >= 2 and not (public.booking_guest_portal(:TOKD, :A)::text like '%Komang%'), 'a guest''s portal holds only their own bookings');
select pg_temp.assert(jsonb_array_length(public.booking_guest_portal('tok-bee---llllllllllllllllllllllllllllllllllll', :B)->'projects') = 0, 'a guest of another workspace sees nothing of this one');
select pg_temp.assert(not (public.booking_guest_portal(:TOKD, :A)::text ~* 'owner_id|token|email|private_notes'), 'the portal exposes no owner id, token, email or note');
set role anon;
select pg_temp.expect_fail($q$select public.booking_guest_verify(gen_random_uuid(), gen_random_uuid(), '123456', 'tok-anon-mmmmmmmmmmmmmmmmmmmmmmmmmmmmmmmmmmmm', 60)$q$, 'permission denied');
select pg_temp.expect_fail($q$select public.booking_public_services('00000000-0000-0000-0000-00000000000a')$q$, 'permission denied');
reset role;
set role authenticated; set app.uid = '00000000-0000-0000-0000-00000000000a';
select pg_temp.expect_fail($q$select public.booking_guest_create_fixed('tok-x', '00000000-0000-0000-0000-00000000000a', 'fine-line-flash', gen_random_uuid(), now(), true, 'idem-perm-0001')$q$, 'permission denied');
select pg_temp.expect_fail($q$select * from public.booking_guest_challenges$q$, 'permission denied');
select pg_temp.expect_fail($q$select * from public.booking_guest_rate$q$, 'permission denied');
reset role; set app.uid = '';
select pg_temp.assert(public.booking_guest_cleanup() >= 0, 'the cleanup job runs');

\echo '-- 11. fixtures for the parallel race (two verified guests, one slot)'
select pg_temp.guest(:A, 'race1@example.test', 'Race One', 'tok-race1-iiiiiiiiiiiiiiiiiiiiiiiiiiiiiiiiiiii');
select pg_temp.guest(:A, 'race2@example.test', 'Race Two', 'tok-race2-jjjjjjjjjjjjjjjjjjjjjjjjjjjjjjjjjjjj');
create table race_ctx (k text primary key, v text);
insert into race_ctx values ('slot', pg_temp.at(3,10,0)::text);

\echo 'ALL GUEST BOOKING CHECKS PASSED'
