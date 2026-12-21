# supabase/functions/_shared
- Read company plan limits, pool resets, the evaluation and the downgrade rule only from `_shared/companyPlan.ts`, and referral commissions only from `_shared/referralCommission.ts`, because plan conditions scattered in components drift from what the server enforces; both stay unwired until the company tables exist in production.
