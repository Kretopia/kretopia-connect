# KrePay 2.0 — technical audit and delivery status (2026-12-03)

Scope: the repository `Kretopia/kretopia-connect` as of `main`. Not covered: the live production databases and dashboards (Stripe, Paddle, Supabase, Lovable), which this session cannot read. Everything below is from code, migrations and local tests.

## 1. What exists today (evidence)
| Area | State in the repository |
|---|---|
| Payment providers | **Stripe Connect** (`create-connect-account`, `check-connect-status`, `get-connect-balance`, `stripe-marketplace-webhook` ~890 lines, `capture-milestone-payment`, `create-milestone-payment`, `release-escrow`, `wallet-*`, `guest-wallet-*`), **Paddle subscription slice** (`paddle-webhook`, `_shared/paddle*.ts`, signature check, `paddle_webhook_events`, pure entitlement reducer). |
| Wallets | `wallet_debit` / `wallet_credit` RPCs on `numeric(10,2)`; `wallet-transfer` debits, credits, and on failure re-credits in **separate calls** (not one transaction). Creator wallets elsewhere are in integer cents. |
| Money representation | **Mixed**: `numeric(10,2)`, `numeric(12,2)` (commissions), `integer … _cents` (ThriveFund). No single rule, no currency on every amount. |
| Ledger | **None.** Balances are mutable columns; there is no immutable, balanced journal, no reversal model, no reconciliation. |
| Refunds / disputes | Stripe `charge.refunded` is received but only notifies a person to "verify manually" (`stripe-marketplace-webhook`, "Known gap: refunds and disputes"). No automated ledger effect. |
| Fees | `platformFees.ts` tiers, mirrored client/server **by hand**. |
| Entitlements | `profiles.subscription_tier` read directly in ~33 client files and many edge functions; `PREMIUM_ENFORCED` kick-off switch exists and is currently `true` (decision pending, see `docs/repo/SECURITY_AUDIT_20261203.md` #3). |
| Onboarding | Connect onboarding exists; no provider-capability state model, no individual / sole trader / company distinction in code. |
| Recruiter commissions | `milestone commission` tables exist for project milestones; no Recruit & Earn earning lifecycle. |

## 2. Risks found
1. **No immutable ledger**: a bug or a replay can change money without a trace. (Addressed in this delivery, as a foundation, not yet wired.)
2. **Non-atomic wallet transfer** (debit, credit, compensating credit in three calls). Not changed here.
3. **Mixed precision** (`numeric(10,2)` vs cents) with no currency discipline. New code uses integer minor units + ISO currency (`money.ts`).
4. **Refund/dispute events have no automated accounting effect.**
5. **Entitlement logic scattered.** New pure resolver provided (`entitlements.ts`); existing call sites **not migrated**.

## 3. What this delivery adds (all new files, nothing existing modified)
| File | Purpose | Tested |
|---|---|---|
| `supabase/functions/_shared/krepay/money.ts` | integer minor units, currency exponent table, explicit rounding, exact allocation | unit tests |
| `…/ledger.ts` | double-entry rules as pure checks (balance, ≥2 lines, positive integers, single currency, idempotency key, reversal, overdraw) | unit tests |
| `…/states.ts` | transition tables for payment, earning, payout, subscription, connected-account capability; `isAuthoritativeSuccess` | unit tests |
| `…/commissions.ts` | platform fee + recruiter commission + multi-recipient split, self-referral block, exact proportional refund, release-once helper | unit tests |
| `…/entitlements.ts` | single resolver: provider status + grace + period end → paid access | unit tests |
| `…/providers.ts` | provider interfaces; capability table of what is **implemented in code today** (not what providers could do) | n/a (types) |
| `supabase/migrations/20261203130000_krepay_ledger_foundation.sql` | append-only ledger, immutability, reversal-once and mirror check, idempotency, non-negative owed balances under row locks, provider-event inbox, RLS, service-role-only posting | **local Postgres 16** (`supabase/tests/krepay_ledger_foundation.sql`, 9 check groups, plus 4-way concurrent overdraw and 4-way same-key races) |

## 4. Status of each layer (seven levels)
| Item | Implemented | Tested locally | Provider sandbox | Provider account approved | Production credentials | Live payment | Live payout |
|---|---|---|---|---|---|---|---|
| Money, ledger rules, states, split, entitlements (TypeScript) | yes | yes | no | n/a | n/a | no | no |
| Ledger migration | yes (**not applied anywhere**) | yes, scratch Postgres | n/a | n/a | n/a | no | no |
| Stripe Connect payments / payouts / onboarding | pre-existing | not re-tested here | not verified here | unknown | unknown | **not verified** | **not verified** |
| Paddle subscriptions | pre-existing slice | pre-existing tests | not verified here | unknown | unknown | not verified | n/a |
| Ledger wired to Stripe invoice and payment-link payments + refunds (shadow mode, `KREPAY_LEDGER_MODE=shadow`, off by default) | yes (not deployed, not enabled) | yes: unit, real-handler and real-Postgres end to end | no | unknown | no | **not verified** | n/a |
| Ledger wired to milestones, escrow, wallet top-ups/transfers/payouts, disputes, Paddle subscriptions | **no** | no | no | no | no | no | no |
| Unified KrePay IA / UI redesign, Kreto visual pass | **no** | no | n/a | n/a | n/a | n/a | n/a |
| Analytics KPIs, admin ops console, recruiter earnings engine, membership billing UI | **no** | no | no | no | no | no | no |

## 5. Not done, and why
This session delivered a verified **foundation**. The following were not built: provider adapters behind the new interfaces, posting real payments/refunds/payouts into the ledger, the Recruit & Earn earnings engine and UI, membership checkout/portal flows, admin operations and audit console, KPI analytics, the unified KrePay navigation and Kreto-branded visual redesign. Each needs either provider credentials/approval, a decision about the legacy production backend (changes there are applied only by pasted, reviewed SQL), or UI work that should be reviewed incrementally.

## 6. Decisions and actions needed from you
- **Apply the migration**: review `20261203130000_krepay_ledger_foundation.sql`; the legacy backend takes it only by paste.
- **Provider choice and approvals**: Stripe Connect remains the only implemented route for marketplace flows; Paddle for subscriptions. No new provider availability is assumed.
- **`PREMIUM_ENFORCED`**: confirm the intended value before any entitlement migration.
- **Pricing and plan contents**: not invented here; `entitlements.ts` maps existing tiers into plan families only.
- **Custody/escrow**: any holding of funds needs regulatory review by the licensed provider's terms; this code does not custody money, it only records provider facts.

## 7. Payment wiring (slice 1): what it does and does not do
Hook: one `try` block in `stripe-marketplace-webhook/index.ts`, after the duplicate check and before event dispatch, calling `shadowRecordStripeEvent` (`_shared/krepay/recordPayment.ts`).
- **Mode**: `KREPAY_LEDGER_MODE` unset or anything other than `shadow` means off and nothing is called. Shadow never throws, never changes the HTTP answer, the invoice update or any notification (tested on the real handler, with the ledger working, broken, and off).
- **Recorded**: `checkout.session.completed`, paid, `kind` = `invoice` or `payment_link`: `Dr provider_clearing / Cr payee_settlement` for the provider's `amount_total` and currency. `charge.refunded` for a payment recorded this way: the provider's cumulative refunded figure becomes an exact delta (`krepay_refunded_minor`), never beyond the payment.
- **Not recorded, on purpose**: provider processing fees (not in the event), milestone and escrow payments, wallet top-ups/transfers/payouts, disputes, Paddle subscriptions, a payment with no named payee, a refund whose original payment the ledger never saw (all skipped and logged, never guessed).
- **Consequence**: coverage is partial, so ledger balances are **not authoritative for any person**; `payee_settlement` is a record of what was paid for a payee and settled by the provider, not a balance KrePay lets them withdraw.
- **Idempotency**: key `stripe:<event id>:payment` / `stripe:refund:<charge>:<cumulative>`; a redelivered event returns the same entry (checked on real Postgres).
- **To switch on (your decision, in this order)**: apply the migration (paste), deploy `stripe-marketplace-webhook`, set `KREPAY_LEDGER_MODE=shadow`, watch the `KrePay ledger (shadow)` log lines, compare ledger totals with Stripe for a period before building anything on top.
- **Rollback**: unset the variable (instant); the tables can stay.
