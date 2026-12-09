-- REVIEW FILE: not applied anywhere. Founding Circle pilot, Step 8: PREPARE re-engagement emails to existing accounts. This file SENDS NOTHING.
-- Paste AFTER 20261209100000 (core) and 20261209110000 (review: fc__require_admin). Legacy backend: manual paste.
--
-- WHAT IT IS: one read-only function, fc_email_dry_run(template, limit), for an administrator. It answers "if we sent this template today, who would get it, and who
-- would not and why", applying the rules a real send must follow: suppression and unsubscribe, the person's own email preferences, a per-person frequency cap, a
-- one-time-per-template rule and a daily cap. It writes no row, enqueues nothing and calls no function. It shows MASKED addresses only (j***@e***.com): the sender
-- resolves real addresses itself, server-side, and never from this output.
--
-- WHAT IT IS NOT: a sender. There is no sender for these templates. A real send needs your explicit approval first (docs/product/FOUNDING_CIRCLE_EMAILS.md), and
-- must send exactly the rows this function marks would_send, through send-transactional-email (which re-checks suppression and unsubscribe itself).
--
-- THE NUMBERS are not Bible numbers; they are the existing re-engagement job's own limits (COOLDOWN_DAYS 30, DAILY_CAP 30; the job was stopped on 2026-06-15 after
-- 1,414 sends reached just 106 people). They live in fc__email_policy() and are PROPOSED until you approve them.
--
-- PRECHECK (all must be true; the function reads these existing tables):
--   select to_regclass('public.email_send_log') is not null as send_log, to_regclass('public.suppressed_emails') is not null as suppressed,
--          to_regclass('public.email_unsubscribe_tokens') is not null as tokens, to_regclass('public.notification_preferences') is not null as prefs,
--          to_regclass('public.credits') is not null as credits, to_regclass('public.credit_evidence') is not null as evidence,
--          to_regprocedure('public.fc__require_admin()') is not null as step2;
--   select column_name from information_schema.columns where table_schema = 'public' and table_name = 'profiles' and column_name in ('onboarding_completed', 'account_type', 'updated_at', 'full_name', 'username');   -- five rows
--
-- POSTCHECK:
--   select proname from pg_proc where proname in ('fc_email_dry_run', 'fc__email_policy') order by 1;   -- two rows
--   select public.fc__email_policy();                                                                    -- status PROPOSED
--   -- as an administrator:  select public.fc_email_dry_run('fc-update-passport', 20);                   -- totals and masked rows, nothing written
--
-- ROLLBACK:
--   drop function if exists public.fc_email_dry_run(text, int), public.fc__email_policy();

create or replace function public.fc__email_policy() returns jsonb language sql immutable as $$
  select jsonb_build_object(
    'status', 'PROPOSED',
    'cooldown_days', 30,             -- one email of the capped kinds per person per 30 days (the existing re-engagement job's COOLDOWN_DAYS)
    'daily_cap', 30,                 -- at most 30 people per day while the sender's reputation is rebuilt (the existing job's DAILY_CAP)
    'stale_profile_days', 30,        -- "update your Passport" only goes to Passports untouched this long
    'templates', jsonb_build_array('fc-update-passport', 'fc-request-cosign'),
    'capped_templates', jsonb_build_array('re-engagement', 'fc-update-passport', 'fc-request-cosign', 'onboarding-reminder', 'day2-engagement'));
$$;

create or replace function public.fc__mask_email(p_email text) returns text language sql immutable as $$
  select case when p_email is null or position('@' in p_email) < 2 then null
    else left(split_part(p_email, '@', 1), 1) || '***@' || left(split_part(p_email, '@', 2), 1) || '***' ||
         case when position('.' in split_part(p_email, '@', 2)) > 0 then '.' || regexp_replace(split_part(p_email, '@', 2), '^.*\.', '') else '' end end
$$;

create or replace function public.fc_email_dry_run(p_template text, p_limit int default 500) returns jsonb
language plpgsql stable security definer set search_path = public, pg_temp as $$
declare
  me uuid := public.fc__require_admin();
  pol jsonb := public.fc__email_policy();
  v_cool int := (pol ->> 'cooldown_days')::int;
  v_cap int := (pol ->> 'daily_cap')::int;
  v_stale int := (pol ->> 'stale_profile_days')::int;
  v_lim int := least(greatest(coalesce(p_limit, 500), 1), 2000);
  out jsonb;
begin
  if not ((pol -> 'templates') ? coalesce(p_template, '')) then
    raise exception 'fc_unknown_template: this preview covers only %', (select string_agg(t, ' and ') from jsonb_array_elements_text(pol -> 'templates') t) using errcode = '22023';
  end if;

  -- One read-only statement: nothing is written, queued or sent.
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
        when exists (select 1 from public.email_send_log l where lower(l.recipient_email) = a.email and l.template_name = p_template and l.status in ('sent', 'pending')) then 'already_sent_this'
        when exists (select 1 from public.email_send_log l where lower(l.recipient_email) = a.email and l.template_name in (select jsonb_array_elements_text(pol -> 'capped_templates')) and l.status in ('sent', 'pending') and l.created_at >= now() - make_interval(days => v_cool)) then 'recently_emailed'
      end as reason
    from audience a
  ), ranked as (
    select j.*, row_number() over (partition by (j.reason is null) order by j.user_id) as n from judged j
  ), final as (
    select r.user_id, r.username, r.email,
           case when r.first_raw ~* '^(new|test|user|creative|guest|anonymous|unknown)$' or length(r.first_raw) < 2 then null else r.first_raw end as first_name,
           case when r.reason is not null then 'excluded' when r.n <= v_cap then 'would_send' else 'over_daily_cap' end as decision,
           case when r.reason is null and r.n > v_cap then 'over_daily_cap' else r.reason end as reason,
           case when r.reason is not null then 2 when r.n <= v_cap then 0 else 1 end as sort_key
      from ranked r
  ), shown as (select * from final order by sort_key, user_id limit v_lim)
  select jsonb_build_object(
    'template', p_template, 'policy', pol, 'sends_nothing', true,
    'totals', jsonb_build_object(
      'audience', (select count(*) from final),
      'would_send', (select count(*) from final where decision = 'would_send'),
      'over_daily_cap', (select count(*) from final where decision = 'over_daily_cap'),
      'excluded', coalesce((select jsonb_object_agg(e.reason, e.c) from (select reason, count(*) as c from final where decision = 'excluded' group by reason) e), '{}'::jsonb)),
    'truncated', (select count(*) from final) > v_lim,
    'rows', coalesce((select jsonb_agg(jsonb_build_object('user_id', s.user_id, 'username', s.username, 'first_name', s.first_name,
                'email_masked', public.fc__mask_email(s.email), 'decision', s.decision, 'reason', s.reason) order by s.sort_key, s.user_id) from shown s), '[]'::jsonb))
  into out;
  return out;
end $$;

revoke all on function public.fc__email_policy(), public.fc__mask_email(text), public.fc_email_dry_run(text, int) from public, anon, authenticated, service_role;
grant execute on function public.fc_email_dry_run(text, int) to authenticated;
