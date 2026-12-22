-- REVIEW FILE: not applied anywhere. Bulk-email safeguards, slice 1: one shared "may this address receive a bulk email?" decision.
-- Legacy production backend: manual paste (merging to main deploys nothing there). This file SENDS NOTHING and enables nothing.
--
-- WHY: suppression, the unsubscribe token and the 30-day cap exist, but each sender re-implements them (or, for the direct-Resend functions,
-- does not). Before any new campaign there must be ONE decision that every bulk sender asks, at the moment of sending, not days earlier.
--
-- WHAT IT ADDS (all additive; no existing table, column or function is touched):
--   1. bulk_email_policy()                       : the numbers and the list of bulk templates, in one place. Status PROPOSED: nothing here is approved.
--   2. bulk_email_gate(email, template, msg_id)  : returns NULL when the send may go ahead, else the reason text:
--        no_email | suppressed | unsubscribed | email_preferences_off | recently_emailed.   A template that is not in the bulk list is never gated.
--        Service role only. It reads real addresses, so nobody signed in can call it.
--   3. bulk_email_record_optout(email, source)   : records an opt-out that arrived outside the link (someone replies "please stop" to the CEO's mail).
--        Writes suppressed_emails (reason 'unsubscribe') and marks the person's unsubscribe token used. Idempotent. Service role only.
--
-- OPT-OUT TIMING: an opt-out is final as soon as it is written, and the sender asks the gate immediately before each message goes out, so the lag
-- for anything not yet delivered is zero; 'optout_honour_max_hours' (48, the "two days" of the brief) is the stated upper bound, not a delay.
--
-- PLACEHOLDERS (listed under OPEN DECISIONS in docs/product/BULK_EMAIL_SAFEGUARDS.md; none is approved):
--   cap_days = 30                   PLACEHOLDER_BULK_CAP_DAYS: the existing re-engagement job's cooldown, reused so nothing new is invented.
--   honour_category_preferences     PLACEHOLDER: same rule the Founding Circle audience already applies (any email category switched off = no bulk mail).
--
-- PRECHECK (all must be true):
--   select to_regclass('public.suppressed_emails') is not null as suppressed, to_regclass('public.email_unsubscribe_tokens') is not null as tokens,
--          to_regclass('public.email_send_log') is not null as send_log, to_regclass('public.notification_preferences') is not null as prefs;       -- all true
--   select to_regprocedure('public.bulk_email_gate(text, text, text)') is null as not_yet_applied;                                                 -- true (re-pasting is safe either way)
--
-- POSTCHECK:
--   select proname from pg_proc where pronamespace = 'public'::regnamespace and proname like 'bulk_email%' order by 1;                              -- three rows
--   select grantee from information_schema.routine_privileges where routine_name in ('bulk_email_gate', 'bulk_email_record_optout') and grantee in ('anon', 'authenticated', 'public');   -- no rows
--   select public.bulk_email_gate('', 're-engagement', null);                                                                                       -- 'no_email'
--   select public.bulk_email_gate('anyone@example.invalid', 'welcome', null);                                                                       -- null (not a bulk template)
--
-- ROLLBACK (nothing else depends on these yet; the edge functions only call them when BULK_EMAIL_GATE is set to "on"):
--   drop function if exists public.bulk_email_record_optout(text, text), public.bulk_email_gate(text, text, text), public.bulk_email_policy();

-- ── 1. The policy ─────────────────────────────────────────────────────────────────────────────────────────────────────────────────
create or replace function public.bulk_email_policy() returns jsonb language sql immutable as $$
  select jsonb_build_object(
    'status', 'PROPOSED',
    'cap_days', 30,                       -- PLACEHOLDER_BULK_CAP_DAYS: at most one bulk email per person per 30 days, across all bulk templates
    'optout_honour_max_hours', 48,        -- the brief's "two days": the stated upper bound; in practice an opt-out applies to the very next message
    'honour_category_preferences', true,  -- PLACEHOLDER: a person who switched any email category off is not mailed in bulk (as the Founding Circle audience does)
    'bulk_templates', jsonb_build_array('re-engagement', 'fc-update-passport', 'fc-request-cosign', 'onboarding-reminder', 'day2-engagement'));
$$;

-- ── 2. The gate ───────────────────────────────────────────────────────────────────────────────────────────────────────────────────
-- NULL = go ahead. Otherwise the first reason that applies, in this order: nothing to send to, suppressed, unsubscribed, preferences, frequency.
create or replace function public.bulk_email_gate(p_email text, p_template text, p_message_id text default null) returns text
language plpgsql stable security definer set search_path = public, pg_temp as $$
declare
  pol jsonb := public.bulk_email_policy();
  v_email text := lower(btrim(coalesce(p_email, '')));
  v_cap int := (pol ->> 'cap_days')::int;
begin
  if not ((pol -> 'bulk_templates') ? coalesce(p_template, '')) then return null; end if;
  if position('@' in v_email) < 2 then return 'no_email'; end if;

  if exists (select 1 from public.suppressed_emails s where lower(s.email) = v_email) then return 'suppressed'; end if;
  if exists (select 1 from public.email_unsubscribe_tokens t where lower(t.email) = v_email and t.used_at is not null) then return 'unsubscribed'; end if;

  if (pol ->> 'honour_category_preferences')::boolean and exists (
       select 1 from auth.users u join public.notification_preferences n on n.user_id = u.id
        where lower(btrim(u.email)) = v_email
          and (n.email_matches is false or n.email_messages is false or n.email_projects is false or n.email_opportunities is false)) then
    return 'email_preferences_off';
  end if;

  -- The same message asking twice (a retry) must not count against itself, so its own log rows are left out.
  if exists (select 1 from public.email_send_log l
              where lower(l.recipient_email) = v_email
                and l.template_name in (select jsonb_array_elements_text(pol -> 'bulk_templates'))
                and l.status in ('sent', 'pending')
                and l.created_at >= now() - make_interval(days => v_cap)
                and (p_message_id is null or l.message_id is distinct from p_message_id)) then
    return 'recently_emailed';
  end if;
  return null;
end $$;
revoke all on function public.bulk_email_gate(text, text, text) from public, anon, authenticated, service_role;
grant execute on function public.bulk_email_gate(text, text, text) to service_role;

-- ── 3. An opt-out that did not come through the link ───────────────────────────────────────────────────────────────────────────────
create or replace function public.bulk_email_record_optout(p_email text, p_source text default 'manual') returns text
language plpgsql volatile security definer set search_path = public, pg_temp as $$
declare
  v_email text := lower(btrim(coalesce(p_email, '')));
  v_source text := left(coalesce(nullif(btrim(p_source), ''), 'manual'), 40);
begin
  if position('@' in v_email) < 2 then raise exception 'optout_bad_email: that is not an email address' using errcode = '22023'; end if;
  -- suppressed_emails is unique on email: an existing bounce or complaint is kept as it is, never downgraded to "unsubscribe".
  insert into public.suppressed_emails (email, reason, metadata)
  values (v_email, 'unsubscribe', jsonb_build_object('source', v_source, 'recorded_at', now()))
  on conflict (email) do nothing;
  update public.email_unsubscribe_tokens set used_at = coalesce(used_at, now()) where lower(email) = v_email;
  return 'suppressed';
end $$;
revoke all on function public.bulk_email_record_optout(text, text) from public, anon, authenticated, service_role;
grant execute on function public.bulk_email_record_optout(text, text) to service_role;
