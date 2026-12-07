# Affiliate program: scoping (one page, 2026-12-07)

**Status:** proposal only. No code, no payouts, no money handled by Kretopia. Facts about today's code come from `docs/audit/TALENT_MANAGER_AUDIT.md`.

## Goal
Let people bring **brands** onto Kretopia (not only talent) and be recognised for it.

## What we can reuse
- Talent Manager's unique link `/join/<CODE>` and its attribution row (`talent_referrals`), created at onboarding.
- Gap: it attributes talent only, records no clicks, and its insert policy is open (`WITH CHECK (true)`), so **it must be fixed before any money depends on it** (audit finding 2).

## Attribution rule (proposed)
1. First touch wins, stored when the brand account is created, valid for 90 days, never reassigned.
2. One affiliate per brand; self-referral and same-company referral are excluded.
3. Counted only when the brand completes a qualifying event (see below), not on sign-up.
4. Recorded server-side from the code carried through sign-up; add a click counter so conversion is measurable.

## Payout trigger options (decide with Ethan)
| Option | Trigger | Money risk | Notes |
|---|---|---|---|
| A. Credit only | Brand's first funded project or paid plan | none | Affiliate earns Kretopia credit or plan time; no cash |
| B. Fixed bounty | Brand pays its first invoice | low, manual | Paid by hand after review, with a hold period |
| C. Revenue share | % of fees for N months | high | Needs automated ledger and a licensed payout path |

## Legal and compliance questions for Ethan
- Is a referral commission paid to individuals in Indonesia taxable income we must withhold on, and who issues the receipt?
- Does paying commissions on brand spend make us a payment intermediary, or does a fixed bounty avoid that?
- Do we need an affiliate agreement and a disclosure rule (affiliates must say they are rewarded)?
- Which provider may hold and move the money (KrePay is shadow mode; no licensed provider is live)?
- Data: what may we tell an affiliate about the brand they referred (we propose: only that it joined and qualified).

## Risks
- No automatic payouts and no money handled by Kretopia until KrePay or a licensed provider is live; until then only option A, or B by hand.
- Fraud: fake brands, self-referral, forged attribution (see audit finding 2).
- Reputational: affiliates spamming brands; needs a code of conduct and removal right.
- Chargebacks or refunds after a bounty: hold period and clawback terms.

## Minimal pilot (proposed)
- 5 to 10 hand-picked affiliates, option A or B, 60-day pilot.
- Prerequisites: close the `talent_referrals` insert hole; add a brand-referral code type reusing `/join`; add a click counter; an admin-only list of referred brands and their qualifying event.
- Success: at least 5 qualified brands, no disputed attribution, Ethan's written answers on the questions above.
