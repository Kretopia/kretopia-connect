-- KrePay ledger foundation. REVIEW FILE: not applied anywhere. Additive only (new tables, functions, policies); touches no existing table,
-- wallet, payment or subscription row. Rollback: drop the krepay_* tables and functions (nothing else depends on them).
--
-- What the database itself enforces (the TypeScript module _shared/krepay/ledger.ts checks the same rules before asking):
--   * an entry has >= 2 lines, each a positive integer amount, debits = credits, one currency, lines only on accounts of that currency;
--   * entries and lines are immutable (no UPDATE, DELETE or TRUNCATE), corrections are reversal entries, and an entry is reversed at most once;
--   * a reversal mirrors its original exactly (same accounts and amounts, opposite sides);
--   * an idempotency key posts once; the same key with different content is refused, not silently replaced;
--   * accounts that represent money owed to people cannot go below zero, under concurrency, because the balance update takes the row lock;
--   * provider events are recorded once per (provider, event id), so a replayed webhook cannot post twice;
--   * only the service role can post; people can read only their own accounts and the lines on them.

create table if not exists public.krepay_ledger_accounts (
  id uuid primary key default gen_random_uuid(),
  owner_user_id uuid,
  kind text not null check (kind in ('user_available','user_pending','project_commitment','platform_revenue','recruiter_payable','provider_clearing','provider_fees','refunds_payable','adjustments','payee_settlement')),
  currency text not null check (currency ~ '^[A-Z]{3}$'),
  balance_minor bigint not null default 0,
  created_at timestamptz not null default now(),
  -- Money owed to people can never be negative. Enforced here, so no code path can forget it.
  constraint krepay_account_non_negative check (kind not in ('user_available','user_pending','project_commitment','recruiter_payable') or balance_minor >= 0),
  constraint krepay_account_owner_required check (kind not in ('user_available','user_pending','recruiter_payable','payee_settlement') or owner_user_id is not null)
);
create unique index if not exists krepay_ledger_accounts_unique on public.krepay_ledger_accounts (owner_user_id, kind, currency) nulls not distinct;

create table if not exists public.krepay_journal_entries (
  id uuid primary key default gen_random_uuid(),
  idempotency_key text not null unique check (length(btrim(idempotency_key)) > 0),
  payload_hash text not null,
  kind text not null,
  currency text not null check (currency ~ '^[A-Z]{3}$'),
  reverses_entry_id uuid unique references public.krepay_journal_entries(id),
  provider_ref text,
  created_at timestamptz not null default now()
);

create table if not exists public.krepay_journal_lines (
  id bigint generated always as identity primary key,
  entry_id uuid not null references public.krepay_journal_entries(id),
  account_id uuid not null references public.krepay_ledger_accounts(id),
  direction text not null check (direction in ('debit','credit')),
  amount_minor bigint not null check (amount_minor > 0)
);
create index if not exists krepay_journal_lines_entry on public.krepay_journal_lines (entry_id);
create index if not exists krepay_journal_lines_account on public.krepay_journal_lines (account_id);

create table if not exists public.krepay_provider_events (
  provider text not null,
  event_id text not null,
  event_type text not null,
  occurred_at timestamptz,
  received_at timestamptz not null default now(),
  processed_at timestamptz,
  status text not null default 'received' check (status in ('received','processed','ignored','failed')),
  entry_id uuid references public.krepay_journal_entries(id),
  primary key (provider, event_id)
);

-- Immutability ------------------------------------------------------------------------------------------------------------------------
create or replace function public.krepay_refuse_change() returns trigger language plpgsql as $$
begin raise exception 'krepay ledger is append-only: % on % is not allowed (post a reversal entry instead)', tg_op, tg_table_name using errcode = '42501'; end $$;

drop trigger if exists krepay_entries_immutable on public.krepay_journal_entries;
create trigger krepay_entries_immutable before update or delete on public.krepay_journal_entries for each row execute function public.krepay_refuse_change();
drop trigger if exists krepay_lines_immutable on public.krepay_journal_lines;
create trigger krepay_lines_immutable before update or delete on public.krepay_journal_lines for each row execute function public.krepay_refuse_change();
drop trigger if exists krepay_entries_no_truncate on public.krepay_journal_entries;
create trigger krepay_entries_no_truncate before truncate on public.krepay_journal_entries for each statement execute function public.krepay_refuse_change();
drop trigger if exists krepay_lines_no_truncate on public.krepay_journal_lines;
create trigger krepay_lines_no_truncate before truncate on public.krepay_journal_lines for each statement execute function public.krepay_refuse_change();

-- Line insert: currency match + balance update under the account's row lock (this is what makes overdraw impossible under concurrency) ---
create or replace function public.krepay_apply_line() returns trigger language plpgsql as $$
declare acct public.krepay_ledger_accounts; ent_currency text; signed bigint; normal_credit boolean;
begin
  select currency into ent_currency from public.krepay_journal_entries where id = new.entry_id;
  select * into acct from public.krepay_ledger_accounts where id = new.account_id for update;
  if acct.currency <> ent_currency then
    raise exception 'krepay: account % holds % but entry is %', acct.id, acct.currency, ent_currency using errcode = '23514';
  end if;
  normal_credit := acct.kind in ('user_available','user_pending','project_commitment','platform_revenue','recruiter_payable','refunds_payable','payee_settlement');
  signed := case when (new.direction = 'credit') = normal_credit then new.amount_minor else -new.amount_minor end;
  update public.krepay_ledger_accounts set balance_minor = balance_minor + signed where id = acct.id; -- check constraint refuses a negative owed balance
  return new;
end $$;
drop trigger if exists krepay_lines_apply on public.krepay_journal_lines;
create trigger krepay_lines_apply before insert on public.krepay_journal_lines for each row execute function public.krepay_apply_line();

-- Deferred integrity check per entry: >= 2 lines, balanced, and a reversal mirrors its original exactly ---------------------------------
create or replace function public.krepay_check_entry() returns trigger language plpgsql as $$
declare n int; d bigint; c bigint; rev uuid;
begin
  select count(*), coalesce(sum(amount_minor) filter (where direction='debit'),0), coalesce(sum(amount_minor) filter (where direction='credit'),0)
    into n, d, c from public.krepay_journal_lines where entry_id = new.entry_id;
  if n < 2 then raise exception 'krepay: entry % needs at least two lines', new.entry_id using errcode = '23514'; end if;
  if d <> c then raise exception 'krepay: entry % is unbalanced (debit %, credit %)', new.entry_id, d, c using errcode = '23514'; end if;
  select reverses_entry_id into rev from public.krepay_journal_entries where id = new.entry_id;
  if rev is not null and exists (
    (select account_id, case direction when 'debit' then 'credit' else 'debit' end, sum(amount_minor) from public.krepay_journal_lines where entry_id = rev group by 1,2
     except select account_id, direction, sum(amount_minor) from public.krepay_journal_lines where entry_id = new.entry_id group by 1,2)
    union all
    (select account_id, direction, sum(amount_minor) from public.krepay_journal_lines where entry_id = new.entry_id group by 1,2
     except select account_id, case direction when 'debit' then 'credit' else 'debit' end, sum(amount_minor) from public.krepay_journal_lines where entry_id = rev group by 1,2)
  ) then raise exception 'krepay: reversal % does not mirror entry %', new.entry_id, rev using errcode = '23514'; end if;
  return null;
end $$;
drop trigger if exists krepay_lines_check on public.krepay_journal_lines;
create constraint trigger krepay_lines_check after insert on public.krepay_journal_lines deferrable initially deferred for each row execute function public.krepay_check_entry();

-- The only way to post: idempotent, service role only ------------------------------------------------------------------------------------
create or replace function public.krepay_post_entry(p_idempotency_key text, p_kind text, p_currency text, p_lines jsonb, p_reverses uuid default null, p_provider_ref text default null)
returns uuid language plpgsql security definer set search_path = public as $$
declare h text; existing public.krepay_journal_entries; eid uuid; l jsonb;
begin
  h := md5(coalesce(p_kind,'') || '|' || coalesce(p_currency,'') || '|' || coalesce(p_reverses::text,'') || '|' || coalesce(p_lines::text,''));
  select * into existing from public.krepay_journal_entries where idempotency_key = p_idempotency_key;
  if found then
    if existing.payload_hash <> h then raise exception 'krepay: idempotency key % was already used with different content', p_idempotency_key using errcode = '23505'; end if;
    return existing.id;
  end if;
  begin
    insert into public.krepay_journal_entries(idempotency_key, payload_hash, kind, currency, reverses_entry_id, provider_ref)
      values (p_idempotency_key, h, p_kind, p_currency, p_reverses, p_provider_ref) returning id into eid;
  exception when unique_violation then
    -- a concurrent call with the same key won the race: return its entry (unless it is a second reversal of the same entry)
    select * into existing from public.krepay_journal_entries where idempotency_key = p_idempotency_key;
    if found and existing.payload_hash = h then return existing.id; end if;
    raise;
  end;
  for l in select * from jsonb_array_elements(p_lines) loop
    insert into public.krepay_journal_lines(entry_id, account_id, direction, amount_minor)
      values (eid, (l->>'account_id')::uuid, l->>'direction', (l->>'amount_minor')::bigint);
  end loop;
  -- Check balance / mirror rules NOW, inside this call, so a refused entry fails here (and rolls back with the caller) rather than at commit.
  set constraints public.krepay_lines_check immediate;
  set constraints public.krepay_lines_check deferred;
  return eid;
end $$;

-- Provider event inbox: first delivery claims, replays are told so ----------------------------------------------------------------------
create or replace function public.krepay_claim_provider_event(p_provider text, p_event_id text, p_event_type text, p_occurred_at timestamptz)
returns boolean language sql security definer set search_path = public as $$
  with ins as (insert into public.krepay_provider_events(provider, event_id, event_type, occurred_at) values (p_provider, p_event_id, p_event_type, p_occurred_at) on conflict do nothing returning 1)
  select exists (select 1 from ins) $$;

-- Helpers for the payment wiring (service role only) -------------------------------------------------------------------------------------
-- Find-or-create an account without a race (the unique index treats a NULL owner as one value).
create or replace function public.krepay_ensure_account(p_owner uuid, p_kind text, p_currency text)
returns uuid language plpgsql security definer set search_path = public as $$
declare aid uuid;
begin
  select id into aid from public.krepay_ledger_accounts where owner_user_id is not distinct from p_owner and kind = p_kind and currency = p_currency;
  if aid is not null then return aid; end if;
  insert into public.krepay_ledger_accounts(owner_user_id, kind, currency) values (p_owner, p_kind, p_currency) on conflict do nothing;
  select id into aid from public.krepay_ledger_accounts where owner_user_id is not distinct from p_owner and kind = p_kind and currency = p_currency;
  return aid;
end $$;

-- How much of a provider payment has already been recorded as refunded (so a cumulative provider figure becomes an exact delta).
create or replace function public.krepay_refunded_minor(p_provider_ref text)
returns bigint language sql stable security definer set search_path = public as $$
  select coalesce(sum(l.amount_minor), 0)::bigint
  from public.krepay_journal_entries e
  join public.krepay_journal_lines l on l.entry_id = e.id and l.direction = 'credit'
  join public.krepay_ledger_accounts a on a.id = l.account_id and a.kind = 'provider_clearing'
  where e.kind = 'refund' and e.provider_ref = p_provider_ref $$;

-- Per-account refunded amounts for one provider payment (refund entries debit the lines they give back).
create or replace function public.krepay_refunded_by_account(p_provider_ref text)
returns table(account_id uuid, amount_minor bigint) language sql stable security definer set search_path = public as $$
  select l.account_id, sum(l.amount_minor)::bigint
  from public.krepay_journal_entries e
  join public.krepay_journal_lines l on l.entry_id = e.id and l.direction = 'debit'
  where e.kind = 'refund' and e.provider_ref = p_provider_ref
  group by l.account_id $$;

-- Access ---------------------------------------------------------------------------------------------------------------------------------
alter table public.krepay_ledger_accounts enable row level security;
alter table public.krepay_journal_entries enable row level security;
alter table public.krepay_journal_lines enable row level security;
alter table public.krepay_provider_events enable row level security;

drop policy if exists krepay_accounts_owner_read on public.krepay_ledger_accounts;
create policy krepay_accounts_owner_read on public.krepay_ledger_accounts for select to authenticated using (owner_user_id = auth.uid());
drop policy if exists krepay_lines_owner_read on public.krepay_journal_lines;
create policy krepay_lines_owner_read on public.krepay_journal_lines for select to authenticated using (account_id in (select id from public.krepay_ledger_accounts where owner_user_id = auth.uid()));
drop policy if exists krepay_entries_owner_read on public.krepay_journal_entries;
create policy krepay_entries_owner_read on public.krepay_journal_entries for select to authenticated using (id in (select entry_id from public.krepay_journal_lines));
-- provider events: no policy = invisible to every client role.

revoke all on public.krepay_ledger_accounts, public.krepay_journal_entries, public.krepay_journal_lines, public.krepay_provider_events from public, anon, authenticated;
grant select on public.krepay_ledger_accounts, public.krepay_journal_entries, public.krepay_journal_lines to authenticated;
grant all on public.krepay_ledger_accounts, public.krepay_journal_entries, public.krepay_journal_lines, public.krepay_provider_events to service_role;
revoke all on function public.krepay_post_entry(text,text,text,jsonb,uuid,text) from public, anon, authenticated;
revoke all on function public.krepay_claim_provider_event(text,text,text,timestamptz) from public, anon, authenticated;
grant execute on function public.krepay_post_entry(text,text,text,jsonb,uuid,text) to service_role;
grant execute on function public.krepay_claim_provider_event(text,text,text,timestamptz) to service_role;
revoke all on function public.krepay_ensure_account(uuid,text,text) from public, anon, authenticated;
revoke all on function public.krepay_refunded_minor(text) from public, anon, authenticated;
grant execute on function public.krepay_ensure_account(uuid,text,text) to service_role;
grant execute on function public.krepay_refunded_minor(text) to service_role;
revoke all on function public.krepay_refunded_by_account(text) from public, anon, authenticated;
grant execute on function public.krepay_refunded_by_account(text) to service_role;
