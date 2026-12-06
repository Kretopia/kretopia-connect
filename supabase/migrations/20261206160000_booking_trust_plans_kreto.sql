-- Service booking, part 7: trust in the open, the free tier with a 30-day trial (billing stub only), and Kreto's booking tools.
-- Paste after part 6 (Studio). REVIEW FILE: not applied anywhere. Additive only.
-- Rollback: drop the triggers booking_plan_guard_*, then the functions and tables created here, and delete the three orch_tool_registry rows.
--
--   * Trust. The tables and rules exist since part 4 (a review only for work that happened and was invited; the client's consent to publish
--     is theirs and separate; a credit needs its own permission). This part adds the doors: the client writes a review or answers a credit
--     request from their own booking page, the professional publishes or hides, and the public sees only what is published, with a first
--     name and an initial.
--   * Plans. Every workspace is free unless it is on a 30-day trial or on "pro". A trial can be started once, ever. There is NO payment
--     here: "pro" can only be set by the service role (a stub for the billing step that does not exist yet). Limits live in a table so
--     they can be tuned without code; NULL means no limit. The numbers below are placeholders, not a decision.
--   * Kreto. Three tools are registered: two read/draft tools that run as the signed-in person, and two locked ones that exist so Kreto
--     can say plainly that confirming a payment and changing payment details are the professional's own acts.

-- ── the client's review ───────────────────────────────────────────────────────────────────────────────────────────────────
create or replace function public.booking_guest_submit_review(p_token text, p_owner uuid, p_project uuid, p_rating integer, p_body text, p_consent boolean)
returns jsonb language plpgsql security definer set search_path = public as $$
declare t record; p public.booking_projects%rowtype; v_body text;
begin
  select * into t from public.booking_guest_resolve(p_token, p_owner);
  select * into p from public.booking_projects where id = p_project and owner_id = p_owner and client_id = t.client_id;
  if not found then raise exception 'booking: project not found' using errcode = 'P0002'; end if;
  if p_rating is null or p_rating not between 1 and 5 then raise exception 'booking: bad review' using errcode = '22023'; end if;
  v_body := nullif(btrim(coalesce(p_body, '')), '');
  if v_body is not null and length(v_body) > 2000 then raise exception 'booking: bad review' using errcode = '22023'; end if;
  if exists (select 1 from public.booking_reviews where project_id = p_project) then raise exception 'booking: review_exists' using errcode = '23505'; end if;
  if not public.booking_guest_rate_hit('guest_review', t.client_id::text, 5, 3600) then return jsonb_build_object('ok', false, 'reason', 'rate_limited'); end if;
  -- the table's own guard decides whether this work can be reviewed yet (attended, delivered or closed, invited)
  insert into public.booking_reviews (owner_id, project_id, client_id, rating, body, consent_to_publish)
    values (p_owner, p_project, t.client_id, p_rating, v_body, coalesce(p_consent, false));
  perform public.booking_log(p_owner, p_project, null, 'client', 'review_submitted', '{}'::jsonb);
  return public.booking_guest_project_summary(p_owner, p_project);
end $$;

-- ── the client's answer to a credit request ("tattoo by X" on the professional's Passport) ───────────────────────────────────
-- Allowing is recorded once and is never reused for anything else. Declining withdraws the draft.
create or replace function public.booking_guest_credit_choice(p_token text, p_owner uuid, p_draft uuid, p_allow boolean)
returns jsonb language plpgsql security definer set search_path = public as $$
declare t record; d public.booking_credit_drafts%rowtype;
begin
  select * into t from public.booking_guest_resolve(p_token, p_owner);
  select * into d from public.booking_credit_drafts where id = p_draft and owner_id = p_owner and client_id = t.client_id;
  if not found then raise exception 'booking: credit draft not found' using errcode = 'P0002'; end if;
  if not public.booking_guest_rate_hit('guest_credit', t.client_id::text, 20, 3600) then return jsonb_build_object('ok', false, 'reason', 'rate_limited'); end if;
  if p_allow is true then
    perform public.booking_record_credit_permission(p_owner, p_draft);
  else
    if d.status <> 'draft' then raise exception 'booking: credit_not_open' using errcode = '23514'; end if;
    if d.permission_given_at is not null then raise exception 'booking: credit_not_open' using errcode = '23514'; end if;
    update public.booking_credit_drafts set status = 'withdrawn' where id = p_draft;
    perform public.booking_log(p_owner, d.project_id, null, 'client', 'credit_declined', '{}'::jsonb);
  end if;
  return public.booking_guest_project_summary(p_owner, d.project_id);
end $$;

-- ── what the public sees: published reviews only, first name and initial ──────────────────────────────────────────────────────
create or replace function public.booking_public_reviews(p_owner uuid) returns jsonb language sql stable security definer set search_path = public as $$
  select jsonb_build_object(
    'count', (select count(*) from public.booking_reviews r where r.owner_id = p_owner and r.status = 'published'),
    'average', (select round(avg(r.rating)::numeric, 1) from public.booking_reviews r where r.owner_id = p_owner and r.status = 'published'),
    'reviews', coalesce((select jsonb_agg(x order by x->>'published_at' desc) from (
        select jsonb_build_object('rating', r.rating, 'body', r.body, 'published_at', r.published_at,
                                  'name', nullif(btrim(split_part(btrim(c.display_name), ' ', 1) || case when position(' ' in btrim(c.display_name)) > 0 then ' ' || upper(left(btrim(substr(btrim(c.display_name), position(' ' in btrim(c.display_name)) + 1)), 1)) || '.' else '' end), '')) x
        from public.booking_reviews r join public.booking_clients c on c.id = r.client_id
        where r.owner_id = p_owner and r.status = 'published' order by r.published_at desc limit 20) q), '[]'::jsonb)) $$;

-- ── the professional's side ───────────────────────────────────────────────────────────────────────────────────────────────
create or replace function public.booking_owner_trust(p_owner uuid) returns jsonb language plpgsql stable security definer set search_path = public as $$
begin
  perform public.booking_assert_owner(p_owner);
  return jsonb_build_object(
    'reviews', coalesce((select jsonb_agg(jsonb_build_object('id', r.id, 'project_id', r.project_id, 'title', p.title, 'client_name', c.display_name, 'rating', r.rating, 'body', r.body,
                                                              'consent_to_publish', r.consent_to_publish, 'status', r.status, 'created_at', r.created_at, 'published_at', r.published_at) order by r.created_at desc)
                         from public.booking_reviews r join public.booking_projects p on p.id = r.project_id join public.booking_clients c on c.id = r.client_id where r.owner_id = p_owner), '[]'::jsonb),
    'credits', coalesce((select jsonb_agg(jsonb_build_object('id', d.id, 'project_id', d.project_id, 'title', p.title, 'client_name', c.display_name, 'caption', d.caption,
                                                             'allowed', d.permission_given_at is not null, 'status', d.status, 'created_at', d.created_at, 'published_at', d.published_at) order by d.created_at desc)
                         from public.booking_credit_drafts d join public.booking_projects p on p.id = d.project_id join public.booking_clients c on c.id = d.client_id where d.owner_id = p_owner), '[]'::jsonb),
    -- finished work that could still ask for a review or a credit
    'finished', coalesce((select jsonb_agg(jsonb_build_object('project_id', p.id, 'title', p.title, 'client_name', c.display_name, 'review_invited', p.review_invited_at is not null,
                                                               'has_review', exists (select 1 from public.booking_reviews r where r.project_id = p.id),
                                                               'has_credit', exists (select 1 from public.booking_credit_drafts d where d.project_id = p.id and d.status <> 'withdrawn')) order by p.updated_at desc)
                          from (select * from public.booking_projects where owner_id = p_owner and status in ('DELIVERED','CLOSED') order by updated_at desc limit 30) p
                          join public.booking_clients c on c.id = p.client_id), '[]'::jsonb));
end $$;

-- Publish needs the client's own consent; hiding is always possible and reversible.
create or replace function public.booking_owner_set_review_status(p_owner uuid, p_review uuid, p_status text) returns void language plpgsql security definer set search_path = public as $$
declare r public.booking_reviews%rowtype;
begin
  perform public.booking_assert_owner(p_owner);
  if p_status not in ('published', 'hidden') then raise exception 'booking: bad status' using errcode = '22023'; end if;
  select * into r from public.booking_reviews where id = p_review and owner_id = p_owner for update;
  if not found then raise exception 'booking: review not found' using errcode = 'P0002'; end if;
  if p_status = 'published' and not r.consent_to_publish then raise exception 'booking: review_consent_missing' using errcode = '23514'; end if;
  if r.status = p_status then return; end if;
  update public.booking_reviews set status = p_status, published_at = case when p_status = 'published' then now() else null end where id = p_review;
  perform public.booking_log(p_owner, r.project_id, null, 'owner', case p_status when 'published' then 'review_published' else 'review_hidden' end, '{}'::jsonb);
end $$;

create or replace function public.booking_owner_add_credit_draft(p_owner uuid, p_project uuid, p_caption text) returns uuid language plpgsql security definer set search_path = public as $$
declare p public.booking_projects%rowtype; v_id uuid;
begin
  perform public.booking_assert_owner(p_owner);
  select * into p from public.booking_projects where id = p_project and owner_id = p_owner;
  if not found then raise exception 'booking: project not found' using errcode = 'P0002'; end if;
  if p.status not in ('DELIVERED','CLOSED') then raise exception 'booking: review_not_allowed_yet' using errcode = '23514'; end if;
  if exists (select 1 from public.booking_credit_drafts where project_id = p_project and status <> 'withdrawn') then raise exception 'booking: credit_exists' using errcode = '23505'; end if;
  insert into public.booking_credit_drafts (owner_id, project_id, client_id, caption) values (p_owner, p_project, p.client_id, btrim(p_caption)) returning id into v_id;
  perform public.booking_log(p_owner, p_project, null, 'owner', 'credit_drafted', '{}'::jsonb);
  return v_id;
end $$;

-- ── plans: free, a 30-day trial, and "pro" (a stub: nothing is charged anywhere) ──────────────────────────────────────────────
create table if not exists public.booking_plan_limits (
  plan text primary key check (plan in ('free','trial','pro')),
  max_published_services integer check (max_published_services is null or max_published_services >= 0),
  max_new_projects_per_month integer check (max_new_projects_per_month is null or max_new_projects_per_month >= 0)
);
insert into public.booking_plan_limits (plan, max_published_services, max_new_projects_per_month) values ('free', 3, 20), ('trial', null, null), ('pro', null, null) on conflict (plan) do nothing;

create table if not exists public.booking_workspace_plans (
  owner_id uuid primary key references auth.users(id),
  plan text not null default 'free' check (plan in ('free','pro')),          -- 'trial' is not stored: it is "a trial that has not ended yet"
  trial_started_at timestamptz,
  trial_ends_at timestamptz,
  created_at timestamptz not null default now(),
  check ((trial_started_at is null) = (trial_ends_at is null))
);

create or replace function public.booking_effective_plan(p_owner uuid) returns text language sql stable security definer set search_path = public as $$
  select coalesce((select case when w.plan = 'pro' then 'pro' when w.trial_ends_at is not null and w.trial_ends_at > now() then 'trial' else 'free' end
                   from public.booking_workspace_plans w where w.owner_id = p_owner), 'free') $$;

create or replace function public.booking_plan_status(p_owner uuid) returns jsonb language plpgsql stable security definer set search_path = public as $$
declare w public.booking_workspace_plans%rowtype; v_plan text; l public.booking_plan_limits%rowtype;
begin
  perform public.booking_assert_owner(p_owner);
  select * into w from public.booking_workspace_plans where owner_id = p_owner;
  v_plan := public.booking_effective_plan(p_owner);
  select * into l from public.booking_plan_limits where plan = v_plan;
  return jsonb_build_object('plan', v_plan, 'trial_started_at', w.trial_started_at, 'trial_ends_at', w.trial_ends_at,
    'trial_days_left', case when v_plan = 'trial' then greatest(0, ceil(extract(epoch from (w.trial_ends_at - now())) / 86400)::int) end,
    'trial_available', w.trial_started_at is null and v_plan = 'free',
    'limits', jsonb_build_object('published_services', l.max_published_services, 'new_projects_per_month', l.max_new_projects_per_month),
    'usage', jsonb_build_object('published_services', (select count(*) from public.booking_services s where s.owner_id = p_owner and s.status = 'published'),
                                'new_projects_this_month', (select count(*) from public.booking_projects x where x.owner_id = p_owner and x.created_at >= date_trunc('month', now() at time zone 'Asia/Makassar') at time zone 'Asia/Makassar')));
end $$;

-- One trial per workspace, ever. Starting it takes no card and no payment.
create or replace function public.booking_start_trial(p_owner uuid) returns timestamptz language plpgsql security definer set search_path = public as $$
declare w public.booking_workspace_plans%rowtype; v_end timestamptz;
begin
  perform public.booking_assert_owner(p_owner);
  insert into public.booking_workspace_plans (owner_id) values (p_owner) on conflict (owner_id) do nothing;
  select * into w from public.booking_workspace_plans where owner_id = p_owner for update;
  if w.plan = 'pro' then raise exception 'booking: already_pro' using errcode = '23514'; end if;
  if w.trial_started_at is not null then raise exception 'booking: trial_already_used' using errcode = '23514'; end if;
  v_end := now() + interval '30 days';
  update public.booking_workspace_plans set trial_started_at = now(), trial_ends_at = v_end where owner_id = p_owner;
  perform public.booking_log(p_owner, null, null, 'owner', 'trial_started', '{}'::jsonb);
  return v_end;
end $$;

-- BILLING STUB. Nothing charges anyone: the service role (an admin, later a payment webhook) is the only one who can set it.
create or replace function public.booking_set_plan(p_owner uuid, p_plan text) returns void language plpgsql security definer set search_path = public as $$
begin
  if p_plan not in ('free','pro') then raise exception 'booking: bad plan' using errcode = '22023'; end if;
  insert into public.booking_workspace_plans (owner_id, plan) values (p_owner, p_plan) on conflict (owner_id) do update set plan = excluded.plan;
  perform public.booking_log(p_owner, null, null, 'system', 'plan_set_' || p_plan, '{}'::jsonb);
end $$;

-- The limits are enforced where the rows are made, so no door (guest, walk-in, quote, Studio) can go around them.
create or replace function public.booking_plan_guard_service() returns trigger language plpgsql security definer set search_path = public as $$
declare v_max integer;
begin
  if new.status <> 'published' or (tg_op = 'UPDATE' and old.status = 'published') then return new; end if;
  select max_published_services into v_max from public.booking_plan_limits where plan = public.booking_effective_plan(new.owner_id);
  if v_max is not null and (select count(*) from public.booking_services s where s.owner_id = new.owner_id and s.status = 'published' and s.id <> new.id) >= v_max then
    raise exception 'booking: plan_limit_services' using errcode = '23514';
  end if;
  return new;
end $$;
drop trigger if exists booking_plan_guard_service on public.booking_services;
create trigger booking_plan_guard_service before insert or update of status on public.booking_services for each row execute function public.booking_plan_guard_service();

create or replace function public.booking_plan_guard_project() returns trigger language plpgsql security definer set search_path = public as $$
declare v_max integer;
begin
  select max_new_projects_per_month into v_max from public.booking_plan_limits where plan = public.booking_effective_plan(new.owner_id);
  if v_max is not null and (select count(*) from public.booking_projects x where x.owner_id = new.owner_id and x.created_at >= date_trunc('month', now() at time zone 'Asia/Makassar') at time zone 'Asia/Makassar') >= v_max then
    raise exception 'booking: plan_limit_projects' using errcode = '23514';
  end if;
  return new;
end $$;
drop trigger if exists booking_plan_guard_project on public.booking_projects;
create trigger booking_plan_guard_project before insert on public.booking_projects for each row execute function public.booking_plan_guard_project();

alter table public.booking_plan_limits enable row level security;
alter table public.booking_workspace_plans enable row level security;
drop policy if exists booking_plans_owner_select on public.booking_workspace_plans;
create policy booking_plans_owner_select on public.booking_workspace_plans for select to authenticated using (owner_id = auth.uid());
revoke all on public.booking_plan_limits, public.booking_workspace_plans from public, anon, authenticated;
grant select on public.booking_workspace_plans to authenticated;
grant all on public.booking_plan_limits, public.booking_workspace_plans to service_role;

-- ── Kreto's booking tools ──────────────────────────────────────────────────────────────────────────────────────────────────
-- Two read/draft tools run as the signed-in person (the handler calls the same owner-checked functions the Studio uses). Two more are
-- LOCKED on purpose: they are visible to Kreto so it can explain, and run for nobody.
-- (guarded: the registry belongs to the Kreto backend; this part is skipped where it does not exist)
do $$
begin
  if to_regclass('public.orch_tool_registry') is not null then
    INSERT INTO public.orch_tool_registry (tool_name, agent_kind, description, risk_level, handler, args_schema) VALUES
      ('booking_attention_summary', 'client_followup', 'Summarise what needs attention in the person''s bookings: payments to check, new enquiries, sessions to close', 'safe_auto', 'kreto-booking-tools', '{"type":"object","properties":{}}'::jsonb),
      ('booking_draft_client_reply', 'client_followup', 'Prepare a private draft reply for one booking: a quote follow-up, a payment reminder or a reschedule note. It sends nothing', 'safe_auto', 'kreto-booking-tools', '{"type":"object","properties":{"project_id":{"type":"string"},"intent":{"type":"string","enum":["quote_followup","payment_reminder","reschedule"]}},"required":["project_id","intent"]}'::jsonb),
      ('booking_confirm_payment', 'payment', 'Confirm that a client''s payment arrived. Only the person can do this, after checking their own account', 'locked', 'kreto-booking-tools', '{"type":"object","properties":{"claim_id":{"type":"string"}},"required":["claim_id"]}'::jsonb),
      ('booking_change_payment_details', 'payment', 'Change where clients send money. Only the person can do this, in Payments', 'locked', 'kreto-booking-tools', '{"type":"object","properties":{}}'::jsonb)
    ON CONFLICT (tool_name) DO NOTHING;
  end if;
end $$;

-- ── access ───────────────────────────────────────────────────────────────────────────────────────────────────────────────
revoke all on function public.booking_guest_submit_review(text,uuid,uuid,integer,text,boolean), public.booking_guest_credit_choice(text,uuid,uuid,boolean), public.booking_public_reviews(uuid),
  public.booking_owner_trust(uuid), public.booking_owner_set_review_status(uuid,uuid,text), public.booking_owner_add_credit_draft(uuid,uuid,text),
  public.booking_effective_plan(uuid), public.booking_plan_status(uuid), public.booking_start_trial(uuid), public.booking_set_plan(uuid,text),
  public.booking_plan_guard_service(), public.booking_plan_guard_project() from public, anon, authenticated;
grant execute on function public.booking_guest_submit_review(text,uuid,uuid,integer,text,boolean), public.booking_guest_credit_choice(text,uuid,uuid,boolean), public.booking_public_reviews(uuid),
  public.booking_effective_plan(uuid), public.booking_set_plan(uuid,text) to service_role;
grant execute on function public.booking_owner_trust(uuid), public.booking_owner_set_review_status(uuid,uuid,text), public.booking_owner_add_credit_draft(uuid,uuid,text),
  public.booking_plan_status(uuid), public.booking_start_trial(uuid) to authenticated, service_role;
