-- Service booking, part 6: the professional's Studio workflow and the client's payment claim. Paste after part 5 (guest access).
-- REVIEW FILE: not applied anywhere. Additive only. Rollback: drop the functions and the column this file creates; the two storage buckets stay empty.
--
-- What this adds (all money rules stay the ones of part 3: a claim is evidence, only the merchant's explicit review writes the ledger):
--   * two PRIVATE storage buckets (the merchant's QRIS image, a client's redacted proof). No storage policy exists on purpose: only the
--     service role (the edge functions, after validating the file and the caller) can read or write them; people only ever get short signed links;
--   * booking_guest_submit_claim: a verified guest says "I have paid" for ONE of their own payment requests (with a rate limit that survives a refusal);
--   * booking_resolve_exception: the merchant closes a partial / over / late payment with a note (the claim itself is never edited);
--   * booking_owner_inbox and booking_owner_project: the two read models the Studio screens use (one call each, owner only);
--   * booking_owner_create_walkin and booking_convert_meeting: a booking the professional enters by hand, and a free consultation that becomes a project;
--   * a size/shape limit on a service template (a configuration, not a document).

-- ── private storage ─────────────────────────────────────────────────────────────────────────────────────────────────────
do $$
begin
  if to_regclass('storage.buckets') is not null then
    insert into storage.buckets (id, name, public) values ('booking-payment-qris', 'booking-payment-qris', false), ('booking-payment-proofs', 'booking-payment-proofs', false) on conflict (id) do nothing;
    update storage.buckets set public = false where id in ('booking-payment-qris', 'booking-payment-proofs');
    begin
      update storage.buckets set file_size_limit = 2 * 1024 * 1024, allowed_mime_types = array['image/jpeg', 'image/png', 'image/webp'] where id = 'booking-payment-qris';
      update storage.buckets set file_size_limit = 5 * 1024 * 1024, allowed_mime_types = array['image/jpeg', 'image/png', 'image/webp'] where id = 'booking-payment-proofs';
    exception when undefined_column then null;   -- an older storage version without limits: the edge function enforces them as well
    end;
  end if;
end $$;

-- ── a template is configuration ─────────────────────────────────────────────────────────────────────────────────────────
do $$
begin
  if not exists (select 1 from pg_constraint where conname = 'booking_service_versions_template_shape') then
    alter table public.booking_service_versions add constraint booking_service_versions_template_shape
      check (jsonb_typeof(template) = 'object' and pg_column_size(template) <= 8192) not valid;
  end if;
end $$;

-- ── exceptions get a note ───────────────────────────────────────────────────────────────────────────────────────────────
alter table public.booking_payment_claims add column if not exists exception_note text check (exception_note is null or length(exception_note) <= 500);

-- ── the client's "I have paid" ──
-- First step, before any file is stored: which project does this request belong to, for THIS guest? (Nothing is written; a refusal here
-- means no file is ever uploaded for someone else's payment.)
create or replace function public.booking_guest_claim_target(p_token text, p_owner uuid, p_request uuid)
returns uuid language plpgsql stable security definer set search_path = public as $$
declare t record; v_project uuid;
begin
  select * into t from public.booking_guest_resolve(p_token, p_owner);
  select r.project_id into v_project from public.booking_payment_requests r join public.booking_projects p on p.id = r.project_id
    where r.id = p_request and r.owner_id = p_owner and p.client_id = t.client_id and r.status in ('DUE', 'PENDING_REVIEW');
  if v_project is null then raise exception 'booking: request not found' using errcode = 'P0002'; end if;
  return v_project;
end $$;
-- Service role only (the edge function checked the proof file first). The guest can claim only for a request of THEIR OWN project, and the
-- proof file must live under that project's own folder. The claim is evidence at most: nothing here touches the ledger.
create or replace function public.booking_guest_submit_claim(p_token text, p_owner uuid, p_request uuid, p_amount bigint, p_method text, p_reference text, p_paid_at timestamptz, p_proof_path text, p_idem text)
returns jsonb language plpgsql security definer set search_path = public as $$
declare t record; r public.booking_payment_requests%rowtype; v_claim uuid;
begin
  select * into t from public.booking_guest_resolve(p_token, p_owner);
  select r2.* into r from public.booking_payment_requests r2 join public.booking_projects p on p.id = r2.project_id
    where r2.id = p_request and r2.owner_id = p_owner and p.client_id = t.client_id;
  if not found then raise exception 'booking: request not found' using errcode = 'P0002'; end if;
  if p_method not in ('qris', 'bank_transfer') then raise exception 'booking: bad payment method' using errcode = '22023'; end if;
  if p_amount is null or p_amount < 1 or p_amount > 100000000000 then raise exception 'booking: bad amount' using errcode = '22023'; end if;
  if p_paid_at is null or p_paid_at > now() + interval '5 minutes' or p_paid_at < r.created_at - interval '10 minutes' or p_paid_at < now() - interval '60 days' then
    raise exception 'booking: bad payment time' using errcode = '22023'; end if;
  if p_idem is null or length(p_idem) < 8 or length(p_idem) > 120 then raise exception 'booking: idempotency key required' using errcode = '22023'; end if;
  if p_reference is not null and length(btrim(p_reference)) > 0 and length(btrim(p_reference)) not between 4 and 64 then raise exception 'booking: bad reference' using errcode = '22023'; end if;
  if p_proof_path is not null and (p_proof_path not like p_owner::text || '/' || r.project_id::text || '/%' or p_proof_path like '%..%' or length(p_proof_path) > 300) then
    raise exception 'booking: bad proof file' using errcode = '22023'; end if;
  -- A claim already submitted with this key is the same claim (before the limiter, so a retry never counts twice).
  if exists (select 1 from public.booking_payment_claims where request_id = p_request and idempotency_key = p_idem) then
    return public.booking_guest_project_summary(p_owner, r.project_id);
  end if;
  if not public.booking_guest_rate_hit('guest_claim', t.client_id::text, 10, 3600) then return jsonb_build_object('ok', false, 'reason', 'rate_limited'); end if;
  v_claim := public.booking_submit_claim(p_request, p_amount, p_method, p_reference, p_paid_at, p_proof_path, p_idem);
  return public.booking_guest_project_summary(p_owner, r.project_id);
end $$;

-- ── the merchant closes an exception ────────────────────────────────────────────────────────────────────────────────────
-- A partial, over- or late payment stays in the exceptions queue until the merchant says how it was settled (outside Kretopia). The claim and the
-- ledger are untouched: only a note and a time are added.
create or replace function public.booking_resolve_exception(p_owner uuid, p_claim uuid, p_note text)
returns void language plpgsql security definer set search_path = public as $$
declare c public.booking_payment_claims%rowtype;
begin
  perform public.booking_assert_owner(p_owner);
  select * into c from public.booking_payment_claims where id = p_claim and owner_id = p_owner for update;
  if not found then raise exception 'booking: claim not found' using errcode = 'P0002'; end if;
  if c.exception_reason is null then raise exception 'booking: no_exception' using errcode = '23514'; end if;
  if c.status = 'PENDING_REVIEW' then raise exception 'booking: review_first' using errcode = '23514'; end if;
  if c.exception_resolved_at is not null then return; end if;
  if length(btrim(coalesce(p_note, ''))) = 0 then raise exception 'booking: a note is required' using errcode = '23514'; end if;
  update public.booking_payment_claims set exception_resolved_at = now(), exception_note = left(btrim(p_note), 500) where id = p_claim;
  perform public.booking_log(p_owner, c.project_id, null, 'owner', 'exception_resolved', jsonb_build_object('reason', c.exception_reason));
end $$;

-- ── the inbox: everything that needs the professional, in one call ─────────────────────────────────────────────────────────
create or replace function public.booking_owner_inbox(p_owner uuid) returns jsonb language plpgsql stable security definer set search_path = public as $$
begin
  perform public.booking_assert_owner(p_owner);
  return jsonb_build_object(
    'enquiries', coalesce((select jsonb_agg(x order by x->>'created_at') from (
        select jsonb_build_object('project_id', p.id, 'title', p.title, 'client_name', c.display_name, 'created_at', p.created_at, 'source', p.source) x
        from public.booking_projects p join public.booking_clients c on c.id = p.client_id
        where p.owner_id = p_owner and p.kind = 'quote' and p.status = 'REQUESTED' order by p.created_at limit 50) q), '[]'::jsonb),
    'awaiting_client', coalesce((select jsonb_agg(x order by x->>'created_at') from (
        select jsonb_build_object('project_id', p.id, 'title', p.title, 'client_name', c.display_name, 'status', p.status, 'created_at', p.updated_at) x
        from public.booking_projects p join public.booking_clients c on c.id = p.client_id
        where p.owner_id = p_owner and p.status in ('QUOTED', 'ACCEPTED', 'DEPOSIT_DUE') order by p.updated_at limit 50) q), '[]'::jsonb),
    'claims', coalesce((select jsonb_agg(x order by x->>'submitted_at') from (
        select jsonb_build_object('claim_id', k.id, 'project_id', k.project_id, 'title', p.title, 'client_name', c.display_name, 'request_kind', r.kind, 'requested_idr', r.amount_idr,
                                  'claimed_idr', k.claimed_amount_idr, 'method', k.method, 'reference', k.reference, 'paid_at', k.claimed_paid_at, 'has_proof', k.proof_storage_path is not null,
                                  'submitted_at', k.submitted_at, 'exception', k.exception_reason) x
        from public.booking_payment_claims k join public.booking_payment_requests r on r.id = k.request_id join public.booking_projects p on p.id = k.project_id join public.booking_clients c on c.id = p.client_id
        where k.owner_id = p_owner and k.status = 'PENDING_REVIEW' order by k.submitted_at limit 50) q), '[]'::jsonb),
    'exceptions', coalesce((select jsonb_agg(x order by x->>'submitted_at') from (
        select jsonb_build_object('claim_id', k.id, 'project_id', k.project_id, 'title', p.title, 'client_name', c.display_name, 'reason', k.exception_reason, 'status', k.status,
                                  'requested_idr', r.amount_idr, 'claimed_idr', k.claimed_amount_idr, 'confirmed_idr', k.confirmed_amount_idr, 'submitted_at', k.submitted_at) x
        from public.booking_payment_claims k join public.booking_payment_requests r on r.id = k.request_id join public.booking_projects p on p.id = k.project_id join public.booking_clients c on c.id = p.client_id
        where k.owner_id = p_owner and k.exception_reason is not null and k.exception_resolved_at is null and k.status <> 'REJECTED' order by k.submitted_at limit 50) q), '[]'::jsonb),
    'upcoming', coalesce((select jsonb_agg(x order by x->>'start_at') from (
        select jsonb_build_object('session_id', s.id, 'project_id', s.project_id, 'title', p.title, 'client_name', c.display_name, 'status', s.status, 'start_at', s.start_at, 'end_at', s.end_at, 'time_zone', s.time_zone,
                                  'hold_expires_at', (select h.expires_at from public.booking_holds h where h.session_id = s.id and h.status = 'active')) x
        from public.booking_sessions s join public.booking_projects p on p.id = s.project_id join public.booking_clients c on c.id = p.client_id
        where s.owner_id = p_owner and s.status in ('HELD', 'CONFIRMED') and s.end_at > now() - interval '1 day' order by s.start_at limit 50) q), '[]'::jsonb),
    'to_close', coalesce((select jsonb_agg(x order by x->>'start_at') from (
        select jsonb_build_object('session_id', s.id, 'project_id', s.project_id, 'title', p.title, 'client_name', c.display_name, 'start_at', s.start_at, 'time_zone', s.time_zone) x
        from public.booking_sessions s join public.booking_projects p on p.id = s.project_id join public.booking_clients c on c.id = p.client_id
        where s.owner_id = p_owner and s.status = 'CONFIRMED' and s.end_at <= now() order by s.start_at limit 50) q), '[]'::jsonb));
end $$;

-- One project, everything the professional needs to act on it. Personal data stays inside the workspace of its owner.
create or replace function public.booking_owner_project(p_owner uuid, p_project uuid) returns jsonb language plpgsql stable security definer set search_path = public as $$
declare p public.booking_projects%rowtype; v jsonb;
begin
  perform public.booking_assert_owner(p_owner);
  select * into p from public.booking_projects where id = p_project and owner_id = p_owner;
  if not found then raise exception 'booking: project not found' using errcode = 'P0002'; end if;
  select jsonb_build_object(
    'project', jsonb_build_object('id', p.id, 'title', p.title, 'kind', p.kind, 'status', p.status, 'scope', p.scope, 'total_idr', p.total_idr, 'deposit_due_idr', p.deposit_due_idr, 'source', p.source,
                                  'policy_accepted_at', p.policy_accepted_at, 'policy_snapshot', p.policy_snapshot, 'created_at', p.created_at, 'net_received_idr', public.booking_net_received_idr(p.id),
                                  'service_slug', (select slug from public.booking_services where id = p.service_id), 'review_invited_at', p.review_invited_at),
    'client', (select jsonb_build_object('id', c.id, 'name', c.display_name, 'email', c.email, 'phone', c.phone, 'email_verified', c.email_verified_at is not null, 'notes', c.private_notes) from public.booking_clients c where c.id = p.client_id),
    'sessions', coalesce((select jsonb_agg(jsonb_build_object('id', s.id, 'resource_id', s.resource_id, 'status', s.status, 'start_at', s.start_at, 'end_at', s.end_at, 'time_zone', s.time_zone, 'rescheduled_count', s.rescheduled_count,
                                                                 'hold_expires_at', (select h.expires_at from public.booking_holds h where h.session_id = s.id and h.status = 'active')) order by s.start_at)
                          from public.booking_sessions s where s.project_id = p.id), '[]'::jsonb),
    'quotes', coalesce((select jsonb_agg(jsonb_build_object('id', q.id, 'version', q.version, 'amount_idr', q.amount_idr, 'deposit_idr', q.deposit_idr, 'scope_summary', q.scope_summary, 'status', q.status, 'valid_until', q.valid_until,
                                                              'accepted_at', q.accepted_at, 'proposed_session_id', q.proposed_session_id) order by q.version) from public.booking_quote_versions q where q.project_id = p.id), '[]'::jsonb),
    'requests', coalesce((select jsonb_agg(jsonb_build_object('id', r.id, 'kind', r.kind, 'amount_idr', r.amount_idr, 'status', r.status, 'due_at', r.due_at, 'net_received_idr', public.booking_request_net_received_idr(r.id),
        'claims', coalesce((select jsonb_agg(jsonb_build_object('id', k.id, 'status', k.status, 'claimed_idr', k.claimed_amount_idr, 'confirmed_idr', k.confirmed_amount_idr, 'method', k.method, 'reference', k.reference,
                                                                 'paid_at', k.claimed_paid_at, 'submitted_at', k.submitted_at, 'has_proof', k.proof_storage_path is not null, 'rejection_reason', k.rejection_reason,
                                                                 'exception', k.exception_reason, 'exception_resolved_at', k.exception_resolved_at, 'exception_note', k.exception_note) order by k.submitted_at)
                            from public.booking_payment_claims k where k.request_id = r.id), '[]'::jsonb),
        'receipts', coalesce((select jsonb_agg(jsonb_build_object('id', l.id, 'type', l.entry_type, 'amount_idr', l.amount_idr, 'created_at', l.created_at, 'reason', l.reason, 'reverses', l.reverses_entry_id) order by l.id)
                              from public.booking_receipt_ledger l where l.request_id = r.id), '[]'::jsonb)) order by r.created_at)
                          from public.booking_payment_requests r where r.project_id = p.id), '[]'::jsonb),
    'activity', coalesce((select jsonb_agg(jsonb_build_object('event', e.event, 'actor', e.actor_type, 'at', e.created_at) order by e.id desc) from (
                          select * from public.booking_activity_events where project_id = p.id order by id desc limit 30) e), '[]'::jsonb)) into v;
  return v;
end $$;

-- ── a booking entered by hand (walk-in, message, phone) ─────────────────────────────────────────────────────────────────
-- The professional is the one present, so they attest that the client agreed to the written terms (recorded as such). The time is held like any
-- other (same overlap rule, same recheck); a deposit becomes a normal payment request; with no deposit the booking is confirmed at once.
create or replace function public.booking_owner_create_walkin(p_owner uuid, p_client_name text, p_email text, p_phone text, p_service_slug text, p_resource uuid, p_start timestamptz, p_end timestamptz,
                                                              p_total bigint, p_deposit bigint, p_policy_confirmed boolean, p_note text, p_hold_minutes integer, p_idem text)
returns uuid language plpgsql security definer set search_path = public as $$
declare svc public.booking_services%rowtype; v public.booking_service_versions%rowtype; v_client uuid; v_proj uuid; v_sess uuid; v_hold uuid; v_exp timestamptz; v_total bigint; v_deposit bigint; v_email text; v_phone text;
begin
  perform public.booking_assert_owner(p_owner);
  if p_idem is null or length(p_idem) < 8 or length(p_idem) > 120 then raise exception 'booking: idempotency key required' using errcode = '22023'; end if;
  select id into v_proj from public.booking_projects where owner_id = p_owner and idempotency_key = p_idem;
  if v_proj is not null then return v_proj; end if;
  if length(btrim(coalesce(p_client_name, ''))) = 0 or length(p_client_name) > 120 then raise exception 'booking: client name required' using errcode = '22023'; end if;
  v_email := nullif(lower(btrim(coalesce(p_email, ''))), '');
  v_phone := nullif(btrim(coalesce(p_phone, '')), '');
  if v_email is null and v_phone is null then raise exception 'booking: client contact required' using errcode = '22023'; end if;
  if v_email is not null and (length(v_email) > 254 or v_email !~ '^[^@\s]+@[^@\s]+\.[^@\s]+$') then raise exception 'booking: bad email' using errcode = '22023'; end if;
  select * into svc from public.booking_services where owner_id = p_owner and slug = p_service_slug and status <> 'archived';
  if not found then raise exception 'booking: service not found' using errcode = 'P0002'; end if;
  select * into v from public.booking_service_versions where id = coalesce(svc.published_version_id, (select id from public.booking_service_versions where service_id = svc.id order by version desc limit 1));
  if not found then raise exception 'booking: service not found' using errcode = 'P0002'; end if;

  -- the client: one person per email inside this workspace, never matched across workspaces
  if v_email is not null then
    insert into public.booking_clients (owner_id, display_name, email, phone) values (p_owner, btrim(p_client_name), v_email, v_phone)
      on conflict (owner_id, email) where email is not null do update set phone = coalesce(public.booking_clients.phone, excluded.phone) returning id into v_client;
  else
    select id into v_client from public.booking_clients where owner_id = p_owner and phone = v_phone limit 1;
    if v_client is null then insert into public.booking_clients (owner_id, display_name, phone) values (p_owner, btrim(p_client_name), v_phone) returning id into v_client; end if;
  end if;

  if svc.kind = 'quote' then
    insert into public.booking_projects (owner_id, client_id, service_id, service_version_id, kind, title, scope, source, idempotency_key)
      values (p_owner, v_client, svc.id, v.id, 'quote', v.title, jsonb_build_object('note', left(coalesce(p_note, ''), 500)), 'manual', p_idem) returning id into v_proj;
    perform public.booking_log(p_owner, v_proj, null, 'owner', 'booking_created_manually', jsonb_build_object('kind', 'quote'));
    return v_proj;
  end if;

  if p_policy_confirmed is not true then raise exception 'booking: policy_not_accepted' using errcode = '23514'; end if;
  if p_resource is null or p_start is null then raise exception 'booking: a fixed service needs a time' using errcode = '22023'; end if;
  v_total := coalesce(p_total, v.price_idr); v_deposit := coalesce(p_deposit, v.deposit_idr);
  if v_total is null or v_total < 0 or v_deposit < 0 or v_deposit > v_total then raise exception 'booking: bad amounts' using errcode = '22023'; end if;
  if v_deposit > 0 and not exists (select 1 from public.booking_payment_destinations d where d.owner_id = p_owner and d.superseded_at is null) then raise exception 'booking: no_payment_destination' using errcode = '23514'; end if;
  perform public.booking_expire_holds();
  insert into public.booking_projects (owner_id, client_id, service_id, service_version_id, kind, title, scope, source, idempotency_key)
    values (p_owner, v_client, svc.id, v.id, 'fixed', v.title, jsonb_build_object('note', left(coalesce(p_note, ''), 500)), 'manual', p_idem) returning id into v_proj;
  update public.booking_projects set total_idr = v_total, deposit_due_idr = v_deposit, policy_accepted_at = now(), policy_snapshot = v.cancellation_policy where id = v_proj;
  update public.booking_projects set status = 'ACCEPTED' where id = v_proj;
  v_sess := public.booking_propose_session(p_owner, v_proj, p_resource, p_start, coalesce(p_end, p_start + make_interval(mins => v.duration_minutes)), v.buffer_before_minutes, v.buffer_after_minutes);
  v_hold := public.booking_hold_session(p_owner, v_sess, coalesce(p_hold_minutes, 60));
  if v_deposit > 0 then
    select expires_at into v_exp from public.booking_holds where id = v_hold;
    perform public.booking_create_payment_request(p_owner, v_proj, 'deposit', v_deposit, v_exp);
  else
    perform public.booking_confirm_booking(p_owner, v_sess);
  end if;
  perform public.booking_log(p_owner, v_proj, v_sess, 'owner', 'booking_created_manually', jsonb_build_object('kind', 'fixed'));
  perform public.booking_log(p_owner, v_proj, null, 'owner', 'policy_attested_by_owner', '{}'::jsonb);
  return v_proj;
end $$;

-- ── a free consultation becomes a project ───────────────────────────────────────────────────────────────────────────────
-- The consultation (a scheduled call) stays as it is; this opens a quote project for custom work that grew out of it. The call has no client
-- email of its own, so the professional names the client. Converting the same call twice returns the same project.
create or replace function public.booking_convert_meeting(p_owner uuid, p_meeting uuid, p_service_slug text, p_client_name text, p_email text, p_phone text)
returns uuid language plpgsql security definer set search_path = public as $$
declare m record; svc public.booking_services%rowtype; v public.booking_service_versions%rowtype; v_client uuid; v_proj uuid; v_email text; v_phone text; v_key text;
begin
  perform public.booking_assert_owner(p_owner);
  v_key := 'meeting:' || p_meeting::text;
  select id into v_proj from public.booking_projects where owner_id = p_owner and idempotency_key = v_key;
  if v_proj is not null then return v_proj; end if;
  select id, scheduled_for into m from public.meetings where id = p_meeting and host_id = p_owner;
  if not found then raise exception 'booking: meeting not found' using errcode = 'P0002'; end if;
  if length(btrim(coalesce(p_client_name, ''))) = 0 or length(p_client_name) > 120 then raise exception 'booking: client name required' using errcode = '22023'; end if;
  v_email := nullif(lower(btrim(coalesce(p_email, ''))), '');
  v_phone := nullif(btrim(coalesce(p_phone, '')), '');
  if v_email is null and v_phone is null then raise exception 'booking: client contact required' using errcode = '22023'; end if;
  if v_email is not null and (length(v_email) > 254 or v_email !~ '^[^@\s]+@[^@\s]+\.[^@\s]+$') then raise exception 'booking: bad email' using errcode = '22023'; end if;
  select * into svc from public.booking_services where owner_id = p_owner and slug = p_service_slug and status <> 'archived';
  if not found then raise exception 'booking: service not found' using errcode = 'P0002'; end if;
  if svc.kind <> 'quote' then raise exception 'booking: convert_needs_quote_service' using errcode = '23514'; end if;
  select * into v from public.booking_service_versions where id = coalesce(svc.published_version_id, (select id from public.booking_service_versions where service_id = svc.id order by version desc limit 1));
  if v_email is not null then
    insert into public.booking_clients (owner_id, display_name, email, phone) values (p_owner, btrim(p_client_name), v_email, v_phone)
      on conflict (owner_id, email) where email is not null do update set phone = coalesce(public.booking_clients.phone, excluded.phone) returning id into v_client;
  else
    select id into v_client from public.booking_clients where owner_id = p_owner and phone = v_phone limit 1;
    if v_client is null then insert into public.booking_clients (owner_id, display_name, phone) values (p_owner, btrim(p_client_name), v_phone) returning id into v_client; end if;
  end if;
  insert into public.booking_projects (owner_id, client_id, service_id, service_version_id, kind, title, scope, source, idempotency_key)
    values (p_owner, v_client, svc.id, v.id, 'quote', v.title, jsonb_build_object('meeting_id', p_meeting, 'consulted_at', m.scheduled_for), 'consultation', v_key) returning id into v_proj;
  perform public.booking_log(p_owner, v_proj, null, 'owner', 'consultation_converted', '{}'::jsonb);
  return v_proj;
end $$;

-- ── services and weekly hours, saved as one step ─────────────────────────────────────────────────────────────────────────
-- A service is never edited in place: every save is a NEW version (a booking keeps the version its client saw). Publishing points the service at
-- a version; saving without publishing leaves a live service as it is and keeps the new version as a draft.
create or replace function public.booking_owner_services(p_owner uuid) returns jsonb language plpgsql stable security definer set search_path = public as $$
begin
  perform public.booking_assert_owner(p_owner);
  return coalesce((select jsonb_agg(jsonb_build_object(
    'service_id', s.id, 'slug', s.slug, 'vertical', s.vertical, 'kind', s.kind, 'status', s.status,
    'published', (select to_jsonb(v) - 'owner_id' - 'service_id' from public.booking_service_versions v where v.id = s.published_version_id),
    'latest', (select to_jsonb(v) - 'owner_id' - 'service_id' from public.booking_service_versions v where v.service_id = s.id order by v.version desc limit 1),
    'has_unpublished_changes', s.status = 'published' and s.published_version_id is distinct from (select v.id from public.booking_service_versions v where v.service_id = s.id order by v.version desc limit 1),
    'open_projects', (select count(*) from public.booking_projects p where p.service_id = s.id and p.status not in ('CLOSED','CANCELLED','DECLINED','EXPIRED'))
  ) order by s.created_at) from public.booking_services s where s.owner_id = p_owner and s.status <> 'archived'), '[]'::jsonb);
end $$;

create or replace function public.booking_owner_save_service(p_owner uuid, p_slug text, p_vertical text, p_kind text, p_version jsonb, p_publish boolean)
returns jsonb language plpgsql security definer set search_path = public as $$
declare s public.booking_services%rowtype; v_version uuid; v_price bigint;
begin
  perform public.booking_assert_owner(p_owner);
  if p_version is null or jsonb_typeof(p_version) <> 'object' then raise exception 'booking: bad service' using errcode = '22023'; end if;
  select * into s from public.booking_services where owner_id = p_owner and slug = p_slug for update;
  if not found then
    insert into public.booking_services (owner_id, slug, vertical, kind) values (p_owner, p_slug, p_vertical, p_kind) returning * into s;
  elsif s.kind <> p_kind or s.vertical <> p_vertical then
    raise exception 'booking: kind_cannot_change' using errcode = '23514';
  elsif s.status = 'archived' then
    raise exception 'booking: service_archived' using errcode = '23514';
  end if;
  v_price := nullif(p_version->>'price_idr', '')::bigint;
  if p_kind = 'fixed' and v_price is null then raise exception 'booking: a fixed-price service needs a price' using errcode = '23514'; end if;
  insert into public.booking_service_versions (service_id, owner_id, title, description, duration_minutes, buffer_before_minutes, buffer_after_minutes, price_idr, price_is_from, deposit_idr, cancellation_policy, hold_minutes, template)
    values (s.id, p_owner, btrim(p_version->>'title'), nullif(btrim(coalesce(p_version->>'description', '')), ''), (p_version->>'duration_minutes')::integer,
            coalesce((p_version->>'buffer_before_minutes')::integer, 0), coalesce((p_version->>'buffer_after_minutes')::integer, 0), v_price,
            coalesce((p_version->>'price_is_from')::boolean, false), coalesce((p_version->>'deposit_idr')::bigint, 0), coalesce(p_version->>'cancellation_policy', ''),
            coalesce((p_version->>'hold_minutes')::integer, 15), coalesce(p_version->'template', '{}'::jsonb)) returning id into v_version;
  if p_publish then update public.booking_services set status = 'published', published_version_id = v_version where id = s.id;
  elsif s.status = 'draft' then update public.booking_services set published_version_id = v_version where id = s.id;
  end if;
  perform public.booking_log(p_owner, null, null, 'owner', case when p_publish then 'service_published' else 'service_saved' end, '{}'::jsonb);
  return jsonb_build_object('service_id', s.id, 'version_id', v_version, 'published', coalesce(p_publish, false));
end $$;

create or replace function public.booking_owner_set_service_status(p_owner uuid, p_service uuid, p_status text)
returns void language plpgsql security definer set search_path = public as $$
declare s public.booking_services%rowtype; v_latest uuid;
begin
  perform public.booking_assert_owner(p_owner);
  if p_status not in ('published', 'draft', 'archived') then raise exception 'booking: bad status' using errcode = '22023'; end if;
  select * into s from public.booking_services where id = p_service and owner_id = p_owner for update;
  if not found then raise exception 'booking: service not found' using errcode = 'P0002'; end if;
  select id into v_latest from public.booking_service_versions where service_id = s.id order by version desc limit 1;
  if p_status = 'published' then
    if v_latest is null then raise exception 'booking: publish needs a version' using errcode = '23514'; end if;
    update public.booking_services set status = 'published', published_version_id = v_latest where id = s.id;   -- publishing always means the newest version
  else
    update public.booking_services set status = p_status where id = s.id;
  end if;
  perform public.booking_log(p_owner, null, null, 'owner', 'service_' || p_status, '{}'::jsonb);
end $$;

-- Weekly hours. One workspace is one professional for now: the first active resource is the calendar, created on first save.
create or replace function public.booking_owner_hours(p_owner uuid) returns jsonb language plpgsql stable security definer set search_path = public as $$
declare r public.booking_resources%rowtype;
begin
  perform public.booking_assert_owner(p_owner);
  select * into r from public.booking_resources where owner_id = p_owner and active order by created_at limit 1;
  if not found then return null; end if;
  return jsonb_build_object('resource_id', r.id, 'name', r.name, 'timezone', r.timezone,
    'rules', coalesce((select jsonb_agg(jsonb_build_object('weekday', a.weekday, 'start_minute', a.start_minute, 'end_minute', a.end_minute) order by a.weekday, a.start_minute)
                       from public.booking_availability_rules a where a.resource_id = r.id and a.active), '[]'::jsonb));
end $$;

create or replace function public.booking_owner_save_hours(p_owner uuid, p_name text, p_timezone text, p_rules jsonb)
returns uuid language plpgsql security definer set search_path = public as $$
declare r public.booking_resources%rowtype; x jsonb;
begin
  perform public.booking_assert_owner(p_owner);
  if p_rules is null or jsonb_typeof(p_rules) <> 'array' or jsonb_array_length(p_rules) > 28 then raise exception 'booking: bad hours' using errcode = '22023'; end if;
  select * into r from public.booking_resources where owner_id = p_owner and active order by created_at limit 1 for update;
  if not found then
    insert into public.booking_resources (owner_id, name, timezone) values (p_owner, coalesce(nullif(btrim(p_name), ''), 'Main calendar'), coalesce(nullif(p_timezone, ''), 'Asia/Makassar')) returning * into r;
  else
    update public.booking_resources set name = coalesce(nullif(btrim(p_name), ''), name), timezone = coalesce(nullif(p_timezone, ''), timezone) where id = r.id;
  end if;
  delete from public.booking_availability_rules where resource_id = r.id;
  for x in select * from jsonb_array_elements(p_rules) loop
    insert into public.booking_availability_rules (owner_id, resource_id, weekday, start_minute, end_minute) values (p_owner, r.id, (x->>'weekday')::smallint, (x->>'start_minute')::integer, (x->>'end_minute')::integer);
  end loop;
  perform public.booking_log(p_owner, null, null, 'owner', 'hours_saved', '{}'::jsonb);
  return r.id;
end $$;

-- ── access ──────────────────────────────────────────────────────────────────────────────────────────────────────────────
revoke all on function public.booking_guest_submit_claim(text,uuid,uuid,bigint,text,text,timestamptz,text,text), public.booking_guest_claim_target(text,uuid,uuid) from public, anon, authenticated;
grant execute on function public.booking_guest_submit_claim(text,uuid,uuid,bigint,text,text,timestamptz,text,text), public.booking_guest_claim_target(text,uuid,uuid) to service_role;
revoke all on function public.booking_resolve_exception(uuid,uuid,text), public.booking_owner_inbox(uuid), public.booking_owner_project(uuid,uuid),
  public.booking_owner_create_walkin(uuid,text,text,text,text,uuid,timestamptz,timestamptz,bigint,bigint,boolean,text,integer,text),
  public.booking_convert_meeting(uuid,uuid,text,text,text,text) from public, anon;
grant execute on function public.booking_resolve_exception(uuid,uuid,text), public.booking_owner_inbox(uuid), public.booking_owner_project(uuid,uuid),
  public.booking_owner_create_walkin(uuid,text,text,text,text,uuid,timestamptz,timestamptz,bigint,bigint,boolean,text,integer,text),
  public.booking_convert_meeting(uuid,uuid,text,text,text,text) to authenticated, service_role;
revoke all on function public.booking_owner_services(uuid), public.booking_owner_save_service(uuid,text,text,text,jsonb,boolean), public.booking_owner_set_service_status(uuid,uuid,text),
  public.booking_owner_hours(uuid), public.booking_owner_save_hours(uuid,text,text,jsonb) from public, anon;
grant execute on function public.booking_owner_services(uuid), public.booking_owner_save_service(uuid,text,text,text,jsonb,boolean), public.booking_owner_set_service_status(uuid,uuid,text),
  public.booking_owner_hours(uuid), public.booking_owner_save_hours(uuid,text,text,jsonb) to authenticated, service_role;
