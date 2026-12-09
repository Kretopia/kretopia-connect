# KrePay: connecting a bank, the options (decision needed)

Status: 2026-12-09. No provider chosen. Nothing live. Claims below come from the sources at the end; anything not found is marked **unverified**.

## Two different things

| | (a) Saving payout details | (b) Live account linking |
|---|---|---|
| What | The person types the bank details a client pays into | The person lets Kretopia read their account (balance, transactions) |
| Status | **Exists**: "Bank transfer for invoices" (EUR/SEPA IBAN, owner-only, shown masked to the last 4) | **Not built.** Interface and a disabled "Connect in real time" button only |
| Needs | Nothing new | A licensed provider, consent, per-country coverage |
| Kretopia sees | Only what was typed | Whatever scopes the person approves |

Money never moves through Kretopia in either case.

## Candidates (same three questions to each: Indonesia, Caribbean, price)

| Candidate | What we found | Unknown |
|---|---|---|
| Stripe Financial Connections | Our payments vendor already. Docs list businesses in many European countries as able to use it, **for US bank accounts** (list cut off in what we saw) | Whether it covers EU or Indonesian accounts for us: not shown. Check the supported-institutions page |
| Plaid | Own support pages: 18 European countries (incl. UK, DE, FR, ES, NL); US and Canada 10,000+ institutions | Indonesia and Caribbean: **not listed in what we found**. Its pages disagree on total countries |
| Salt Edge | Own page claims 5,000+ banks worldwide through one API | No official country list found; third-party trackers claim wider reach than Plaid (secondary source) |
| Indonesia | Bank Indonesia's SNAP is a national open API standard focused on **payments**; banks such as BCA and BRI publish SNAP APIs, some with account-information endpoints | No named account aggregator found. Whether OJK extends open banking beyond payments is reported by one tracker only: **unconfirmed**. Indonesia-first probably means bank-by-bank APIs or a licensed payment provider |
| Caribbean | Nothing found | Everything. Make no promise |

## Cost model (no figures until quoted)

Ask each for: price per linked account per month, per refresh or call, minimum commitment, sandbox terms, and what a failed or expired link costs.

## Consent and privacy (required whichever provider)

- One explicit consent screen per bank: what is read, why, for how long. Least scope (balances before transactions).
- Consent expires and must be renewed (EU rules require periodic re-consent: confirm the current period). Revoke in one tap; revoking deletes what the provider holds.
- Store only a masked last 4, institution name and an opaque provider reference. Never credentials or full numbers; never in logs.
- A data processing agreement with the provider; check where data is held. GDPR applies to EU people, Indonesia's personal data protection law to Indonesian ones.
- Kreto may use linked data only if the person allows it in "what Kreto can see"; connecting a bank is not consent for that.

## Data-model impact (when a provider is chosen)

- New owner-only `bank_links` (provider id, opaque reference, institution, last 4, scopes, consented_at, expires_at, revoked_at) and an append-only audit table. `invoice_sepa_beneficiaries` stays untouched.
- Provider tokens in a service-only table, never readable by the client.
- A webhook function. It must live on the Cloud backend (the legacy backend cannot receive deployments), which also means deciding how a Cloud function identifies a legacy account.

## Recommendation

Do not pick yet. Send the three questions to Plaid, Salt Edge and one Indonesian bank API programme (BCA or BRI), then decide on Indonesia coverage first. Until then the button stays disabled and says "coming soon".

## Shipped now

`src/lib/bankLinking/`: the provider interface (types), a stub adapter that refuses everything with no network or credentials, and the disabled state on "Bank transfer for invoices".

Sources: [Stripe Financial Connections](https://docs.stripe.com/financial-connections) · [Plaid support: what is supported per country](https://support.plaid.com/hc/en-us/articles/27895826947735-What-Plaid-products-are-supported-in-each-country-and-region) · [Plaid European coverage](https://plaid.com/docs/institutions/europe/) · [Salt Edge](https://saltedge.com/products/spectre) · [Plaid vs Salt Edge, third-party](https://openbankingtracker.com/api-aggregators/plaid/vs/salt-edge) · [Bank Indonesia SNAP](https://www.bi.go.id/id/layanan/standar/snap/default.aspx) · [Indonesia open banking, third-party](https://openbankingtracker.com/regulation/indonesia-open-banking)
