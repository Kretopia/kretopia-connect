-- KrePay disputes. REVIEW FILE: not applied anywhere. Requires 20261203130000_krepay_ledger_foundation.sql. Additive:
--   * two new platform-level account kinds, dispute_holds and dispute_losses (both debit-normal, no owner, may go any way: they are not anyone's balance);
--   * krepay_open_disputes(): read-only, one row per recorded dispute and where it stands.
-- The balance trigger already treats every kind it does not list as credit-normal as debit-normal, so no function needs to change.
-- It cannot read the application's own state of a dispute: the application stores none (it only raises a notification). The ledger rows are the only record.
-- Rollback: drop the function; the extra kinds are inert (restore the old check only if no account of those kinds exists).

alter table public.krepay_ledger_accounts drop constraint if exists krepay_ledger_accounts_kind_check;
alter table public.krepay_ledger_accounts add constraint krepay_ledger_accounts_kind_check
  check (kind in ('user_available','user_pending','project_commitment','platform_revenue','recruiter_payable','provider_clearing','provider_fees','refunds_payable','adjustments','payee_settlement','dispute_holds','dispute_losses'));

-- state: open (withdrawn, no outcome yet) | reinstated (won: money returned) | lost (money gone, unallocated)
create or replace function public.krepay_open_disputes()
returns table(dispute_id text, payment_intent text, currency text, amount_minor bigint, withdrawn_at timestamptz, state text)
language plpgsql stable security definer set search_path = public as $$
begin
  return query
  select regexp_replace(w.idempotency_key, '^stripe:dispute:(.*):withdrawn$', '\1'),
         w.provider_ref,
         w.currency,
         (select sum(l.amount_minor) from public.krepay_journal_lines l where l.entry_id = w.id and l.direction = 'debit')::bigint,
         w.created_at,
         case
           when exists (select 1 from public.krepay_journal_entries r where r.reverses_entry_id = w.id) then 'reinstated'
           when exists (select 1 from public.krepay_journal_entries x where x.idempotency_key = regexp_replace(w.idempotency_key, ':withdrawn$', ':lost')) then 'lost'
           else 'open'
         end
  from public.krepay_journal_entries w
  where w.kind = 'dispute_withdrawal'
  order by w.created_at;
end $$;

revoke all on function public.krepay_open_disputes() from public, anon, authenticated;
grant execute on function public.krepay_open_disputes() to service_role;
