-- Service booking, part 3 of 4: direct-payment evidence. Paste after part 2. REVIEW FILE: not applied anywhere. Additive only.
--
-- Kretopia is NOT a wallet, escrow, processor or payment intermediary. Nothing here moves money. A merchant (the professional) keeps
-- their own provider-issued payment instructions, a client says "I have paid" (a CLAIM), and the merchant, after checking their real
-- account, records a RECEIPT. Only that explicit merchant action writes the ledger. A screenshot, OCR text or any model output is stored
-- as evidence at most and can never create a receipt: the ledger insert is refused unless a claim is MERCHANT_CONFIRMED by its owner
-- with the "I checked my actual account" flag set, for exactly the confirmed amount.
--
--   * payment destination: versioned, immutable, written only by the service role (the server re-authenticates the owner first);
--     a payment request keeps a reference to the exact version the client was shown;
--   * payment request: DUE -> PENDING_REVIEW -> MERCHANT_CONFIRMED (back to DUE when rejected or only partly paid);
--   * claim: PENDING_REVIEW -> MERCHANT_CONFIRMED | REJECTED, immutable after submission, duplicate references refused, idempotent;
--   * receipt ledger: append-only; a reversal is a separate entry that mirrors its original, once.

create table if not exists public.booking_payment_destinations (
  id uuid primary key default gen_random_uuid(),
  owner_id uuid not null references auth.users(id),
  version integer not null check (version >= 1),
  merchant_name text not null check (length(btrim(merchant_name)) between 1 and 120),
  currency text not null default 'IDR' check (currency = 'IDR'),
  qris_storage_path text check (qris_storage_path is null or length(qris_storage_path) <= 300),   -- the merchant's own QRIS image, in private storage
  bank_name text check (bank_name is null or length(bank_name) <= 80),
  account_name text check (account_name is null or length(account_name) <= 120),
  account_number text check (account_number is null or account_number ~ '^[0-9 ]{4,32}$'),
  created_by uuid not null references auth.users(id),
  created_at timestamptz not null default now(),
  superseded_at timestamptz,
  unique (owner_id, version),
  check (qris_storage_path is not null or (bank_name is not null and account_name is not null and account_number is not null))
);
create or replace function public.booking_destination_guard() returns trigger language plpgsql as $$
begin
  if tg_op = 'DELETE' then raise exception 'booking: a payment destination version is never deleted' using errcode = '42501'; end if;
  if new.owner_id <> old.owner_id or new.version <> old.version or new.merchant_name <> old.merchant_name or new.qris_storage_path is distinct from old.qris_storage_path
     or new.bank_name is distinct from old.bank_name or new.account_name is distinct from old.account_name or new.account_number is distinct from old.account_number or new.created_by <> old.created_by then
    raise exception 'booking: a payment destination version never changes (add a new version)' using errcode = '42501';
  end if;
  if old.superseded_at is not null and new.superseded_at is distinct from old.superseded_at then raise exception 'booking: already superseded' using errcode = '42501'; end if;
  return new;
end $$;
drop trigger if exists booking_destinations_guard on public.booking_payment_destinations;
create trigger booking_destinations_guard before update or delete on public.booking_payment_destinations for each row execute function public.booking_destination_guard();

create table if not exists public.booking_payment_requests (
  id uuid primary key default gen_random_uuid(),
  owner_id uuid not null references auth.users(id),
  project_id uuid not null references public.booking_projects(id),
  kind text not null check (kind in ('deposit','balance','other')),
  amount_idr bigint not null check (amount_idr > 0),
  destination_version_id uuid not null references public.booking_payment_destinations(id),   -- the snapshot the client was shown
  quote_version_id uuid references public.booking_quote_versions(id),
  status text not null default 'DUE' check (status in ('DUE','PENDING_REVIEW','MERCHANT_CONFIRMED','CANCELLED')),
  due_at timestamptz,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);
create index if not exists booking_payment_requests_project on public.booking_payment_requests (project_id);

create table if not exists public.booking_payment_claims (
  id uuid primary key default gen_random_uuid(),
  owner_id uuid not null references auth.users(id),
  request_id uuid not null references public.booking_payment_requests(id),
  project_id uuid not null references public.booking_projects(id),
  claimed_amount_idr bigint not null check (claimed_amount_idr > 0),
  claimed_paid_at timestamptz not null,
  method text not null check (method in ('qris','bank_transfer')),
  reference text check (reference is null or length(btrim(reference)) between 4 and 64),          -- transaction id / RRN, when the client has one
  proof_storage_path text check (proof_storage_path is null or length(proof_storage_path) <= 300),   -- redacted proof in PRIVATE storage; evidence only
  idempotency_key text not null check (length(idempotency_key) between 8 and 120),
  status text not null default 'PENDING_REVIEW' check (status in ('PENDING_REVIEW','MERCHANT_CONFIRMED','REJECTED')),
  submitted_at timestamptz not null default now(),
  -- the merchant's review
  reviewed_by uuid references auth.users(id),
  reviewed_at timestamptz,
  merchant_checked_account boolean not null default false,
  confirmed_amount_idr bigint check (confirmed_amount_idr is null or confirmed_amount_idr > 0),
  rejection_reason text check (rejection_reason is null or length(rejection_reason) <= 500),
  exception_reason text check (exception_reason is null or exception_reason in ('partial','overpayment','late_hold_expired')),
  exception_resolved_at timestamptz,
  unique (request_id, idempotency_key),
  -- A confirmation needs a person, a time, an amount and the explicit "I checked my actual account"; a rejection needs a reason.
  constraint booking_claim_review_shape check (
    (status = 'PENDING_REVIEW' and reviewed_by is null and reviewed_at is null and confirmed_amount_idr is null and merchant_checked_account = false)
    or (status = 'MERCHANT_CONFIRMED' and reviewed_by is not null and reviewed_at is not null and confirmed_amount_idr is not null and merchant_checked_account = true)
    or (status = 'REJECTED' and reviewed_by is not null and reviewed_at is not null and length(btrim(coalesce(rejection_reason, ''))) > 0 and confirmed_amount_idr is null)
  )
);
-- A transaction reference is used once per merchant and method, unless the claim that used it was rejected.
create unique index if not exists booking_claims_unique_reference on public.booking_payment_claims (owner_id, method, lower(reference)) where reference is not null and status <> 'REJECTED';
create index if not exists booking_claims_request on public.booking_payment_claims (request_id);

create table if not exists public.booking_receipt_ledger (
  id bigint generated always as identity primary key,
  owner_id uuid not null references auth.users(id),
  project_id uuid not null references public.booking_projects(id),
  request_id uuid not null references public.booking_payment_requests(id),
  claim_id uuid references public.booking_payment_claims(id),
  entry_type text not null check (entry_type in ('receipt','reversal')),
  amount_idr bigint not null check (amount_idr > 0),
  reverses_entry_id bigint unique references public.booking_receipt_ledger(id),                    -- one reversal per receipt
  reason text check (reason is null or length(reason) <= 500),
  recorded_by uuid not null references auth.users(id),
  created_at timestamptz not null default now(),
  constraint booking_receipt_shape check (
    (entry_type = 'receipt' and claim_id is not null and reverses_entry_id is null)
    or (entry_type = 'reversal' and reverses_entry_id is not null and length(btrim(coalesce(reason, ''))) > 0)
  )
);
create unique index if not exists booking_receipt_one_per_claim on public.booking_receipt_ledger (claim_id) where entry_type = 'receipt';
create index if not exists booking_receipt_project on public.booking_receipt_ledger (project_id);

create or replace function public.booking_receipt_guard() returns trigger language plpgsql as $$
declare c public.booking_payment_claims%rowtype; o public.booking_receipt_ledger%rowtype;
begin
  if new.entry_type = 'receipt' then
    select * into c from public.booking_payment_claims where id = new.claim_id;
    if not found or c.status <> 'MERCHANT_CONFIRMED' or c.merchant_checked_account is not true or c.reviewed_by is distinct from c.owner_id
       or c.confirmed_amount_idr is distinct from new.amount_idr or c.owner_id <> new.owner_id or c.project_id <> new.project_id or c.request_id <> new.request_id then
      raise exception 'booking: a receipt needs a claim the merchant confirmed after checking their account, for exactly that amount' using errcode = '42501';
    end if;
    if new.recorded_by <> c.owner_id then raise exception 'booking: only the merchant can record a receipt' using errcode = '42501'; end if;
  else
    select * into o from public.booking_receipt_ledger where id = new.reverses_entry_id;
    if not found or o.entry_type <> 'receipt' then raise exception 'booking: a reversal must reverse a receipt' using errcode = '23514'; end if;
    if o.owner_id <> new.owner_id or o.project_id <> new.project_id or o.request_id <> new.request_id or o.amount_idr <> new.amount_idr then
      raise exception 'booking: a reversal mirrors its receipt exactly' using errcode = '23514'; end if;
    if new.recorded_by <> o.owner_id then raise exception 'booking: only the merchant can reverse a receipt' using errcode = '42501'; end if;
  end if;
  return new;
end $$;
drop trigger if exists booking_receipt_insert_guard on public.booking_receipt_ledger;
create trigger booking_receipt_insert_guard before insert on public.booking_receipt_ledger for each row execute function public.booking_receipt_guard();
drop trigger if exists booking_receipt_immutable on public.booking_receipt_ledger;
create trigger booking_receipt_immutable before update or delete on public.booking_receipt_ledger for each row execute function public.booking_refuse_change();
drop trigger if exists booking_receipt_no_truncate on public.booking_receipt_ledger;
create trigger booking_receipt_no_truncate before truncate on public.booking_receipt_ledger for each statement execute function public.booking_refuse_change();

-- A claim's content never changes once submitted; only the merchant's review fields move, once, from PENDING_REVIEW.
create or replace function public.booking_claim_guard() returns trigger language plpgsql as $$
begin
  if tg_op = 'DELETE' then raise exception 'booking: a payment claim is never deleted' using errcode = '42501'; end if;
  if new.owner_id <> old.owner_id or new.request_id <> old.request_id or new.project_id <> old.project_id or new.claimed_amount_idr <> old.claimed_amount_idr or new.claimed_paid_at <> old.claimed_paid_at
     or new.method <> old.method or new.reference is distinct from old.reference or new.proof_storage_path is distinct from old.proof_storage_path or new.idempotency_key <> old.idempotency_key or new.submitted_at <> old.submitted_at then
    raise exception 'booking: a submitted claim cannot be edited (submit a new claim)' using errcode = '42501';
  end if;
  if new.status <> old.status and old.status <> 'PENDING_REVIEW' then raise exception 'booking: a reviewed claim cannot change' using errcode = '23514'; end if;
  return new;
end $$;
drop trigger if exists booking_claims_guard on public.booking_payment_claims;
create trigger booking_claims_guard before update or delete on public.booking_payment_claims for each row execute function public.booking_claim_guard();

create or replace function public.booking_request_guard() returns trigger language plpgsql as $$
begin
  if tg_op = 'INSERT' then
    if not exists (select 1 from public.booking_projects p where p.id = new.project_id and p.owner_id = new.owner_id) then raise exception 'booking: the project belongs to someone else' using errcode = '42501'; end if;
    if not exists (select 1 from public.booking_payment_destinations d where d.id = new.destination_version_id and d.owner_id = new.owner_id) then raise exception 'booking: the destination belongs to someone else' using errcode = '42501'; end if;
  else
    if new.owner_id <> old.owner_id or new.project_id <> old.project_id or new.amount_idr <> old.amount_idr or new.destination_version_id <> old.destination_version_id or new.kind <> old.kind then
      raise exception 'booking: a payment request keeps the amount and destination it was created with' using errcode = '42501';
    end if;
  end if;
  new.updated_at := now();
  return new;
end $$;
drop trigger if exists booking_requests_guard on public.booking_payment_requests;
create trigger booking_requests_guard before insert or update on public.booking_payment_requests for each row execute function public.booking_request_guard();

-- ── the real money sums (replace part 2's placeholders) ───────────────────────────────────────────────────────────────────
create or replace function public.booking_net_received_idr(p_project uuid) returns bigint language sql stable as $$
  select coalesce(sum(case entry_type when 'receipt' then amount_idr else -amount_idr end), 0)::bigint from public.booking_receipt_ledger where project_id = p_project $$;
create or replace function public.booking_request_net_received_idr(p_request uuid) returns bigint language sql stable as $$
  select coalesce(sum(case entry_type when 'receipt' then amount_idr else -amount_idr end), 0)::bigint from public.booking_receipt_ledger where request_id = p_request $$;

-- Recompute one request's status from what the merchant confirmed: paid in full, waiting on a claim, or due.
create or replace function public.booking_refresh_request(p_request uuid) returns void language plpgsql security definer set search_path = public as $$
declare r public.booking_payment_requests%rowtype; net bigint; pending boolean;
begin
  select * into r from public.booking_payment_requests where id = p_request for update;
  if not found or r.status = 'CANCELLED' then return; end if;
  net := public.booking_request_net_received_idr(p_request);
  select exists (select 1 from public.booking_payment_claims where request_id = p_request and status = 'PENDING_REVIEW') into pending;
  update public.booking_payment_requests set status = case when net >= r.amount_idr then 'MERCHANT_CONFIRMED' when pending then 'PENDING_REVIEW' else 'DUE' end where id = p_request;
end $$;

-- ── functions ───────────────────────────────────────────────────────────────────────────────────────────────────────────
-- A new destination version. Service role only: the server re-authenticates the owner and notifies them before calling this.
create or replace function public.booking_set_payment_destination(p_owner uuid, p_merchant text, p_qris_path text, p_bank text, p_account_name text, p_account_number text)
returns uuid language plpgsql security definer set search_path = public as $$
declare v_id uuid; v_next integer;
begin
  perform pg_advisory_xact_lock(hashtext('booking_destination:' || p_owner::text));
  v_next := coalesce((select max(version) from public.booking_payment_destinations where owner_id = p_owner), 0) + 1;
  insert into public.booking_payment_destinations (owner_id, version, merchant_name, qris_storage_path, bank_name, account_name, account_number, created_by)
    values (p_owner, v_next, p_merchant, p_qris_path, p_bank, p_account_name, p_account_number, p_owner) returning id into v_id;
  update public.booking_payment_destinations set superseded_at = now() where owner_id = p_owner and id <> v_id and superseded_at is null;
  perform public.booking_log(p_owner, null, null, 'owner', 'payment_destination_changed', jsonb_build_object('version', v_next));
  return v_id;
end $$;

-- Ask for a payment. It copies no money anywhere: it only records what is due and which instructions the client was shown.
create or replace function public.booking_create_payment_request(p_owner uuid, p_project uuid, p_kind text, p_amount bigint, p_due_at timestamptz default null, p_quote uuid default null)
returns uuid language plpgsql security definer set search_path = public as $$
declare v_dest uuid; v_id uuid; p public.booking_projects%rowtype;
begin
  perform public.booking_assert_owner(p_owner);
  select * into p from public.booking_projects where id = p_project and owner_id = p_owner for update;
  if not found then raise exception 'booking: project not found' using errcode = 'P0002'; end if;
  if p.status in ('CLOSED','CANCELLED','DECLINED','EXPIRED') then raise exception 'booking: project is %', p.status using errcode = '23514'; end if;
  if p.total_idr is not null and p_amount > p.total_idr then raise exception 'booking: a request cannot exceed the project total' using errcode = '23514'; end if;
  select id into v_dest from public.booking_payment_destinations where owner_id = p_owner and superseded_at is null order by version desc limit 1;
  if v_dest is null then raise exception 'booking: no_payment_destination' using errcode = '23514'; end if;
  insert into public.booking_payment_requests (owner_id, project_id, kind, amount_idr, destination_version_id, quote_version_id, due_at)
    values (p_owner, p_project, p_kind, p_amount, v_dest, p_quote, p_due_at) returning id into v_id;
  if p_kind = 'deposit' and p.status = 'ACCEPTED' and p.deposit_due_idr > 0 then update public.booking_projects set status = 'DEPOSIT_DUE' where id = p_project; end if;
  perform public.booking_log(p_owner, p_project, null, 'owner', 'payment_requested', jsonb_build_object('kind', p_kind));
  return v_id;
end $$;

-- The client's "I have paid" (service role, after the guest portal checked their access). A claim, never a receipt.
create or replace function public.booking_submit_claim(p_request uuid, p_amount bigint, p_method text, p_reference text, p_paid_at timestamptz, p_proof_path text, p_idempotency_key text)
returns uuid language plpgsql security definer set search_path = public as $$
declare r public.booking_payment_requests%rowtype; v_id uuid; v_late boolean;
begin
  select * into r from public.booking_payment_requests where id = p_request for update;
  if not found then raise exception 'booking: request not found' using errcode = 'P0002'; end if;
  select id into v_id from public.booking_payment_claims where request_id = p_request and idempotency_key = p_idempotency_key;
  if v_id is not null then return v_id; end if;                                  -- the same submission twice is the same claim
  if r.status in ('CANCELLED','MERCHANT_CONFIRMED') then raise exception 'booking: request_not_open' using errcode = '23514'; end if;
  if r.status = 'PENDING_REVIEW' then raise exception 'booking: claim_already_pending' using errcode = '23514'; end if;
  -- late: the time this payment was for has been given up (the hold expired or the session was cancelled for it). Kept for triage, never auto-confirmed.
  select exists (select 1 from public.booking_sessions s where s.project_id = r.project_id and s.cancel_reason = 'hold_expired')
         and not exists (select 1 from public.booking_sessions s where s.project_id = r.project_id and s.status in ('HELD','CONFIRMED')) into v_late;
  begin
    insert into public.booking_payment_claims (owner_id, request_id, project_id, claimed_amount_idr, claimed_paid_at, method, reference, proof_storage_path, idempotency_key, exception_reason)
      values (r.owner_id, p_request, r.project_id, p_amount, p_paid_at, p_method, nullif(btrim(p_reference), ''), p_proof_path, p_idempotency_key, case when v_late then 'late_hold_expired' end) returning id into v_id;
  exception when unique_violation then
    -- two submissions with the same key racing: the second is the same claim; anything else is a reference already used
    select id into v_id from public.booking_payment_claims where request_id = p_request and idempotency_key = p_idempotency_key;
    if v_id is not null then return v_id; end if;
    raise exception 'booking: duplicate_reference' using errcode = '23505';
  end;
  update public.booking_payment_requests set status = 'PENDING_REVIEW' where id = p_request;
  perform public.booking_log(r.owner_id, r.project_id, null, 'client', 'proof_submitted', jsonb_build_object('method', p_method));
  return v_id;
end $$;

-- The merchant's decision. To accept they must say they checked their actual account; the ledger is written here and nowhere else.
create or replace function public.booking_review_claim(p_owner uuid, p_claim uuid, p_accept boolean, p_checked_account boolean, p_confirmed_amount bigint, p_reason text)
returns void language plpgsql security definer set search_path = public as $$
declare c public.booking_payment_claims%rowtype; r public.booking_payment_requests%rowtype; v_exc text; net_before bigint;
begin
  perform public.booking_assert_owner(p_owner);
  select * into c from public.booking_payment_claims where id = p_claim and owner_id = p_owner for update;
  if not found then raise exception 'booking: claim not found' using errcode = 'P0002'; end if;
  if c.status <> 'PENDING_REVIEW' then raise exception 'booking: claim_already_reviewed' using errcode = '23514'; end if;
  select * into r from public.booking_payment_requests where id = c.request_id for update;
  if p_accept is not true then
    if length(btrim(coalesce(p_reason, ''))) = 0 then raise exception 'booking: a rejection needs a reason' using errcode = '23514'; end if;
    update public.booking_payment_claims set status = 'REJECTED', reviewed_by = p_owner, reviewed_at = now(), rejection_reason = left(btrim(p_reason), 500) where id = p_claim;
    perform public.booking_refresh_request(c.request_id);
    perform public.booking_log(p_owner, c.project_id, null, 'owner', 'proof_rejected', '{}'::jsonb);
    return;
  end if;
  if p_checked_account is not true then raise exception 'booking: merchant_check_required' using errcode = '23514'; end if;
  if p_confirmed_amount is null or p_confirmed_amount <= 0 then raise exception 'booking: confirmed amount required' using errcode = '23514'; end if;
  net_before := public.booking_request_net_received_idr(c.request_id);
  v_exc := case when net_before + p_confirmed_amount < r.amount_idr then 'partial' when net_before + p_confirmed_amount > r.amount_idr then 'overpayment' else c.exception_reason end;
  update public.booking_payment_claims set status = 'MERCHANT_CONFIRMED', reviewed_by = p_owner, reviewed_at = now(), merchant_checked_account = true,
         confirmed_amount_idr = p_confirmed_amount, exception_reason = coalesce(v_exc, exception_reason) where id = p_claim;
  insert into public.booking_receipt_ledger (owner_id, project_id, request_id, claim_id, entry_type, amount_idr, recorded_by)
    values (p_owner, c.project_id, c.request_id, p_claim, 'receipt', p_confirmed_amount, p_owner);
  perform public.booking_refresh_request(c.request_id);
  perform public.booking_log(p_owner, c.project_id, null, 'owner', 'external_receipt_confirmed', '{}'::jsonb);
end $$;

-- A refund or correction happened outside Kretopia: record it as a separate reversal entry. Nothing is refunded automatically.
create or replace function public.booking_reverse_receipt(p_owner uuid, p_entry bigint, p_reason text)
returns bigint language plpgsql security definer set search_path = public as $$
declare o public.booking_receipt_ledger%rowtype; v_id bigint;
begin
  perform public.booking_assert_owner(p_owner);
  select * into o from public.booking_receipt_ledger where id = p_entry and owner_id = p_owner for update;
  if not found then raise exception 'booking: receipt not found' using errcode = 'P0002'; end if;
  begin
    insert into public.booking_receipt_ledger (owner_id, project_id, request_id, entry_type, amount_idr, reverses_entry_id, reason, recorded_by)
      values (p_owner, o.project_id, o.request_id, 'reversal', o.amount_idr, p_entry, p_reason, p_owner) returning id into v_id;
  exception when unique_violation then raise exception 'booking: already_reversed' using errcode = '23505';
  end;
  perform public.booking_refresh_request(o.request_id);
  perform public.booking_log(p_owner, o.project_id, null, 'owner', 'receipt_reversed', '{}'::jsonb);
  return v_id;
end $$;

-- ── access ──────────────────────────────────────────────────────────────────────────────────────────────────────────────
alter table public.booking_payment_destinations enable row level security;
alter table public.booking_payment_requests enable row level security;
alter table public.booking_payment_claims enable row level security;
alter table public.booking_receipt_ledger enable row level security;
drop policy if exists booking_destinations_owner_select on public.booking_payment_destinations;
create policy booking_destinations_owner_select on public.booking_payment_destinations for select to authenticated using (owner_id = auth.uid());
drop policy if exists booking_requests_owner_select on public.booking_payment_requests;
create policy booking_requests_owner_select on public.booking_payment_requests for select to authenticated using (owner_id = auth.uid());
drop policy if exists booking_claims_owner_select on public.booking_payment_claims;
create policy booking_claims_owner_select on public.booking_payment_claims for select to authenticated using (owner_id = auth.uid());
drop policy if exists booking_receipts_owner_select on public.booking_receipt_ledger;
create policy booking_receipts_owner_select on public.booking_receipt_ledger for select to authenticated using (owner_id = auth.uid());

revoke all on public.booking_payment_destinations, public.booking_payment_requests, public.booking_payment_claims, public.booking_receipt_ledger from public, anon, authenticated;
grant select on public.booking_payment_destinations, public.booking_payment_requests, public.booking_payment_claims, public.booking_receipt_ledger to authenticated;
grant all on public.booking_payment_destinations, public.booking_payment_requests, public.booking_payment_claims, public.booking_receipt_ledger to service_role;

revoke all on function public.booking_set_payment_destination(uuid,text,text,text,text,text), public.booking_submit_claim(uuid,bigint,text,text,timestamptz,text,text),
  public.booking_refresh_request(uuid) from public, anon, authenticated;
grant execute on function public.booking_set_payment_destination(uuid,text,text,text,text,text), public.booking_submit_claim(uuid,bigint,text,text,timestamptz,text,text),
  public.booking_refresh_request(uuid) to service_role;
revoke all on function public.booking_create_payment_request(uuid,uuid,text,bigint,timestamptz,uuid), public.booking_review_claim(uuid,uuid,boolean,boolean,bigint,text), public.booking_reverse_receipt(uuid,bigint,text) from public, anon;
grant execute on function public.booking_create_payment_request(uuid,uuid,text,bigint,timestamptz,uuid), public.booking_review_claim(uuid,uuid,boolean,boolean,bigint,text), public.booking_reverse_receipt(uuid,bigint,text) to authenticated, service_role;
