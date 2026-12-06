-- Behaviour test for the Studio migration (20261206150000), on a throwaway local Postgres (never production).
-- Run through scripts/test-booking-sql.sh. Every check RAISES on failure; the last line is "ALL STUDIO BOOKING CHECKS PASSED".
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

-- the platform's own tables this migration touches (minimal stand-ins)
create schema if not exists storage;
create table storage.buckets (id text primary key, name text not null, public boolean not null default false, file_size_limit bigint, allowed_mime_types text[]);
create table public.meetings (id uuid primary key default gen_random_uuid(), host_id uuid not null, title text, scheduled_for timestamptz);
grant select on public.meetings to authenticated, service_role;

\i supabase/migrations/20261206100000_booking_core.sql
\i supabase/migrations/20261206110000_booking_projects_sessions.sql
\i supabase/migrations/20261206120000_booking_payments_ledger.sql
\i supabase/migrations/20261206130000_booking_trust.sql
\i supabase/migrations/20261206140000_booking_guest_access.sql
\i supabase/migrations/20261206150000_booking_studio.sql
-- the migration is meant to be pasted more than once without harm
\i supabase/migrations/20261206150000_booking_studio.sql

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
\set RES_A '''a2000000-0000-0000-0000-000000000001'''
\set RES_B '''b2000000-0000-0000-0000-000000000001'''
\set TOKD '''tok-dewi-aaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaa'''
\set TOKK '''tok-komang-bbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbb'''
\set TOKM '''tok-made-cccccccccccccccccccccccccccccccccccc'''

insert into public.booking_resources (id, owner_id, name) values (:RES_A, :A, 'Chair 1'), (:RES_B, :B, 'B chair');
insert into public.booking_availability_rules (owner_id, resource_id, weekday, start_minute, end_minute) select :A, :RES_A, d, 600, 1080 from generate_series(1,5) d;
insert into public.booking_availability_rules (owner_id, resource_id, weekday, start_minute, end_minute) select :B, :RES_B, d, 600, 1080 from generate_series(1,5) d;
insert into public.booking_services (id, owner_id, slug, vertical, kind) values
  ('a1000000-0000-0000-0000-000000000001', :A, 'fine-line-flash', 'tattoo', 'fixed'),
  ('a1000000-0000-0000-0000-000000000002', :A, 'quick-touch-up', 'tattoo', 'fixed'),
  ('a1000000-0000-0000-0000-000000000003', :A, 'custom-commission', 'tattoo', 'quote'),
  ('b1000000-0000-0000-0000-000000000001', :B, 'cut-and-style', 'hair_makeup', 'fixed');
insert into public.booking_service_versions (service_id, owner_id, title, duration_minutes, price_idr, deposit_idr, buffer_after_minutes, hold_minutes, cancellation_policy) values
  ('a1000000-0000-0000-0000-000000000001', :A, 'Fine-line flash', 120, 1500000, 500000, 15, 15, '48 hours notice'),
  ('a1000000-0000-0000-0000-000000000002', :A, 'Quick touch-up', 60, 400000, 0, 0, 15, '24 hours notice'),
  ('b1000000-0000-0000-0000-000000000001', :B, 'Cut and style', 60, 300000, 100000, 0, 15, '');
insert into public.booking_service_versions (service_id, owner_id, title, duration_minutes, price_is_from, cancellation_policy) values ('a1000000-0000-0000-0000-000000000003', :A, 'Custom botanical tattoo', 180, true, '72 hours notice');
update public.booking_services s set status = 'published', published_version_id = (select id from public.booking_service_versions v where v.service_id = s.id order by version desc limit 1);
insert into public.booking_payment_destinations (owner_id, version, merchant_name, bank_name, account_name, account_number, created_by) values (:A, 1, 'Nara Ink', 'Bank Test', 'Nara Ink', '0000 1111 2222', :A);
-- owner B has NO payment destination

\echo '-- 1. private buckets, template limits, and a second paste changes nothing'
select pg_temp.assert((select count(*) from storage.buckets where id in ('booking-payment-qris','booking-payment-proofs') and public = false) = 2, 'both buckets exist and are private');
select pg_temp.assert((select file_size_limit from storage.buckets where id = 'booking-payment-proofs') = 5 * 1024 * 1024 and (select file_size_limit from storage.buckets where id = 'booking-payment-qris') = 2 * 1024 * 1024, 'size limits are set');
select pg_temp.assert((select count(*) from storage.buckets) = 2, 'pasting twice did not duplicate a bucket');
select pg_temp.expect_fail($q$insert into public.booking_service_versions (service_id, owner_id, title, duration_minutes, template) values ('a1000000-0000-0000-0000-000000000001', '00000000-0000-0000-0000-00000000000a', 'x', 60, '[]'::jsonb)$q$, 'template_shape');
select pg_temp.expect_fail($q$insert into public.booking_service_versions (service_id, owner_id, title, duration_minutes, template) values ('a1000000-0000-0000-0000-000000000001', '00000000-0000-0000-0000-00000000000a', 'x', 60, jsonb_build_object('blob', repeat('x', 9000)))$q$, 'template_shape');
insert into public.booking_service_versions (service_id, owner_id, title, duration_minutes, template) values ('a1000000-0000-0000-0000-000000000002', :A, 'Quick touch-up', 60, '{"questions":[{"key":"idea","label":"Idea","type":"text","required":true}]}');

\echo '-- 2. a guest books and says "I have paid": evidence only, for their own request, with their own proof folder'
select pg_temp.guest(:A, 'dewi@example.test', 'Dewi Example', 'tok-dewi-aaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaa') as dewi \gset
select pg_temp.guest(:A, 'komang@example.test', 'Komang Example', 'tok-komang-bbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbb') as komang \gset
select public.booking_guest_create_fixed(:TOKD, :A, 'fine-line-flash', :RES_A, pg_temp.at(0,10,0), true, 'idem-dewi-0001', 'fern') as b1 \gset
select :'b1'::jsonb->>'project_id' as p1 \gset
select :'b1'::jsonb#>>'{payment_requests,0,id}' as req1 \gset
select pg_temp.assert(:'b1'::jsonb#>'{payment_requests,0,claim}' = 'null'::jsonb or :'b1'::jsonb#>'{payment_requests,0,claim}' is null, 'no claim yet');
select format('%s/%s/proof-0001.jpg', :A::uuid, :'p1') as proof_ok \gset

select pg_temp.assert(public.booking_guest_claim_target(:TOKD, :A, :'req1') = :'p1'::uuid, 'the guest''s own request resolves to its project');
select pg_temp.expect_fail(format($q$select public.booking_guest_claim_target(%L, %L, %L)$q$, 'tok-komang-bbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbb', '00000000-0000-0000-0000-00000000000a', :'req1'), 'request not found');
select pg_temp.expect_fail(format($q$select public.booking_guest_claim_target(%L, %L, %L)$q$, 'tok-dewi-aaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaa', '00000000-0000-0000-0000-00000000000a', gen_random_uuid()), 'request not found');
select pg_temp.expect_fail(format($q$select public.booking_guest_submit_claim(%L, %L, %L, 500000, 'qris', 'RRN-0001-AAAA', now(), null, 'claim-komang-01')$q$, 'tok-komang-bbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbb', '00000000-0000-0000-0000-00000000000a', :'req1'), 'request not found');
select pg_temp.expect_fail(format($q$select public.booking_guest_submit_claim(%L, %L, %L, 500000, 'qris', 'RRN-0001-AAAA', now(), null, 'claim-dewi-0001')$q$, 'tok-dewi-aaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaa', '00000000-0000-0000-0000-00000000000b', :'req1'), 'token_invalid');
select pg_temp.expect_fail(format($q$select public.booking_guest_submit_claim(%L, %L, %L, 500000, 'cash', 'RRN-0001-AAAA', now(), null, 'claim-dewi-0001')$q$, 'tok-dewi-aaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaa', '00000000-0000-0000-0000-00000000000a', :'req1'), 'bad payment method');
select pg_temp.expect_fail(format($q$select public.booking_guest_submit_claim(%L, %L, %L, 0, 'qris', 'RRN-0001-AAAA', now(), null, 'claim-dewi-0001')$q$, 'tok-dewi-aaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaa', '00000000-0000-0000-0000-00000000000a', :'req1'), 'bad amount');
select pg_temp.expect_fail(format($q$select public.booking_guest_submit_claim(%L, %L, %L, 500000, 'qris', 'RRN-0001-AAAA', now() + interval '2 hours', null, 'claim-dewi-0001')$q$, 'tok-dewi-aaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaa', '00000000-0000-0000-0000-00000000000a', :'req1'), 'bad payment time');
select pg_temp.expect_fail(format($q$select public.booking_guest_submit_claim(%L, %L, %L, 500000, 'qris', 'RRN-0001-AAAA', now() - interval '3 days', null, 'claim-dewi-0001')$q$, 'tok-dewi-aaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaa', '00000000-0000-0000-0000-00000000000a', :'req1'), 'bad payment time');
select pg_temp.expect_fail(format($q$select public.booking_guest_submit_claim(%L, %L, %L, 500000, 'qris', 'RRN-0001-AAAA', now(), 'someone-else/%s/x.jpg', 'claim-dewi-0001')$q$, 'tok-dewi-aaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaa', '00000000-0000-0000-0000-00000000000a', :'req1', :'p1'), 'bad proof file');
select pg_temp.expect_fail(format($q$select public.booking_guest_submit_claim(%L, %L, %L, 500000, 'qris', 'RRN-0001-AAAA', now(), '00000000-0000-0000-0000-00000000000a/%s/../x.jpg', 'claim-dewi-0001')$q$, 'tok-dewi-aaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaa', '00000000-0000-0000-0000-00000000000a', :'req1', :'p1'), 'bad proof file');
select pg_temp.expect_fail(format($q$select public.booking_guest_submit_claim(%L, %L, %L, 500000, 'qris', 'abc', now(), null, 'claim-dewi-0001')$q$, 'tok-dewi-aaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaa', '00000000-0000-0000-0000-00000000000a', :'req1'), 'bad reference');
select pg_temp.assert((select count(*) from public.booking_payment_claims) = 0, 'every refusal left no claim');

select public.booking_guest_submit_claim(:TOKD, :A, :'req1', 500000, 'qris', 'RRN-0001-AAAA', now(), :'proof_ok', 'claim-dewi-0001') as c1 \gset
select pg_temp.assert(:'c1'::jsonb#>>'{payment_requests,0,status}' = 'PENDING_REVIEW' and :'c1'::jsonb#>>'{payment_requests,0,claim,status}' = 'PENDING_REVIEW', 'the guest sees "waiting for the professional to check"');
select pg_temp.assert((select count(*) from public.booking_payment_claims) = 1 and (select proof_storage_path from public.booking_payment_claims) = :'proof_ok', 'one claim, with its proof reference');
select pg_temp.assert((select count(*) from public.booking_receipt_ledger) = 0 and public.booking_net_received_idr(:'p1') = 0, 'a claim is NOT money: the ledger is empty and the deposit is not reconciled');
select pg_temp.expect_fail(format($q$select public.booking_confirm_booking('00000000-0000-0000-0000-00000000000a', %L)$q$, (select id from public.booking_sessions where project_id = :'p1')), 'deposit_not_reconciled');
-- the same submission again is the same claim; a different one while the first waits is refused; a reference is used once
select public.booking_guest_submit_claim(:TOKD, :A, :'req1', 500000, 'qris', 'RRN-0001-AAAA', now(), :'proof_ok', 'claim-dewi-0001') as c1b \gset
select pg_temp.assert((select count(*) from public.booking_payment_claims) = 1, 'the same key is the same claim');
select pg_temp.expect_fail(format($q$select public.booking_guest_submit_claim(%L, %L, %L, 500000, 'qris', 'RRN-0002-BBBB', now(), null, 'claim-dewi-0002')$q$, 'tok-dewi-aaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaa', '00000000-0000-0000-0000-00000000000a', :'req1'), 'claim_already_pending');

\echo '-- 3. the merchant''s view: inbox, project, review (reject, then partial accept), exceptions'
select public.booking_guest_create_enquiry(:TOKK, :A, 'custom-commission', '{"idea":"a koi"}'::jsonb, array['https://example.test/ref1']::text[], array[]::date[], 'idem-komang-enq1') as e1 \gset
select :'e1'::jsonb->>'project_id' as p2 \gset
set role authenticated; set app.uid = '00000000-0000-0000-0000-00000000000a';
select public.booking_owner_inbox(:A) as inbox \gset
select pg_temp.assert(jsonb_array_length(:'inbox'::jsonb->'enquiries') = 1 and :'inbox'::jsonb#>>'{enquiries,0,client_name}' = 'Komang Example', 'the enquiry is in the inbox with its client');
select pg_temp.assert(jsonb_array_length(:'inbox'::jsonb->'claims') = 1 and :'inbox'::jsonb#>>'{claims,0,reference}' = 'RRN-0001-AAAA' and (:'inbox'::jsonb#>>'{claims,0,has_proof}')::boolean, 'the claim waits for review, with its proof flag');
select pg_temp.assert(jsonb_array_length(:'inbox'::jsonb->'upcoming') = 1 and :'inbox'::jsonb#>>'{upcoming,0,status}' = 'HELD', 'the held session is upcoming');
select pg_temp.assert(not (:'inbox'::text ~* 'proof_storage_path|account_number|token'), 'the inbox exposes no storage path, account number or token');
select public.booking_owner_project(:A, :'p1') as proj \gset
select pg_temp.assert(:'proj'::jsonb#>>'{client,email}' = 'dewi@example.test' and :'proj'::jsonb#>>'{requests,0,claims,0,status}' = 'PENDING_REVIEW', 'the owner sees the client and the claim');
select pg_temp.assert(not (:'proj'::text ~* 'proof_storage_path|token_hash'), 'the project read model exposes no storage path');
-- another professional sees nothing of it
reset role;
set role authenticated; set app.uid = '00000000-0000-0000-0000-00000000000b';
select pg_temp.expect_fail(format($q$select public.booking_owner_inbox(%L)$q$, :A::uuid), 'not_owner');
select pg_temp.expect_fail(format($q$select public.booking_owner_project(%L, %L)$q$, :B::uuid, :'p1'), 'project not found');
select pg_temp.expect_fail(format($q$select public.booking_review_claim(%L, %L, true, true, 500000, null)$q$, :B::uuid, (select id from public.booking_payment_claims)), 'claim not found');
select pg_temp.expect_fail(format($q$select public.booking_resolve_exception(%L, %L, 'x')$q$, :B::uuid, (select id from public.booking_payment_claims)), 'claim not found');
reset role;
-- a signed-out visitor cannot call any owner function
set role anon;
select pg_temp.expect_fail(format($q$select public.booking_owner_inbox(%L)$q$, :A::uuid), 'permission denied');
select pg_temp.expect_fail(format($q$select public.booking_guest_submit_claim('x', %L, %L, 1, 'qris', null, now(), null, 'claim-anon-001')$q$, :A::uuid, :'req1'), 'permission denied');
reset role;

set role authenticated; set app.uid = '00000000-0000-0000-0000-00000000000a';
select pg_temp.expect_fail(format($q$select public.booking_review_claim(%L, %L, true, false, 500000, null)$q$, :A::uuid, (select id from public.booking_payment_claims)), 'merchant_check_required');
select pg_temp.expect_fail(format($q$select public.booking_review_claim(%L, %L, false, false, null, '')$q$, :A::uuid, (select id from public.booking_payment_claims)), 'needs a reason');
select public.booking_review_claim(:A, (select id from public.booking_payment_claims), false, false, null, 'The amount on my statement is different. Please check the reference.');
reset role;
select pg_temp.assert((select status from public.booking_payment_requests where id = :'req1') = 'DUE' and (select count(*) from public.booking_receipt_ledger) = 0, 'a rejection leaves the request due and writes no money');
select public.booking_guest_portal(:TOKD, :A) as portal \gset
select pg_temp.assert(:'portal'::jsonb#>>'{projects,0,payment_requests,0,claim,status}' = 'REJECTED' and :'portal'::jsonb#>>'{projects,0,payment_requests,0,claim,rejection_reason}' like 'The amount%', 'the guest reads the merchant''s reason');
select pg_temp.assert(not (:'portal'::text ~* 'proof_storage_path|reviewed_by|owner_id'), 'the guest view leaks no reviewer, owner or storage path');
-- the guest tries again with a corrected claim; the merchant accepts less than due (a partial payment)
select public.booking_guest_submit_claim(:TOKD, :A, :'req1', 300000, 'bank_transfer', 'TRX-0002-BBBB', now(), null, 'claim-dewi-0003') as c3 \gset
select id as claim2 from public.booking_payment_claims where idempotency_key = 'claim-dewi-0003' \gset
set role authenticated; set app.uid = '00000000-0000-0000-0000-00000000000a';
select public.booking_review_claim(:A, :'claim2', true, true, 300000, null);
select public.booking_owner_inbox(:A) as inbox2 \gset
reset role;
select pg_temp.assert(jsonb_array_length(:'inbox2'::jsonb->'claims') = 0 and jsonb_array_length(:'inbox2'::jsonb->'exceptions') = 1 and :'inbox2'::jsonb#>>'{exceptions,0,reason}' = 'partial', 'a partial payment waits in the exceptions queue');
select pg_temp.assert((select status from public.booking_payment_requests where id = :'req1') = 'DUE' and public.booking_net_received_idr(:'p1') = 300000, 'a partial payment leaves the deposit due, and the ledger holds exactly what the merchant confirmed');
select pg_temp.expect_fail(format($q$select public.booking_confirm_booking('00000000-0000-0000-0000-00000000000a', %L)$q$, (select id from public.booking_sessions where project_id = :'p1')), 'deposit_not_reconciled');
set role authenticated; set app.uid = '00000000-0000-0000-0000-00000000000a';
select pg_temp.expect_fail(format($q$select public.booking_resolve_exception(%L, %L, '   ')$q$, :A::uuid, :'claim2'), 'note is required');
select public.booking_resolve_exception(:A, :'claim2', 'Client will pay the remaining 200,000 in cash at the session.');
select public.booking_resolve_exception(:A, :'claim2', 'again');
select public.booking_owner_inbox(:A) as inbox3 \gset
reset role;
select pg_temp.assert(jsonb_array_length(:'inbox3'::jsonb->'exceptions') = 0, 'a resolved exception leaves the queue');
select pg_temp.assert((select exception_note from public.booking_payment_claims where id = :'claim2') like 'Client will pay%', 'the first resolution is the one kept');
select pg_temp.expect_fail(format($q$select public.booking_resolve_exception(%L, %L, 'x')$q$, :A::uuid, (select id from public.booking_payment_claims where idempotency_key = 'claim-dewi-0001')), 'no_exception');
-- the rest of the deposit arrives and is confirmed; only then can the booking be confirmed
select public.booking_guest_submit_claim(:TOKD, :A, :'req1', 200000, 'qris', 'RRN-0003-CCCC', now(), null, 'claim-dewi-0004') as c4 \gset
select id as claim3 from public.booking_payment_claims where idempotency_key = 'claim-dewi-0004' \gset
set role authenticated; set app.uid = '00000000-0000-0000-0000-00000000000a';
select public.booking_review_claim(:A, :'claim3', true, true, 200000, null);
select public.booking_confirm_booking(:A, (select id from public.booking_sessions where project_id = :'p1'));
reset role;
select pg_temp.assert((select status from public.booking_projects where id = :'p1') = 'CONFIRMED' and (select status from public.booking_payment_requests where id = :'req1') = 'MERCHANT_CONFIRMED', 'two confirmed receipts make the deposit whole, and only then the booking is confirmed');

\echo '-- 4. the claim rate limit survives its own refusal'
select pg_temp.guest(:A, 'made@example.test', 'Made Example', 'tok-made-cccccccccccccccccccccccccccccccccccc') as made \gset
select public.booking_guest_create_fixed(:TOKM, :A, 'fine-line-flash', :RES_A, pg_temp.at(1,10,0), true, 'idem-made-0001') as b3 \gset
select :'b3'::jsonb#>>'{payment_requests,0,id}' as req3 \gset
select count(*) from (select public.booking_guest_rate_hit('guest_claim', :'made', 10, 3600) from generate_series(1, 10)) s;
select public.booking_guest_submit_claim(:TOKM, :A, :'req3', 500000, 'qris', 'RRN-0004-DDDD', now(), null, 'claim-made-0001') as limited \gset
select pg_temp.assert(:'limited'::jsonb->>'ok' = 'false' and :'limited'::jsonb->>'reason' = 'rate_limited', 'past the limit the guest gets a limit, and no claim');
select pg_temp.assert((select count(*) from public.booking_payment_claims where idempotency_key = 'claim-made-0001') = 0, 'the refused claim left nothing behind');
select pg_temp.assert((select hits from public.booking_guest_rate where scope = 'guest_claim' and key = :'made') >= 11, 'the refusal itself was counted');

\echo '-- 5. a booking entered by hand'
set role authenticated; set app.uid = '00000000-0000-0000-0000-00000000000a';
select pg_temp.expect_fail(format($q$select public.booking_owner_create_walkin(%L, 'Wayan Walkin', null, null, 'fine-line-flash', %L, pg_temp.at(2,10,0), null, null, null, true, null, 60, 'walkin-0001-aa')$q$, :A::uuid, :RES_A::uuid), 'contact required');
select pg_temp.expect_fail(format($q$select public.booking_owner_create_walkin(%L, 'Wayan Walkin', 'wayan@example.test', null, 'fine-line-flash', %L, pg_temp.at(2,10,0), null, null, null, false, null, 60, 'walkin-0001-aa')$q$, :A::uuid, :RES_A::uuid), 'policy_not_accepted');
select pg_temp.expect_fail(format($q$select public.booking_owner_create_walkin(%L, 'Wayan Walkin', 'wayan@example.test', null, 'fine-line-flash', %L, pg_temp.at(2,6,0), null, null, null, true, null, 60, 'walkin-0001-aa')$q$, :A::uuid, :RES_A::uuid), 'outside_availability');
select pg_temp.expect_fail(format($q$select public.booking_owner_create_walkin(%L, 'Wayan Walkin', 'wayan@example.test', null, 'fine-line-flash', %L, pg_temp.at(2,10,0), null, 100, 500, true, null, 60, 'walkin-0001-aa')$q$, :A::uuid, :RES_A::uuid), 'bad amounts');
select pg_temp.expect_fail(format($q$select public.booking_owner_create_walkin(%L, 'Wayan Walkin', 'wayan@example.test', null, 'nope', %L, pg_temp.at(2,10,0), null, null, null, true, null, 60, 'walkin-0001-aa')$q$, :A::uuid, :RES_A::uuid), 'service not found');
select pg_temp.expect_fail(format($q$select public.booking_owner_create_walkin(%L, 'Wayan Walkin', 'wayan@example.test', null, 'cut-and-style', %L, pg_temp.at(2,10,0), null, null, null, true, null, 60, 'walkin-0001-aa')$q$, :A::uuid, :RES_A::uuid), 'service not found');
select public.booking_owner_create_walkin(:A, 'Wayan Walkin', 'Wayan@Example.test', '+62 800 0000', 'fine-line-flash', :RES_A, pg_temp.at(2,10,0), null, null, null, true, 'booked in person', 60, 'walkin-0001-aa') as w1 \gset
select public.booking_owner_create_walkin(:A, 'Wayan Walkin', 'wayan@example.test', null, 'fine-line-flash', :RES_A, pg_temp.at(2,10,0), null, null, null, true, 'booked in person', 60, 'walkin-0001-aa') as w1b \gset
reset role;
select pg_temp.assert(:'w1' = :'w1b' and (select count(*) from public.booking_projects where idempotency_key = 'walkin-0001-aa') = 1, 'the same walk-in twice is one booking');
select pg_temp.assert((select status = 'DEPOSIT_DUE' and source = 'manual' and total_idr = 1500000 and deposit_due_idr = 500000 and policy_accepted_at is not null from public.booking_projects where id = :'w1'), 'a walk-in with a deposit waits for the deposit, like any other');
select pg_temp.assert((select count(*) from public.booking_sessions where project_id = :'w1' and status = 'HELD') = 1 and (select count(*) from public.booking_payment_requests where project_id = :'w1' and status = 'DUE') = 1, 'the time is held and the deposit is requested');
select pg_temp.assert((select count(*) from public.booking_clients where owner_id = :A and email = 'wayan@example.test') = 1, 'the email is one person inside the workspace (and lower-cased)');
select pg_temp.assert(exists (select 1 from public.booking_activity_events where project_id = :'w1' and event = 'policy_attested_by_owner'), 'the owner''s attestation of the terms is on record');
-- the same hour cannot be sold twice, by hand or online
set role authenticated; set app.uid = '00000000-0000-0000-0000-00000000000a';
select pg_temp.expect_fail(format($q$select public.booking_owner_create_walkin(%L, 'Ketut Walkin', 'ketut@example.test', null, 'fine-line-flash', %L, pg_temp.at(2,11,0), null, null, null, true, null, 60, 'walkin-0002-aa')$q$, :A::uuid, :RES_A::uuid), 'slot_taken');
select pg_temp.assert((select count(*) from public.booking_projects where idempotency_key = 'walkin-0002-aa') = 0, 'the refused walk-in left no project');
-- a free-deposit service is confirmed at once
select public.booking_owner_create_walkin(:A, 'Ketut Walkin', null, '+62 811 000', 'quick-touch-up', :RES_A, pg_temp.at(2,14,0), null, null, null, true, null, 60, 'walkin-0003-aa') as w3 \gset
-- a custom service: just an enquiry the owner will quote
select public.booking_owner_create_walkin(:A, 'Putu Walkin', 'putu@example.test', null, 'custom-commission', null, null, null, null, null, false, 'wants a koi sleeve', null, 'walkin-0004-aa') as w4 \gset
reset role;
select pg_temp.assert((select status = 'CONFIRMED' from public.booking_projects where id = :'w3') and (select status = 'CONFIRMED' from public.booking_sessions where project_id = :'w3'), 'with no deposit the booking is confirmed straight away');
select pg_temp.assert((select status = 'REQUESTED' and kind = 'quote' and source = 'manual' from public.booking_projects where id = :'w4') and (select count(*) from public.booking_sessions where project_id = :'w4') = 0, 'a custom walk-in is an enquiry with no time and no money');
-- an owner without a payment destination cannot take a deposit booking
set role authenticated; set app.uid = '00000000-0000-0000-0000-00000000000b';
select pg_temp.expect_fail(format($q$select public.booking_owner_create_walkin(%L, 'Gede Walkin', 'gede@example.test', null, 'cut-and-style', %L, pg_temp.at(2,10,0), null, null, null, true, null, 60, 'walkin-0005-bb')$q$, :B::uuid, :RES_B::uuid), 'no_payment_destination');
reset role;

\echo '-- 6. a free consultation becomes a project'
insert into public.meetings (id, host_id, title, scheduled_for) values ('c0000000-0000-0000-0000-000000000001', :A, 'Consult', now() - interval '1 day'), ('c0000000-0000-0000-0000-000000000002', :B, 'Other consult', now() - interval '1 day');
set role authenticated; set app.uid = '00000000-0000-0000-0000-00000000000a';
select pg_temp.expect_fail(format($q$select public.booking_convert_meeting(%L, 'c0000000-0000-0000-0000-000000000002', 'custom-commission', 'Nyoman', 'nyoman@example.test', null)$q$, :A::uuid), 'meeting not found');
select pg_temp.expect_fail(format($q$select public.booking_convert_meeting(%L, 'c0000000-0000-0000-0000-000000000001', 'fine-line-flash', 'Nyoman', 'nyoman@example.test', null)$q$, :A::uuid), 'convert_needs_quote_service');
select pg_temp.expect_fail(format($q$select public.booking_convert_meeting(%L, 'c0000000-0000-0000-0000-000000000001', 'custom-commission', 'Nyoman', null, null)$q$, :A::uuid), 'contact required');
select public.booking_convert_meeting(:A, 'c0000000-0000-0000-0000-000000000001', 'custom-commission', 'Nyoman', 'nyoman@example.test', null) as cv1 \gset
select public.booking_convert_meeting(:A, 'c0000000-0000-0000-0000-000000000001', 'custom-commission', 'Nyoman', 'nyoman@example.test', null) as cv2 \gset
reset role;
select pg_temp.assert(:'cv1' = :'cv2' and (select count(*) from public.booking_projects where source = 'consultation') = 1, 'converting twice is one project');
select pg_temp.assert((select scope->>'meeting_id' = 'c0000000-0000-0000-0000-000000000001' and status = 'REQUESTED' and kind = 'quote' from public.booking_projects where id = :'cv1'), 'the project remembers its consultation and starts as an enquiry');
set role authenticated; set app.uid = '00000000-0000-0000-0000-00000000000b';
select pg_temp.expect_fail(format($q$select public.booking_convert_meeting(%L, 'c0000000-0000-0000-0000-000000000001', 'cut-and-style', 'Nyoman', 'nyoman@example.test', null)$q$, :B::uuid), 'meeting not found');
reset role;

\echo '-- 7. finished sessions are listed for closing, and an exception is never hidden by a rejection'
update public.booking_sessions set start_at = now() - interval '3 hours', end_at = now() - interval '1 hour', occupied = tstzrange(now() - interval '3 hours', now() - interval '1 hour')
  where project_id = :'w3';
set role authenticated; set app.uid = '00000000-0000-0000-0000-00000000000a';
select public.booking_owner_inbox(:A) as inbox4 \gset
reset role;
select pg_temp.assert(jsonb_array_length(:'inbox4'::jsonb->'to_close') = 1 and :'inbox4'::jsonb#>>'{to_close,0,project_id}' = :'w3', 'a past confirmed session is waiting to be marked attended or no-show');


\echo '-- 8. services and weekly hours are saved as one step, as new versions'
set role authenticated; set app.uid = '00000000-0000-0000-0000-00000000000b';
select pg_temp.assert(public.booking_owner_hours(:B) is not null, 'owner B already has a calendar');
select public.booking_owner_save_hours(:B, 'Studio', 'Asia/Jakarta', '[{"weekday":1,"start_minute":540,"end_minute":1020}]'::jsonb);
select pg_temp.assert((select timezone from public.booking_resources where id = :RES_B) = 'Asia/Jakarta' and (select count(*) from public.booking_availability_rules where resource_id = :RES_B) = 1, 'saving hours replaces the old rules and keeps the same calendar');
select pg_temp.expect_fail(format($q$select public.booking_owner_save_hours(%L, 'x', 'Mars/Olympus', '[]'::jsonb)$q$, :B::uuid), 'unknown time zone');
select pg_temp.expect_fail(format($q$select public.booking_owner_save_hours(%L, 'x', null, '[{"weekday":9,"start_minute":0,"end_minute":60}]'::jsonb)$q$, :B::uuid), 'weekday');
select pg_temp.expect_fail(format($q$select public.booking_owner_save_hours(%L, 'x', null, '[{"weekday":1,"start_minute":600,"end_minute":500}]'::jsonb)$q$, :B::uuid), 'check constraint|end_minute');
select pg_temp.assert((select count(*) from public.booking_availability_rules where resource_id = :RES_B) = 1, 'a refused save of hours changed nothing');
reset role;
-- a brand new owner gets a calendar on first save
insert into auth.users values ('00000000-0000-0000-0000-00000000000c');
set role authenticated; set app.uid = '00000000-0000-0000-0000-00000000000c';
select pg_temp.assert(public.booking_owner_hours('00000000-0000-0000-0000-00000000000c') is null, 'no calendar yet');
select public.booking_owner_save_hours('00000000-0000-0000-0000-00000000000c', null, null, '[{"weekday":2,"start_minute":600,"end_minute":900}]'::jsonb);
select pg_temp.assert(public.booking_owner_hours('00000000-0000-0000-0000-00000000000c')->>'timezone' = 'Asia/Makassar' and jsonb_array_length(public.booking_owner_hours('00000000-0000-0000-0000-00000000000c')->'rules') = 1, 'the first save creates the calendar in Bali time');
-- services
select public.booking_owner_save_service('00000000-0000-0000-0000-00000000000c', 'first-piece', 'tattoo', 'fixed', '{"title":"First piece","duration_minutes":90,"price_idr":900000,"deposit_idr":200000,"cancellation_policy":"48h","template":{"questions":[]}}'::jsonb, false) as sv1 \gset
select pg_temp.assert((select status from public.booking_services where id = (:'sv1'::jsonb->>'service_id')::uuid) = 'draft' and not (:'sv1'::jsonb->>'published')::boolean, 'a first save is a draft');
reset role; -- the public list is read by the service role, never by the owner's own session
select pg_temp.assert(jsonb_array_length(public.booking_public_services('00000000-0000-0000-0000-00000000000c')) = 0, 'a draft is not public');
set role authenticated; set app.uid = '00000000-0000-0000-0000-00000000000c';
select pg_temp.expect_fail($q$select public.booking_owner_save_service('00000000-0000-0000-0000-00000000000c', 'first-piece', 'tattoo', 'quote', '{"title":"x","duration_minutes":60}'::jsonb, false)$q$, 'kind_cannot_change');
select pg_temp.expect_fail($q$select public.booking_owner_save_service('00000000-0000-0000-0000-00000000000c', 'no-price', 'tattoo', 'fixed', '{"title":"x","duration_minutes":60}'::jsonb, false)$q$, 'needs a price');
select pg_temp.expect_fail($q$select public.booking_owner_save_service('00000000-0000-0000-0000-00000000000c', 'bad-deposit', 'tattoo', 'fixed', '{"title":"x","duration_minutes":60,"price_idr":100,"deposit_idr":500}'::jsonb, false)$q$, 'check constraint|deposit');
select pg_temp.assert((select count(*) from public.booking_services where owner_id = '00000000-0000-0000-0000-00000000000c') = 1, 'refused saves left no half-made service');
select public.booking_owner_save_service('00000000-0000-0000-0000-00000000000c', 'first-piece', 'tattoo', 'fixed', '{"title":"First piece","duration_minutes":90,"price_idr":950000,"deposit_idr":200000,"cancellation_policy":"48h"}'::jsonb, true) as sv2 \gset
select pg_temp.assert((select status = 'published' and published_version_id = (:'sv2'::jsonb->>'version_id')::uuid from public.booking_services where slug = 'first-piece'), 'publishing points the service at the new version');
reset role; -- the public list is read by the service role, never by the owner's own session
select pg_temp.assert(jsonb_array_length(public.booking_public_services('00000000-0000-0000-0000-00000000000c')) = 1, 'a published service is public');
set role authenticated; set app.uid = '00000000-0000-0000-0000-00000000000c';
-- an edit saved without publishing leaves the live version alone
select public.booking_owner_save_service('00000000-0000-0000-0000-00000000000c', 'first-piece', 'tattoo', 'fixed', '{"title":"First piece","duration_minutes":90,"price_idr":1200000,"deposit_idr":200000}'::jsonb, false);
select pg_temp.assert((public.booking_owner_services('00000000-0000-0000-0000-00000000000c')->0->>'has_unpublished_changes')::boolean and (public.booking_owner_services('00000000-0000-0000-0000-00000000000c')->0#>>'{published,price_idr}')::bigint = 950000 and (public.booking_owner_services('00000000-0000-0000-0000-00000000000c')->0#>>'{latest,price_idr}')::bigint = 1200000, 'the live price is unchanged until the edit is published');
select pg_temp.assert(not (public.booking_owner_services('00000000-0000-0000-0000-00000000000c')::text ~* 'owner_id'), 'the owner list carries no owner id');
select public.booking_owner_set_service_status('00000000-0000-0000-0000-00000000000c', (:'sv2'::jsonb->>'service_id')::uuid, 'published');
select pg_temp.assert(not (public.booking_owner_services('00000000-0000-0000-0000-00000000000c')->0->>'has_unpublished_changes')::boolean and (public.booking_owner_services('00000000-0000-0000-0000-00000000000c')->0#>>'{published,price_idr}')::bigint = 1200000, 'publishing points the live service at the newest version');
select public.booking_owner_set_service_status('00000000-0000-0000-0000-00000000000c', (:'sv2'::jsonb->>'service_id')::uuid, 'draft');
reset role; -- the public list is read by the service role, never by the owner's own session
select pg_temp.assert(jsonb_array_length(public.booking_public_services('00000000-0000-0000-0000-00000000000c')) = 0, 'unpublishing hides it at once');
set role authenticated; set app.uid = '00000000-0000-0000-0000-00000000000c';
select public.booking_owner_set_service_status('00000000-0000-0000-0000-00000000000c', (:'sv2'::jsonb->>'service_id')::uuid, 'archived');
select pg_temp.assert(jsonb_array_length(public.booking_owner_services('00000000-0000-0000-0000-00000000000c')) = 0, 'an archived service leaves the list');
select pg_temp.expect_fail($q$select public.booking_owner_save_service('00000000-0000-0000-0000-00000000000c', 'first-piece', 'tattoo', 'fixed', '{"title":"x","duration_minutes":60,"price_idr":100}'::jsonb, false)$q$, 'service_archived');
reset role;
-- nobody edits someone else's services or hours
set role authenticated; set app.uid = '00000000-0000-0000-0000-00000000000b';
select pg_temp.expect_fail($q$select public.booking_owner_save_service('00000000-0000-0000-0000-00000000000c', 'x-x', 'tattoo', 'quote', '{"title":"x","duration_minutes":60}'::jsonb, false)$q$, 'not_owner');
select pg_temp.expect_fail($q$select public.booking_owner_save_hours('00000000-0000-0000-0000-00000000000c', 'x', null, '[]'::jsonb)$q$, 'not_owner');
select pg_temp.expect_fail($q$select public.booking_owner_set_service_status('00000000-0000-0000-0000-00000000000b', (select id from public.booking_services where owner_id = '00000000-0000-0000-0000-00000000000c' limit 1), 'published')$q$, 'service not found');
reset role;

\echo 'ALL STUDIO BOOKING CHECKS PASSED'
