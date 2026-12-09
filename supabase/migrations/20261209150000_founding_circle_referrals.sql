-- REVIEW FILE: not applied anywhere. Founding Circle pilot, Step 6: manual, documented referral attribution.
-- Paste AFTER 20261209100000 (core) and 20261209110000 (review); 20261209120000 (evidence) is needed for the Connector evidence row. Legacy backend: manual paste.
--
-- WHY MANUAL: the Step 0 audit found no attribution that can be trusted for this purpose. So there is NO referral link, NO code, NO public surface and
-- NO incentive here. A reviewer records who referred whom and HOW they know (a required note), and may later mark the referral qualified when the referred
-- person has published a work record. Referral rows keep attribution_kind = 'manual' and code = null. This is separate from, and touches nothing of, the Talent
-- Manager /join/CODE commission system or its visit table.
-- The Connector and Ambassador missions are CLOSED in the proposed rules. Referrals are still documented (the pilot learns from them); a qualified referral
-- becomes mission evidence ONLY if the candidate's rules mark Connector open. The cap is the rules' connector max_invites, not a number in this file.
--
-- PRECHECK:
--   select to_regclass('public.fc_referrals') is not null as step1, to_regprocedure('public.fc_decide_mission(uuid,text,text,text)') is not null as step2;   -- both true
--   select to_regclass('public.credits') is not null as credits, exists (select 1 from information_schema.columns where table_schema = 'auth' and table_name = 'users' and column_name = 'email') as auth_email;   -- both true
--
-- POSTCHECK:
--   select proname from pg_proc where proname in ('fc_record_referral', 'fc_qualify_referral', 'fc_reject_referral', 'fc_console_referrals', 'fc__identity_key') order by 1;   -- five rows
--   select relname, relrowsecurity from pg_class where relname = 'fc_referral_private';          -- true
--   select grantee, privilege_type from information_schema.role_table_grants where table_name = 'fc_referral_private' and grantee in ('anon', 'authenticated');   -- SELECT to authenticated only (staff by policy)
--
-- ROLLBACK (drops the private notes; the referral rows themselves stay):
--   drop function if exists public.fc_record_referral(uuid, text, text), public.fc_qualify_referral(uuid), public.fc_reject_referral(uuid, text), public.fc_console_referrals(uuid), public.fc__identity_key(uuid);
--   drop table if exists public.fc_referral_private;

-- ── 1. Staff-only details: what a referrer or the referred person must never read ───────────────────────────────────────────────────
-- fc_referrals can be read by the referrer (Step 1 policy). The note, the identity hash and the reviewers' names live here instead, readable by staff only.
create table if not exists public.fc_referral_private (
  referral_id     uuid primary key references public.fc_referrals(id),
  identity_key    text unique,                 -- hash of the normalised email, to refuse the same person under a second account
  attribution_note text not null,              -- how the attribution was documented, in the reviewer's words
  qualified_by    uuid,
  rejected_by     uuid,
  rejected_at     timestamptz,
  rejection_detail text
);
alter table public.fc_referral_private enable row level security;
revoke all on public.fc_referral_private from public, anon, authenticated;
grant select on public.fc_referral_private to authenticated;
drop policy if exists fc_referral_private_staff on public.fc_referral_private;
create policy fc_referral_private_staff on public.fc_referral_private for select to authenticated using (public.fc_is_staff(auth.uid()));
drop trigger if exists fc_guard_writes on public.fc_referral_private;
create trigger fc_guard_writes before insert or update or delete on public.fc_referral_private for each row execute function public.fc__guard_writes_plain();

-- ── 2. One person, one key: lower case, no "+tag", and no dots or googlemail difference for Gmail ──────────────────────────────────
create or replace function public.fc__identity_key(p_user uuid) returns text language plpgsql stable security definer set search_path = public, pg_temp as $$
declare e text; l text; d text;
begin
  select lower(btrim(u.email)) into e from auth.users u where u.id = p_user;
  if e is null or position('@' in e) < 2 then return null; end if;
  l := split_part(e, '@', 1); d := split_part(e, '@', 2);
  l := split_part(l, '+', 1);
  if d in ('gmail.com', 'googlemail.com') then l := replace(l, '.', ''); d := 'gmail.com'; end if;
  if l = '' then return null; end if;
  return md5(l || '@' || d);
end $$;

-- ── 3. Record a referral a reviewer has documented ──────────────────────────────────────────────────────────────────────────────────
create or replace function public.fc_record_referral(p_referrer uuid, p_username text, p_note text) returns jsonb
language plpgsql security definer set search_path = public, pg_temp as $$
declare me uuid := public.fc__require_staff(); c public.fc_candidates; r jsonb; v_ref uuid; v_key text; v_cap int; v_used int; v_id uuid;
begin
  select * into c from public.fc_candidates where id = p_referrer for update;
  if not found then raise exception 'fc_not_found: no such candidate' using errcode = 'P0002'; end if;
  if c.state not in ('accepted', 'in_challenge', 'in_review') then
    raise exception 'fc_illegal_transition: referrals are recorded while the challenge or review is live, not in %', c.state using errcode = '22023'; end if;
  if c.appeal_contact_id is not null and me = c.appeal_contact_id then
    raise exception 'fc_appeal_contact_conflict: the appeal contact cannot make this decision' using errcode = '42501'; end if;
  if length(btrim(coalesce(p_note, ''))) < 10 then raise exception 'fc_reason_required: write how this attribution is documented, in at least 10 characters' using errcode = '22023'; end if;
  select user_id into v_ref from public.profiles where lower(username) = lower(btrim(coalesce(p_username, ''))) limit 1;
  if v_ref is null then raise exception 'fc_user_not_found: nobody has the username %', left(coalesce(p_username, ''), 40) using errcode = 'P0002'; end if;
  if v_ref = c.user_id then raise exception 'fc_self_referral: a candidate cannot refer themselves' using errcode = '23000'; end if;
  if exists (select 1 from public.fc_referrals f join public.fc_candidates fc on fc.id = f.referrer_candidate_id
              where fc.user_id = v_ref and f.referred_user_id = c.user_id) then
    raise exception 'fc_referral_reciprocal: that person already has this candidate attributed to them, so it would be a swap' using errcode = '23000'; end if;
  if exists (select 1 from public.fc_referrals where referred_user_id = v_ref) then
    raise exception 'fc_referral_duplicate: this person is already attributed to a referrer' using errcode = '23505'; end if;
  v_key := public.fc__identity_key(v_ref);
  if v_key is null then raise exception 'fc_referral_identity_unknown: this account has no usable email, so it cannot be checked for duplicates' using errcode = '22023'; end if;
  if v_key = public.fc__identity_key(c.user_id) or exists (select 1 from public.fc_referral_private where identity_key = v_key) then
    raise exception 'fc_referral_duplicate_identity: this looks like the same person under another account, or a person already attributed' using errcode = '23505'; end if;
  r := public.fc__rules(c.rules_version);
  v_cap := coalesce((r #>> '{impact_missions,connector,max_invites}')::int, 3);
  select count(*) into v_used from public.fc_referrals f left join public.fc_referral_private p on p.referral_id = f.id
   where f.referrer_candidate_id = c.id and p.rejected_at is null;
  if v_used >= v_cap then raise exception 'fc_referral_cap: the rules allow at most % referrals per candidate', v_cap using errcode = '22023'; end if;
  insert into public.fc_referrals (referrer_candidate_id, code, attribution_kind, referred_user_id, recorded_by)
  values (c.id, null, 'manual', v_ref, me) returning id into v_id;
  insert into public.fc_referral_private (referral_id, identity_key, attribution_note) values (v_id, v_key, btrim(p_note));
  perform public.fc__audit(c.id, 'staff', 'referral_recorded', c.state, me, c.state, btrim(p_note), jsonb_build_object('referral_id', v_id, 'referred_user_id', v_ref));
  return jsonb_build_object('ok', true, 'referral_id', v_id, 'used', v_used + 1, 'max', v_cap);
end $$;

-- ── 4. Qualify: the referred person has published a work record since they were attributed ──────────────────────────────────────────
create or replace function public.fc_qualify_referral(p_referral uuid) returns jsonb
language plpgsql security definer set search_path = public, pg_temp as $$
declare me uuid := public.fc__require_staff(); f public.fc_referrals; c public.fc_candidates; p public.fc_referral_private; r jsonb; v_credit uuid; v_ev boolean := false;
begin
  select * into f from public.fc_referrals where id = p_referral for update;
  if not found then raise exception 'fc_not_found: no such referral' using errcode = 'P0002'; end if;
  select * into p from public.fc_referral_private where referral_id = f.id;
  if p.rejected_at is not null then raise exception 'fc_illegal_transition: this referral was rejected' using errcode = '22023'; end if;
  if f.qualified_at is not null then raise exception 'fc_illegal_transition: this referral is already qualified' using errcode = '22023'; end if;
  select * into c from public.fc_candidates where id = f.referrer_candidate_id for update;
  if c.state not in ('accepted', 'in_challenge', 'in_review') then
    raise exception 'fc_illegal_transition: referrals are qualified while the challenge or review is live, not in %', c.state using errcode = '22023'; end if;
  if c.appeal_contact_id is not null and me = c.appeal_contact_id then
    raise exception 'fc_appeal_contact_conflict: the appeal contact cannot make this decision' using errcode = '42501'; end if;
  select id into v_credit from public.credits where user_id = f.referred_user_id and created_at >= f.attributed_at order by created_at limit 1;
  if v_credit is null then raise exception 'fc_not_qualified: they have not published a work record since they were attributed' using errcode = '22023'; end if;
  update public.fc_referrals set qualified_at = now(), qualifying_source = 'credits:' || v_credit::text where id = f.id;
  update public.fc_referral_private set qualified_by = me where referral_id = f.id;
  r := public.fc__rules(c.rules_version);
  if coalesce(r #>> '{impact_missions,connector,open}', 'false') = 'true' then
    insert into public.fc_mission_evidence (candidate_id, mission_id, event_type, source_table, source_id, actor_id, occurred_at, evidence_status, idempotency_key)
    values (c.id, 'connector', 'referral.qualified', 'fc_referrals', f.id::text, f.referred_user_id, now(), 'evidence_linked', 'connector:referral.qualified:fc_referrals:' || f.id::text)
    on conflict (candidate_id, idempotency_key) do nothing;
    v_ev := true;
  end if;
  perform public.fc__audit(c.id, 'staff', 'referral_qualified', c.state, me, c.state, null, jsonb_build_object('referral_id', f.id, 'credit_id', v_credit, 'recorded_as_evidence', v_ev));
  return jsonb_build_object('ok', true, 'referral_id', f.id, 'recorded_as_evidence', v_ev);
end $$;

-- ── 5. Reject: duplicate, self, bot, unsolicited mass outreach, or simply not genuine. Takes any evidence it made back with it ──────────
create or replace function public.fc_reject_referral(p_referral uuid, p_reason text) returns jsonb
language plpgsql security definer set search_path = public, pg_temp as $$
declare me uuid := public.fc__require_staff(); f public.fc_referrals; c public.fc_candidates; p public.fc_referral_private;
begin
  if length(btrim(coalesce(p_reason, ''))) < 3 then raise exception 'fc_reason_required: a rejection is recorded with its reason' using errcode = '22023'; end if;
  select * into f from public.fc_referrals where id = p_referral for update;
  if not found then raise exception 'fc_not_found: no such referral' using errcode = 'P0002'; end if;
  select * into p from public.fc_referral_private where referral_id = f.id;
  if p.rejected_at is not null then raise exception 'fc_illegal_transition: this referral is already rejected' using errcode = '22023'; end if;
  select * into c from public.fc_candidates where id = f.referrer_candidate_id for update;
  if c.appeal_contact_id is not null and me = c.appeal_contact_id then
    raise exception 'fc_appeal_contact_conflict: the appeal contact cannot make this decision' using errcode = '42501'; end if;
  update public.fc_referrals set rejected_reason = 'rejected' where id = f.id;
  update public.fc_referral_private set rejected_by = me, rejected_at = now(), rejection_detail = btrim(p_reason) where referral_id = f.id;
  update public.fc_mission_evidence set evidence_status = 'rejected', review_reason = btrim(p_reason), reviewer_id = me, reviewed_at = now()
   where candidate_id = c.id and idempotency_key = 'connector:referral.qualified:fc_referrals:' || f.id::text;
  perform public.fc__audit(c.id, 'staff', 'referral_rejected', c.state, me, c.state, btrim(p_reason), jsonb_build_object('referral_id', f.id));
  return jsonb_build_object('ok', true, 'referral_id', f.id);
end $$;

-- ── 6. The console's read: who, how it was documented, where it stands, and the cap ─────────────────────────────────────────────────
create or replace function public.fc_console_referrals(p_candidate uuid) returns jsonb language plpgsql stable security definer set search_path = public, pg_temp as $$
declare me uuid := public.fc__require_staff(); c public.fc_candidates; r jsonb; v_used int;
begin
  select * into c from public.fc_candidates where id = p_candidate;
  if not found then raise exception 'fc_not_found: no such candidate' using errcode = 'P0002'; end if;
  r := public.fc__rules(c.rules_version);
  select count(*) into v_used from public.fc_referrals f left join public.fc_referral_private p on p.referral_id = f.id where f.referrer_candidate_id = c.id and p.rejected_at is null;
  return jsonb_build_object(
    'used', v_used, 'max', coalesce((r #>> '{impact_missions,connector,max_invites}')::int, 3),
    'connector_open', coalesce(r #>> '{impact_missions,connector,open}', 'false') = 'true',
    'referrals', coalesce((select jsonb_agg(jsonb_build_object(
        'id', f.id, 'referred_user_id', f.referred_user_id, 'referred_username', to_jsonb(pr) ->> 'username', 'attributed_at', f.attributed_at,
        'status', case when p.rejected_at is not null then 'rejected' when f.qualified_at is not null then 'qualified' else 'pending' end,
        'qualified_at', f.qualified_at, 'qualifying_source', f.qualifying_source, 'note', p.attribution_note, 'rejection', p.rejection_detail,
        'recorded_by', to_jsonb(rb) ->> 'username') order by f.attributed_at)
      from public.fc_referrals f join public.fc_referral_private p on p.referral_id = f.id
      left join public.profiles pr on pr.user_id = f.referred_user_id left join public.profiles rb on rb.user_id = f.recorded_by
      where f.referrer_candidate_id = c.id), '[]'::jsonb));
end $$;

revoke all on function public.fc__identity_key(uuid), public.fc_record_referral(uuid, text, text), public.fc_qualify_referral(uuid), public.fc_reject_referral(uuid, text),
  public.fc_console_referrals(uuid) from public, anon, authenticated, service_role;
grant execute on function public.fc_record_referral(uuid, text, text), public.fc_qualify_referral(uuid), public.fc_reject_referral(uuid, text), public.fc_console_referrals(uuid) to authenticated;
