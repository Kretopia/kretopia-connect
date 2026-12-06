-- REVIEW FILE: not applied anywhere. Step 5 of the service booking pilot: instrumentation and an admin metrics view.
-- Two parts. (1) The top of the funnel (a page was looked at, times were looked at, a code was asked for) happens before there is any project,
-- so it is counted per workspace per day in a tiny counter table, with no person, address or session in it. (2) One admin-only function reads
-- those counters and the existing append-only activity log and returns counts, never rows about a person.

create table if not exists public.booking_funnel_counts (
  owner_id uuid not null references auth.users(id),
  day date not null,
  event text not null check (event in ('services_viewed', 'slots_viewed', 'verification_started')),
  hits integer not null default 0 check (hits >= 0),
  primary key (owner_id, day, event)
);
alter table public.booking_funnel_counts enable row level security;
revoke all on public.booking_funnel_counts from public, anon, authenticated;

-- Service role only (the public endpoint calls it). The day is the Bali calendar day, like everything else in the pilot.
create or replace function public.booking_count_funnel(p_owner uuid, p_event text) returns void language sql security definer set search_path = public as $$
  insert into public.booking_funnel_counts (owner_id, day, event, hits) values (p_owner, (now() at time zone 'Asia/Makassar')::date, p_event, 1)
  on conflict (owner_id, day, event) do update set hits = public.booking_funnel_counts.hits + 1 $$;

-- Administrators only, checked against the same role table the rest of the product uses. Counts and medians only: no names, no emails, no ids.
create or replace function public.booking_admin_metrics(p_days integer default 30) returns jsonb language plpgsql stable security definer set search_path = public as $$
declare v_from timestamptz; v_funnel jsonb; v_events jsonb; v_payments jsonb; v_sources jsonb; v_plans jsonb; v_median numeric;
begin
  if auth.uid() is null or not exists (select 1 from public.user_roles where user_id = auth.uid() and role::text = 'admin') then
    raise exception 'booking: not allowed' using errcode = '42501';
  end if;
  if p_days is null or p_days < 1 or p_days > 365 then raise exception 'booking: bad range' using errcode = '22023'; end if;
  v_from := now() - make_interval(days => p_days);

  select coalesce(jsonb_object_agg(event, hits), '{}'::jsonb) into v_funnel from (
    select event, sum(hits)::int as hits from public.booking_funnel_counts where day >= (v_from at time zone 'Asia/Makassar')::date group by event) f;

  -- what people did, once per booking (or once per verified guest)
  select coalesce(jsonb_object_agg(event, n), '{}'::jsonb) into v_events from (
    select event, count(distinct coalesce(project_id::text, id::text))::int as n
    from public.booking_activity_events
    where created_at >= v_from and event in ('guest_verified', 'booking_requested', 'enquiry_sent', 'quote_sent', 'quote_accepted', 'booking_confirmed', 'session_completed', 'booking_no_show', 'booking_cancelled', 'slot_hold_expired', 'review_invited', 'review_submitted', 'trial_started')
    group by event) e;

  select jsonb_build_object(
    'claims_submitted', count(*), 'claims_confirmed', count(*) filter (where status = 'MERCHANT_CONFIRMED'), 'claims_rejected', count(*) filter (where status = 'REJECTED'),
    'claims_waiting', count(*) filter (where status = 'PENDING_REVIEW'), 'claims_with_exception', count(*) filter (where exception_reason is not null),
    'with_proof', count(*) filter (where proof_storage_path is not null)) into v_payments
  from public.booking_payment_claims where submitted_at >= v_from;

  -- how long a professional takes to confirm what a client asked for (a request to its confirmation), median in hours
  select round((percentile_cont(0.5) within group (order by extract(epoch from (c.at - r.at)) / 3600))::numeric, 1) into v_median from (
    select project_id, min(created_at) at from public.booking_activity_events where event in ('booking_requested', 'enquiry_sent') and created_at >= v_from group by project_id) r
    join (select project_id, min(created_at) at from public.booking_activity_events where event = 'booking_confirmed' group by project_id) c on c.project_id = r.project_id and c.at >= r.at;

  -- where bookings came from: only the sources guests agreed to share, as counts
  select coalesce(jsonb_agg(jsonb_build_object('source', source, 'bookings', n) order by n desc), '[]'::jsonb) into v_sources from (
    select coalesce(nullif(utm->>'utm_source', ''), nullif(referrer_host, ''), 'unknown') as source, count(*)::int as n
    from public.booking_attribution where created_at >= v_from group by 1 order by 2 desc limit 10) s;

  select jsonb_build_object('workspaces', count(*), 'pro', count(*) filter (where public.booking_effective_plan(owner_id) = 'pro'),
                            'trial', count(*) filter (where public.booking_effective_plan(owner_id) = 'trial'), 'free', count(*) filter (where public.booking_effective_plan(owner_id) = 'free')) into v_plans
  from (select distinct owner_id from public.booking_services) w;

  return jsonb_build_object('days', p_days, 'from', v_from, 'funnel', v_funnel, 'events', v_events, 'payments', v_payments, 'median_hours_to_confirm', v_median, 'sources', v_sources, 'plans', v_plans);
end $$;

revoke all on function public.booking_count_funnel(uuid, text), public.booking_admin_metrics(integer) from public, anon, authenticated;
grant execute on function public.booking_count_funnel(uuid, text) to service_role;
grant execute on function public.booking_admin_metrics(integer) to authenticated, service_role;
