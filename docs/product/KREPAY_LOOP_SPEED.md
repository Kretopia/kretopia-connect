# KrePay: the payment loop's speed (build note, v1)

Companion to `KREPAY_PROOF_OF_PAYMENT.md`, which stays as written. This note records how the loop loads today and what the proof-of-payment build must respect so it does not slow the loop down again.

## How the loop loads now (`src/pages/ThrivePay.tsx`)
1. **One read per person, not per address.** The account (`get_own_payment_identifiers`) and the wallet (balance and the last 15 transactions, asked together) are read when the person arrives. A tab change or a return from Stripe does not read them again; a confirmed top-up reads the wallet once more.
2. **The page draws after the account row.** Stripe's balance (`get-connect-balance`) and requirements (`check-connect-status`) are slow, because they are a second service. They fill in behind the page and a failure there is logged, never a blank page.
3. **The cash-flow overview** (`KrePayDashboard`) reads invoices and expenses together, so it is one round trip once it mounts, which is now right after step 2 and not after Stripe.

## Measured
Not measured against production: there are no production logs or phone in the build environment. `src/pages/__tests__/ThrivePayLoading.test.tsx` fails on the previous behaviour (the page waiting for Stripe, two serial wallet reads, a reload on every address change) and passes now.

## What the proof-of-payment build must respect (aligned with the design doc)
- **Lazy by default.** The "Proof of payment" row on a milestone or invoice shows the status chip from the row's own data (Uploaded, Under review, Verified, Rejected: the same four words as the design doc). The file is opened only on request, through a short-lived signed link; no proof is fetched while the loop loads.
- **No waiting on documents.** Uploading is its own action with its own progress; it never holds the page, the invoice or the milestone.
- **Words stay as designed.** "Verified" means the document was checked; the interface never says "payment confirmed" or "paid by Kretopia". Nothing in the speed work changes a milestone's paid state.
- **Budget per step** (perceived, on a phone): the page draws in about one round trip; a tab switch draws at once (no network); a button press shows its busy state in under 100 ms even when the server takes longer (the pay pages already do: `PayInvoice`, `PayLink`).

## Open
- The two pay pages create the checkout on the server (`create-invoice-checkout`, `create-payment-link-checkout`). Their time is the provider's and the function's; it needs the function logs to measure, and it is not changed here.
- `KrePayDashboard` reads every invoice and expense of the person. Fine for now; a range filter or a precomputed summary is the next step if an account grows large.
