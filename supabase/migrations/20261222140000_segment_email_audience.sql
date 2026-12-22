-- REVIEW FILE: not applied anywhere. Emails, slice 4: the three segments (four drafts) join the ONE shared audience query. SENDS NOTHING, enables nothing.
-- Legacy production backend: manual paste (merging to main deploys nothing there). Paste AFTER 20261216100000 (the guarded sender) and 20261222100000 (safeguards).
--
-- WHAT IT ADDS
--   1. segment_email_policy()   : the values only the CEO can decide, ALL EMPTY (null). While one a template needs is empty, that template is refused.
--   2. segment__passport_pct()  : the app's own Passport completion (src/lib/profileCompletion.ts) in SQL, so there is one definition. A test runs both on the same people.
--   3. segment__members()       : each account in exactly ONE segment. First match wins: unknown, dormant, active, low_activity, in_between.
--   4. fc__email_audience()     : same signature. The two older templates keep their rules word for word; the segment templates read segment__members().
--   5. segment_email_counts()   : service role, read-only, COUNTS only.
--   6. Both frequency-cap lists and the claims table accept the four new template names, so a segment email counts against, and is stopped by, the same cap.
--
-- WHO IS NEVER SELECTED: suppressed, unsubscribed (link or newsletter), any email preference off, company accounts (as before), and the segments unknown and in_between.
-- ThriveIN-era people are also held back ("old_signup_not_confirmed") until the CEO confirms what the old signup allowed.
--
-- PRECHECK (all true):
--   select to_regprocedure('public.fc__email_audience(text)') is not null as sender, to_regprocedure('public.bulk_email_policy()') is not null as safeguards,
--          to_regclass('public.credit_endorsements') is not null as cosigns, to_regclass('public.project_collaborators') is not null as collaborators,
--          to_regclass('public.newsletter_subscribers') is not null as newsletter, to_regclass('public.credits') is not null as credits;
--   select conname from pg_constraint where conrelid = 'public.fc_email_claims'::regclass and contype = 'c' and conname = 'fc_email_claims_template_check';   -- one row
--
-- POSTCHECK:
--   select public.segment_email_policy();                                             -- status PROPOSED, every value null
--   select public.fc_email_plan('segment-active', 5);                                 -- ERROR segment_not_configured: this is the expected, safe answer
--   select public.fc_email_plan('fc-update-passport', 5) -> 'totals';                 -- same totals as before the paste
--   select jsonb_array_length(public.bulk_email_policy() -> 'bulk_templates');        -- 9
--
-- ROLLBACK: re-paste, in this order, 20261209160000 (policy), 20261216100000 (audience) and 20261222100000 (bulk policy), then:
--   drop function if exists public.segment_email_counts(), public.segment__audience(text), public.segment__members(), public.segment__passport_pct(uuid),
--     public.segment__require_config(text), public.segment_email_policy();
--   -- the wider check on fc_email_claims.template can stay; to narrow it again, first export and remove any 'segment-%' claims.

-- ── 1. The decisions, all empty ───────────────────────────────────────────────────────────────────────────────────────────
create or replace function public.segment_email_policy() returns jsonb language sql immutable as $$
  select jsonb_build_object(
    'status', 'PROPOSED',
    'dormant_days', null,                  -- PLACEHOLDER_DORMANT_DAYS: no sign-in for MORE than this many days = dormant
    'low_passport_pct', null,              -- PLACEHOLDER_LOW_PASSPORT_PCT: Passport UNDER this, and 0 projects = low activity
    'active_passport_pct', null,           -- PLACEHOLDER_ACTIVE_PASSPORT_PCT: Passport at or above this, and at least 1 project or Co-Sign = active
    'thrivein_cutover', null,              -- PLACEHOLDER_THRIVEIN_CUTOVER ('YYYY-MM-DD'): accounts created before it are ThriveIN-era. No column records the origin.
    'thrivein_signup_allows_email', null); -- PLACEHOLDER: only the CEO can answer; anything but true holds the ThriveIN-era people back
$$;
revoke all on function public.segment_email_policy() from public, anon, authenticated, service_role;

create or replace function public.segment__require_config(p_template text) returns void
language plpgsql stable set search_path = public, pg_temp as $$
declare pol jsonb := public.segment_email_policy(); missing text;
begin
  select string_agg(k, ', ' order by k) into missing from unnest(array['dormant_days', 'low_passport_pct', 'active_passport_pct']
    || case when p_template like 'segment-dormant-%' then array['thrivein_cutover'] else array[]::text[] end) k where pol ->> k is null;
  if missing is not null then
    raise exception 'segment_not_configured: % still empty in segment_email_policy()', missing using errcode = '55000';
  end if;
end $$;
revoke all on function public.segment__require_config(text) from public, anon, authenticated, service_role;

-- ── 2. Passport completion: seven equal checks, exactly as checkProfileCompletion() with the credits count (what Today shows) ─────────────
create or replace function public.segment__passport_pct(p_user uuid) returns int
language plpgsql stable security definer set search_path = public, pg_temp as $$
declare v int;
begin
  select round(100.0 * (
      (coalesce(p.full_name, '') not in ('', 'New User'))::int
    + (coalesce(p.role, '') not in ('', 'Creator'))::int
    + (length(coalesce(p.bio, '')) > 20)::int
    + (coalesce(p.avatar_url, '') <> '')::int
    + (coalesce(p.location, '') <> '')::int
    + ((select coalesce(sum(case jsonb_typeof(s.v) when 'array' then jsonb_array_length(s.v)
                              when 'object' then (select count(*) from jsonb_object_keys(s.v))::int else 0 end), 0)
          from (values (to_jsonb(p.professional_skills)), (to_jsonb(p.passion_skills))) s(v)) >= 3)::int
    + (exists (select 1 from public.credits c where c.user_id = p.user_id))::int) / 7)::int
    into v from public.profiles p where p.user_id = p_user;
  return v;   -- null when there is no profile: unknown, never zero
end $$;
revoke all on function public.segment__passport_pct(uuid) from public, anon, authenticated, service_role;

-- ── 3. One segment per account ───────────────────────────────────────────────────────────────────────────────────────────
-- "Studio action" from the brief has no separate reliable source: a Studio project is a row in projects, so it counts there and nowhere else.
create or replace function public.segment__members() returns table (user_id uuid, segment text, thrivein_era boolean)
language plpgsql stable security definer set search_path = public, pg_temp as $$
#variable_conflict use_column
declare
  pol jsonb := public.segment_email_policy();
  v_days int := (pol ->> 'dormant_days')::int;
  v_low int := (pol ->> 'low_passport_pct')::int;
  v_active int := (pol ->> 'active_passport_pct')::int;
  v_cutover date := (pol ->> 'thrivein_cutover')::date;
begin
  perform public.segment__require_config('');
  return query
  with facts as (
    select u.id, u.created_at, u.last_sign_in_at, public.segment__passport_pct(u.id) as pct,
           (exists (select 1 from public.projects j where j.created_by = u.id)
             or exists (select 1 from public.project_collaborators m where m.user_id = u.id and m.accepted_at is not null)) as has_project,
           (exists (select 1 from public.credit_endorsements e where e.requested_by = u.id)
             or exists (select 1 from public.credit_endorsements e join public.credits c on c.id = e.credit_id where c.user_id = u.id and e.status = 'accepted')) as has_cosign
      from auth.users u
  )
  select f.id,
         case when f.pct is null or f.last_sign_in_at is null then 'unknown'                                  -- never guessed
              when f.last_sign_in_at < now() - make_interval(days => v_days) then 'dormant'                   -- whatever they did before
              when f.pct >= v_active and (f.has_project or f.has_cosign) then 'active'
              when f.pct < v_low and not f.has_project then 'low_activity'
              else 'in_between' end,                                                                          -- fits none of the three: not emailed
         f.created_at < v_cutover                                                                             -- null while the cutover or the date is unknown
    from facts f;
end $$;
revoke all on function public.segment__members() from public, anon, authenticated, service_role;

-- Who a segment template is for, and why someone in it must still be held back. No row for any other template.
create or replace function public.segment__audience(p_template text) returns table (user_id uuid, block text)
language plpgsql stable security definer set search_path = public, pg_temp as $$
#variable_conflict use_column
begin
  if coalesce(p_template, '') not like 'segment-%' then return; end if;
  return query
  select m.user_id,
         case when exists (select 1 from public.newsletter_subscribers n join auth.users u on lower(btrim(u.email)) = lower(btrim(n.email))
                            where u.id = m.user_id and (n.unsubscribed_at is not null or n.is_active is false)) then 'newsletter_unsubscribed'
              when p_template = 'segment-dormant-thrivein' and (public.segment_email_policy() ->> 'thrivein_signup_allows_email') is distinct from 'true' then 'old_signup_not_confirmed'
         end
    from public.segment__members() m
   where case p_template
           when 'segment-dormant-thrivein' then m.segment = 'dormant' and m.thrivein_era is true
           when 'segment-dormant-kretopia' then m.segment = 'dormant' and m.thrivein_era is false
           when 'segment-low-activity'     then m.segment = 'low_activity'
           when 'segment-active'           then m.segment = 'active'
           else false end;
end $$;
revoke all on function public.segment__audience(text) from public, anon, authenticated, service_role;

-- Counts only, for the decision: no id, name or address.
create or replace function public.segment_email_counts() returns jsonb
language sql stable security definer set search_path = public, pg_temp as $$
  select jsonb_build_object('policy', public.segment_email_policy(), 'total', count(*),
    'unknown', count(*) filter (where segment = 'unknown'), 'dormant', count(*) filter (where segment = 'dormant'), 'active', count(*) filter (where segment = 'active'),
    'low_activity', count(*) filter (where segment = 'low_activity'), 'in_between', count(*) filter (where segment = 'in_between')) from public.segment__members();
$$;
revoke all on function public.segment_email_counts() from public, anon, authenticated, service_role;
grant execute on function public.segment_email_counts() to service_role;

-- ── 4. The lists that must know the new names (the numbers in both are unchanged) ───────────────────────────────────────────────────────
create or replace function public.fc__email_policy() returns jsonb language sql immutable as $$
  select jsonb_build_object(
    'status', 'PROPOSED',
    'cooldown_days', 30,
    'daily_cap', 30,
    'stale_profile_days', 30,
    'templates', jsonb_build_array('fc-update-passport', 'fc-request-cosign', 'segment-dormant-thrivein', 'segment-dormant-kretopia', 'segment-low-activity', 'segment-active'),
    'capped_templates', jsonb_build_array('re-engagement', 'fc-update-passport', 'fc-request-cosign', 'onboarding-reminder', 'day2-engagement',
      'segment-dormant-thrivein', 'segment-dormant-kretopia', 'segment-low-activity', 'segment-active'));
$$;
revoke all on function public.fc__email_policy() from public, anon, authenticated, service_role;

create or replace function public.bulk_email_policy() returns jsonb language sql immutable as $$
  select jsonb_build_object(
    'status', 'PROPOSED',
    'cap_days', 30,                       -- PLACEHOLDER_BULK_CAP_DAYS, unchanged
    'optout_honour_max_hours', 48,
    'honour_category_preferences', true,
    'bulk_templates', jsonb_build_array('re-engagement', 'fc-update-passport', 'fc-request-cosign', 'onboarding-reminder', 'day2-engagement',
      'segment-dormant-thrivein', 'segment-dormant-kretopia', 'segment-low-activity', 'segment-active'));
$$;

alter table public.fc_email_claims drop constraint if exists fc_email_claims_template_check;
alter table public.fc_email_claims add constraint fc_email_claims_template_check
  check (template in ('fc-update-passport', 'fc-request-cosign', 'segment-dormant-thrivein', 'segment-dormant-kretopia', 'segment-low-activity', 'segment-active'));

-- ── 5. The one shared audience query (20261216100000), plus the segment branch ──────────────────────────────────────────────────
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
  if p_template like 'segment-%' then perform public.segment__require_config(p_template); end if;   -- fails closed while a placeholder is empty
  -- Claims in the last 24 hours use up the daily cap, whatever became of them (a failed attempt may still have reached the person).
  v_left := greatest(v_cap - (select count(*) from public.fc_email_claims c where c.claimed_at >= now() - interval '24 hours')::int, 0);

  return query
  with seg as (select s.user_id, s.block from public.segment__audience(p_template) s   -- no row at all for the two older templates
  ), audience as (
    select p.user_id, p.username, lower(btrim(u.email)) as email,
           nullif(split_part(btrim(coalesce(p.full_name, '')), ' ', 1), '') as first_raw, seg.block
      from public.profiles p join auth.users u on u.id = p.user_id left join seg on seg.user_id = p.user_id
     where (p.onboarding_completed is true or p_template like 'segment-%') and coalesce(p.account_type, 'individual') = 'individual'
       and case when p_template like 'segment-%' then seg.user_id is not null else case p_template
             when 'fc-update-passport' then p.updated_at < now() - make_interval(days => v_stale)
             when 'fc-request-cosign' then exists (select 1 from public.credits c where c.user_id = p.user_id)
                  and not exists (select 1 from public.credits c join public.credit_evidence e on e.credit_id = c.id where c.user_id = p.user_id and e.kind = 'endorsement' and e.status = 'confirmed')
           end end
  ), judged as (
    select a.*,
      case
        when a.email is null or position('@' in a.email) < 2 then 'no_email'
        when exists (select 1 from public.suppressed_emails s where lower(s.email) = a.email) then 'suppressed'
        when exists (select 1 from public.email_unsubscribe_tokens t where lower(t.email) = a.email and t.used_at is not null) then 'unsubscribed'
        when exists (select 1 from public.notification_preferences n where n.user_id = a.user_id and (n.email_matches is false or n.email_messages is false or n.email_projects is false or n.email_opportunities is false)) then 'email_preferences_off'
        when a.block is not null then a.block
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
