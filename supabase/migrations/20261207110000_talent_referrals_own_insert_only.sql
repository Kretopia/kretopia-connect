-- REVIEW FILE: not applied anywhere. Closes the open insert on talent_referrals (docs/audit/TALENT_MANAGER_AUDIT.md, findings 2 to 4).
-- Before: any signed-in user could insert a referral attributing ANY talent to ANY manager (policy WITH CHECK (true)), and create-milestone-payment
-- adds a 10% manager commission from that row. One talent could also have several managers.
-- After: a person can only record THEIR OWN referral, never to themselves, and only one manager per talent. The sign-up code in Onboarding.tsx inserts
-- exactly that row (talent_user_id = the new user), so it keeps working. Service-role code is unaffected (it bypasses RLS).
-- BEFORE APPLYING, the unique index fails if a talent already has two managers. Look first:
--   select talent_user_id, count(*) from public.talent_referrals group by 1 having count(*) > 1;
-- Also review any rows whose talent_user_id is not the person who created them: they cannot be told apart after the fact.
-- ROLLBACK: drop policy "Talent records own referral" on public.talent_referrals; drop index if exists public.talent_referrals_one_manager_per_talent;
--           then recreate the old policy: create policy "System can insert referrals" on public.talent_referrals for insert to authenticated with check (true);
drop policy if exists "System can insert referrals" on public.talent_referrals;
drop policy if exists "Talent records own referral" on public.talent_referrals;
create policy "Talent records own referral" on public.talent_referrals for insert to authenticated
  with check (
    talent_user_id = auth.uid()
    and not exists (select 1 from public.talent_managers m where m.id = manager_id and m.manager_user_id = auth.uid())   -- no self-referral
  );
create unique index if not exists talent_referrals_one_manager_per_talent on public.talent_referrals (talent_user_id);
