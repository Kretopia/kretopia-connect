-- Behaviour + cross-tenant test for MANAGER_V2_PASTE.sql on a THROWAWAY local PostgreSQL (never production). Run:
--   psql -v ON_ERROR_STOP=1 -d <scratch db> -f docs/security/MANAGER_V2_TEST.sql
-- It stubs the pieces the script needs (roles, auth.users, auth.uid(), talent_managers with its own-row RLS, projects).
-- !!! TEST FILE, NOT A PASTE SCRIPT. Never paste this into Supabase or any real database: it creates roles, an auth schema and a stub projects table,
-- and uses psql's \i. The scripts to paste are docs/security/MANAGER_V2_PASTE.sql and MANAGER_V2_JOBS_PASTE.sql. This guard refuses to run on a Supabase-like database.
do $$ begin
  if exists (select 1 from pg_namespace where nspname in ('storage', 'realtime', 'supabase_migrations', 'extensions', 'graphql_public')) then
    raise exception 'STOP: this is a test file for a throwaway local PostgreSQL, not a paste script';
  end if;
end $$;
create role anon nologin; create role authenticated nologin; create role service_role nologin;
create schema auth;
create table auth.users (id uuid primary key);
create function auth.uid() returns uuid language sql stable as $$ select nullif(current_setting('request.jwt.claim.sub', true), '')::uuid $$;
grant usage on schema auth to anon, authenticated, service_role; grant execute on function auth.uid() to anon, authenticated, service_role;
grant usage on schema public to anon, authenticated, service_role;
create table public.talent_managers (id uuid primary key default gen_random_uuid(), manager_user_id uuid not null, display_name text, organization text, is_active boolean not null default true);
alter table public.talent_managers enable row level security;
create policy tm_own on public.talent_managers for all to authenticated using (manager_user_id = auth.uid()) with check (manager_user_id = auth.uid());
grant select, insert, update, delete on public.talent_managers to authenticated;
create table public.projects (id uuid primary key default gen_random_uuid());
\i docs/security/MANAGER_V2_PASTE.sql

-- Supabase gives service_role full table access by default; the stub has to say so.
grant all on all tables in schema public to service_role;
alter role service_role bypassrls;   -- Supabase's service_role bypasses RLS
create table public.res (name text, ok boolean, detail text);
grant all on public.res to public;
create function public.t_try(q text) returns text language plpgsql as $$ begin execute q; return 'ok'; exception when others then return sqlstate || ':' || sqlerrm; end $$;
grant execute on function public.t_try(text) to public;

insert into auth.users values ('00000000-0000-0000-0000-0000000000a1'),('00000000-0000-0000-0000-0000000000a2'),
  ('00000000-0000-0000-0000-0000000000b1'),('00000000-0000-0000-0000-0000000000b2'),('00000000-0000-0000-0000-0000000000b3'),('00000000-0000-0000-0000-0000000000c1');
insert into public.talent_managers (id, manager_user_id, display_name, organization) values
  ('aaaaaaaa-0000-0000-0000-00000000000a', '00000000-0000-0000-0000-0000000000a1', 'Ana Agency', 'Ana Agency Ltd'),
  ('bbbbbbbb-0000-0000-0000-00000000000b', '00000000-0000-0000-0000-0000000000a2', 'Bo Bookings', null);
insert into public.projects (id) values ('11111111-0000-0000-0000-000000000001'),('11111111-0000-0000-0000-000000000002');

do $$
declare
  mA uuid := '00000000-0000-0000-0000-0000000000a1'; mB uuid := '00000000-0000-0000-0000-0000000000a2';
  t1 uuid := '00000000-0000-0000-0000-0000000000b1'; t2 uuid := '00000000-0000-0000-0000-0000000000b2'; t3 uuid := '00000000-0000-0000-0000-0000000000b3';
  x uuid := '00000000-0000-0000-0000-0000000000c1'; mgrA uuid := 'aaaaaaaa-0000-0000-0000-00000000000a'; mgrB uuid := 'bbbbbbbb-0000-0000-0000-00000000000b';
  tok text; tok2 uuid; iid uuid; rid uuid; rid2 uuid; n int; r record; lid uuid; lid2 uuid; v text; tid uuid; pid uuid := '11111111-0000-0000-0000-000000000001';
  m1 uuid := '22222222-0000-0000-0000-000000000001'; m2 uuid := '22222222-0000-0000-0000-000000000002'; link_terms uuid;
begin
  -- helper: act as a user
  -- ---------- rounding (half-even, integers) ----------
  insert into res values ('round 5 x 10% = 0 (0.5 -> even)', public.mv2_round_bps(5, 1000) = 0, '');
  insert into res values ('round 15 x 10% = 2 (1.5 -> even)', public.mv2_round_bps(15, 1000) = 2, '');
  insert into res values ('round 25 x 10% = 2 (2.5 -> even)', public.mv2_round_bps(25, 1000) = 2, '');
  insert into res values ('round 100000 x 10% = 10000', public.mv2_round_bps(100000, 1000) = 10000, '');
  insert into res values ('round negative mirrors positive', public.mv2_round_bps(-15, 1000) = -2, '');

  -- ---------- invitations ----------
  set local role authenticated; perform set_config('request.jwt.claim.sub', mA::text, false);
  select i.invitation_id, i.token into iid, tok from public.manager_create_invitation(1000) i;
  insert into res values ('manager creates an invitation (token returned once)', iid is not null and length(tok) = 64, '');
  insert into res values ('token is stored hashed only', (select count(*) from public.manager_invitations where token_hash = tok) = 0 and (select count(*) from public.manager_invitations) = 1, '');
  insert into res values ('cap enforced in the RPC (21%)', public.t_try('select * from public.manager_create_invitation(2100)') like '23514%', public.t_try('select * from public.manager_create_invitation(2100)'));
  insert into res values ('negative rate refused', public.t_try('select * from public.manager_create_invitation(-1)') like '23514%', '');
  insert into res values ('cannot invite yourself by id', public.t_try(format('select * from public.manager_create_invitation(1000, ''talent_net'', ''talent'', ''managed_jobs'', %L)', mA)) like '22023%', '');
  perform set_config('request.jwt.claim.sub', x::text, false);
  insert into res values ('non-manager cannot create invitations', public.t_try('select * from public.manager_create_invitation(1000)') like '42501%', public.t_try('select * from public.manager_create_invitation(1000)'));
  reset role;

  -- talent previews and accepts
  set local role authenticated; perform set_config('request.jwt.claim.sub', t1::text, false);
  select * into r from public.get_manager_invitation(tok);
  insert into res values ('talent previews: open, agency name, terms', r.state = 'open' and r.manager_name = 'Ana Agency' and r.commission_bps = 1000 and r.base = 'talent_net', row_to_json(r)::text);
  insert into res values ('unknown token previews as not_found', (select state from public.get_manager_invitation('nope')) = 'not_found', '');
  rid := public.accept_manager_invitation(tok);
  insert into res values ('accept creates an active representation', (select status from public.manager_representations where id = rid) = 'active', '');
  insert into res values ('accept stamps terms v1 accepted', (select accepted_at is not null and version = 1 and commission_bps = 1000 from public.representation_terms where representation_id = rid), '');
  insert into res values ('used invitation cannot be accepted twice', public.t_try(format('select public.accept_manager_invitation(%L)', tok)) like '22023%' or public.t_try(format('select public.accept_manager_invitation(%L)', tok)) like '23505%', '');
  reset role;

  -- second manager cannot take an already represented talent (D4)
  set local role authenticated; perform set_config('request.jwt.claim.sub', mB::text, false);
  select i.token into tok from public.manager_create_invitation(500) i;
  perform set_config('request.jwt.claim.sub', t1::text, false);
  insert into res values ('talent with a live representation cannot accept a second one (D4)', public.t_try(format('select public.accept_manager_invitation(%L)', tok)) like '23505%', '');
  -- self representation
  perform set_config('request.jwt.claim.sub', mB::text, false);
  insert into res values ('manager cannot accept their own invitation', public.t_try(format('select public.accept_manager_invitation(%L)', tok)) like '22023%', '');
  reset role;

  -- invitee-bound, revoked, expired
  set local role authenticated; perform set_config('request.jwt.claim.sub', mA::text, false);
  select i.invitation_id, i.token into iid, tok from public.manager_create_invitation(1000, 'talent_net', 'talent', 'managed_jobs', t2) i;
  perform set_config('request.jwt.claim.sub', t3::text, false);
  insert into res values ('invitation for another profile is invisible', (select state from public.get_manager_invitation(tok)) = 'not_found', '');
  insert into res values ('invitation for another profile cannot be accepted', public.t_try(format('select public.accept_manager_invitation(%L)', tok)) like 'P0002%', '');
  perform set_config('request.jwt.claim.sub', mA::text, false);
  perform public.manager_revoke_invitation(iid);
  perform set_config('request.jwt.claim.sub', t2::text, false);
  insert into res values ('revoked invitation cannot be accepted', public.t_try(format('select public.accept_manager_invitation(%L)', tok)) like '22023%', '');
  perform set_config('request.jwt.claim.sub', mA::text, false);
  select i.invitation_id, i.token into iid, tok from public.manager_create_invitation(1000) i;
  reset role;
  update public.manager_invitations set expires_at = now() - interval '1 minute' where id = iid;
  set local role authenticated; perform set_config('request.jwt.claim.sub', t2::text, false);
  insert into res values ('expired invitation cannot be accepted', public.t_try(format('select public.accept_manager_invitation(%L)', tok)) like '22023%', '');
  insert into res values ('expired invitation previews as expired', (select state from public.get_manager_invitation(tok)) = 'expired', '');
  reset role;

  -- ---------- cross-tenant reads ----------
  set local role authenticated; perform set_config('request.jwt.claim.sub', mB::text, false);
  insert into res values ('manager B cannot read manager A representations', (select count(*) from public.manager_representations) = 0, '');
  insert into res values ('manager B cannot read manager A terms', (select count(*) from public.representation_terms) = 0, '');
  insert into res values ('manager B cannot read manager A invitations', (select count(*) from public.manager_invitations where manager_id = mgrA) = 0, '');
  perform set_config('request.jwt.claim.sub', t2::text, false);
  insert into res values ('talent 2 cannot read talent 1 representation', (select count(*) from public.manager_representations) = 0, '');
  perform set_config('request.jwt.claim.sub', t1::text, false);
  insert into res values ('talent 1 reads own representation and terms', (select count(*) from public.manager_representations) = 1 and (select count(*) from public.representation_terms) = 1, '');
  insert into res values ('talent cannot read invitations', (select count(*) from public.manager_invitations) = 0, '');
  perform set_config('request.jwt.claim.sub', mA::text, false);
  insert into res values ('manager A sees own roster', (select count(*) from public.manager_representations) = 1, '');
  reset role;
  set local role anon;
  insert into res values ('anon has no table access', public.t_try('select count(*) from public.manager_representations') like '42501%' and public.t_try('select count(*) from public.commission_ledger') like '42501%', '');
  insert into res values ('anon cannot call the RPCs', public.t_try(format('select public.accept_manager_invitation(%L)', tok)) like '42501%', '');
  reset role;

  -- ---------- direct writes are refused ----------
  set local role authenticated; perform set_config('request.jwt.claim.sub', mA::text, false);
  insert into res values ('no direct insert into representations', public.t_try(format('insert into public.manager_representations (manager_id, talent_user_id) values (%L, %L)', mgrA, x)) like '42501%', '');
  insert into res values ('no direct insert into terms', public.t_try(format('insert into public.representation_terms (representation_id, version, commission_bps, proposed_by) values (%L, 9, 100, %L)', rid, mA)) like '42501%', '');
  insert into res values ('no direct insert into the ledger', public.t_try('insert into public.commission_ledger (kind) values (''accrual'')') like '42501%', '');
  insert into res values ('no direct update of the ledger', public.t_try('update public.commission_ledger set commission_minor = 0') like '42501%', '');
  insert into res values ('manager cannot call the ledger writer', public.t_try(format('select public.record_managed_payment(%L, %L, 1000, ''EUR'', ''pi_x'', true)', pid, m1)) like '42501%', '');
  reset role;

  -- ---------- terms: propose, accept, immutability, cap ----------
  select id into rid from public.manager_representations where talent_user_id = t1;
  set local role authenticated; perform set_config('request.jwt.claim.sub', mA::text, false);
  tid := public.propose_representation_terms(rid, 1500);
  insert into res values ('proposal is version 2, not accepted', (select version = 2 and accepted_at is null from public.representation_terms where id = tid), '');
  insert into res values ('only one pending proposal at a time', public.t_try(format('select public.propose_representation_terms(%L, 1200)', rid)) like '23505%', '');
  insert into res values ('proposal above the cap is refused by the database', public.t_try(format('select public.propose_representation_terms(%L, 2500)', rid)) like '23514%', '');
  perform set_config('request.jwt.claim.sub', mB::text, false);
  insert into res values ('manager B cannot propose on A''s representation', public.t_try(format('select public.propose_representation_terms(%L, 100)', rid)) like 'P0002%', '');
  perform set_config('request.jwt.claim.sub', mA::text, false);
  insert into res values ('manager cannot accept their own proposal', public.t_try(format('select public.accept_representation_terms(%L)', tid)) like 'P0002%', '');
  perform set_config('request.jwt.claim.sub', t1::text, false);
  select * into r from public.get_my_representation();
  insert into res values ('talent sees accepted v1 (1000) and the pending 1500', r.commission_bps = 1000 and r.pending_commission_bps = 1500 and r.pending_terms_id = tid, row_to_json(r)::text);
  perform public.accept_representation_terms(tid);
  select * into r from public.get_my_representation();
  insert into res values ('after acceptance v2 applies and nothing is pending', r.version = 2 and r.commission_bps = 1500 and r.pending_terms_id is null, row_to_json(r)::text);
  reset role;
  insert into res values ('terms cannot be edited (rate)', public.t_try(format('update public.representation_terms set commission_bps = 1 where id = %L', tid)) like '42501%', '');
  insert into res values ('terms cannot be deleted', public.t_try(format('delete from public.representation_terms where id = %L', tid)) like '42501%', '');
  insert into res values ('cap is enforced even for a superuser insert', public.t_try(format('insert into public.representation_terms (representation_id, version, commission_bps, proposed_by) values (%L, 7, 2001, %L)', rid, mA)) like '23514%', '');

  -- ---------- clients: owner only ----------
  set local role authenticated; perform set_config('request.jwt.claim.sub', mA::text, false);
  insert into public.manager_clients (manager_id, name, currency) values (mgrA, 'Acme', 'EUR');
  insert into res values ('manager A creates a client', (select count(*) from public.manager_clients) = 1, '');
  insert into res values ('manager A cannot create a client for manager B', public.t_try(format('insert into public.manager_clients (manager_id, name) values (%L, ''x'')', mgrB)) like '42501%', '');
  perform set_config('request.jwt.claim.sub', mB::text, false);
  insert into res values ('manager B cannot read A''s clients', (select count(*) from public.manager_clients) = 0, '');
  update public.manager_clients set name = 'hijack'; get diagnostics n = row_count;
  insert into res values ('manager B cannot update A''s clients', n = 0, '');
  delete from public.manager_clients; get diagnostics n = row_count;
  insert into res values ('manager B cannot delete A''s clients', n = 0, '');
  perform set_config('request.jwt.claim.sub', t1::text, false);
  insert into res values ('the talent can never read the manager''s clients', (select count(*) from public.manager_clients) = 0, '');
  reset role;

  -- ---------- ledger ----------
  select id into link_terms from public.representation_terms where representation_id = rid and version = 1;
  insert into public.project_management_links (project_id, manager_id, representation_id, talent_user_id, terms_id, source)
    values (pid, mgrA, rid, t1, link_terms, 'own_client');
  set local role service_role;
  insert into res values ('no link -> nothing written', public.record_managed_payment('11111111-0000-0000-0000-000000000002', m1, 100000, 'EUR', 'pi_none', true) is null and (select count(*) from public.commission_ledger) = 0, '');
  lid := public.record_managed_payment(pid, m1, 100000, 'eur', 'pi_1', true);
  select * into r from public.commission_ledger where id = lid;
  insert into res values ('accrual uses the SNAPSHOT terms (v1 = 10%), not the later v2', r.rate_bps = 1000 and r.commission_minor = 10000 and r.currency = 'EUR' and r.kind = 'accrual', row_to_json(r)::text);
  insert into res values ('accrual is idempotent', public.record_managed_payment(pid, m1, 100000, 'EUR', 'pi_1', true) = lid and (select count(*) from public.commission_ledger) = 1, '');
  insert into res values ('negative payment refused', public.t_try(format('select public.record_managed_payment(%L, %L, -5, ''EUR'', ''pi_neg'', true)', pid, m2)) like '22023%', '');
  -- reversals
  lid2 := public.record_managed_reversal(m1, 're_1', 30000, 'partial refund');
  select * into r from public.commission_ledger where id = lid2;
  insert into res values ('partial reversal is proportional (30000 -> -3000)', r.kind = 'reversal' and r.base_minor = -30000 and r.commission_minor = -3000 and r.related_id = lid, row_to_json(r)::text);
  insert into res values ('reversal is idempotent per refund ref', public.record_managed_reversal(m1, 're_1', 30000) = lid2 and (select count(*) from public.commission_ledger where kind = 'reversal') = 1, '');
  insert into res values ('reversals cannot exceed the accrual', public.t_try(format('select public.record_managed_reversal(%L, ''re_2'', 80000)', m1)) like '22023%', '');
  perform public.record_managed_reversal(m1, 're_3', 70000);
  insert into res values ('full reversal nets the accrual to exactly zero', (select sum(commission_minor) from public.commission_ledger where milestone_id = m1 and kind in ('accrual', 'reversal')) = 0
     and (select sum(base_minor) from public.commission_ledger where milestone_id = m1 and kind in ('accrual', 'reversal')) = 0, '');
  reset role;
  -- test-mode rows are stored and flagged
  set local role service_role;
  perform public.record_managed_payment(pid, m2, 5000, 'USD', 'pi_test', false);
  reset role;
  insert into res values ('livemode=false rows are stored and flagged', (select livemode from public.commission_ledger where milestone_id = m2 and kind = 'accrual') = false, '');
  -- append-only
  insert into res values ('ledger UPDATE refused (superuser too)', public.t_try('update public.commission_ledger set note = ''x''') like '42501%', '');
  insert into res values ('ledger DELETE refused', public.t_try('delete from public.commission_ledger') like '42501%', '');
  insert into res values ('ledger TRUNCATE refused (rows remain)', public.t_try('truncate public.commission_ledger') <> 'ok' and (select count(*) from public.commission_ledger) > 0, '');
  -- visibility
  set local role authenticated; perform set_config('request.jwt.claim.sub', mA::text, false);
  insert into res values ('manager A sees own ledger rows', (select count(*) from public.commission_ledger) = 4, (select count(*)::text from public.commission_ledger));
  perform set_config('request.jwt.claim.sub', mB::text, false);
  insert into res values ('manager B sees none of A''s ledger', (select count(*) from public.commission_ledger) = 0, '');
  perform set_config('request.jwt.claim.sub', t2::text, false);
  insert into res values ('talent 2 sees none of talent 1''s ledger', (select count(*) from public.commission_ledger) = 0, '');
  perform set_config('request.jwt.claim.sub', t1::text, false);
  insert into res values ('talent 1 sees the lines taken from them', (select count(*) from public.commission_ledger) = 4, '');
  reset role;
  -- external payout record
  set local role authenticated; perform set_config('request.jwt.claim.sub', mB::text, false);
  insert into res values ('another manager cannot mark A''s accrual paid', public.t_try(format('select public.mark_commission_paid_external(%L, ''bank-1'')', lid)) like 'P0002%', '');
  perform set_config('request.jwt.claim.sub', t1::text, false);
  insert into res values ('the talent cannot mark an accrual paid', public.t_try(format('select public.mark_commission_paid_external(%L, ''bank-1'')', lid)) like 'P0002%', '');
  perform set_config('request.jwt.claim.sub', mA::text, false);
  insert into res values ('reference required', public.t_try(format('select public.mark_commission_paid_external(%L, '' '')', lid)) like '22023%', '');
  select a.id into lid2 from public.commission_ledger a where a.milestone_id = m2 and a.kind = 'accrual';
  v := public.mark_commission_paid_external(lid2, 'bank-ref-77')::text;
  insert into res values ('manager records an external payout (a record, not a payment)', (select kind = 'paid_external' and commission_minor = 500 and base_minor = 0 from public.commission_ledger where id = v::uuid), '');
  insert into res values ('external payout is idempotent', public.mark_commission_paid_external(lid2, 'bank-ref-77')::text = v, '');
  reset role;

  -- ---------- disputes ----------
  set local role authenticated; perform set_config('request.jwt.claim.sub', t1::text, false);
  tok2 := public.raise_commission_dispute(lid, 'I never agreed to this job');
  insert into res values ('talent raises a dispute', (select count(*) from public.commission_disputes) = 1, '');
  insert into res values ('only one open dispute per line', public.t_try(format('select public.raise_commission_dispute(%L, ''again please'')', lid)) like '23505%', '');
  perform set_config('request.jwt.claim.sub', t2::text, false);
  insert into res values ('talent cannot dispute another talent''s line', public.t_try(format('select public.raise_commission_dispute(%L, ''not mine here'')', lid)) like 'P0002%', '');
  perform set_config('request.jwt.claim.sub', t1::text, false);
  perform set_config('request.jwt.claim.sub', mA::text, false);
  insert into res values ('the manager can read the dispute on their line', (select count(*) from public.commission_disputes) = 1, '');
  perform set_config('request.jwt.claim.sub', mB::text, false);
  insert into res values ('manager B cannot read it', (select count(*) from public.commission_disputes) = 0, '');
  insert into res values ('nobody resolves a dispute from the app', public.t_try('update public.commission_disputes set status = ''resolved''') like '42501%', '');
  reset role;

  -- ---------- ending a representation ----------
  set local role authenticated; perform set_config('request.jwt.claim.sub', t3::text, false);
  insert into res values ('stranger cannot end a representation', public.t_try(format('select public.end_representation(%L)', rid)) like 'P0002%', '');
  perform set_config('request.jwt.claim.sub', t1::text, false);
  perform public.set_representation_paused(rid, true);
  insert into res values ('talent can pause', (select status from public.manager_representations where id = rid) = 'paused', '');
  perform public.set_representation_paused(rid, false);
  perform public.end_representation(rid, 'moving on');
  insert into res values ('talent can leave at any time', (select status = 'ended' and ended_by = t1 and end_reason = 'moving on' from public.manager_representations where id = rid), '');
  insert into res values ('ended representation takes no new proposals', public.t_try(format('select public.propose_representation_terms(%L, 500)', rid)) like 'P0002%' or public.t_try(format('select public.propose_representation_terms(%L, 500)', rid)) like '22023%', '');
  reset role;
  insert into res values ('ending leaves the ledger and terms untouched', (select count(*) from public.commission_ledger) = 5 and (select count(*) from public.representation_terms where representation_id = rid) = 2, '');
  -- the talent is free again: a new manager can take them (D4 only blocks LIVE ones)
  set local role authenticated; perform set_config('request.jwt.claim.sub', mB::text, false);
  select i.token into tok from public.manager_create_invitation(800) i;
  perform set_config('request.jwt.claim.sub', t1::text, false);
  rid2 := public.accept_manager_invitation(tok);
  insert into res values ('after leaving, the talent can join another manager', (select status from public.manager_representations where id = rid2) = 'active', '');
  reset role;
  set local role authenticated; perform set_config('request.jwt.claim.sub', mA::text, false);
  insert into res values ('former manager no longer sees the new representation', (select count(*) from public.manager_representations where id = rid2) = 0, '');
  reset role;

  -- ---------- grants ----------
  insert into res values ('anon cannot execute accept', not has_function_privilege('anon', 'public.accept_manager_invitation(text)', 'EXECUTE'), '');
  insert into res values ('authenticated cannot execute the ledger writers', not has_function_privilege('authenticated', 'public.record_managed_payment(uuid,uuid,bigint,text,text,boolean)', 'EXECUTE')
    and not has_function_privilege('authenticated', 'public.record_managed_reversal(uuid,text,bigint,text)', 'EXECUTE'), '');
  insert into res values ('service_role can execute the ledger writers', has_function_privilege('service_role', 'public.record_managed_payment(uuid,uuid,bigint,text,text,boolean)', 'EXECUTE'), '');
  insert into res values ('7 tables with RLS on', (select count(*) filter (where c.relrowsecurity) from pg_class c where c.relnamespace = 'public'::regnamespace
    and c.relname in ('manager_representations','representation_terms','manager_invitations','manager_clients','project_management_links','commission_ledger','commission_disputes')) = 7, '');
end $$;

select case when ok then 'PASS' else 'FAIL' end as result, name, case when ok then '' else detail end as detail from public.res order by ok, name;
select count(*) filter (where ok) as passed, count(*) filter (where not ok) as failed from public.res;
