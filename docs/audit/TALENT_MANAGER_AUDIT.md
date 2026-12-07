# Talent Manager mode: read-only audit (2026-12-07)

Method: reading code and migrations only. Nothing was run in a browser, no database was queried, nothing was deployed. Files: `src/pages/TalentManager.tsx`, `src/pages/JoinWithCode.tsx`, `src/pages/Onboarding.tsx`, `supabase/functions/create-milestone-payment/index.ts`, migrations `20260326154115`, `20260904250000`, `20260910140000`.

## Verified by code
- **Activation:** `/talent-manager` (protected route) lets any signed-in user insert a `talent_managers` row (policy `manager_user_id = auth.uid()`), then sets `profiles.is_manager_mode = true`. There is no eligibility check: any account can become a manager.
- **Link generation:** the link is `${APP_URL}/join/<referral_code>`. `referral_code` is `UNIQUE` in the table; a duplicate returns error 23505 and the page asks for another code.
- **Link resolution:** `/join/:code` (`JoinWithCode`) upper-cases the code and stores it in `sessionStorage` (`partner_code` for `CREATIVETT` / `ARTISTREGISTRY`, otherwise `invite_code` and `manager_referral_code`), then sends a signed-in user to `/auth` and a guest to `/`.
- **Attribution:** at the end of onboarding, `Onboarding.tsx` calls `get_talent_manager_by_referral_code` (public-safe: returns only id and name, active managers only), inserts a `talent_referrals` row and calls `increment_manager_referrals`. Errors are logged and swallowed.
- **Money use:** `create-milestone-payment` finds the payee's active `talent_referrals` row with the service role and adds a **fixed 10%** manager commission (`MANAGER_COMMISSION_RATE`). The `commission_rate` column is not used for the amount.
- **Dashboard reads:** a manager sees only their own referrals and commissions (RLS on `manager_id`).

## Not verified
- That `increment_manager_referrals` exists and is locked on production: it is not in the repo's migrations (legacy backend only). Migration `20260910140000` locks earnings RPCs; I did not confirm this one.
- That any migration above is applied on production.
- A real end-to-end click, signup and commission run. No event or click is recorded when the link is merely opened.
- Behaviour when a guest opens the link, closes the tab and signs up later (the code lives in `sessionStorage`, so it is likely lost).

## Bugs and risks found
1. **Fixed (small):** a custom code that cleans to nothing (for example `---`) was saved as an empty referral code, and a custom code could equal a partner code (`CREATIVETT`, `ARTISTREGISTRY`), which `/join` then treats as a non-commission partner link. New `src/lib/talentManagerCode.ts` refuses empty, too-short (<4), too-long (>20) and reserved codes; test `talentManagerCode.test.ts` (4 tests). Not browser-checked.
2. **Not fixed, high (needs a migration):** `talent_referrals` INSERT policy is `WITH CHECK (true)` for any authenticated user. Anyone can insert a referral that attributes any `talent_user_id` to any manager, and `create-milestone-payment` then adds a 10% commission for that manager on that talent's gigs. Suggested fix (review only): insert through a SECURITY DEFINER function bound to `auth.uid()` as the talent, or `WITH CHECK (talent_user_id = auth.uid())`, plus a unique index on `talent_user_id`.
3. **Not fixed, medium:** uniqueness is `(manager_id, talent_user_id)`, so one talent can have several managers, and the payment function takes `limit(1)` with no ordering. The page promises the connection is permanent and cannot be reassigned; the database does not enforce that.
4. **Not fixed, low:** no guard against a manager referring themselves from a second account; managers can set their own displayed `commission_rate` at insert (it has no effect on the amount).
5. **Not fixed, low:** attribution is recorded only at onboarding completion; no clicks, visits or sources are tracked, so conversion cannot be measured.

## Follow-up (2026-12-07): proposed fix for findings 2 to 4 (review only, not applied)
`supabase/migrations/20261207110000_talent_referrals_own_insert_only.sql`: a person can insert only their own referral (`talent_user_id = auth.uid()`), never to their own manager row, and a unique index allows one manager per talent. Tested on a scratch PostgreSQL only (`supabase/tests/talent_referrals.sql`, run by `scripts/test-book-meeting-sql.sh`). Check for existing duplicate referrals before applying (query in the migration header). Finding 5 (no click tracking) and the self-referral-from-a-second-account case remain open.

## Residual gap: a manager referring themselves from a second account (proposal only, no code)
The referral policy (migration `20261207110000`) stops a manager attributing their own account, but a second account they control looks like any new talent. It cannot be closed by the database alone. Minimal mitigation, cheapest first:
1. **Pay on a delay and review (no code):** hold a manager's first commissions for a review window and compare payee, device, email domain and payout account between manager and referred talent before releasing.
2. **Block the obvious match (small code):** in `create-milestone-payment`, skip the commission when the manager's and the talent's payout (Stripe Connect) account or verified email are the same; log it for review.
3. **Cap the exposure:** a first-N-gigs or monthly commission cap per referred talent until a real brand has paid.
Recommended: 1 now, 2 when the first real commissions are due. Not implemented; the commission amount is a fixed 10% added to the brand's total, so a self-referral costs the brand, not Kretopia, which is why option 1 matters before payouts exist.
