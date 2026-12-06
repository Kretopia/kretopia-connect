-- Service booking, part 5: guest access (a client with no account books, then comes back to their booking). Paste after part 4.
-- REVIEW FILE: not applied anywhere. Additive only. Rollback: drop the functions and tables this file creates (reverse order).
--
-- A guest never touches a table. The public edge function (service role) calls the functions below; each one holds the rules, so nothing
-- depends on the caller remembering them:
--   * an email challenge (a salted, hashed 6-digit code: 5 tries, 10 minutes) proves the guest owns the address they gave;
--   * a verified guest gets a scoped token (only its SHA-256 hash is stored): bound to ONE workspace and ONE client, expiring, revocable;
--   * every refusal about a token is the same "token_invalid", so a token's existence is never revealed;
--   * rate buckets are atomic; refusals that must keep their counter are RETURNED as data (an exception would roll the counter back);
--   * only slots that booking_public_slots lists can be booked; the database rechecks them at hold time (exclusion constraint);
--   * a guest has at most 2 holds, 5 open bookings and 3 open enquiries; the same idempotency key is always the same booking;
--   * attribution (utm, referrer host) is stored only when the guest consented, and holds no personal data.

create or replace function public.booking_hash(p_text text) returns text language sql immutable as $$
  select encode(sha256(convert_to(coalesce(p_text, ''), 'UTF8')), 'hex') $$;

create table if not exists public.booking_guest_challenges (
  id uuid primary key default gen_random_uuid(),
  owner_id uuid not null references auth.users(id),
  email text not null check (email = lower(btrim(email)) and length(email) <= 254),
  display_name text not null check (length(btrim(display_name)) between 1 and 120),
  salt text not null,
  code_hash text not null,
  attempts integer not null default 0,
  expires_at timestamptz not null,
  consumed_at timestamptz,
  created_at timestamptz not null default now()
);
create index if not exists booking_guest_challenges_email on public.booking_guest_challenges (owner_id, email, created_at desc);

create table if not exists public.booking_guest_tokens (
  id uuid primary key default gen_random_uuid(),
  owner_id uuid not null references auth.users(id),
  client_id uuid not null references public.booking_clients(id),
  token_hash text not null unique,
  expires_at timestamptz not null,
  revoked_at timestamptz,
  last_used_at timestamptz,
  created_at timestamptz not null default now()
);
create index if not exists booking_guest_tokens_client on public.booking_guest_tokens (client_id);

create table if not exists public.booking_guest_rate (
  scope text not null,
  key text not null,
  bucket timestamptz not null,
  hits integer not null default 0,
  primary key (scope, key, bucket)
);

create table if not exists public.booking_attribution (
  project_id uuid primary key references public.booking_projects(id),
  owner_id uuid not null references auth.users(id),
  utm jsonb not null default '{}'::jsonb check (jsonb_typeof(utm) = 'object' and pg_column_size(utm) <= 1024),
  referrer_host text check (referrer_host is null or length(referrer_host) <= 120),
  created_at timestamptz not null default now()
);

-- One atomic counter per scope/key/window. TRUE while the caller is within the limit.
create or replace function public.booking_guest_rate_hit(p_scope text, p_key text, p_limit integer, p_window_seconds integer default 3600)
returns boolean language plpgsql security definer set search_path = public as $$
declare v_bucket timestamptz; v_hits integer;
begin
  if p_limit < 1 or p_window_seconds < 10 then raise exception 'booking: bad limiter' using errcode = '22023'; end if;
  v_bucket := to_timestamp(floor(extract(epoch from now()) / p_window_seconds) * p_window_seconds);
  insert into public.booking_guest_rate (scope, key, bucket, hits) values (p_scope, p_key, v_bucket, 1)
    on conflict (scope, key, bucket) do update set hits = public.booking_guest_rate.hits + 1
    returning hits into v_hits;
  return v_hits <= p_limit;
end $$;

-- Housekeeping for the server job: spent challenges, old buckets, long-dead tokens.
create or replace function public.booking_guest_cleanup() returns integer language plpgsql security definer set search_path = public as $$
declare n integer := 0; k integer;
begin
  delete from public.booking_guest_challenges where expires_at < now() - interval '1 day'; get diagnostics k = row_count; n := n + k;
  delete from public.booking_guest_rate where bucket < now() - interval '2 days'; get diagnostics k = row_count; n := n + k;
  delete from public.booking_guest_tokens where expires_at < now() - interval '30 days' or revoked_at < now() - interval '30 days'; get diagnostics k = row_count; n := n + k;
  return n;
end $$;

-- ── the public catalog ───────────────────────────────────────────────────────────────────────────────────────────────
-- Published services only, as of their published version. "bookable" is true only when the service can really be delivered online:
-- a quote service always (it is an enquiry); a fixed one needs an open resource with hours, and, when it asks for a deposit, a payment destination.
create or replace function public.booking_public_services(p_owner uuid) returns jsonb language sql stable security definer set search_path = public as $$
  select coalesce(jsonb_agg(jsonb_build_object(
    'slug', s.slug, 'vertical', s.vertical, 'kind', s.kind, 'title', v.title, 'description', v.description, 'duration_minutes', v.duration_minutes,
    'price_idr', v.price_idr, 'price_is_from', v.price_is_from, 'deposit_idr', v.deposit_idr, 'cancellation_policy', v.cancellation_policy, 'hold_minutes', v.hold_minutes,
    'template', v.template, 'version_id', v.id, 'version', v.version,
    'resources', coalesce((select jsonb_agg(jsonb_build_object('id', r.id, 'name', r.name, 'time_zone', r.timezone) order by r.name)
                           from public.booking_resources r where r.owner_id = s.owner_id and r.active
                             and exists (select 1 from public.booking_availability_rules a where a.resource_id = r.id and a.active)), '[]'::jsonb),
    'bookable', (s.kind = 'quote') or (
        exists (select 1 from public.booking_resources r where r.owner_id = s.owner_id and r.active and exists (select 1 from public.booking_availability_rules a where a.resource_id = r.id and a.active))
        and (v.deposit_idr = 0 or exists (select 1 from public.booking_payment_destinations d where d.owner_id = s.owner_id and d.superseded_at is null)))
  ) order by v.title), '[]'::jsonb)
  from public.booking_services s join public.booking_service_versions v on v.id = s.published_version_id
  where s.owner_id = p_owner and s.status = 'published' $$;

-- Free starts for a fixed service: the resource's own local day, a 30-minute grid, nothing that starts within two hours, nothing that
-- touches another booking (buffers on both sides). A hold whose time has run out does not block, even before the server job sweeps it.
create or replace function public.booking_public_slots(p_owner uuid, p_slug text, p_from date, p_to date)
returns table (resource_id uuid, resource_name text, start_at timestamptz, end_at timestamptz, time_zone text)
language plpgsql stable security definer set search_path = public as $$
#variable_conflict use_column
declare svc public.booking_services%rowtype; v public.booking_service_versions%rowtype;
begin
  if p_from is null or p_to is null or p_to < p_from or p_to - p_from > 31 then raise exception 'booking: bad date range' using errcode = '22023'; end if;
  select * into svc from public.booking_services where owner_id = p_owner and slug = p_slug and status = 'published';
  if not found then raise exception 'booking: service not found' using errcode = 'P0002'; end if;
  if svc.kind <> 'fixed' then raise exception 'booking: service_needs_quote' using errcode = '23514'; end if;
  select * into v from public.booking_service_versions where id = svc.published_version_id;
  return query
    select q.rid, q.rname, q.st, q.st + make_interval(mins => v.duration_minutes), q.tz
    from (
      select distinct r.id as rid, r.name as rname, r.timezone as tz,
             ((d.d + make_interval(mins => m.m)) at time zone r.timezone) as st
      from public.booking_resources r
      cross join generate_series(p_from::timestamp, p_to::timestamp, interval '1 day') as d(d)
      join public.booking_availability_rules ru on ru.resource_id = r.id and ru.active and ru.weekday = extract(dow from d.d)::int
      cross join lateral generate_series(ru.start_minute, ru.end_minute - v.duration_minutes, 30) as m(m)
      where r.owner_id = p_owner and r.active
    ) q
    where q.st >= now() + interval '120 minutes'
      and not exists (
        select 1 from public.booking_sessions x
        where x.resource_id = q.rid and x.status in ('HELD', 'CONFIRMED')
          and x.occupied && tstzrange(q.st - make_interval(mins => v.buffer_before_minutes), q.st + make_interval(mins => v.duration_minutes + v.buffer_after_minutes), '[)')
          and not (x.status = 'HELD' and not exists (select 1 from public.booking_holds h where h.session_id = x.id and h.status = 'active' and h.expires_at > now())))
    order by q.st, q.rname;
end $$;

-- ── proving an email address ────────────────────────────────────────────────────────────────────────────────────────────
-- Returns {ok, challenge_id, expires_in_seconds} or {ok:false, reason}. A refusal is RETURNED, never raised, so the counters survive it.
create or replace function public.booking_guest_start_challenge(p_owner uuid, p_email text, p_name text, p_code text, p_ip_key text)
returns jsonb language plpgsql security definer set search_path = public as $$
declare v_email text := lower(btrim(coalesce(p_email, ''))); v_name text := btrim(coalesce(p_name, '')); v_salt text; v_id uuid;
begin
  if v_email = '' or length(v_email) > 254 or v_email !~ '^[^@\s]+@[^@\s]+\.[^@\s]+$' then return jsonb_build_object('ok', false, 'reason', 'bad_email'); end if;
  if v_name = '' or length(v_name) > 120 then return jsonb_build_object('ok', false, 'reason', 'bad_name'); end if;
  if p_code is null or p_code !~ '^\d{6}$' then raise exception 'booking: bad code' using errcode = '22023'; end if;
  if not exists (select 1 from public.booking_services where owner_id = p_owner and status = 'published') then return jsonb_build_object('ok', false, 'reason', 'not_found'); end if;
  if not public.booking_guest_rate_hit('otp_email', public.booking_hash(p_owner::text || v_email), 5, 3600)
     or not public.booking_guest_rate_hit('otp_ip', public.booking_hash(coalesce(p_ip_key, 'unknown')), 20, 3600)
     or not public.booking_guest_rate_hit('otp_owner', p_owner::text, 300, 3600) then
    return jsonb_build_object('ok', false, 'reason', 'rate_limited');
  end if;
  update public.booking_guest_challenges set consumed_at = now() where owner_id = p_owner and email = v_email and consumed_at is null;   -- one live code per address
  v_salt := gen_random_uuid()::text;
  insert into public.booking_guest_challenges (owner_id, email, display_name, salt, code_hash, expires_at)
    values (p_owner, v_email, v_name, v_salt, public.booking_hash(v_salt || ':' || p_code), now() + interval '10 minutes') returning id into v_id;
  return jsonb_build_object('ok', true, 'challenge_id', v_id, 'expires_in_seconds', 600);
end $$;

-- Checks the code; on success the client exists (one per email inside this workspace) and the token (already hashed by the caller's secure
-- random source, only its hash is stored here) is created. Wrong codes count; five wrong codes end the challenge.
create or replace function public.booking_guest_verify(p_owner uuid, p_challenge uuid, p_code text, p_token text, p_ttl_minutes integer default 1440)
returns jsonb language plpgsql security definer set search_path = public as $$
declare c public.booking_guest_challenges%rowtype; v_client uuid; v_exp timestamptz;
begin
  if p_token is null or length(p_token) < 32 or length(p_token) > 200 then raise exception 'booking: bad token' using errcode = '22023'; end if;
  select * into c from public.booking_guest_challenges where id = p_challenge and owner_id = p_owner for update;
  if not found or c.consumed_at is not null then return jsonb_build_object('ok', false, 'reason', 'code_invalid'); end if;
  if c.expires_at <= now() then return jsonb_build_object('ok', false, 'reason', 'challenge_expired'); end if;
  if c.attempts >= 5 then return jsonb_build_object('ok', false, 'reason', 'too_many_attempts'); end if;
  if p_code is null or public.booking_hash(c.salt || ':' || btrim(p_code)) <> c.code_hash then
    update public.booking_guest_challenges set attempts = attempts + 1 where id = c.id;
    return jsonb_build_object('ok', false, 'reason', case when c.attempts + 1 >= 5 then 'too_many_attempts' else 'code_invalid' end);
  end if;
  update public.booking_guest_challenges set consumed_at = now() where id = c.id;
  insert into public.booking_clients (owner_id, display_name, email, email_verified_at) values (p_owner, c.display_name, c.email, now())
    on conflict (owner_id, email) where email is not null do update set email_verified_at = coalesce(public.booking_clients.email_verified_at, now()), updated_at = now()
    returning id into v_client;
  -- a client keeps at most ten live sessions: the oldest ones end
  update public.booking_guest_tokens set revoked_at = now() where id in (
    select id from public.booking_guest_tokens where client_id = v_client and revoked_at is null and expires_at > now() order by created_at desc offset 9);
  v_exp := now() + make_interval(mins => greatest(least(coalesce(p_ttl_minutes, 1440), 10080), 5));
  insert into public.booking_guest_tokens (owner_id, client_id, token_hash, expires_at) values (p_owner, v_client, public.booking_hash(p_token), v_exp);
  perform public.booking_log(p_owner, null, null, 'client', 'guest_verified', '{}'::jsonb);
  return jsonb_build_object('ok', true, 'client_id', v_client, 'expires_at', v_exp);
end $$;

create or replace function public.booking_guest_resolve(p_token text, p_owner uuid, out token_id uuid, out client_id uuid)
language plpgsql security definer set search_path = public as $$
begin
  if p_token is null or length(p_token) < 32 or length(p_token) > 200 then raise exception 'booking: token_invalid' using errcode = '28000'; end if;
  select t.id, t.client_id into token_id, client_id from public.booking_guest_tokens t
    where t.token_hash = public.booking_hash(p_token) and t.owner_id = p_owner and t.revoked_at is null and t.expires_at > now();
  if token_id is null then raise exception 'booking: token_invalid' using errcode = '28000'; end if;
  update public.booking_guest_tokens set last_used_at = now() where id = token_id and (last_used_at is null or last_used_at < now() - interval '1 minute');
end $$;

-- A guest signs out: their own token ends. Unknown tokens are not an error (nothing is revealed).
create or replace function public.booking_guest_revoke_self(p_owner uuid, p_token text) returns void language sql security definer set search_path = public as $$
  update public.booking_guest_tokens set revoked_at = now() where owner_id = p_owner and token_hash = public.booking_hash(p_token) and revoked_at is null $$;

-- The professional ends one guest session from their own side.
create or replace function public.booking_guest_revoke(p_owner uuid, p_token_id uuid) returns void language plpgsql security definer set search_path = public as $$
begin
  perform public.booking_assert_owner(p_owner);
  update public.booking_guest_tokens set revoked_at = now() where id = p_token_id and owner_id = p_owner and revoked_at is null;
  perform public.booking_log(p_owner, null, null, 'owner', 'guest_session_revoked', '{}'::jsonb);
end $$;

-- ── what a guest sees of one booking ────────────────────────────────────────────────────────────────────────────────────
create or replace function public.booking_guest_project_summary(p_owner uuid, p_project uuid) returns jsonb language sql stable security definer set search_path = public as $$
  select jsonb_build_object(
    'project_id', p.id, 'title', p.title, 'kind', p.kind, 'status', p.status, 'total_idr', p.total_idr, 'deposit_due_idr', p.deposit_due_idr,
    'service_slug', (select slug from public.booking_services where id = p.service_id),
    'sessions', coalesce((select jsonb_agg(jsonb_build_object('id', s.id, 'status', s.status, 'start_at', s.start_at, 'end_at', s.end_at, 'time_zone', s.time_zone) order by s.start_at)
                          from public.booking_sessions s where s.project_id = p.id and s.status <> 'PROPOSED'), '[]'::jsonb),
    'hold_expires_at', (select min(h.expires_at) from public.booking_holds h join public.booking_sessions s on s.id = h.session_id where s.project_id = p.id and h.status = 'active'),
    -- trust: may this client be asked for a review, what became of it, and which credits are waiting for their yes or no
    'review', jsonb_build_object('invited', p.review_invited_at is not null,
                                 'submitted', (select jsonb_build_object('rating', rv.rating, 'status', rv.status, 'consent_to_publish', rv.consent_to_publish) from public.booking_reviews rv where rv.project_id = p.id)),
    'credit_requests', coalesce((select jsonb_agg(jsonb_build_object('id', c.id, 'caption', c.caption, 'allowed', c.permission_given_at is not null) order by c.created_at)
                                 from public.booking_credit_drafts c where c.project_id = p.id and c.status <> 'withdrawn'), '[]'::jsonb),
    'open_quote', (select jsonb_build_object('id', q.id, 'version', q.version, 'amount_idr', q.amount_idr, 'deposit_idr', q.deposit_idr, 'scope_summary', q.scope_summary, 'line_items', q.line_items,
                                              'policy', q.policy_snapshot, 'valid_until', q.valid_until,
                                              'proposed_start_at', ps.start_at, 'proposed_end_at', ps.end_at, 'time_zone', ps.time_zone)
                   from public.booking_quote_versions q left join public.booking_sessions ps on ps.id = q.proposed_session_id
                   where q.project_id = p.id and q.status = 'sent' and q.valid_until > now() order by q.version desc limit 1),
    'payment_requests', coalesce((select jsonb_agg(jsonb_build_object('id', r.id, 'kind', r.kind, 'amount_idr', r.amount_idr, 'status', r.status, 'due_at', r.due_at,
                                    'destination', case when r.status in ('DUE','PENDING_REVIEW') then jsonb_build_object('merchant_name', d.merchant_name, 'qris_storage_path', d.qris_storage_path,
                                                   'bank_name', d.bank_name, 'account_name', d.account_name, 'account_number', d.account_number) end,
                                    -- the client's latest claim on this request and what became of it (the merchant's reason is written for the client to read)
                                    'claim', (select jsonb_build_object('status', k.status, 'submitted_at', k.submitted_at, 'claimed_idr', k.claimed_amount_idr, 'confirmed_idr', k.confirmed_amount_idr,
                                                                        'rejection_reason', case when k.status = 'REJECTED' then k.rejection_reason end)
                                              from public.booking_payment_claims k where k.request_id = r.id order by k.submitted_at desc limit 1)) order by r.created_at)
                                  from public.booking_payment_requests r join public.booking_payment_destinations d on d.id = r.destination_version_id
                                  where r.project_id = p.id and r.status <> 'CANCELLED'), '[]'::jsonb))
  from public.booking_projects p where p.id = p_project and p.owner_id = p_owner $$;

create or replace function public.booking_guest_portal(p_token text, p_owner uuid) returns jsonb language plpgsql security definer set search_path = public as $$
declare t record; v_name text;
begin
  select * into t from public.booking_guest_resolve(p_token, p_owner);
  select display_name into v_name from public.booking_clients where id = t.client_id;
  return jsonb_build_object('client_name', v_name, 'projects', coalesce((
    select jsonb_agg(public.booking_guest_project_summary(p_owner, x.id) order by x.created_at desc)
    from (select id, created_at from public.booking_projects where owner_id = p_owner and client_id = t.client_id order by created_at desc limit 20) x), '[]'::jsonb));
end $$;

-- ── booking a fixed-price service ───────────────────────────────────────────────────────────────────────────────────────
-- The slot must be one the catalog offers right now. The project, the held slot and the deposit request are created together: either all of
-- them exist or none (a lost race leaves nothing behind). The price, deposit and policy are those of the version the guest saw.
create or replace function public.booking_guest_create_fixed(p_token text, p_owner uuid, p_slug text, p_resource uuid, p_start timestamptz, p_policy_ack boolean, p_idem text, p_note text default null)
returns jsonb language plpgsql security definer set search_path = public as $$
declare t record; svc public.booking_services%rowtype; v public.booking_service_versions%rowtype; v_existing record; v_tz text; v_day date; v_proj uuid; v_sess uuid; v_hold uuid; v_exp timestamptz;
begin
  select * into t from public.booking_guest_resolve(p_token, p_owner);
  if p_idem is null or length(p_idem) < 8 or length(p_idem) > 120 then raise exception 'booking: idempotency key required' using errcode = '22023'; end if;
  select id, client_id into v_existing from public.booking_projects where owner_id = p_owner and idempotency_key = p_idem;
  if v_existing.id is not null then
    if v_existing.client_id <> t.client_id then raise exception 'booking: idempotency key in use' using errcode = '23505'; end if;
    return public.booking_guest_project_summary(p_owner, v_existing.id);
  end if;
  select * into svc from public.booking_services where owner_id = p_owner and slug = p_slug and status = 'published';
  if not found then raise exception 'booking: service not found' using errcode = 'P0002'; end if;
  if svc.kind <> 'fixed' then raise exception 'booking: service_needs_quote' using errcode = '23514'; end if;
  if p_policy_ack is not true then raise exception 'booking: policy_not_accepted' using errcode = '23514'; end if;
  select * into v from public.booking_service_versions where id = svc.published_version_id;
  if v.deposit_idr > 0 and not exists (select 1 from public.booking_payment_destinations d where d.owner_id = p_owner and d.superseded_at is null) then
    raise exception 'booking: no_payment_destination' using errcode = '23514'; end if;
  perform public.booking_expire_holds();
  if (select count(*) from public.booking_holds h join public.booking_sessions s on s.id = h.session_id join public.booking_projects p on p.id = s.project_id
      where h.status = 'active' and p.client_id = t.client_id and p.owner_id = p_owner) >= 2 then raise exception 'booking: too_many_holds' using errcode = '53400'; end if;
  if (select count(*) from public.booking_projects where owner_id = p_owner and client_id = t.client_id and status in ('REQUESTED','QUOTED','ACCEPTED','DEPOSIT_DUE')) >= 5 then
    raise exception 'booking: too_many_open_bookings' using errcode = '53400'; end if;
  select timezone into v_tz from public.booking_resources where id = p_resource and owner_id = p_owner and active;
  if v_tz is null or p_start is null then raise exception 'booking: slot_not_offered' using errcode = '23514'; end if;
  v_day := (p_start at time zone v_tz)::date;
  if not exists (select 1 from public.booking_public_slots(p_owner, p_slug, v_day - 1, v_day + 1) s where s.resource_id = p_resource and s.start_at = p_start) then
    raise exception 'booking: slot_not_offered' using errcode = '23514'; end if;
  insert into public.booking_projects (owner_id, client_id, service_id, service_version_id, kind, title, scope, source, idempotency_key)
    values (p_owner, t.client_id, svc.id, v.id, 'fixed', v.title, jsonb_build_object('note', left(coalesce(p_note, ''), 500)), 'own_link', p_idem) returning id into v_proj;
  update public.booking_projects set total_idr = v.price_idr, deposit_due_idr = v.deposit_idr, policy_accepted_at = now(), policy_snapshot = v.cancellation_policy where id = v_proj;
  update public.booking_projects set status = 'ACCEPTED' where id = v_proj;
  v_sess := public.booking_propose_session(p_owner, v_proj, p_resource, p_start, p_start + make_interval(mins => v.duration_minutes), v.buffer_before_minutes, v.buffer_after_minutes);
  v_hold := public.booking_hold_session(p_owner, v_sess, v.hold_minutes);
  select expires_at into v_exp from public.booking_holds where id = v_hold;
  if v.deposit_idr > 0 then perform public.booking_create_payment_request(p_owner, v_proj, 'deposit', v.deposit_idr, v_exp); end if;
  perform public.booking_log(p_owner, v_proj, v_sess, 'client', 'booking_requested', jsonb_build_object('kind', 'fixed'));
  return public.booking_guest_project_summary(p_owner, v_proj);
end $$;

-- Custom commission: an enquiry only. No slot, no money; the owner answers with a quote. References are links, never uploads here.
create or replace function public.booking_guest_create_enquiry(p_token text, p_owner uuid, p_slug text, p_answers jsonb, p_references text[], p_preferred_dates date[], p_idem text)
returns jsonb language plpgsql security definer set search_path = public as $$
declare t record; svc public.booking_services%rowtype; v public.booking_service_versions%rowtype; v_existing record; v_proj uuid;
begin
  select * into t from public.booking_guest_resolve(p_token, p_owner);
  if p_idem is null or length(p_idem) < 8 or length(p_idem) > 120 then raise exception 'booking: idempotency key required' using errcode = '22023'; end if;
  select id, client_id into v_existing from public.booking_projects where owner_id = p_owner and idempotency_key = p_idem;
  if v_existing.id is not null then
    if v_existing.client_id <> t.client_id then raise exception 'booking: idempotency key in use' using errcode = '23505'; end if;
    return public.booking_guest_project_summary(p_owner, v_existing.id);
  end if;
  select * into svc from public.booking_services where owner_id = p_owner and slug = p_slug and status = 'published';
  if not found then raise exception 'booking: service not found' using errcode = 'P0002'; end if;
  if svc.kind <> 'quote' then raise exception 'booking: service_is_fixed_price' using errcode = '23514'; end if;
  if p_answers is null or jsonb_typeof(p_answers) <> 'object' or pg_column_size(p_answers) > 6000 then raise exception 'booking: bad answers' using errcode = '22023'; end if;
  if coalesce(array_length(p_references, 1), 0) > 5 or coalesce(array_length(p_preferred_dates, 1), 0) > 5 then raise exception 'booking: too many items' using errcode = '22023'; end if;
  if exists (select 1 from unnest(coalesce(p_references, '{}')) r where r !~ '^https://' or length(r) > 500) then raise exception 'booking: bad reference link' using errcode = '22023'; end if;
  if (select count(*) from public.booking_projects where owner_id = p_owner and client_id = t.client_id and kind = 'quote' and status = 'REQUESTED') >= 3 then
    raise exception 'booking: too_many_open_bookings' using errcode = '53400'; end if;
  select * into v from public.booking_service_versions where id = svc.published_version_id;
  insert into public.booking_projects (owner_id, client_id, service_id, service_version_id, kind, title, scope, source, idempotency_key)
    values (p_owner, t.client_id, svc.id, v.id, 'quote', v.title,
            jsonb_build_object('answers', p_answers, 'references', to_jsonb(coalesce(p_references, '{}')), 'preferred_dates', to_jsonb(coalesce(p_preferred_dates, '{}'))), 'own_link', p_idem) returning id into v_proj;
  perform public.booking_log(p_owner, v_proj, null, 'client', 'enquiry_sent', '{}'::jsonb);
  return public.booking_guest_project_summary(p_owner, v_proj);
end $$;

-- The hold ran out (or was never made): choose another time for the same booking. The old deposit request stays; it is now due when the new hold ends.
create or replace function public.booking_guest_new_slot(p_token text, p_owner uuid, p_project uuid, p_resource uuid, p_start timestamptz)
returns jsonb language plpgsql security definer set search_path = public as $$
declare t record; p public.booking_projects%rowtype; svc public.booking_services%rowtype; v public.booking_service_versions%rowtype; v_tz text; v_day date; v_sess uuid; v_hold uuid; v_exp timestamptz;
begin
  select * into t from public.booking_guest_resolve(p_token, p_owner);
  perform public.booking_expire_holds();
  select * into p from public.booking_projects where id = p_project and owner_id = p_owner and client_id = t.client_id for update;
  if not found then raise exception 'booking: project not found' using errcode = 'P0002'; end if;
  if p.kind <> 'fixed' or p.status not in ('ACCEPTED', 'DEPOSIT_DUE') then raise exception 'booking: project_not_open' using errcode = '23514'; end if;
  if exists (select 1 from public.booking_sessions s where s.project_id = p.id and s.status in ('HELD', 'CONFIRMED')) then raise exception 'booking: session_already_active' using errcode = '23514'; end if;
  select * into svc from public.booking_services where id = p.service_id;
  select * into v from public.booking_service_versions where id = p.service_version_id;
  select timezone into v_tz from public.booking_resources where id = p_resource and owner_id = p_owner and active;
  if v_tz is null or p_start is null then raise exception 'booking: slot_not_offered' using errcode = '23514'; end if;
  v_day := (p_start at time zone v_tz)::date;
  if svc.status <> 'published' or not exists (select 1 from public.booking_public_slots(p_owner, svc.slug, v_day - 1, v_day + 1) s where s.resource_id = p_resource and s.start_at = p_start) then
    raise exception 'booking: slot_not_offered' using errcode = '23514'; end if;
  if (select count(*) from public.booking_holds h join public.booking_sessions s on s.id = h.session_id join public.booking_projects pp on pp.id = s.project_id
      where h.status = 'active' and pp.client_id = t.client_id and pp.owner_id = p_owner) >= 2 then raise exception 'booking: too_many_holds' using errcode = '53400'; end if;
  v_sess := public.booking_propose_session(p_owner, p.id, p_resource, p_start, p_start + make_interval(mins => v.duration_minutes), v.buffer_before_minutes, v.buffer_after_minutes);
  v_hold := public.booking_hold_session(p_owner, v_sess, v.hold_minutes);
  select expires_at into v_exp from public.booking_holds where id = v_hold;
  update public.booking_payment_requests set due_at = v_exp where project_id = p.id and status in ('DUE', 'PENDING_REVIEW');
  perform public.booking_log(p_owner, p.id, v_sess, 'client', 'slot_chosen_again', '{}'::jsonb);
  return public.booking_guest_project_summary(p_owner, p.id);
end $$;

-- The client accepts the quote they were sent, together with its terms. The slot is rechecked and held; the deposit (if any) is then requested.
create or replace function public.booking_guest_accept_quote(p_token text, p_owner uuid, p_quote uuid, p_policy_ack boolean)
returns jsonb language plpgsql security definer set search_path = public as $$
declare t record; q public.booking_quote_versions%rowtype; v_exp timestamptz;
begin
  select * into t from public.booking_guest_resolve(p_token, p_owner);
  select q2.* into q from public.booking_quote_versions q2 join public.booking_projects p on p.id = q2.project_id
    where q2.id = p_quote and q2.owner_id = p_owner and p.client_id = t.client_id;
  if not found then raise exception 'booking: quote not found' using errcode = 'P0002'; end if;
  if p_policy_ack is not true then raise exception 'booking: policy_not_accepted' using errcode = '23514'; end if;
  if q.status <> 'sent' then raise exception 'booking: quote_not_open' using errcode = '23514'; end if;
  if q.deposit_idr > 0 and not exists (select 1 from public.booking_payment_destinations d where d.owner_id = p_owner and d.superseded_at is null) then
    raise exception 'booking: no_payment_destination' using errcode = '23514'; end if;
  perform public.booking_expire_holds();
  perform public.booking_accept_quote(p_owner, p_quote, 60);
  if q.deposit_idr > 0 then
    select min(h.expires_at) into v_exp from public.booking_holds h where h.session_id = q.proposed_session_id and h.status = 'active';
    perform public.booking_create_payment_request(p_owner, q.project_id, 'deposit', q.deposit_idr, coalesce(v_exp, now() + interval '2 days'), p_quote);
  end if;
  return public.booking_guest_project_summary(p_owner, q.project_id);
end $$;

-- Consent-gated, anonymous attribution of one booking: no consent, no row. Only well-known keys and short values are kept.
create or replace function public.booking_guest_record_attribution(p_token text, p_owner uuid, p_project uuid, p_consent boolean, p_utm jsonb, p_referrer_host text)
returns void language plpgsql security definer set search_path = public as $$
declare t record; v_utm jsonb;
begin
  if p_consent is not true then return; end if;
  select * into t from public.booking_guest_resolve(p_token, p_owner);
  if not exists (select 1 from public.booking_projects where id = p_project and owner_id = p_owner and client_id = t.client_id) then return; end if;
  select coalesce(jsonb_object_agg(k, left(v, 80)), '{}'::jsonb) into v_utm
    from jsonb_each_text(case when jsonb_typeof(p_utm) = 'object' then p_utm else '{}'::jsonb end) as e(k, v)
    where k in ('utm_source', 'utm_medium', 'utm_campaign', 'utm_content', 'utm_term');
  insert into public.booking_attribution (project_id, owner_id, utm, referrer_host) values (p_project, p_owner, v_utm, nullif(left(btrim(coalesce(p_referrer_host, '')), 120), ''))
    on conflict (project_id) do nothing;
end $$;

-- ── access: everything above is for the service role only, except the owner's own revocation ───────────────────────────
alter table public.booking_guest_challenges enable row level security;
alter table public.booking_guest_tokens enable row level security;
alter table public.booking_guest_rate enable row level security;
alter table public.booking_attribution enable row level security;
drop policy if exists booking_guest_tokens_owner_select on public.booking_guest_tokens;
create policy booking_guest_tokens_owner_select on public.booking_guest_tokens for select to authenticated using (owner_id = auth.uid());
drop policy if exists booking_attribution_owner_select on public.booking_attribution;
create policy booking_attribution_owner_select on public.booking_attribution for select to authenticated using (owner_id = auth.uid());
revoke all on public.booking_guest_challenges, public.booking_guest_tokens, public.booking_guest_rate, public.booking_attribution from public, anon, authenticated;
grant select (id, owner_id, client_id, expires_at, revoked_at, last_used_at, created_at) on public.booking_guest_tokens to authenticated;   -- never the hash
grant select on public.booking_attribution to authenticated;
grant all on public.booking_guest_challenges, public.booking_guest_tokens, public.booking_guest_rate, public.booking_attribution to service_role;

revoke all on function public.booking_hash(text), public.booking_guest_rate_hit(text,text,integer,integer), public.booking_guest_cleanup(),
  public.booking_public_services(uuid), public.booking_public_slots(uuid,text,date,date),
  public.booking_guest_start_challenge(uuid,text,text,text,text), public.booking_guest_verify(uuid,uuid,text,text,integer), public.booking_guest_resolve(text,uuid),
  public.booking_guest_revoke_self(uuid,text), public.booking_guest_create_fixed(text,uuid,text,uuid,timestamptz,boolean,text,text),
  public.booking_guest_create_enquiry(text,uuid,text,jsonb,text[],date[],text), public.booking_guest_new_slot(text,uuid,uuid,uuid,timestamptz),
  public.booking_guest_accept_quote(text,uuid,uuid,boolean), public.booking_guest_record_attribution(text,uuid,uuid,boolean,jsonb,text),
  public.booking_guest_project_summary(uuid,uuid), public.booking_guest_portal(text,uuid) from public, anon, authenticated;
grant execute on function public.booking_hash(text), public.booking_guest_rate_hit(text,text,integer,integer), public.booking_guest_cleanup(),
  public.booking_public_services(uuid), public.booking_public_slots(uuid,text,date,date),
  public.booking_guest_start_challenge(uuid,text,text,text,text), public.booking_guest_verify(uuid,uuid,text,text,integer), public.booking_guest_resolve(text,uuid),
  public.booking_guest_revoke_self(uuid,text), public.booking_guest_create_fixed(text,uuid,text,uuid,timestamptz,boolean,text,text),
  public.booking_guest_create_enquiry(text,uuid,text,jsonb,text[],date[],text), public.booking_guest_new_slot(text,uuid,uuid,uuid,timestamptz),
  public.booking_guest_accept_quote(text,uuid,uuid,boolean), public.booking_guest_record_attribution(text,uuid,uuid,boolean,jsonb,text),
  public.booking_guest_project_summary(uuid,uuid), public.booking_guest_portal(text,uuid) to service_role;
revoke all on function public.booking_guest_revoke(uuid,uuid) from public, anon;
grant execute on function public.booking_guest_revoke(uuid,uuid) to authenticated, service_role;
