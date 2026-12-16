-- REVIEW FILE: not applied anywhere. Founding Circle pilot, Step 8b: the server-side SENDER SAFEGUARDS for the two emails to existing accounts.
-- Paste AFTER 20261209160000_founding_circle_email_prep.sql. Legacy production backend: manual paste (merging to main deploys nothing there).
-- This file SENDS NOTHING and enables nothing: the sending switch it creates is OFF.
--
-- WHAT IT ADDS (all additive; no existing table or column is touched):
--   1. fc_email_switch  : one row, sending OFF until a time window you open by hand (sending_enabled_until). It closes by itself.
--   2. fc_email_claims  : one row per (person, template), primary key. This is the idempotency: a person can be claimed for a template ONCE, whatever
--                         happens afterwards (a retry, a second run, two runs at the same moment). Service-role only; nobody signed in can read it.
--   3. fc__email_audience(template): the ONE segment query (who is eligible, who is skipped and why). The administrators' dry run and the sender both
--                         read it, so what you preview is what is sent. It now also honours claims: a claimed person is "already_claimed", anyone
--                         claimed for either template within the cooldown is "recently_claimed", and claims in the last 24 h use up the daily cap.
--   4. fc_email_plan(template, limit) : the same masked read-only preview, callable by the server (service role) for the dry-run command.
--   5. fc_email_dry_run(template, limit) : unchanged signature and output, now a thin administrator wrapper over fc_email_plan.
--   6. fc_email_claim_batch(template, expected): service role only. Refuses unless the switch window is open. Refuses unless EXACTLY `expected`
--                         people would be sent (the number you approved). Claims them atomically (one advisory lock) and returns them with their real
--                         address, to the server only.
--   7. fc_email_mark(...) and fc_email_release(...): the sender records what happened to each claim, and gives back claims it never attempted.
--
-- SUPPRESSION, UNSUBSCRIBE AND FREQUENCY, BEFORE THE FIRST SEND: suppression (suppressed_emails), used unsubscribe tokens, the person's own email
-- preferences, the 30-day cap across every capped kind, once per template per person and 30 people a day are all decided in fc__email_audience, and
-- send-transactional-email checks suppression again and adds the unsubscribe link when it renders. The numbers are the PROPOSED ones in
-- fc__email_policy() (unchanged here); you approve or change them before you open the switch.
--
-- PRECHECK (all must be true):
--   select to_regprocedure('public.fc_email_dry_run(text, integer)') is not null as step8_applied, to_regprocedure('public.fc__email_policy()') is not null as policy,
--          to_regprocedure('public.fc__require_admin()') is not null as step2, to_regclass('public.email_send_log') is not null as send_log,
--          to_regclass('public.suppressed_emails') is not null as suppressed, to_regclass('public.email_unsubscribe_tokens') is not null as tokens;   -- all true
--   select to_regclass('public.fc_email_claims') is null as not_yet_applied;                                                                          -- true (re-pasting is safe either way)
--
-- POSTCHECK:
--   select relname, relrowsecurity from pg_class where relname in ('fc_email_switch', 'fc_email_claims') order by 1;                                   -- both true
--   select sending_enabled_until from public.fc_email_switch;                                                                                         -- null: sending is OFF
--   select proname from pg_proc where proname in ('fc__email_audience', 'fc_email_plan', 'fc_email_claim_batch', 'fc_email_mark', 'fc_email_release') order by 1;   -- five rows
--   select grantee, privilege_type from information_schema.role_table_grants where table_name in ('fc_email_switch', 'fc_email_claims') and grantee in ('anon', 'authenticated');   -- no rows
--   -- as an administrator:  select public.fc_email_dry_run('fc-update-passport', 20);   -- same shape as before, plus totals.daily_cap_left
--
-- ROLLBACK (the claims are a record of who was emailed; export them first if any real ones exist). This also restores the Step 8 dry run: re-paste
-- 20261209160000_founding_circle_email_prep.sql afterwards.
--   drop function if exists public.fc_email_release(text, uuid[]), public.fc_email_mark(uuid, text, text, text), public.fc_email_claim_batch(text, int),
--     public.fc_email_plan(text, int), public.fc__email_audience(text);
--   drop table if exists public.fc_email_claims, public.fc_email_switch;
--   -- then re-paste 20261209160000_founding_circle_email_prep.sql (it recreates fc_email_dry_run with its own query).

-- ── 1. The switch: OFF by default, and it closes by itself ────────────────────────────────────────────────────────────────────────
create table if not exists public.fc_email_switch (
  id                    boolean primary key default true check (id),   -- one row only
  sending_enabled_until timestamptz,                                    -- null or in the past = OFF
  changed_at            timestamptz not null default now()
);
insert into public.fc_email_switch (id) values (true) on conflict (id) do nothing;
alter table public.fc_email_switch enable row level security;            -- no policy: only the service role and the database owner can touch it
revoke all on public.fc_email_switch from public, anon, authenticated;

-- ── 2. Claims: the idempotency record ─────────────────────────────────────────────────────────────────────────────────────────────
create table if not exists public.fc_email_claims (
  user_id    uuid not null,
  template   text not null check (template in ('fc-update-passport', 'fc-request-cosign')),
  status     text not null default 'claimed' check (status in ('claimed', 'enqueued', 'skipped', 'failed')),
  error      text check (error is null or length(error) <= 300),
  claimed_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  primary key (user_id, template)
);
create index if not exists fc_email_claims_claimed_at_idx on public.fc_email_claims (claimed_at);
alter table public.fc_email_claims enable row level security;
revoke all on public.fc_email_claims from public, anon, authenticated;

-- ── 3. The one segment query ──────────────────────────────────────────────────────────────────────────────────────────────────────
-- Internal: returns real addresses, so nobody (not even the service role) may call it directly; the functions below run it as their owner.
create or replace function public.fc__email_audience(p_template text)
returns table (user_id uuid, username text, email text, first_name text, decision text, reason text, sort_key int, daily_cap_left int)
language plpgsql stable security definer set search_path = public, pg_temp as $$
#variable_conflict use_column
declare
  pol jsonb := public.fc__email_policy();
  v_cool int := (pol ->> 'cooldown_days')::int;
  v_cap int := (pol ->> 'daily_cap')::int;
  v_stale int := (pol ->> 'stale_profile_days')::int;
  v_left int;
begin
  if not ((pol -> 'templates') ? coalesce(p_template, '')) then
    raise exception 'fc_unknown_template: this preview covers only %', (select string_agg(t, ' and ') from jsonb_array_elements_text(pol -> 'templates') t) using errcode = '22023';
  end if;
  -- Claims in the last 24 hours use up the daily cap, whatever became of them (a failed attempt may still have reached the person).
  v_left := greatest(v_cap - (select count(*) from public.fc_email_claims c where c.claimed_at >= now() - interval '24 hours')::int, 0);

  return query
  with audience as (
    select p.user_id, p.username, lower(btrim(u.email)) as email,
           nullif(split_part(btrim(coalesce(p.full_name, '')), ' ', 1), '') as first_raw
      from public.profiles p join auth.users u on u.id = p.user_id
     where p.onboarding_completed is true and coalesce(p.account_type, 'individual') = 'individual'
       and case p_template
             when 'fc-update-passport' then p.updated_at < now() - make_interval(days => v_stale)
             when 'fc-request-cosign' then exists (select 1 from public.credits c where c.user_id = p.user_id)
                  and not exists (select 1 from public.credits c join public.credit_evidence e on e.credit_id = c.id where c.user_id = p.user_id and e.kind = 'endorsement' and e.status = 'confirmed')
           end
  ), judged as (
    select a.*,
      case
        when a.email is null or position('@' in a.email) < 2 then 'no_email'
        when exists (select 1 from public.suppressed_emails s where lower(s.email) = a.email) then 'suppressed'
        when exists (select 1 from public.email_unsubscribe_tokens t where lower(t.email) = a.email and t.used_at is not null) then 'unsubscribed'
        when exists (select 1 from public.notification_preferences n where n.user_id = a.user_id and (n.email_matches is false or n.email_messages is false or n.email_projects is false or n.email_opportunities is false)) then 'email_preferences_off'
        when exists (select 1 from public.fc_email_claims c where c.user_id = a.user_id and c.template = p_template) then 'already_claimed'
        when exists (select 1 from public.email_send_log l where lower(l.recipient_email) = a.email and l.template_name = p_template and l.status in ('sent', 'pending')) then 'already_sent_this'
        when exists (select 1 from public.fc_email_claims c where c.user_id = a.user_id and c.claimed_at >= now() - make_interval(days => v_cool)) then 'recently_claimed'
        when exists (select 1 from public.email_send_log l where lower(l.recipient_email) = a.email and l.template_name in (select jsonb_array_elements_text(pol -> 'capped_templates')) and l.status in ('sent', 'pending') and l.created_at >= now() - make_interval(days => v_cool)) then 'recently_emailed'
      end as reason
    from audience a
  ), ranked as (
    select j.*, row_number() over (partition by (j.reason is null) order by j.user_id) as n from judged j
  )
  select r.user_id, r.username, r.email,
         case when r.first_raw ~* '^(new|test|user|creative|guest|anonymous|unknown)$' or length(r.first_raw) < 2 then null else r.first_raw end,
         case when r.reason is not null then 'excluded' when r.n <= v_left then 'would_send' else 'over_daily_cap' end,
         case when r.reason is null and r.n > v_left then 'over_daily_cap' else r.reason end,
         case when r.reason is not null then 2 when r.n <= v_left then 0 else 1 end,
         v_left
    from ranked r;
end $$;
revoke all on function public.fc__email_audience(text) from public, anon, authenticated, service_role;

-- ── 4. The masked, read-only preview (same output shape as Step 8) ───────────────────────────────────────────────────────────────────
create or replace function public.fc_email_plan(p_template text, p_limit int default 500) returns jsonb
language plpgsql stable security definer set search_path = public, pg_temp as $$
declare
  pol jsonb := public.fc__email_policy();
  v_lim int := least(greatest(coalesce(p_limit, 500), 1), 2000);
  out jsonb;
begin
  -- One read-only statement: nothing is written, queued or sent.
  with final as (select * from public.fc__email_audience(p_template)),
       shown as (select * from final order by sort_key, user_id limit v_lim)
  select jsonb_build_object(
    'template', p_template, 'policy', pol, 'sends_nothing', true,
    'totals', jsonb_build_object(
      'audience', (select count(*) from final),
      'would_send', (select count(*) from final where decision = 'would_send'),
      'over_daily_cap', (select count(*) from final where decision = 'over_daily_cap'),
      'daily_cap_left', coalesce((select max(daily_cap_left) from final), greatest((pol ->> 'daily_cap')::int - (select count(*) from public.fc_email_claims c where c.claimed_at >= now() - interval '24 hours')::int, 0)),
      'excluded', coalesce((select jsonb_object_agg(e.reason, e.c) from (select reason, count(*) as c from final where decision = 'excluded' group by reason) e), '{}'::jsonb)),
    'truncated', (select count(*) from final) > v_lim,
    'rows', coalesce((select jsonb_agg(jsonb_build_object('user_id', s.user_id, 'username', s.username, 'first_name', s.first_name,
                'email_masked', public.fc__mask_email(s.email), 'decision', s.decision, 'reason', s.reason) order by s.sort_key, s.user_id) from shown s), '[]'::jsonb))
  into out;
  return out;
end $$;
revoke all on function public.fc_email_plan(text, int) from public, anon, authenticated, service_role;
grant execute on function public.fc_email_plan(text, int) to service_role;

-- The administrators' dry run: same signature and output as Step 8, now over the same query the sender uses.
create or replace function public.fc_email_dry_run(p_template text, p_limit int default 500) returns jsonb
language plpgsql stable security definer set search_path = public, pg_temp as $$
declare me uuid := public.fc__require_admin();
begin
  return public.fc_email_plan(p_template, p_limit);
end $$;
revoke all on function public.fc_email_dry_run(text, int) from public, anon, authenticated, service_role;
grant execute on function public.fc_email_dry_run(text, int) to authenticated;

-- ── 5. The claim: atomic, exact, and only inside an open window ───────────────────────────────────────────────────────────────────
create or replace function public.fc_email_claim_batch(p_template text, p_expected int) returns jsonb
language plpgsql volatile security definer set search_path = public, pg_temp as $$
declare
  v_until timestamptz;
  v_n int;
  v_ins int;
  out jsonb;
begin
  select sending_enabled_until into v_until from public.fc_email_switch where id;
  if v_until is null or v_until <= now() then
    raise exception 'fc_sending_disabled: the sending window is closed' using errcode = '55000';
  end if;
  if p_expected is null or p_expected < 1 then
    raise exception 'fc_bad_expected: say how many people you approved' using errcode = '22023';
  end if;

  -- One run at a time, so two runs can never claim the same person or overshoot the daily cap.
  perform pg_advisory_xact_lock(hashtext('fc_email_claim_batch'));

  select count(*), coalesce(jsonb_agg(jsonb_build_object('user_id', a.user_id, 'email', a.email, 'first_name', a.first_name) order by a.user_id), '[]'::jsonb)
    into v_n, out from public.fc__email_audience(p_template) a where a.decision = 'would_send';
  if v_n <> p_expected then
    raise exception 'fc_count_mismatch: % people would be sent today, not %. Run the dry run again and approve that number.', v_n, p_expected using errcode = '22023';
  end if;

  with ins as (insert into public.fc_email_claims (user_id, template) select (x ->> 'user_id')::uuid, p_template from jsonb_array_elements(out) x on conflict (user_id, template) do nothing returning 1)
  select count(*) into v_ins from ins;
  -- Under the lock a person cannot be claimed by anyone else; if the count still differs, stop rather than send.
  if v_ins <> v_n then
    raise exception 'fc_claim_conflict: the claim did not match the preview; nothing was sent' using errcode = '40001';
  end if;

  return jsonb_build_object('template', p_template, 'claimed', v_n, 'rows', out);
end $$;
revoke all on function public.fc_email_claim_batch(text, int) from public, anon, authenticated, service_role;
grant execute on function public.fc_email_claim_batch(text, int) to service_role;

-- What happened to a claim after the sender tried it.
create or replace function public.fc_email_mark(p_user_id uuid, p_template text, p_status text, p_error text default null) returns void
language plpgsql volatile security definer set search_path = public, pg_temp as $$
begin
  if p_status not in ('enqueued', 'skipped', 'failed') then raise exception 'fc_bad_status' using errcode = '22023'; end if;
  update public.fc_email_claims set status = p_status, error = left(p_error, 300), updated_at = now() where user_id = p_user_id and template = p_template;
  if not found then raise exception 'fc_no_claim: no claim for this person and template' using errcode = 'P0002'; end if;
end $$;
revoke all on function public.fc_email_mark(uuid, text, text, text) from public, anon, authenticated, service_role;
grant execute on function public.fc_email_mark(uuid, text, text, text) to service_role;

-- Gives back claims the sender NEVER attempted (it stopped early). A claim that was attempted is never released: it may have reached the person.
create or replace function public.fc_email_release(p_template text, p_user_ids uuid[]) returns int
language plpgsql volatile security definer set search_path = public, pg_temp as $$
declare n int;
begin
  delete from public.fc_email_claims where template = p_template and user_id = any (p_user_ids) and status = 'claimed';
  get diagnostics n = row_count;
  return n;
end $$;
revoke all on function public.fc_email_release(text, uuid[]) from public, anon, authenticated, service_role;
grant execute on function public.fc_email_release(text, uuid[]) to service_role;
