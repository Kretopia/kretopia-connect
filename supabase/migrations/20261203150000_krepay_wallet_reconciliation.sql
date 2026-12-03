-- KrePay wallet cutover tools. REVIEW FILE: not applied anywhere. Requires 20261203130000_krepay_ledger_foundation.sql. Additive: two functions, no table
-- change, no change to `wallets`. Both are service-role only and READ `public.wallets`; neither writes to it.
--
--   krepay_wallet_reconciliation()            read-only: per person, the wallet balance vs the ledger's user_available balance (USD, minor units).
--   krepay_post_wallet_opening_balances()     operator action, run on purpose: for each wallet whose balance is HIGHER than the ledger knows, posts the
--                                             difference as an opening entry (Dr adjustments / Cr user_available). It never posts a negative difference
--                                             (a ledger above its wallet is reported as needs_review, never forced) and never touches `wallets`.
--
-- Cutover order: apply this and the foundation migration; deploy the wallet functions with KREPAY_LEDGER_MODE=shadow; at a quiet moment run
-- select * from public.krepay_post_wallet_opening_balances();  then select * from public.krepay_wallet_reconciliation() where diff_minor <> 0;
-- From then on a non-zero diff is a wallet movement the ledger did not see (or saw differently): investigate it, do not edit either side silently.
-- Rollback: drop both functions.

create or replace function public.krepay_wallet_reconciliation()
returns table(user_id uuid, wallet_minor bigint, ledger_minor bigint, diff_minor bigint)
language plpgsql stable security definer set search_path = public as $$
begin
  return query
  select coalesce(w.user_id, a.owner_user_id) as user_id,
         coalesce(round(w.balance * 100), 0)::bigint as wallet_minor,
         coalesce(a.balance_minor, 0)::bigint as ledger_minor,
         (coalesce(round(w.balance * 100), 0) - coalesce(a.balance_minor, 0))::bigint as diff_minor
  from public.wallets w
  full outer join public.krepay_ledger_accounts a
    on a.owner_user_id = w.user_id and a.kind = 'user_available' and a.currency = 'USD'
  where w.user_id is not null or (a.kind = 'user_available' and a.currency = 'USD')
  order by 1;
end $$;

create or replace function public.krepay_post_wallet_opening_balances()
returns table(user_id uuid, action text, minor bigint)
language plpgsql security definer set search_path = public as $$
declare r record; adj uuid; acct uuid; delta bigint; eid uuid;
begin
  adj := public.krepay_ensure_account(null, 'adjustments', 'USD');
  for r in select * from public.krepay_wallet_reconciliation() loop
    if r.wallet_minor = 0 and r.ledger_minor = 0 then continue; end if;
    delta := r.wallet_minor - r.ledger_minor;
    if delta = 0 then user_id := r.user_id; action := 'in_sync'; minor := 0; return next; continue; end if;
    if delta < 0 then user_id := r.user_id; action := 'needs_review'; minor := delta; return next; continue; end if;
    acct := public.krepay_ensure_account(r.user_id, 'user_available', 'USD');
    eid := public.krepay_post_entry(
      'opening:wallet:' || r.user_id::text || ':' || r.ledger_minor::text || ':' || r.wallet_minor::text, 'opening_balance', 'USD',
      jsonb_build_array(
        jsonb_build_object('account_id', adj, 'direction', 'debit', 'amount_minor', delta),
        jsonb_build_object('account_id', acct, 'direction', 'credit', 'amount_minor', delta)),
      null, 'opening:wallets');
    user_id := r.user_id; action := 'opened'; minor := delta; return next;
  end loop;
end $$;

revoke all on function public.krepay_wallet_reconciliation() from public, anon, authenticated;
revoke all on function public.krepay_post_wallet_opening_balances() from public, anon, authenticated;
grant execute on function public.krepay_wallet_reconciliation() to service_role;
grant execute on function public.krepay_post_wallet_opening_balances() to service_role;
