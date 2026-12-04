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
| Ledger wired to milestone payments (non-escrow checkout, escrow capture), manager-commission transfers and their refunds (shadow mode) | yes (not deployed, not enabled) | yes: unit, real-handler and real-Postgres end to end | no | unknown | no | **not verified** | **not verified** |
| Ledger wired to internal-wallet top-ups and wallet-to-wallet transfers (shadow mode), plus read-only reconciliation and an operator opening-balance function (review-only migration) | yes (not deployed, not enabled, migration not applied) | yes: unit, real-handler (off / working / broken ledger) and scratch-Postgres SQL checks | no | unknown | no | **not verified** | n/a (no wallet withdrawal exists) |
| Ledger wired to creator cash-outs (Stripe payout from the creator's own connected account, recorded at `payout.paid`, reversed if returned) (shadow mode), plus read-only payout reconciliation (review-only migration) | yes (not deployed, not enabled, migration not applied) | yes: unit, real-handler (off / working / broken ledger), scratch-Postgres SQL checks and end to end | no | unknown | no | n/a | **not verified** |
| Ledger wired to card disputes (withdrawal held at platform level, reinstated if won, unallocated loss if lost) (shadow mode), plus read-only `krepay_open_disputes()` (review-only migration) | yes (not deployed, not enabled, migration not applied) | yes: unit, real-handler (off / working / broken ledger), scratch-Postgres SQL checks and end to end | no | unknown | no | **not verified** | n/a |
| Ledger wired to Kretopia plan payments collected by **Paddle** (`transaction.completed`: revenue net of tax, Paddle fee, amount due from Paddle) (shadow mode), plus read-only reconciliation against the Paddle event ledger (review-only migration) | yes (not deployed, not enabled, migration not applied) | yes: unit, real-handler (off / working / broken ledger), scratch-Postgres SQL checks and end to end | **no** (payload shape from Paddle's documentation, no sandbox event exercised) | unknown | no | **not verified** | n/a |
| Ledger wired to approved **Paddle refunds** of plan payments (`adjustment.*`, action refund: revenue, fee and amount due from Paddle reversed; a reversed refund is mirrored) (shadow mode), plus read-only refund reconciliation (review-only migration) | yes (not deployed, not enabled, migration not applied) | yes: unit, real-handler (off / working / broken ledger), scratch-Postgres SQL checks and end to end | **no** (payload shape from Paddle's documentation) | unknown | no | **not verified** | n/a |
| Paddle **credits** (`adjustment.*`, action credit / credit_reverse): **deliberately not posted**; reported as `credit_not_recorded`, plus a read-only watch of the credit events held (review-only migration) | n/a: no posting rule (see section 14) | yes: unit, real-handler (off / working / broken ledger) and scratch-Postgres SQL checks that nothing is posted | no | unknown | no | n/a | n/a |
| Ledger wired to approved **Paddle chargebacks** of plan payments (`adjustment.*`, action chargeback: revenue, fee and amount due from Paddle given back, one ceiling with refunds; reversed by status `reversed` or by a matching `chargeback_reverse`) (shadow mode), plus read-only chargeback reconciliation (review-only migration). Warnings are **not** posted; the chargeback fee is slice 10 (section 16) | yes (not deployed, not enabled, migration not applied) | yes: unit, real-handler (off / working / broken ledger), scratch-Postgres SQL checks and end to end | **no** (payload shape and initial status from Paddle's documentation, no sandbox event exercised) | unknown | no | **not verified** | n/a |
| Ledger wired to the **Paddle chargeback fee** of an approved chargeback (`payout_totals.chargeback_fee`, posted in the payout currency as its own entry, not reversed with the chargeback) (shadow mode), plus read-only fee reconciliation (review-only migration) | yes (not deployed, not enabled, migration not applied) | yes: unit, real-handler (off / working / broken ledger), scratch-Postgres SQL checks and end to end | **no** (schema from Paddle's documentation; no payload with a real chargeback fee; whether it is deducted, returned or already inside `totals.fee` is not documented) | unknown | no | **not verified** | n/a |
| Ledger wired to Stripe plan subscriptions, paid-circle subscriptions, Paddle chargeback warnings, guest wallets, ThriveFund (contributions and tranche releases), Stripe processing fees, dispute fees | **no** | no | no | no | no | no | no |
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

## 8. Milestone wiring (slice 2): what the code does, what the ledger records, what it cannot see
Read from the code, not assumed:
- The brand pays **one** checkout (talent rate + platform fee + manager commission when the payee has an active manager) **on the platform's own Stripe balance**; there is no destination charge.
- Non-escrow: money is final at `checkout.session.completed`. Escrow: the checkout only **authorises a hold** (nothing recorded); money is final at capture (`payment_intent.succeeded` on the escrow PaymentIntent, whose metadata carries the breakdown). One entry per PaymentIntent (`stripe:milestone:<pi>:payment`), so the two paths can never both post.
- The manager commission is transferred out to the manager's connected account (`transfer.created`, metadata names milestone and manager).
- **Finding: no code path transfers the TALENT share to the payee.** Only the manager commission is transferred. The milestone is marked paid and an invoice says "Talent received", but the talent share stays on the platform's Stripe balance. The ledger records it truthfully as *held and owed* (`user_pending`), never as settled. If payees are paid by another process (manual bank transfer, an unlisted function), that process is invisible to the ledger and the `user_pending` balances will only grow. **This needs a product/finance answer before any balance is shown to a creator.**

Entry: `Dr provider_clearing (total) / Cr user_pending (talent) / Cr platform_revenue (fee) / Cr recruiter_payable (manager)`. Manager transfer: `Dr recruiter_payable / Cr provider_clearing`. Refunds: the provider's cumulative refunded figure becomes an exact delta, spread over the original credit lines **in proportion to what each still holds** (never beyond a line's original amount; a full refund ends at zero).

What is skipped and reported (never guessed): no payee, split that does not add up to the provider's total, unreadable breakdown, a commission with no resolvable manager (`talent_managers.manager_user_id`), unsupported currency.

Limits to know:
- **Provider events must be delivered.** Whether the Stripe endpoint is subscribed to `payment_intent.succeeded` and `transfer.created` cannot be seen from the repository. If not, escrow captures and manager transfers are not recorded (the non-escrow checkout is). Check the endpoint's event list in Stripe before relying on totals.
- **A failed shadow write is logged, not retried.** The webhook answers 200 as before, so Stripe does not redeliver; a lost entry needs a reconciliation job (not built).
- **Balances are per person, pooled across payments.** The database refuses an entry that would push a person's owed balance below zero (for example a refund of a commission already transferred when nothing else is owed). It cannot tell which payment a transferred commission belonged to.
- Provider processing fees, ThriveFund, wallets, disputes and subscriptions are still not recorded; ledger balances are **not authoritative for anyone**.

## 9. Wallet wiring (slice 3): what the code does, what the ledger records, what it cannot see
Read from the code, not assumed:
- The internal wallet is `wallets.balance` (USD, `numeric`), moved only by the `wallet_credit` / `wallet_debit` RPCs. It is **one USD bucket**; the currency label of a transfer only selects a limit bucket.
- Top-up: `wallet-topup` creates a Stripe Checkout; `wallet-topup-confirm` (client-triggered) re-verifies it with Stripe (paid, same user, same amount, USD) and credits. `wallet-transfer` debits the sender, credits the recipient and, if the second step fails, re-credits the sender.
- **There is no withdrawal from the internal wallet.** `wallet-payout` pays out of the creator's own Stripe Connect balance (`creator_wallets`), a separate system; it is not wired.

Recorded (only after the application's own step succeeded; off unless `KREPAY_LEDGER_MODE=shadow`; never throws, never changes the response):
- Top-up: `Dr provider_clearing / Cr user_available` (verified Stripe amount), key `wallet:topup:<topup id>`.
- Transfer: `Dr user_available (sender) / Cr user_available (recipient)`, key `wallet:transfer:<transfer id>`.

Not recorded: refunds of a top-up (the application does not reduce the wallet either, so recording would make ledger and wallet diverge; reconciliation will show it), the compensating credit of a failed transfer (the pair never completed), guest wallets (separate tables), provider fees, payouts.

Cutover (migration `20261203150000_krepay_wallet_reconciliation.sql`, review-only, applied by paste):
1. Apply both ledger migrations, deploy the three functions, set `KREPAY_LEDGER_MODE=shadow`.
2. Balances that existed before the ledger are not in it. At a **quiet moment**, an operator runs `krepay_post_wallet_opening_balances()`: it posts `wallet − ledger` only where positive (`Dr adjustments / Cr user_available`, idempotent key), never writes `wallets`, and leaves negative differences as `needs_review`. Money moving between reading the wallet and posting can leave a small difference; reconcile afterwards with `krepay_wallet_reconciliation()` (read-only).
3. Until a person's balance is opened, the database refuses their ledger transfers (non-negative rule); this is logged as `failed` and the real transfer is unaffected.

Limits: ledger balances are still **not authoritative**; a lost shadow write is logged, not retried (no reconciliation job); no real Stripe or sandbox event has been exercised.

## 10. Payout wiring (slice 4): which money-out paths exist, which one is recorded, and what it cannot see
Every money-out call in `supabase/functions`, read from the code:
| Path | Money moves | Ledger |
| --- | --- | --- |
| `wallet-payout` → `stripe.payouts.create` **on the creator's connected account**, status from `payout.*` in `stripe-wallet-webhook` | creator's own Stripe balance → their bank | **recorded** (this slice) |
| Manager commission `stripe.transfers.create` (`stripe-marketplace-webhook`, `capture-milestone-payment`) | platform balance → manager's connected account | already recorded in slice 2 via `transfer.created` |
| Talent share of a milestone | **no code path** (slice 2 finding) | held and owed (`user_pending`), never settled |
| `thrivefund-release-milestone` → `stripe.transfers.create` | platform balance → creator's connected account | **not recorded**: ThriveFund contributions are not in the ledger, so a release would have no inflow to match |
| `release-escrow`, `batch-milestone-payout`, `capture-milestone-payment` captures | capture of a held payment | milestone captures already recorded (slice 2) |
| Internal wallet | no withdrawal exists | n/a (slice 3) |

Recorded (off unless `KREPAY_LEDGER_MODE=shadow`; never throws; the webhook answers as before): `payout.paid` → `Dr payee_settlement (creator) / Cr provider_clearing`, key `stripe:payout:<id>:paid`, one entry per payout whatever the number of events. `payout.failed` → the exact mirror only if a paid entry exists (a bank return); a payout that never paid has nothing to undo. The creator is resolved from the connected account on the signed event (`creator_wallets.stripe_account_id`), never from payload claims. Pending/in-transit, the platform's own payouts and unknown accounts are skipped.

**Limit that matters:** a connected balance is funded by more than the ledger sees (manager commissions, ThriveFund tranches, direct charges, anything before the ledger). A payout can therefore take `payee_settlement` **below zero**. It is deliberately not refused (the money really left); the negative figure is the measure of what the ledger cannot see, not a creator's balance. `krepay_payout_reconciliation()` (review-only migration `20261203160000`, read-only) compares `creator_payouts` with the ledger per payout: `matched`, `in_flight`, `missing_in_ledger` (a lost shadow write), `amount_differs`, `ledger_not_reversed`, `ledger_only` (for example an automatic Stripe payout the application never recorded).

Also: a payout reported `paid` that the application's own webhook update could not store is retried by Stripe and the ledger key keeps it single; a lost shadow write is logged, not retried (reconciliation finds it). No real Stripe or sandbox event has been exercised; whether the Stripe endpoint delivers `payout.paid` / `payout.failed` for connected accounts cannot be seen from the repository.

## 11. Dispute wiring (slice 5): what the application does, what Stripe does, what the ledger records
Read from the code: `stripe-marketplace-webhook` receives `charge.dispute.created` and **only raises a high-priority notification** ("Payment disputed — needs review"). It changes no milestone, invoice or balance and reverses no transfer to a payee. The application keeps no dispute record at all. In Stripe a card dispute withdraws the disputed amount (and a fee) from the platform's balance; a win returns the amount, a loss keeps it withdrawn. This is Stripe's documented lifecycle and cannot be checked from the repository.

Recorded (off unless `KREPAY_LEDGER_MODE=shadow`; never throws; the webhook answers and notifies as before). **Platform level only**: no payee balance is touched, because the application does not touch it either. Every entry carries the payment intent as `provider_ref`.
| Event | Entry |
| --- | --- |
| `charge.dispute.created` carrying a withdrawal (a negative balance transaction), or `charge.dispute.funds_withdrawn` | `Dr dispute_holds / Cr provider_clearing`, key `stripe:dispute:<id>:withdrawn` |
| `charge.dispute.closed` won, or `charge.dispute.funds_reinstated` | exact mirror of the withdrawal (`…:reinstated`) |
| `charge.dispute.closed` lost | `Dr dispute_losses / Cr dispute_holds` (`…:lost`) |
Rules: only a dispute on a payment the ledger recorded (`kind payment`: invoice, payment link, milestone) is posted; an inquiry (`warning_*`) moves no money and posts nothing; an outcome without a recorded withdrawal posts nothing; a lost dispute is never reinstated afterwards, nor a reinstated one lost. Replays and the duplicate event types collapse into one entry.

**Not recorded, on purpose:**
- **Who bears a lost dispute.** With destination charges the loss lands on the platform unless the transfer to the payee is reversed; the application has never done that, and it is a finance decision. `dispute_losses` is therefore an unallocated platform-level account, not a charge to anyone.
- The dispute **fee** (provider fees are not recorded anywhere yet).
- Disputes of **wallet top-ups**: their entry is a `wallet_topup`, not a `payment`, so the dispute is skipped and reported; the application does not reduce the wallet either.
- Evidence submission and deadlines.

**Delivery limit that matters:** `docs/reports/STRIPE_WEBHOOK_ENDPOINT_MATRIX.md` lists only `charge.dispute.created` for this endpoint. If the live endpoint is subscribed to that event alone, the withdrawal is recorded only when the created payload already carries the withdrawal, and **won / lost outcomes are never recorded** (they stay `open`). To be complete the endpoint also needs `charge.dispute.funds_withdrawn`, `charge.dispute.closed` (and optionally `funds_reinstated`). Whether it is subscribed cannot be seen from the repository.

`krepay_open_disputes()` (review-only migration `20261203170000`, which also widens the account-kind check to the two new kinds) lists each recorded dispute as `open`, `reinstated` or `lost`, with its payment intent and amount. There is no application-side record to reconcile against.

## 12. Subscription wiring (slice 6): three subscription systems exist, one is recorded
Read from the code:
| System | How money moves | Ledger |
| --- | --- | --- |
| Kretopia plans via **Paddle** (`paddle-webhook`, `BILLING_PROVIDER=paddle`) | Paddle is merchant of record: it collects, accounts for tax, takes its fee and pays Kretopia the remainder. `transaction.completed` is already subscribed (runbook) and is treated as a receipt only | **recorded** (this slice) |
| Kretopia plans via **Stripe** (`create-checkout`, mode subscription, polled by `check-subscription`) | Stripe subscription on the platform account | **not recorded**: no webhook handles `invoice.paid` or subscription events; the only observable event is the first `checkout.session.completed` (amount 0 during the 7-day trial), so recording it would show a partial, misleading revenue stream and no renewals |
| Paid circles (`join-paid-circle`, mode subscription, destination charge with `application_fee_percent`) | creator's connected account receives the payment minus the platform fee | **not recorded**: the fee amount is on the subscription, not in the first session event, and renewals are not handled by any function (`activateCircleSubscription` grants a fixed 30 days) |

Recorded (off unless `KREPAY_LEDGER_MODE=shadow`; never throws; the webhook answers, claims and updates profiles exactly as before; the hook runs before member attribution because the money is real even when no member matches):
`transaction.completed` → `Dr provider_clearing (earnings) / Dr provider_fees (fee) / Cr platform_revenue (earnings + fee)`, key `paddle:txn:<id>:completed`, kind `subscription_payment`. Tax never appears (Paddle remits it). The entry is posted only if Paddle's own figures add up (`earnings + fee + tax = total`) and the currency is consistent; free or fully discounted transactions and unreadable payloads are skipped and reported. **First slice to record a provider fee** (Paddle gives it in the payload; Stripe does not).

**Limits that matter:**
- **Refunds**: recorded by the next slice (section 13), but only once the notification destination is subscribed to `adjustment.*`. Until then a refunded plan payment stays as revenue.
- `provider_clearing` is shared by providers in one currency; this slice's entries are told apart by kind and key prefix `paddle:`.
- Amounts are in the transaction currency; conversion to the payout currency (`details.payout_totals`) and Paddle's payout to the bank are not modelled.
- **Not verified against a real Paddle event.** The field names (`details.totals.earnings/fee/tax/total`) follow Paddle's documentation; the repository has no captured sandbox payload. The fail-closed checks mean a different shape posts nothing rather than something wrong.
- A lost shadow write is logged, not retried. `krepay_subscription_reconciliation()` (review-only migration `20261203180000`, read-only) compares the Paddle event ledger with the ledger: `matched`, `missing_in_ledger`, `amount_differs`, `not_recordable`, `ledger_only`.

## 13. Paddle refund wiring (slice 7): what is recorded, what is refused, what you must switch on
**Action needed from you first:** the live Paddle notification destination is subscribed to `transaction.completed` and `subscription.*` (runbook), not to `adjustment.created` / `adjustment.updated`. Without that subscription no refund event reaches the function, nothing is recorded, and refunded plan payments stay as revenue. The code cannot check or change this; it is a Paddle dashboard setting.

Recorded (same shadow switch, same never-throws rule; `paddle-webhook` calls one dispatcher, `shadowRecordPaddleEvent`):
- `adjustment.*` with `action = refund` and `status = approved` → `Dr platform_revenue (earnings + fee) / Cr provider_clearing (earnings) / Cr provider_fees (fee)`, kind `subscription_refund`, key `paddle:adj:<id>:approved`, referencing the original transaction. Pending, rejected and non-refund adjustments are ignored.
- `status = reversed` after an approval → the exact mirror entry (`reversal:subscription_refund`, key `paddle:adj:<id>:reversed`). The database allows a reversal once and only of an entry it mirrors.

Fail-closed rules (each skips and reports, never guesses):
- the original payment must be in the ledger (`no_original_payment`) and in the same currency;
- Paddle's figures must add up (`earnings + fee + tax = total`);
- a non-zero `retained_fee` is skipped (`no_breakdown`): which part of the fee Paddle keeps is not in a form this slice can split safely;
- cumulative refunded revenue for a transaction may not exceed the payment (`refund_exceeds_payment`); a replay of an already recorded approval is unaffected.

Checked: unit and real-handler tests, SQL checks on scratch Postgres, and an end-to-end run on real Postgres (half refund, replay without duplicate, second half, over-refund refused, reversal freeing room, a new refund after it, unknown payment skipped; platform revenue, clearing and fees all back to zero, no unbalanced entry).

Not recorded: partial-fee-retention refunds; conversion to the payout currency. Chargebacks: see section 15. Credits: see section 14 (deliberately not posted).

**Not verified against a real Paddle event.** The adjustment field semantics (`totals.fee`, `totals.earnings`, `totals.retained_fee`, `transaction_id`, `status`) follow Paddle's documentation; the repository has no captured payload. A different shape posts nothing rather than something wrong.

`krepay_subscription_refund_reconciliation()` and `krepay_subscription_refunded_revenue()` (review-only migration `20261203190000`, service role only, read-only) compare the stored `adjustment.*` events with the ledger: `matched`, `in_flight`, `missing_in_ledger`, `amount_differs`, `not_recordable`, `ledger_not_reversed`, `ledger_only`. It can only show what Paddle events were stored, so it cannot detect a destination that is not subscribed.

## 14. Paddle credits (slice 8): deliberately NOT posted, and why
Requested: wire Paddle credits into the ledger. Not done as a posting rule, because the money effect cannot be stated from what is documented or observed. This is a decision, not an omission.

What Paddle's own documentation says (read from the public pages "Create transaction adjustments" and the adjustments overview):
- A credit gives the customer part or all of a transaction amount "as a credit"; it reduces the amount due on an issued invoice "without returning funds", and needs no approval from Paddle.
- Credits can only be created for **manually-collected transactions (invoices)**.
- The create response carries `credit_applied_to_balance`; the transaction `details.totals` carry `credit`, `credit_to_balance` and `balance`. None of these is defined on those pages.

What the documentation does **not** say, and the ledger needs:
- whether Paddle's balance owed to Kretopia falls when the credit is created, or only when it is applied to a later transaction;
- what `credit_reverse` is, when it is created, or how its totals are signed (the pages do not mention it at all);
- what `totals.fee` / `earnings` / `retained_fee` mean for a credit (in the one example, `fee` is 0 and `earnings` equals the subtotal).

What the repository shows: `createTransaction` (`_shared/paddleApi.ts`) creates only `collection_mode: "automatic"` transactions, and the plan checkout, renewals and `subscription.*` handling all use that path. By the documented rules a credit cannot exist on a Kretopia plan payment. A credit could still reach the webhook if someone credits a manually-collected invoice raised in the Paddle dashboard, outside the application.

Any entry would therefore assert a cash effect nobody has confirmed, on an event the documented flow does not produce. Posting it would make the ledger look more complete than it is.

What was delivered instead:
- The recorder answers `ignored / credit_not_recorded` for `credit` and `credit_reverse` in every status, with any figures and for any transaction, and posts nothing. The refund recorder, its room check and its reversals are unaffected (tested). Chargebacks keep `kind_not_wired`.
- `krepay_subscription_credit_watch()` (review-only migration `20261203200000`, read-only, service role only) lists every credit event held in `paddle_webhook_events` (latest per adjustment) with its action, status, transaction, figures and whether the credited payment is in the ledger, so a credit that does arrive is seen. It cannot see events the Paddle destination does not send, and the destination is currently not subscribed to `adjustment.*` (section 13).

To turn this into a posting rule, the ledger needs (a) a captured sandbox credit event and a credit_reverse event, and (b) a decision on the accounting: for example contra-revenue against `refunds_payable` until the credit is applied, or against `provider_clearing` if Paddle confirms it lowers the payout. Paddle support (sellers@paddle.com) can answer (a) in writing.

## 15. Paddle chargebacks (slice 9): what is recorded, what is refused, what the documentation does not say
Unlike credits (section 14), chargebacks can occur on Kretopia's automatic plan payments: Paddle, as merchant of record, creates the adjustment by itself "when a customer successfully disputes a charge" and describes it as the disputed amount being refunded. Its totals carry the same fields as a refund's, so it is recorded with the same arithmetic, under its own kind, and the same assumption as for refunds applies: that the adjustment's `earnings` is what Paddle stops owing Kretopia.

Recorded (same shadow switch, same never-throws rule, same dispatcher):
- `adjustment.*` with `action = chargeback` and `status = approved` → `Dr platform_revenue (earnings + fee) / Cr provider_clearing (earnings) / Cr provider_fees (fee)`, kind `subscription_chargeback`, key `paddle:adj:<id>:approved`, referencing the original transaction.
- **One ceiling with refunds**: `krepay_subscription_refunded_revenue()` (replaced by migration `20261203210000`) now counts refunds and chargebacks that were not reversed; revenue given back never exceeds the payment.
- Reversal, exactly once, by the same key `paddle:adj:<id>:reversed`, from either signal: the chargeback's own `status = reversed` (the documentation says Paddle sets it when a chargeback reversal is created), or a `chargeback_reverse` event. A `chargeback_reverse` names no chargeback, so it is matched by transaction, currency and revenue against the recorded chargebacks still open: exactly one match mirrors it; none posts nothing (`no_open_chargeback`), several post nothing (`ambiguous_chargeback`).

Fail-closed rules: only status `approved` posts (the documentation does not name a chargeback's initial status, so any other status is ignored and the reconciliation reports it `status_unrecognised`); the same figure checks as refunds (figures add up, currency consistent, no `retained_fee`, original payment in the ledger, same currency).

**Not posted, deliberately:**
- `chargeback_warning` and `chargeback_warning_reverse`: the documentation calls them early warnings but also says "the amount is refunded", and never says whether money moves. Posting a warning and then the chargeback could count the same money twice. Reported as `ignored / chargeback_warning_not_recorded` and listed by the reconciliation (`warning_not_recorded`).
- **The chargeback fee**: see section 16 (recorded separately, from `payout_totals`).

**What the documentation does not state**, so tests and code follow the schema, not a captured event: the initial status of a chargeback, whether partial chargebacks exist, how `chargeback_reverse` totals relate to the original, whether `adjustment.updated` is sent when a chargeback becomes reversed, and a chargeback payload example. The docs also say `chargeback_reversal` in one place and `chargeback_reverse` in the action list; the action list is followed. No Paddle sandbox event was exercised.

**Action needed from you:** the Paddle notification destination must be subscribed to `adjustment.created` (Paddle says chargebacks are announced by it) and `adjustment.updated`. Without it nothing arrives and a chargeback stays as revenue (section 13).

`krepay_subscription_chargeback_reconciliation()` and `krepay_open_subscription_chargebacks()` (review-only migration `20261203210000`, service role only, read-only) compare the stored events with the ledger: `matched`, `missing_in_ledger`, `amount_differs`, `not_recordable`, `status_unrecognised`, `ledger_not_reversed`, `reverse_unlinked`, `warning_not_recorded`, `ledger_only`. It cannot see events the destination does not send.

## 16. Paddle chargeback fee (slice 10): recorded from `payout_totals`, with three assumptions the documentation does not settle
Requested: wire the chargeback fee. It is recorded, as its own entry, with the assumptions below stated rather than hidden.

What the documentation says (adjustment schema, read through a fetch agent): `payout_totals` is a "breakdown of how this adjustment affects your payout balance"; `payout_totals.chargeback_fee` is "chargeback fees incurred for this adjustment", returned for actions `chargeback` and `chargeback_warning`; `amount` is the fee "converted into the payout currency"; `original` is the fee before conversion, `{ amount, currency_code }` or `null` when it is already in the payout currency; `payout_totals.currency_code` is the payout currency.

Recorded (same shadow switch, never throws; `shadowRecordPaddleEvents` returns a second result only for an approved chargeback, and the webhook logs both):
- approved `chargeback` with a positive `payout_totals.chargeback_fee.amount` → `Dr provider_fees / Cr provider_clearing`, kind `subscription_chargeback_fee`, key `paddle:adj:<id>:chargeback_fee`, provider_ref the transaction, **in the payout currency** (`amount`). A redelivery, or both `adjustment.created` and `adjustment.updated`, give one entry; the ledger refuses the same key with a different amount (reported as a failure, nothing corrupted).
- It is **independent of the revenue entry**: a chargeback whose revenue cannot be recorded (unknown payment, ceiling reached) still records its fee, because the fee is a cost either way.
- Fail-closed: only status `approved`; absent, null or zero fee → `ignored / no_chargeback_fee`; an amount that is not a non-negative integer string, a missing or unsupported payout currency, or an `original` that is neither null nor `{ amount, currency_code }` → skipped. `original` is validated and shown, never posted.
- The field is read **only for action `chargeback`**. The documentation's own list-adjustments example shows a non-zero `chargeback_fee` (`"10"`) on a **refund**, against its description; reading it there would post a fee for a refund, so it never is.

Assumptions, not documented:
1. **Separate from `totals.fee` / `retained_fee`.** The adjustment reports list it as its own column and `payout_totals.fee` and `chargeback_fee` are sibling fields, but no page says so. If Paddle includes it in `totals.fee`, the fee would be counted twice (once as a smaller refund of revenue, once here).
2. **Deducted from what Paddle owes Kretopia.** Inferred from "affects your payout balance" and "incurred"; the direction and timing are not stated.
3. **Not returned when the chargeback is reversed.** The documentation says `chargeback_reverse` returns "the amount held" and is silent on the fee. The fee is therefore **not** reversed with the chargeback (the cost was incurred); the reconciliation reports `kept_after_reversal` so someone confirms with Paddle whether it came back. If it did, ledger costs are overstated by that amount.
`chargeback_warning` fees are not posted either (warnings post nothing, section 15).

Limits that show in the data: the fee is in the **payout** currency while revenue entries are in the **transaction** currency and conversion is not modelled, so a chargeback on a EUR payment with a USD fee debits `provider_fees` and credits `provider_clearing` in USD while the payment sits in EUR: the USD clearing balance can go negative. Amounts are assumed to be minor-unit integer strings (the examples are, no page says so). No Paddle sandbox event was exercised; no payload with a real chargeback fee exists in the documentation or the repository.

`krepay_subscription_chargeback_fee_reconciliation()` (review-only migration `20261203220000`, read-only, service role only, independent of the other KrePay Paddle migrations) compares the stored chargeback events with the fee entries: `matched`, `missing_in_ledger`, `amount_differs`, `not_recordable`, `not_due`, `kept_after_reversal`, `ledger_only`. It cannot see events the destination does not send, and the destination must be subscribed to `adjustment.created` / `adjustment.updated` (section 13).

To settle the assumptions: a captured sandbox chargeback with its `payout_totals`, and Paddle's written answer (sellers@paddle.com) on whether the fee is deducted from the payout, included in `totals.fee`, and returned on a reversal.
