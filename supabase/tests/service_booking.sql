-- Behaviour test for the service-booking migrations 20261206100000..130000, on a throwaway local Postgres (never production).
-- Run through scripts/test-booking-sql.sh. Every check RAISES on failure; the last line is "ALL SERVICE BOOKING CHECKS PASSED".
-- Fictional people and dummy values only.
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

create or replace function pg_temp.assert(cond boolean, msg text) returns void language plpgsql as $$ begin if cond is not true then raise exception 'FAILED: %', msg; end if; end $$;
create or replace function pg_temp.expect_fail(stmt text, needle text) returns void language plpgsql as $$
begin
  begin execute stmt; exception when others then
    if sqlerrm ~* needle then return; end if;
    raise exception 'FAILED: expected error matching [%] but got [%] for: %', needle, sqlerrm, stmt;
  end;
  raise exception 'FAILED: expected failure [%] but statement succeeded: %', needle, stmt;
end $$;
-- Bali time helpers: day(0) is a Monday two weeks ahead, so nothing here depends on today's date.
select set_config('app.mon', (date_trunc('week', now() + interval '14 days'))::date::text, false);
create or replace function pg_temp.day(d int) returns date language sql as $$ select (current_setting('app.mon'))::date + d $$;
create or replace function pg_temp.at(d int, h int, m int) returns timestamptz language sql as $$ select ((pg_temp.day(d) + make_time(h, m, 0)) at time zone 'Asia/Makassar') $$;

insert into auth.users values ('00000000-0000-0000-0000-00000000000a'), ('00000000-0000-0000-0000-00000000000b');
\set A '''00000000-0000-0000-0000-00000000000a'''
\set B '''00000000-0000-0000-0000-00000000000b'''

\echo '-- 1. fixtures: one workspace each (as the superuser; the owner-side writes are checked in section 2)'
insert into public.booking_resources (id, owner_id, name) values ('a2000000-0000-0000-0000-000000000001', :A, 'Chair 1'), ('b2000000-0000-0000-0000-000000000001', :B, 'B chair');
insert into public.booking_availability_rules (owner_id, resource_id, weekday, start_minute, end_minute) select :A, 'a2000000-0000-0000-0000-000000000001', d, 600, 1080 from generate_series(1,5) d;
insert into public.booking_services (id, owner_id, slug, vertical, kind) values
  ('a1000000-0000-0000-0000-000000000001', :A, 'fine-line-flash', 'tattoo', 'fixed'),
  ('a1000000-0000-0000-0000-000000000003', :A, 'custom-commission', 'tattoo', 'quote'),
  ('b1000000-0000-0000-0000-000000000001', :B, 'cut-and-style', 'hair_makeup', 'fixed');
insert into public.booking_service_versions (service_id, owner_id, title, duration_minutes, price_idr, deposit_idr, buffer_before_minutes, buffer_after_minutes, cancellation_policy) values
  ('a1000000-0000-0000-0000-000000000001', :A, 'Fine-line flash', 120, 1500000, 500000, 0, 15, '48 hours notice'),
  ('a1000000-0000-0000-0000-000000000003', :A, 'Custom botanical tattoo', 180, null, 0, 0, 0, '72 hours notice'),
  ('b1000000-0000-0000-0000-000000000001', :B, 'Cut and style', 60, 300000, 0, 0, 0, '');
select pg_temp.assert((select version from public.booking_service_versions where service_id = 'a1000000-0000-0000-0000-000000000001') = 1, 'the database numbers versions');
select pg_temp.expect_fail($q$insert into public.booking_service_versions (service_id, owner_id, title, duration_minutes) values ('a1000000-0000-0000-0000-0000000000ff', '00000000-0000-0000-0000-00000000000a', 'x', 60)$q$, 'service not found|violates foreign key');
select pg_temp.expect_fail($q$update public.booking_service_versions set title = 'changed'$q$, 'append-only');
select pg_temp.expect_fail($q$update public.booking_services set status = 'published' where id = 'a1000000-0000-0000-0000-000000000001'$q$, 'publish needs a version');
select pg_temp.expect_fail($q$update public.booking_services set published_version_id = (select id from public.booking_service_versions where service_id = 'b1000000-0000-0000-0000-000000000001') where id = 'a1000000-0000-0000-0000-000000000001'$q$, 'must be a version of this service');
update public.booking_services s set status = 'published', published_version_id = (select id from public.booking_service_versions v where v.service_id = s.id order by version desc limit 1);
select pg_temp.expect_fail($q$update public.booking_services set kind = 'quote' where id = 'a1000000-0000-0000-0000-000000000001'$q$, 'cannot change');
select pg_temp.expect_fail($q$insert into public.booking_resources (owner_id, name, timezone) values ('00000000-0000-0000-0000-00000000000a', 'Bad', 'Mars/Olympus')$q$, 'unknown time zone');
select pg_temp.expect_fail($q$insert into public.booking_availability_rules (owner_id, resource_id, weekday, start_minute, end_minute) values ('00000000-0000-0000-0000-00000000000b', 'a2000000-0000-0000-0000-000000000001', 1, 600, 700)$q$, 'belongs to someone else');
select pg_temp.assert(public.booking_inside_availability('a2000000-0000-0000-0000-000000000001', pg_temp.at(0,10,0), pg_temp.at(0,12,0)), 'Monday 10:00-12:00 Bali time is inside the hours');
select pg_temp.assert(not public.booking_inside_availability('a2000000-0000-0000-0000-000000000001', pg_temp.at(0,17,0), pg_temp.at(0,19,0)), 'it runs past closing');
select pg_temp.assert(not public.booking_inside_availability('a2000000-0000-0000-0000-000000000001', pg_temp.at(5,10,0), pg_temp.at(5,12,0)), 'Saturday is closed');
select pg_temp.assert(not public.booking_inside_availability('a2000000-0000-0000-0000-000000000001', pg_temp.at(0,9,0) - interval '8 hours', pg_temp.at(0,11,0) - interval '8 hours'), 'a wall-clock time read as UTC is outside: the zone is the resource''s own');
insert into public.booking_clients (id, owner_id, display_name, email) values ('c1000000-0000-0000-0000-000000000001', :A, 'Dewi Example', 'dewi@example.test'), ('c1000000-0000-0000-0000-000000000002', :A, 'Komang Example', 'komang@example.test'), ('c2000000-0000-0000-0000-000000000001', :B, 'Dewi Example', 'dewi@example.test');
select pg_temp.assert((select count(distinct id) from public.booking_clients where email = 'dewi@example.test') = 2, 'the same email in two workspaces is two separate people');
select pg_temp.expect_fail($q$insert into public.booking_clients (owner_id, display_name, email) values ('00000000-0000-0000-0000-00000000000a', 'Dewi again', 'dewi@example.test')$q$, 'duplicate key');
select pg_temp.expect_fail($q$insert into public.booking_clients (owner_id, display_name) values ('00000000-0000-0000-0000-00000000000a', 'No contact')$q$, 'check constraint');

\echo '-- 2. owners act only on their own rows (row-level security as a signed-in owner)'
set role authenticated; set app.uid = '00000000-0000-0000-0000-00000000000b';
select pg_temp.assert((select count(*) from public.booking_services) = 1 and (select count(*) from public.booking_clients) = 1, 'B sees only B''s services and clients');
select pg_temp.expect_fail($q$insert into public.booking_services (owner_id, slug, vertical, kind) values ('00000000-0000-0000-0000-00000000000a', 'sneaky', 'tattoo', 'fixed')$q$, 'row-level security');
update public.booking_services set slug = 'stolen' where id = 'a1000000-0000-0000-0000-000000000001';
select pg_temp.expect_fail($q$select public.booking_transition_project('00000000-0000-0000-0000-00000000000a', gen_random_uuid(), 'CANCELLED')$q$, 'not_owner');
select pg_temp.expect_fail($q$select public.booking_log('00000000-0000-0000-0000-00000000000b', null, null, 'owner', 'sneaky_event', '{}'::jsonb)$q$, 'permission denied');
select pg_temp.expect_fail($q$insert into public.booking_activity_events (owner_id, actor_type, event) values ('00000000-0000-0000-0000-00000000000b', 'owner', 'forged_event')$q$, 'permission denied');
select pg_temp.expect_fail($q$insert into public.booking_payment_destinations (owner_id, version, merchant_name, bank_name, account_name, account_number, created_by) values ('00000000-0000-0000-0000-00000000000b', 1, 'X', 'B', 'X', '1234 5678', '00000000-0000-0000-0000-00000000000b')$q$, 'permission denied');
reset role;
select pg_temp.assert((select slug from public.booking_services where id = 'a1000000-0000-0000-0000-000000000001') = 'fine-line-flash', 'B''s update of A''s service matched no row');
set role anon;
select pg_temp.expect_fail($q$select count(*) from public.booking_services$q$, 'permission denied');
select pg_temp.expect_fail($q$select public.booking_hold_session('00000000-0000-0000-0000-00000000000a', gen_random_uuid(), 15)$q$, 'permission denied');
reset role;

\echo '-- 3. a fixed-price booking: hold, double-booking, buffers, reschedule, expiry'
insert into public.booking_projects (id, owner_id, client_id, service_id, service_version_id, kind, title, source)
  select 'd1000000-0000-0000-0000-000000000001', :A, 'c1000000-0000-0000-0000-000000000001', s.id, s.published_version_id, 'fixed', 'Fine-line flash', 'own_link' from public.booking_services s where s.id = 'a1000000-0000-0000-0000-000000000001';
insert into public.booking_projects (id, owner_id, client_id, service_id, service_version_id, kind, title, source)
  select 'd1000000-0000-0000-0000-000000000002', :A, 'c1000000-0000-0000-0000-000000000002', s.id, s.published_version_id, 'fixed', 'Fine-line flash', 'own_link' from public.booking_services s where s.id = 'a1000000-0000-0000-0000-000000000001';
select pg_temp.expect_fail($q$insert into public.booking_projects (owner_id, client_id, service_id, service_version_id, kind, title) select '00000000-0000-0000-0000-00000000000a', 'c2000000-0000-0000-0000-000000000001', s.id, s.published_version_id, 'fixed', 'x' from public.booking_services s where s.id = 'a1000000-0000-0000-0000-000000000001'$q$, 'client belongs to someone else');
select pg_temp.expect_fail($q$insert into public.booking_projects (owner_id, client_id, service_id, service_version_id, kind, title) select '00000000-0000-0000-0000-00000000000a', 'c1000000-0000-0000-0000-000000000001', s.id, s.published_version_id, 'quote', 'x' from public.booking_services s where s.id = 'a1000000-0000-0000-0000-000000000001'$q$, 'kind must match');
select pg_temp.expect_fail($q$update public.booking_projects set status = 'CONFIRMED' where id = 'd1000000-0000-0000-0000-000000000001'$q$, 'cannot go from');
select pg_temp.expect_fail($q$update public.booking_projects set client_id = 'c1000000-0000-0000-0000-000000000002' where id = 'd1000000-0000-0000-0000-000000000001'$q$, 'cannot change');
select pg_temp.expect_fail($q$delete from public.booking_projects where id = 'd1000000-0000-0000-0000-000000000001'$q$, 'append-only|not allowed');

set app.uid = ''; set role service_role;
select public.booking_propose_session(:A, 'd1000000-0000-0000-0000-000000000001', 'a2000000-0000-0000-0000-000000000001', pg_temp.at(0,10,0), pg_temp.at(0,12,0), 0, 15) as s1 \gset
select public.booking_propose_session(:A, 'd1000000-0000-0000-0000-000000000002', 'a2000000-0000-0000-0000-000000000001', pg_temp.at(0,11,0), pg_temp.at(0,13,0), 0, 15) as s2 \gset
reset role;
select pg_temp.assert((select occupied = tstzrange(pg_temp.at(0,10,0), pg_temp.at(0,12,0) + interval '15 minutes') and time_zone = 'Asia/Makassar' from public.booking_sessions where id = :'s1'), 'the occupied range is the time plus buffers, in the resource''s zone');
select pg_temp.expect_fail(format($q$select public.booking_propose_session('00000000-0000-0000-0000-00000000000a', 'd1000000-0000-0000-0000-000000000001', 'a2000000-0000-0000-0000-000000000001', %L, %L)$q$, pg_temp.at(0,18,0), pg_temp.at(0,20,0)), 'slot_outside_availability');
select pg_temp.expect_fail(format($q$select public.booking_propose_session('00000000-0000-0000-0000-00000000000a', 'd1000000-0000-0000-0000-000000000001', 'a2000000-0000-0000-0000-000000000001', %L, %L)$q$, now() - interval '1 day', now() - interval '23 hours'), 'slot_in_the_past');
set app.uid = ''; set role service_role;
select pg_temp.assert(public.booking_hold_session(:A, :'s1', 15) is not null, 'the first request holds the slot');
select pg_temp.assert(public.booking_hold_session(:A, :'s1', 15) = (select id from public.booking_holds where session_id = :'s1' and status = 'active'), 'holding again returns the same hold');
reset role;
select pg_temp.assert((select count(*) from public.booking_holds where session_id = :'s1') = 1, 'one hold');
select pg_temp.expect_fail(format($q$select public.booking_hold_session('00000000-0000-0000-0000-00000000000a', %L, 15)$q$, :'s2'), 'slot_taken');
select pg_temp.assert((select status from public.booking_sessions where id = :'s2') = 'PROPOSED' and not exists (select 1 from public.booking_holds where session_id = :'s2'), 'the loser holds nothing');
-- buffers: 12:00-12:15 is the first session's buffer, so a session starting at 12:00 collides; 12:15 does not
set app.uid = ''; set role service_role;
select public.booking_propose_session(:A, 'd1000000-0000-0000-0000-000000000002', 'a2000000-0000-0000-0000-000000000001', pg_temp.at(0,12,0), pg_temp.at(0,14,0), 0, 0) as s3 \gset
reset role;
select pg_temp.expect_fail(format($q$select public.booking_hold_session('00000000-0000-0000-0000-00000000000a', %L, 15)$q$, :'s3'), 'slot_taken');
update public.booking_sessions set start_at = pg_temp.at(0,12,15), end_at = pg_temp.at(0,14,15) where id = :'s3';
set app.uid = ''; set role service_role;
select pg_temp.assert(public.booking_hold_session(:A, :'s3', 15) is not null, 'right after the buffer is free');
-- a reschedule is one statement: a collision changes nothing
select pg_temp.expect_fail(format($q$select public.booking_reschedule_session('00000000-0000-0000-0000-00000000000a', %L, %L, %L)$q$, :'s3', pg_temp.at(0,10,30), pg_temp.at(0,12,30)), 'slot_taken');
reset role;
select pg_temp.assert((select start_at = pg_temp.at(0,12,15) and rescheduled_count = 0 from public.booking_sessions where id = :'s3'), 'a refused reschedule changed nothing');
set app.uid = ''; set role service_role;
select public.booking_reschedule_session(:A, :'s3', pg_temp.at(1,10,0), pg_temp.at(1,12,0));
reset role;
select pg_temp.assert((select start_at = pg_temp.at(1,10,0) and rescheduled_count = 1 from public.booking_sessions where id = :'s3'), 'the whole session moved');
-- expiry frees the slot
update public.booking_holds set expires_at = now() - interval '1 minute' where session_id = :'s1';
set app.uid = ''; set role service_role;
select pg_temp.assert(public.booking_expire_holds() = 1, 'one expired hold is released');
reset role;
select pg_temp.assert((select status from public.booking_sessions where id = :'s1') = 'CANCELLED' and (select cancel_reason from public.booking_sessions where id = :'s1') = 'hold_expired', 'an expired hold cancels its session');
set app.uid = ''; set role service_role;
select public.booking_hold_session(:A, :'s2', 15);
reset role;
select pg_temp.assert((select status from public.booking_sessions where id = :'s2') = 'HELD', 'the freed time can be held by the next person');
select pg_temp.expect_fail($q$update public.booking_sessions set status = 'HELD' where status = 'CANCELLED'$q$, 'cannot go from');
select pg_temp.expect_fail($q$delete from public.booking_sessions$q$, 'append-only|not allowed');

\echo '-- 4. confirmation needs a reconciled deposit, and only a merchant-confirmed receipt reconciles it'
select pg_temp.assert(not exists (select 1 from public.booking_projects where id = 'd1000000-0000-0000-0000-000000000001' and status <> 'REQUESTED'), 'still REQUESTED');
update public.booking_projects set policy_accepted_at = now(), policy_snapshot = '48 hours notice', total_idr = 1500000, deposit_due_idr = 500000 where id = 'd1000000-0000-0000-0000-000000000002';
update public.booking_projects set status = 'ACCEPTED' where id = 'd1000000-0000-0000-0000-000000000002';
select pg_temp.expect_fail($q$update public.booking_projects set status = 'CONFIRMED' where id = 'd1000000-0000-0000-0000-000000000002'$q$, 'deposit_not_reconciled');
set app.uid = ''; set role service_role;
select pg_temp.expect_fail(format($q$select public.booking_create_payment_request('00000000-0000-0000-0000-00000000000a', 'd1000000-0000-0000-0000-000000000002', 'deposit', 500000)$q$), 'no_payment_destination');
select public.booking_set_payment_destination(:A, 'Nara Ink', null, 'Bank Test', 'Nara Ink', '0000 1111 2222') as dest1 \gset
reset role;
select pg_temp.expect_fail($q$update public.booking_payment_destinations set account_number = '9999 9999 9999'$q$, 'never changes');
select pg_temp.expect_fail($q$delete from public.booking_payment_destinations$q$, 'never deleted');
set app.uid = ''; set role service_role;
select public.booking_create_payment_request(:A, 'd1000000-0000-0000-0000-000000000002', 'deposit', 500000, now() + interval '1 day') as req1 \gset
select public.booking_set_payment_destination(:A, 'Nara Ink', null, 'Bank Test', 'Nara Ink', '3333 4444 5555') as dest2 \gset
reset role;
select pg_temp.assert((select destination_version_id from public.booking_payment_requests where id = :'req1') = :'dest1', 'a request keeps the exact instructions the client was shown');
select pg_temp.assert((select count(*) from public.booking_payment_destinations where superseded_at is null) = 1 and (select version from public.booking_payment_destinations where superseded_at is null) = 2, 'a change is a new version and retires the old one');
select pg_temp.assert((select status from public.booking_projects where id = 'd1000000-0000-0000-0000-000000000002') = 'DEPOSIT_DUE', 'the deposit request moves the project to DEPOSIT_DUE');
select pg_temp.expect_fail($q$update public.booking_payment_requests set amount_idr = 1 where status = 'DUE'$q$, 'keeps the amount');
set app.uid = ''; set role service_role;
select public.booking_submit_claim(:'req1', 500000, 'bank_transfer', 'RRN-1000-AAAA', now(), null, 'claim-idem-0001') as claim1 \gset
select pg_temp.assert(public.booking_submit_claim(:'req1', 500000, 'bank_transfer', 'RRN-1000-AAAA', now(), null, 'claim-idem-0001') = :'claim1'::uuid, 'the same submission twice is the same claim');
reset role;
select pg_temp.assert((select status from public.booking_payment_requests where id = :'req1') = 'PENDING_REVIEW', 'a claim waits for the merchant');
select pg_temp.assert(public.booking_net_received_idr('d1000000-0000-0000-0000-000000000002') = 0, 'a claim is evidence, not money: nothing is received yet');
select pg_temp.expect_fail($q$insert into public.booking_receipt_ledger (owner_id, project_id, request_id, claim_id, entry_type, amount_idr, recorded_by) select owner_id, project_id, request_id, id, 'receipt', 500000, owner_id from public.booking_payment_claims$q$, 'receipt needs a claim the merchant confirmed|check constraint|violates');
select pg_temp.expect_fail($q$update public.booking_payment_claims set status = 'MERCHANT_CONFIRMED'$q$, 'check constraint|booking_claim_review_shape');
select pg_temp.expect_fail($q$update public.booking_payment_claims set claimed_amount_idr = 1$q$, 'cannot be edited');
select pg_temp.expect_fail($q$delete from public.booking_payment_claims$q$, 'never deleted');
-- a second claim with the same bank reference is refused
set app.uid = ''; set role service_role;
select pg_temp.expect_fail(format($q$select public.booking_submit_claim(%L, 500000, 'bank_transfer', 'rrn-1000-aaaa', now(), null, 'claim-idem-0002')$q$, :'req1'), 'claim_already_pending|duplicate');
reset role;
-- the merchant decides: no confirmation without "I checked my actual account"
set role authenticated; set app.uid = '00000000-0000-0000-0000-00000000000b';
select pg_temp.expect_fail(format($q$select public.booking_review_claim('00000000-0000-0000-0000-00000000000a', %L, true, true, 500000, null)$q$, :'claim1'), 'not_owner');
select pg_temp.expect_fail(format($q$select public.booking_review_claim('00000000-0000-0000-0000-00000000000b', %L, true, true, 500000, null)$q$, :'claim1'), 'claim not found');
set app.uid = '00000000-0000-0000-0000-00000000000a';
select pg_temp.expect_fail(format($q$select public.booking_review_claim('00000000-0000-0000-0000-00000000000a', %L, true, false, 500000, null)$q$, :'claim1'), 'merchant_check_required');
select pg_temp.expect_fail(format($q$select public.booking_review_claim('00000000-0000-0000-0000-00000000000a', %L, false, false, null, '')$q$, :'claim1'), 'needs a reason');
select public.booking_review_claim(:A, :'claim1', true, true, 500000, null);
select pg_temp.expect_fail(format($q$select public.booking_review_claim('00000000-0000-0000-0000-00000000000a', %L, true, true, 500000, null)$q$, :'claim1'), 'claim_already_reviewed');
select pg_temp.expect_fail($q$insert into public.booking_receipt_ledger (owner_id, project_id, request_id, entry_type, amount_idr, recorded_by) values ('00000000-0000-0000-0000-00000000000a', 'd1000000-0000-0000-0000-000000000002', gen_random_uuid(), 'receipt', 1, '00000000-0000-0000-0000-00000000000a')$q$, 'permission denied');
reset role;
select pg_temp.assert(public.booking_net_received_idr('d1000000-0000-0000-0000-000000000002') = 500000 and (select status from public.booking_payment_requests where id = :'req1') = 'MERCHANT_CONFIRMED', 'the merchant''s confirmation is the only way money is recorded');
select pg_temp.expect_fail($q$update public.booking_receipt_ledger set amount_idr = 1$q$, 'append-only');
select pg_temp.expect_fail($q$delete from public.booking_receipt_ledger$q$, 'append-only');
select pg_temp.expect_fail($q$truncate public.booking_receipt_ledger$q$, 'append-only');
-- now the booking can be confirmed (the hold must still be live)
set app.uid = ''; set role service_role;
select public.booking_confirm_booking(:A, :'s2');
reset role;
select pg_temp.assert((select status from public.booking_sessions where id = :'s2') = 'CONFIRMED' and (select status from public.booking_projects where id = 'd1000000-0000-0000-0000-000000000002') = 'CONFIRMED', 'deposit reconciled, so session and project are confirmed');
select pg_temp.assert((select status from public.booking_holds where session_id = :'s2' order by created_at desc limit 1) = 'consumed', 'the hold is consumed');
-- reversal: mirrors its receipt, once
set app.uid = ''; set role service_role;
select pg_temp.expect_fail($q$select public.booking_reverse_receipt('00000000-0000-0000-0000-00000000000a', (select id from public.booking_receipt_ledger limit 1), '')$q$, 'check constraint|reason');
select public.booking_reverse_receipt(:A, (select id from public.booking_receipt_ledger where entry_type = 'receipt' limit 1), 'refunded outside Kretopia');
select pg_temp.expect_fail($q$select public.booking_reverse_receipt('00000000-0000-0000-0000-00000000000a', (select id from public.booking_receipt_ledger where entry_type = 'receipt' limit 1), 'again')$q$, 'already_reversed');
reset role;
select pg_temp.assert(public.booking_net_received_idr('d1000000-0000-0000-0000-000000000002') = 0 and (select status from public.booking_payment_requests where id = :'req1') = 'DUE', 'a reversal brings the balance back and the request is due again');

\echo '-- 5. a partly paid claim is an exception, never a silent confirmation'
set app.uid = ''; set role service_role;
select public.booking_create_payment_request(:A, 'd1000000-0000-0000-0000-000000000002', 'balance', 1000000, now() + interval '2 days') as req2 \gset
select public.booking_submit_claim(:'req2', 1000000, 'qris', null, now(), null, 'claim-idem-0003') as claim2 \gset
reset role;
set role authenticated; set app.uid = '00000000-0000-0000-0000-00000000000a';
select public.booking_review_claim(:A, :'claim2', true, true, 400000, null);
reset role;
select pg_temp.assert((select exception_reason from public.booking_payment_claims where id = :'claim2') = 'partial' and (select status from public.booking_payment_requests where id = :'req2') = 'DUE', 'part of the amount: recorded as exactly that, flagged partial, still due');
set role authenticated; set app.uid = '00000000-0000-0000-0000-00000000000a';
select pg_temp.expect_fail($q$update public.booking_payment_requests set status = 'MERCHANT_CONFIRMED'$q$, 'permission denied');
select pg_temp.expect_fail($q$update public.booking_projects set status = 'CONFIRMED'$q$, 'permission denied');
select pg_temp.expect_fail($q$insert into public.booking_payment_claims (owner_id, request_id, project_id, claimed_amount_idr, claimed_paid_at, method, idempotency_key) values ('00000000-0000-0000-0000-00000000000a', gen_random_uuid(), gen_random_uuid(), 1, now(), 'qris', 'forged-claim-0001')$q$, 'permission denied');
reset role; set app.uid = '';

\echo '-- 6. closing needs the balance reconciled; ending a project early frees its time'
select pg_temp.assert(public.booking_net_received_idr('d1000000-0000-0000-0000-000000000002') = 400000, 'the receipts are summed from the ledger');
update public.booking_sessions set start_at = now() - interval '3 hours', end_at = now() - interval '1 hour' where false;
set app.uid = ''; set role service_role;
select pg_temp.expect_fail($q$select public.booking_complete_session('00000000-0000-0000-0000-00000000000a', (select id from public.booking_sessions where status = 'CONFIRMED'), 'ATTENDED')$q$, 'has not started');
select pg_temp.expect_fail($q$select public.booking_transition_project('00000000-0000-0000-0000-00000000000a', 'd1000000-0000-0000-0000-000000000002', 'CONFIRMED')$q$, 'not an owner action');
select public.booking_transition_project(:A, 'd1000000-0000-0000-0000-000000000002', 'IN_PROGRESS');
reset role;
-- the session is in the past (set directly, as an owner could never do)
alter table public.booking_sessions disable trigger booking_sessions_prepare;
update public.booking_sessions set start_at = now() - interval '3 hours', end_at = now() - interval '1 hour', occupied = tstzrange(now() - interval '3 hours', now() - interval '1 hour') where id = :'s2';
alter table public.booking_sessions enable trigger booking_sessions_prepare;
set app.uid = ''; set role service_role;
select public.booking_complete_session(:A, :'s2', 'ATTENDED');
select pg_temp.expect_fail($q$select public.booking_transition_project('00000000-0000-0000-0000-00000000000a', 'd1000000-0000-0000-0000-000000000002', 'CLOSED')$q$, 'cannot go from');
select pg_temp.expect_fail($q$select public.booking_transition_project('00000000-0000-0000-0000-00000000000a', 'd1000000-0000-0000-0000-000000000002', 'DELIVERED')$q$, 'sessions are still open');
select public.booking_cancel_session(:A, :'s3', 'not needed');
select public.booking_transition_project(:A, 'd1000000-0000-0000-0000-000000000002', 'DELIVERED');
select pg_temp.expect_fail($q$select public.booking_transition_project('00000000-0000-0000-0000-00000000000a', 'd1000000-0000-0000-0000-000000000002', 'CLOSED')$q$, 'balance_not_reconciled');
reset role;
select pg_temp.assert((select count(*) from public.booking_activity_events where event = 'external_receipt_confirmed') = 2, 'each merchant confirmation is logged');
-- cancelling a project releases its sessions and holds
set app.uid = ''; set role service_role;
select public.booking_transition_project(:A, 'd1000000-0000-0000-0000-000000000001', 'CANCELLED');
reset role;
select pg_temp.assert((select status from public.booking_sessions where id = :'s1') = 'CANCELLED', 'a cancelled project leaves no open session');
select pg_temp.expect_fail($q$update public.booking_activity_events set event = 'rewritten'$q$, 'append-only');
select pg_temp.expect_fail($q$insert into public.booking_activity_events (owner_id, actor_type, event, metadata) values ('00000000-0000-0000-0000-00000000000a', 'owner', 'bad_event', '{"email":"x@example.test"}')$q$, 'check constraint');

\echo '-- 7. a quote project: versions, one proposed slot, accepted once, expired quotes cannot be accepted'
insert into public.booking_projects (id, owner_id, client_id, service_id, service_version_id, kind, title)
  select 'd1000000-0000-0000-0000-000000000003', :A, 'c1000000-0000-0000-0000-000000000001', s.id, s.published_version_id, 'quote', 'Botanical sleeve' from public.booking_services s where s.id = 'a1000000-0000-0000-0000-000000000003';
set app.uid = ''; set role service_role;
select pg_temp.expect_fail($q$select public.booking_send_quote('00000000-0000-0000-0000-00000000000a', 'd1000000-0000-0000-0000-000000000003', 3000000, 1000000, 'x', 'p', now() - interval '1 day')$q$, 'valid_until');
select public.booking_send_quote(:A, 'd1000000-0000-0000-0000-000000000003', 3000000, 1000000, 'Botanical sleeve, two sessions', '72 hours notice', now() + interval '7 days', '[]'::jsonb, 'a2000000-0000-0000-0000-000000000001', pg_temp.at(2,10,0), pg_temp.at(2,13,0)) as q1 \gset
select public.booking_send_quote(:A, 'd1000000-0000-0000-0000-000000000003', 3200000, 1000000, 'Botanical sleeve, bigger', '72 hours notice', now() + interval '7 days') as q2 \gset
reset role;
select pg_temp.assert((select version from public.booking_quote_versions where id = :'q2') = 2 and (select status from public.booking_quote_versions where id = :'q1') = 'superseded', 'a new quote supersedes the open one');
select pg_temp.expect_fail($q$update public.booking_quote_versions set amount_idr = 1$q$, 'cannot be edited');
select pg_temp.expect_fail($q$delete from public.booking_quote_versions$q$, 'append-only');
select pg_temp.expect_fail(format($q$select public.booking_accept_quote('00000000-0000-0000-0000-00000000000a', %L)$q$, :'q1'), 'quote_not_open');
set app.uid = ''; set role service_role;
select public.booking_accept_quote(:A, :'q2');
reset role;
select pg_temp.assert((select status = 'ACCEPTED' and total_idr = 3200000 and deposit_due_idr = 1000000 and accepted_quote_id = :'q2' from public.booking_projects where id = 'd1000000-0000-0000-0000-000000000003'), 'acceptance records the quote, the totals and the policy');
select pg_temp.expect_fail(format($q$select public.booking_accept_quote('00000000-0000-0000-0000-00000000000a', %L)$q$, :'q2'), 'quote_not_open');

\echo '-- 8. reviews and credits: only for real work, only with the client''s say-so'
select pg_temp.expect_fail($q$insert into public.booking_reviews (owner_id, project_id, client_id, rating) values ('00000000-0000-0000-0000-00000000000a', 'd1000000-0000-0000-0000-000000000003', 'c1000000-0000-0000-0000-000000000001', 5)$q$, 'review_not_allowed_yet');
select pg_temp.expect_fail($q$insert into public.booking_reviews (owner_id, project_id, client_id, rating) values ('00000000-0000-0000-0000-00000000000a', 'd1000000-0000-0000-0000-000000000002', 'c1000000-0000-0000-0000-000000000001', 5)$q$, 'someone else');
select pg_temp.expect_fail($q$insert into public.booking_reviews (owner_id, project_id, client_id, rating) values ('00000000-0000-0000-0000-00000000000a', 'd1000000-0000-0000-0000-000000000002', 'c1000000-0000-0000-0000-000000000002', 5)$q$, 'needs an invitation');
set app.uid = ''; set role service_role;
select public.booking_invite_review(:A, 'd1000000-0000-0000-0000-000000000002');
select pg_temp.expect_fail($q$select public.booking_invite_review('00000000-0000-0000-0000-00000000000a', 'd1000000-0000-0000-0000-000000000003')$q$, 'review_not_allowed_yet');
reset role;
insert into public.booking_reviews (owner_id, project_id, client_id, rating, body) values (:A, 'd1000000-0000-0000-0000-000000000002', 'c1000000-0000-0000-0000-000000000002', 5, 'Lovely work');
select pg_temp.expect_fail($q$insert into public.booking_reviews (owner_id, project_id, client_id, rating) values ('00000000-0000-0000-0000-00000000000a', 'd1000000-0000-0000-0000-000000000002', 'c1000000-0000-0000-0000-000000000002', 1)$q$, 'duplicate key');
select pg_temp.expect_fail($q$update public.booking_reviews set status = 'published', published_at = now()$q$, 'check constraint');
select pg_temp.expect_fail($q$update public.booking_reviews set rating = 1$q$, 'cannot be edited');
select pg_temp.expect_fail($q$delete from public.booking_reviews$q$, 'never deleted');
insert into public.booking_credit_drafts (id, owner_id, project_id, client_id, caption) values ('e1000000-0000-0000-0000-000000000001', :A, 'd1000000-0000-0000-0000-000000000002', 'c1000000-0000-0000-0000-000000000002', 'Fine-line flash by Nara');
set app.uid = ''; set role service_role;
select pg_temp.expect_fail($q$select public.booking_publish_credit_draft('00000000-0000-0000-0000-00000000000a', 'e1000000-0000-0000-0000-000000000001')$q$, 'credit_permission_missing');
select public.booking_record_credit_permission(:A, 'e1000000-0000-0000-0000-000000000001');
select public.booking_publish_credit_draft(:A, 'e1000000-0000-0000-0000-000000000001');
reset role;
select pg_temp.assert((select status from public.booking_credit_drafts where id = 'e1000000-0000-0000-0000-000000000001') = 'published', 'with permission the owner can publish');
select pg_temp.expect_fail($q$update public.booking_credit_drafts set caption = 'changed'$q$, 'keeps its project and caption');

\echo '-- 9. fixtures for the parallel race (scripts/test-booking-sql.sh holds both from two real connections at once)'
create table race_ctx (k text primary key, v text);
set app.uid = ''; set role service_role;
select public.booking_propose_session(:A, 'd1000000-0000-0000-0000-000000000003', 'a2000000-0000-0000-0000-000000000001', pg_temp.at(3,10,0), pg_temp.at(3,12,0)) as r1 \gset
select public.booking_propose_session(:A, 'd1000000-0000-0000-0000-000000000003', 'a2000000-0000-0000-0000-000000000001', pg_temp.at(3,11,0), pg_temp.at(3,13,0)) as r2 \gset
reset role;
insert into race_ctx values ('s1', :'r1'), ('s2', :'r2');
grant select on race_ctx to service_role;

\echo 'ALL SERVICE BOOKING CHECKS PASSED'
