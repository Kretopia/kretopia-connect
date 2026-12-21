-- Behaviour test for the nine lots of docs/security/overhaul-2026-12-21, once all are applied on the throwaway database built by
-- scripts/test-overhaul-sql.sh (never production). Every check RAISES on failure; the last line is "ALL OVERHAUL CHECKS PASSED".
\set ON_ERROR_STOP on
set timezone = 'UTC';
create or replace function pg_temp.assert(cond boolean, msg text) returns void language plpgsql as $$ begin if cond is not true then raise exception 'FAILED: %', msg; end if; end $$;
create or replace function pg_temp.as_run(uid uuid, rolename text, stmt text) returns void language plpgsql as $$
begin
  perform set_config('app.uid', coalesce(uid::text, ''), true);
  execute 'set local role ' || quote_ident(rolename);
  begin execute stmt; exception when others then reset role; raise; end;
  reset role;
end $$;
create or replace function pg_temp.as_q(uid uuid, rolename text, stmt text) returns text language plpgsql as $$
declare out text;
begin
  perform set_config('app.uid', coalesce(uid::text, ''), true);
  execute 'set local role ' || quote_ident(rolename);
  begin execute stmt into out; exception when others then reset role; raise; end;
  reset role;
  return out;
end $$;
create or replace function pg_temp.expect_fail_as(uid uuid, rolename text, stmt text, needle text) returns void language plpgsql as $$
begin
  begin perform pg_temp.as_run(uid, rolename, stmt);
  exception when others then
    if sqlerrm ~* needle then return; end if;
    raise exception 'FAILED: expected error matching [%] but got [%] for: %', needle, sqlerrm, stmt;
  end;
  raise exception 'FAILED: expected an error matching [%] but it succeeded: %', needle, stmt;
end $$;
\set ann '00000000-0000-0000-0000-000000000001'
\set ben '00000000-0000-0000-0000-000000000002'
\set cat '00000000-0000-0000-0000-000000000003'
\set dan '00000000-0000-0000-0000-000000000004'
\set eve '00000000-0000-0000-0000-000000000005'
\set fay '00000000-0000-0000-0000-000000000006'
\set pat '00000000-0000-0000-0000-000000000007'
\set quinn '00000000-0000-0000-0000-000000000008'
\set m '10000000-0000-0000-0000-000000000001'

-- S1: a removed person sees nothing; a participant cannot promote or reinstate themselves; the host still can.
select pg_temp.assert(pg_temp.as_q(:'ben', 'authenticated', 'select count(*) from public.meetings') = '1', 'S1 joined attendee reads the meeting');
select pg_temp.assert(pg_temp.as_q(:'cat', 'authenticated', 'select count(*) from public.meetings') = '0', 'S1 removed attendee reads no meeting');
select pg_temp.assert(pg_temp.as_q(:'cat', 'authenticated', 'select count(*) from public.meeting_participants') = '0', 'S1 removed attendee reads no participant');
select pg_temp.expect_fail_as(:'ben', 'authenticated', format('update public.meeting_participants set role = ''cohost'' where user_id = %L', :'ben'), 'cannot change the meeting, the person or the role');
-- A removed person no longer sees their row, so the update touches nothing; the trigger is the second lock if a policy ever shows it.
select pg_temp.as_run(:'cat', 'authenticated', format('update public.meeting_participants set status = ''joined'' where user_id = %L', :'cat'));
select pg_temp.assert((select status from public.meeting_participants where user_id = :'cat') = 'removed', 'S1 a removed person cannot reinstate themselves');
alter table public.meeting_participants disable row level security;
select pg_temp.expect_fail_as(:'cat', 'authenticated', format('update public.meeting_participants set status = ''joined'' where user_id = %L', :'cat'), 'denied or removed');
alter table public.meeting_participants enable row level security;
select pg_temp.expect_fail_as(:'ben', 'authenticated', format('update public.meeting_participants set status = ''knocking'' where user_id = %L', :'ben'), 'decided by the host');
select pg_temp.as_run(:'ben', 'authenticated', format('update public.meeting_participants set status = ''left'' where user_id = %L', :'ben'));
select pg_temp.as_run(:'ben', 'authenticated', format('update public.meeting_participants set status = ''joined'' where user_id = %L', :'ben'));
select pg_temp.as_run(:'dan', 'authenticated', format('update public.meeting_participants set status = ''joined'' where user_id = %L', :'dan'));
select pg_temp.as_run(:'ann', 'authenticated', format('update public.meeting_participants set role = ''cohost'' where user_id = %L', :'ben'));
select pg_temp.assert((select role from public.meeting_participants where user_id = :'ben') = 'cohost', 'S1 host changes a role');

-- S2: only the host replaces the link; link entrants can be removed with it.
select share_token as old_token from public.meetings where id = :'m' \gset
select pg_temp.expect_fail_as(:'ben', 'authenticated', format('select public.rotate_meeting_share_token(%L)', :'m'), 'Meeting not found');
select pg_temp.expect_fail_as(null, 'anon', format('select public.rotate_meeting_share_token(%L)', :'m'), 'permission denied');
update public.meeting_participants set joined_via = 'link' where user_id = :'dan';
select pg_temp.as_q(:'ann', 'authenticated', format('select public.rotate_meeting_share_token(%L, true)', :'m')) as new_token \gset
select pg_temp.assert(:'new_token' <> :'old_token' and (select share_token from public.meetings where id = :'m') = :'new_token', 'S2 link replaced');
select pg_temp.assert((select status || '/' || status_before_removal from public.meeting_participants where user_id = :'dan') = 'removed/joined', 'S2 link entrant removed');
select pg_temp.assert((select status from public.meeting_participants where user_id = :'ben') = 'joined', 'S2 invited attendee kept');

-- S3: a member cannot call the memory functions; the server can.
select pg_temp.expect_fail_as(:'ben', 'authenticated', 'select public.touch_copilot_memory(''20000000-0000-0000-0000-000000000001'')', 'permission denied');
select pg_temp.expect_fail_as(:'ben', 'authenticated', format('select count(*) from public.match_copilot_memories(%L, ''x'')', :'ann'), 'permission denied');
select pg_temp.as_run(null, 'service_role', 'select public.touch_copilot_memory(''20000000-0000-0000-0000-000000000001'')');
select pg_temp.assert((select use_count from public.copilot_memories) = 1, 'S3 server touches a memory');

-- S4: a member creates their account row, but not with a plan or a verified status in it.
select pg_temp.as_run(:'ben', 'authenticated', format('insert into public.profile_account (user_id, bio) values (%L, ''hi'')', :'ben'));
select pg_temp.expect_fail_as(:'cat', 'authenticated', format('insert into public.profile_account (user_id, subscription_tier) values (%L, ''pro'')', :'cat'), 'permission denied');
select pg_temp.expect_fail_as(:'cat', 'authenticated', format('insert into public.profile_account (user_id, verification_status) values (%L, ''verified'')', :'cat'), 'permission denied');

-- S5: an invited collaborator does not manage guest matches; an accepted one and the owner do.
select pg_temp.assert(pg_temp.as_q(:'eve', 'authenticated', 'select count(*) from public.event_guest_matches') = '0', 'S5 invited collaborator reads no match');
select pg_temp.assert(pg_temp.as_q(:'fay', 'authenticated', 'select count(*) from public.event_guest_matches') = '1', 'S5 accepted collaborator reads matches');
select pg_temp.assert(pg_temp.as_q(:'ann', 'authenticated', 'select count(*) from public.event_guest_matches') = '1', 'S5 owner reads matches');
select pg_temp.assert(pg_temp.as_q(:'pat', 'authenticated', 'select count(*) from public.event_guest_matches') = '1', 'S5 a matched guest still reads their own match');

-- S6: company, members, plan.
select pg_temp.as_q(:'ben', 'authenticated', 'select public.create_organization(''Harbour House'')') as org \gset
select pg_temp.assert(pg_temp.as_q(:'ben', 'authenticated', 'select count(*) from public.organizations') = '1', 'S6 owner reads the company');
select pg_temp.assert(pg_temp.as_q(:'cat', 'authenticated', 'select count(*) from public.organizations') = '0', 'S6 a stranger reads no company');
select pg_temp.expect_fail_as(:'ben', 'authenticated', format('insert into public.organization_members (org_id, user_id, role) values (%L, %L, ''admin'')', :'org', :'cat'), 'permission denied|row-level security');
select pg_temp.expect_fail_as(:'ben', 'authenticated', format('update public.company_plan_state set billing_status = ''active'' where org_id = %L', :'org'), 'permission denied');
select pg_temp.expect_fail_as(:'ben', 'authenticated', format('insert into public.company_plan_state (org_id, billing_status, billing_anchor) values (%L, ''active'', now())', :'org'), 'permission denied');
select pg_temp.assert(pg_temp.as_q(:'ben', 'authenticated', format('select public.my_company_plan(%L)', :'org')) = 'free', 'S6 a new company is Free');
select pg_temp.assert(pg_temp.as_q(:'cat', 'authenticated', format('select public.my_company_plan(%L)', :'org')) is null, 'S6 a stranger gets no plan');
select pg_temp.expect_fail_as(:'cat', 'authenticated', format('select public.start_company_trial(%L)', :'org'), 'not_owner');
select pg_temp.expect_fail_as(:'ben', 'authenticated', format('select public.company_plan(%L)', :'org'), 'permission denied');
select pg_temp.as_run(:'ben', 'authenticated', format('select public.start_company_trial(%L)', :'org'));
select pg_temp.assert(pg_temp.as_q(:'ben', 'authenticated', format('select public.my_company_plan(%L)', :'org')) = 'trial', 'S6 evaluation started');
select pg_temp.expect_fail_as(:'ben', 'authenticated', format('select public.start_company_trial(%L)', :'org'), 'already_used');
select pg_temp.assert(public.company_plan(:'org', now() + interval '29 days 23 hours') = 'trial' and public.company_plan(:'org', now() + interval '30 days 1 second') = 'free', 'S6 evaluation lasts 30 days then returns to Free');
update public.company_plan_state set billing_status = 'active', billing_anchor = now() where org_id = :'org';
select pg_temp.assert(public.company_plan(:'org') = 'pro', 'S6 paid wins over evaluation');
update public.company_plan_state set billing_status = 'past_due', grace_until = now() + interval '3 days' where org_id = :'org';
select pg_temp.assert(public.company_plan(:'org') = 'pro' and public.company_plan(:'org', now() + interval '31 days') = 'free', 'S6 past due keeps Pro until the grace date only');
update public.company_plan_state set billing_status = 'canceled', paid_through = now() + interval '5 days' where org_id = :'org';
select pg_temp.assert(public.company_plan(:'org') = 'pro' and public.company_plan(:'org', now() + interval '6 days') = 'trial', 'S6 cancelled keeps Pro until the paid period ends');
-- a company that pays cannot start an evaluation
select pg_temp.as_q(:'cat', 'authenticated', 'select public.create_organization(''Cat Co'')') as org2 \gset
insert into public.company_plan_state (org_id, billing_status, billing_anchor) values (:'org2', 'active', '2026-01-31 10:00:00+00');
select pg_temp.expect_fail_as(:'cat', 'authenticated', format('select public.start_company_trial(%L)', :'org2'), 'already_pro');
select pg_temp.expect_fail_as(null, 'postgres', format('update public.company_plan_state set trial_started_at = now(), trial_ends_at = now() + interval ''31 days'' where org_id = %L', :'org2'), 'company_plan_state_trial_check');

-- S7: pools and counters.
select pg_temp.assert(public.company_period_start(:'org2', '2026-03-01 00:00:00+00') = '2026-02-28 10:00:00+00', 'S7 Pro pool clamps the 31st to the 28th');
select pg_temp.assert(public.company_period_start(:'org2', '2026-03-31 09:00:00+00') = '2026-02-28 10:00:00+00', 'S7 Pro pool before the boundary time');
select pg_temp.assert(public.company_period_start(:'org2', '2026-03-31 11:00:00+00') = '2026-03-31 10:00:00+00', 'S7 Pro pool after the boundary time');
select pg_temp.assert(public.company_period_start(:'org2', '2026-01-01 00:00:00+00') = '2026-01-31 10:00:00+00', 'S7 before the anchor');
delete from public.company_plan_state where org_id = :'org2';
select pg_temp.assert(public.company_period_start(:'org2', '2026-03-17 12:00:00+00') = '2026-03-01 00:00:00+00', 'S7 Free pool is the calendar month in UTC');
select pg_temp.assert((select bool_and(allowed and charged = 1) from generate_series(1, 5) n, public.consume_company_usage(:'org2', 'talent_invites', 'p' || n)), 'S7 five invitations on Free');
select pg_temp.assert((select not allowed and reason = 'limit_reached' and used = 5 and cap = 5 from public.consume_company_usage(:'org2', 'talent_invites', 'p6')), 'S7 the sixth is refused');
select pg_temp.assert((select allowed and charged = 0 and used = 5 from public.consume_company_usage(:'org2', 'talent_invites', 'p1')), 'S7 a retry of the same invitation is free');
select pg_temp.assert(public.release_company_usage(:'org2', 'talent_invites', 'p1') and not public.release_company_usage(:'org2', 'talent_invites', 'p1'), 'S7 a failed invitation is given back once');
select pg_temp.assert((select allowed and charged = 1 and used = 5 from public.consume_company_usage(:'org2', 'talent_invites', 'p6')), 'S7 the freed credit can be used');
select pg_temp.assert((select not allowed and reason = 'invalid_request' from public.consume_company_usage(:'org2', 'kreto_text_actions', 'k1', 0)), 'S7 zero units refused');
select pg_temp.assert((select not allowed and reason = 'invalid_request' from public.consume_company_usage(:'org2', 'seats', 'k1', 1)), 'S7 a level meter is not a counter');
select pg_temp.assert((select not allowed and reason = 'limit_reached' from public.consume_company_usage(:'org2', 'kreto_text_actions', 'k1', 11)), 'S7 more than the pool refused');
select pg_temp.expect_fail_as(:'cat', 'authenticated', format('select * from public.consume_company_usage(%L, ''talent_invites'', ''x'')', :'org2'), 'permission denied');
select pg_temp.expect_fail_as(:'cat', 'authenticated', 'select count(*) from public.company_usage', 'permission denied');
select pg_temp.assert(pg_temp.as_q(:'cat', 'authenticated', format('select string_agg(meter || ''='' || used || ''/'' || cap, '','' order by meter) from public.company_usage_overview(%L)', :'org2')) = 'kreto_text_actions=0/10,talent_invites=5/5', 'S7 a member reads the overview');
select pg_temp.assert(pg_temp.as_q(:'ben', 'authenticated', format('select count(*) from public.company_usage_overview(%L)', :'org2')) = '0', 'S7 a stranger reads no overview');

-- S8: introductions and the ledger.
insert into public.partner_leads (partner_user_id, org_id, accepted_at) values (:'pat', :'org2', '2026-01-01 00:00:00+00');
select pg_temp.expect_fail_as(null, 'postgres', format('insert into public.partner_leads (partner_user_id, org_id, accepted_at) values (%L, %L, now())', :'quinn', :'org2'), 'partner_leads_one_accepted_per_company');
select pg_temp.assert((select recorded and amount_minor = 1800 from public.record_partner_commission(:'org2', 'inv_1', 'evt_1', 'usd', 9900, '2026-01-10 00:00:00+00', 900)), 'S8 20% of the net base');
select pg_temp.assert((select eligible_at = '2026-02-24 00:00:00+00' and currency = 'USD' and base_minor = 9000 from public.partner_commission_entries where invoice_id = 'inv_1'), 'S8 held 45 days');
select pg_temp.assert((select not recorded and reason = 'already_recorded' from public.record_partner_commission(:'org2', 'inv_1', 'evt_1b', 'usd', 9900, '2026-01-10 00:00:00+00')), 'S8 the same invoice is recorded once');
select pg_temp.assert((select recorded from public.record_partner_commission(:'org2', 'inv_2', 'evt_2', 'usd', 9900, '2027-01-09 23:59:59+00')), 'S8 inside 12 calendar months');
select pg_temp.assert((select not recorded and reason = 'outside_commission_window' from public.record_partner_commission(:'org2', 'inv_3', 'evt_3', 'usd', 9900, '2027-01-10 00:00:00+00')), 'S8 the 12 months end');
select pg_temp.assert((select not recorded and reason = 'nothing_collected' from public.record_partner_commission(:'org2', 'inv_4', 'evt_4', 'usd', 500, '2026-02-10 00:00:00+00', 0, 500)), 'S8 nothing collected');
select pg_temp.assert((select recorded and amount_minor = 900 from public.record_partner_reversal('inv_1', 'ref_1', 4500)), 'S8 a half refund takes half back');
select pg_temp.assert((select not recorded and reason = 'already_recorded' from public.record_partner_reversal('inv_1', 'ref_1', 4500)), 'S8 a replayed refund takes nothing');
select pg_temp.assert((select recorded and amount_minor = 900 from public.record_partner_reversal('inv_1', 'ref_2', 99999)), 'S8 a reversal never exceeds what is left');
select pg_temp.assert((select not recorded and reason = 'nothing_to_reverse' from public.record_partner_reversal('inv_1', 'ref_3', 100)), 'S8 nothing left to reverse');
select pg_temp.assert((select not recorded and reason = 'no_commission' from public.record_partner_reversal('inv_zz', 'ref_4', 100)), 'S8 no commission for this invoice');
select pg_temp.assert((select not recorded and reason = 'lead_not_accepted' from public.record_partner_commission(:'org', 'inv_5', 'evt_5', 'usd', 9900, now())), 'S8 no accepted introduction, no commission');
select pg_temp.as_q(:'pat', 'authenticated', 'select public.create_organization(''Pat Self'')') as org3 \gset
insert into public.partner_leads (partner_user_id, org_id, accepted_at) values (:'pat', :'org3', '2026-01-01 00:00:00+00');
select pg_temp.assert((select not recorded and reason = 'self_referral' from public.record_partner_commission(:'org3', 'inv_6', 'evt_6', 'usd', 9900, '2026-01-10 00:00:00+00')), 'S8 self-referral earns nothing');
insert into public.partner_leads (partner_user_id, org_id, accepted_at) values (:'quinn', :'org', '2026-01-01 00:00:00+00');
select pg_temp.assert((select not recorded and reason = 'outside_attribution_window' from public.record_partner_commission(:'org', 'inv_7', 'evt_7', 'usd', 9900, '2026-05-01 00:00:00+00')), 'S8 first payment later than 90 days');
select pg_temp.expect_fail_as(null, 'postgres', 'update public.partner_commission_entries set amount_minor = 1', 'append-only');
select pg_temp.expect_fail_as(null, 'postgres', 'delete from public.partner_commission_entries', 'append-only');
select pg_temp.expect_fail_as(null, 'service_role', 'delete from public.partner_commission_entries', 'permission denied');
select pg_temp.expect_fail_as(:'pat', 'authenticated', format('select * from public.record_partner_commission(%L, ''i'', ''e'', ''usd'', 1, now())', :'org2'), 'permission denied');
select pg_temp.assert(pg_temp.as_q(:'pat', 'authenticated', 'select count(*) from public.partner_commission_entries') = '4', 'S8 a partner reads their own ledger');
select pg_temp.assert(pg_temp.as_q(:'quinn', 'authenticated', 'select count(*) from public.partner_commission_entries') = '0', 'S8 another partner reads nothing of it');

-- S9: consent.
select pg_temp.as_q(:'ben', 'authenticated', format('select public.record_recording_consent(%L, ''join'', ''v1'', ''This meeting is recorded.'')', :'m')) as c1 \gset
select pg_temp.assert(pg_temp.as_q(:'ben', 'authenticated', format('select public.record_recording_consent(%L, ''join'', ''v1'', ''This meeting is recorded.'')', :'m')) = :'c1', 'S9 the same consent is stored once');
select pg_temp.expect_fail_as(:'cat', 'authenticated', format('select public.record_recording_consent(%L, ''join'', ''v1'', ''x'')', :'m'), 'Meeting not found');
select pg_temp.expect_fail_as(:'ben', 'authenticated', format('insert into public.recording_consents (meeting_id, user_id, context, wording_version, wording) values (%L, %L, ''join'', ''v9'', ''x'')', :'m', :'ann'), 'permission denied');
select pg_temp.assert(pg_temp.as_q(:'ann', 'authenticated', 'select count(*) from public.recording_consents') = '1', 'S9 the host reads the consents of the meeting');
select pg_temp.assert(pg_temp.as_q(:'fay', 'authenticated', 'select count(*) from public.recording_consents') = '0', 'S9 a stranger reads none');
select pg_temp.expect_fail_as(null, 'postgres', 'update public.recording_consents set wording = ''changed''', 'only be withdrawn');
select pg_temp.assert(pg_temp.as_q(:'ben', 'authenticated', format('select public.withdraw_recording_consent(%L)', :'m')) = '1', 'S9 withdrawn');
select pg_temp.assert(pg_temp.as_q(:'ben', 'authenticated', format('select public.withdraw_recording_consent(%L)', :'m')) = '0', 'S9 withdrawn once');
select pg_temp.assert(pg_temp.as_q(:'ben', 'authenticated', format('select public.record_recording_consent(%L, ''join'', ''v1'', ''This meeting is recorded.'')', :'m')) <> :'c1', 'S9 a new consent after a withdrawal is a new record');
select pg_temp.assert((select count(*) from public.recording_consents) = 2, 'S9 the withdrawn record is kept');
select 'ALL OVERHAUL CHECKS PASSED';
