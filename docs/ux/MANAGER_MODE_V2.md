# Manager Mode v2 — design for approval (Step A, no code, no schema applied)

Status: **proposal, waiting for Noé's "go"**. Nothing in this document is built. Step B (schema, RLS, ledger, UI behind a flag) starts only after approval of this file and of the decisions in section 9.
Date: 2026-12-10. Author: lead engineer (Claude). Inputs: chat CEO Ethan + CTO Noé 10 Dec 2026; code and migrations in `main` (after PR #466, Talent Manager overhaul); `docs/audit/TALENT_MANAGER_AUDIT.md`; `docs/audit/MIGRATION_HEALTH_2026-12-10.md`.

Money truthfulness applies to everything below: **Stripe LIVE was never enabled.** No copy may suggest funds are held, split or paid out automatically by Kretopia unless that is true on the day. The ledger **records and computes**; it does not move money. Unknown is never shown as zero. Amounts are never summed across currencies.

## 1. The request in one paragraph

An agency or manager of talents invites creatives, tracks their jobs and payments, brings their own clients, and either gives a job to people on their roster, or finds others (post an opportunity, smart matching, browsing). The manager earns a percentage of what the talent makes. The split is computed automatically and the dashboard shows it clearly.

## 2. What exists today (verified in code, not in production)

| Piece | State |
|---|---|
| Activation | `/talent-manager`: any signed-in user can create a `talent_managers` row (policy `manager_user_id = auth.uid()`), no eligibility check. |
| Link | `/join/<code>` → onboarding writes a `talent_referrals` row (manager ↔ talent). Public-safe lookup RPC `get_talent_manager_by_referral_code`. |
| Roster | The referrals ARE the roster. No invitation record, no terms, no acceptance, no way for a talent to leave or for a manager to end. |
| Rate | `talent_managers.commission_rate` exists and is **ignored**: the payment function uses a constant `MANAGER_COMMISSION_RATE = 0.10`. |
| Money | `create-milestone-payment` adds the commission **on top of the brand's total**: `brandTotal = talentRate + platformFee + managerCommission` (`create-milestone-payment/index.ts:209-210`). The talent keeps 100% of their rate. `capture-milestone-payment` records `referral_commissions` and, when the manager has an active Stripe Connect account, creates a Stripe transfer (`milestone_commission_transfers`, idempotent per milestone and manager). |
| Clients / jobs | Manager has none: no manager clients, no managed jobs. Jobs are ordinary Studio projects with no link to a manager. |
| Open findings | `talent_referrals` INSERT is `WITH CHECK (true)` (anyone can attribute anyone); several managers can claim one talent; fix drafted as `20261207110000_talent_referrals_own_insert_only.sql`, **unapplied**. |

**Two contradictions to resolve before building** (decisions D1 and D2): (a) today the manager's cut is an *extra cost to the brand*, so "the manager earns a % of what the talent makes" is not what the code does; (b) the rate is a promise on screen (`commission_rate`) but the payment uses a constant.

## 3. Principles

1. **Consent before money.** A talent sees the exact split, in their currency, *before* accepting a representation and *before* accepting a managed job.
2. **Terms are versioned and immutable.** A change creates a new version that takes effect only when the talent accepts it, and only for jobs created after acceptance (prospective).
3. **Either side can leave.** The talent can end the representation at any time; the manager can end it too. Ending never rewrites past ledger rows; jobs already started keep their snapshot terms until they close.
4. **Ledger, not balances.** Append-only commission ledger; corrections are new rows; integer minor units; one currency per row; snapshot of rate and base on every row.
5. **Manager sees only what the relationship grants.** Their jobs and their talents' managed income; never a talent's private clients, non-managed income, wallet, messages or tax data.
6. **A managed job is a normal Studio project.** Tagged with a revocable link. Nothing forks.
7. **No promise we cannot keep.** "Computed" and "recorded" are not "paid". Payouts are external unless and until a real payout path exists.

## 4. Information architecture

`/talent-manager` becomes a workspace with six sections in one shell (same `FeaturePageHeader` + Wrapped shell as Scout, already used by the overhaul):

| Section | Purpose | Primary question it answers |
|---|---|---|
| **Overview** | Numbers per currency, what needs me (pending invites, jobs awaiting talent, payments to confirm), growth | "What should I do today?" |
| **Roster** | Talents, state (invited / active / paused / ended), current terms, jobs and earnings per talent | "Who do I represent, on what terms?" |
| **Clients** | The manager's own clients (private to the manager), contact and notes, jobs per client | "Who do I work with?" |
| **Jobs** | Managed jobs by stage: draft, offered, accepted, in progress, delivered, paid | "What is in flight?" |
| **Earnings** | The commission ledger: accrued / confirmed / paid out externally, per currency, export | "What am I owed and why?" |
| **Invites** | Link and by-email invitations, pending/expired, terms attached | "Who have I asked?" |

For the **talent** (same account, different view): a "Representation" card in Passport/Settings and `/talent-manager/representation` showing who represents them, the current terms, jobs managed, the commission taken per payment, and **Leave** / **Pause**. Brand-side: a managed job shows "Managed by <agency>" on the project and invoice, nothing else.

Routes (new, under the existing `/talent-manager`): `/talent-manager` (Overview), `/talent-manager/roster`, `/talent-manager/clients`, `/talent-manager/jobs`, `/talent-manager/jobs/new`, `/talent-manager/earnings`, `/talent-manager/invites`, and `/representation/:invitationToken` for the talent's accept page. Add each lazy route to `src/lib/routePrefetch.ts`.

## 5. Flows (each ends in a state the user can see and undo)

**F1 Invite.** Manager → Invites → "Invite a creative": by link (reusable) or by email/profile. Chooses terms: commission %, base, scope, optional note → "Preview what the talent will see" → send. The invitation stores the exact terms version. Link invitations are tied to the manager's profile and expire (default 14 days) and can be revoked.
**F2 Accept.** Talent opens the invitation (signed in or after sign-up). Sees: who, what % of what, an **example with their own currency** ("On a 1,000.00 EUR job you would receive 900.00 EUR and Ana's Agency 100.00 EUR"), scope, how to leave. Buttons: Accept, Decline, Ask a question (message). Acceptance records `accepted_at` and the terms version. Nothing is retroactive.
**F3 Change terms.** Manager proposes new terms (version n+1) → talent gets a notification and must accept; until then version n applies. Rate caps (D3) are enforced in the database, not in the UI.
**F4 Leave / end.** Talent: Leave (immediate for new jobs; existing started jobs keep their snapshot until closed, shown plainly). Manager: End representation. Link revocation revokes **future** attribution only.
**F5 Bring a client.** Manager → Clients → add client (name, company, contact, currency, notes). Private to the manager (`owner = manager`). A client can be *shared with a talent on a job* by the manager's choice; sharing a job never exposes the client's other data.
**F6 Create a job (four entry points, one output).**
  1. *For my client, assign a roster talent:* pick client → brief → pick talent(s) → set the talent's rate/budget → **talent sees the split and accepts** → Studio project created.
  2. *Post as an opportunity:* same brief, published as an opportunity (existing `opportunities`), manager tag on it; whoever applies must **accept the split on application**; manager picks.
  3. *Smart match:* reuse Scout's matching for the brief; manager reviews suggestions and invites; the matched talent accepts the split (they may not be on the roster; then the split applies only if they join the roster, otherwise **no commission** — a non-roster talent is never charged a manager cut).
  4. *Browse:* same as 3 via Browse.
  Output in all cases: a normal Studio project (the brief, members, milestones) plus a row in `project_management_links` (revocable). Terms snapshot: rate, base, who bears it.
**F7 Payment recorded → ledger.** When a milestone payment is **recorded or confirmed** (see section 7) the system writes one accrual row per managed project payment. Reversals (refund, dispute lost, manual correction) write a reversal row. The manager marks an accrual as *paid out externally* (bank transfer outside Kretopia) with a reference; the talent can see that line too.
**F8 Dispute.** Talent flags a commission line ("this should not apply") → opens a review item visible to both and to Kretopia support. No automatic resolution.

## 6. Wireframes (mobile first; 1440 px adds a second column, same blocks)

```
OVERVIEW (390 px)                       ROSTER
┌──────────────────────────┐            ┌──────────────────────────┐
│ ‹ Talent Manager         │            │ Roster            + Invite│
│ Overview Roster Clients… │ (tabs)     │ ┌──────────────────────┐ │
│ ──────────────────────── │            │ │ ◯ Ana Rivera  Active │ │
│ Needs you (3)            │            │ │ 10% of talent net    │ │
│  • 2 invites unanswered  │            │ │ 4 jobs · EUR 380.00  │ │
│  • 1 job waits for talent│            │ └──────────────────────┘ │
│  • 1 payment to confirm  │            │ ┌──────────────────────┐ │
│ ──────────────────────── │            │ │ ◯ Leo K.  Invited ⏳  │ │
│ Commission (per currency)│            │ │ expires in 9 days     │ │
│  EUR  accrued   120.00   │            │ └──────────────────────┘ │
│  EUR  confirmed 380.00   │            │ Filters: state · currency │
│  USD  accrued    50.00   │            └──────────────────────────┘
│  (never added together)  │
│ [Create a job]  [Invite] │
└──────────────────────────┘

TALENT SEES BEFORE ACCEPTING             JOB (manager)
┌──────────────────────────┐            ┌──────────────────────────┐
│ Ana's Agency invites you │            │ New job · step 3 of 4    │
│ Commission  10% of what  │            │ Client  Acme · brief ✓   │
│ you receive (after       │            │ Talent  Ana Rivera       │
│ platform fee)            │            │ Rate    1,000.00 EUR     │
│ Example, 1,000.00 EUR:   │            │ ┌ Split Ana will see ──┐ │
│   You        900.00 EUR  │            │ │ Ana      900.00 EUR  │ │
│   Agency     100.00 EUR  │            │ │ Agency   100.00 EUR  │ │
│ Applies to: jobs your    │            │ │ (platform fee billed │ │
│ agency creates/manages   │            │ │  to the client)      │ │
│ You can leave any time.  │            │ └──────────────────────┘ │
│ [Accept] [Decline] [Ask] │            │ [Back]     [Send offer]  │
└──────────────────────────┘            └──────────────────────────┘

EARNINGS (ledger)
┌─────────────────────────────────────────────────────────────┐
│ Currency [EUR ▾]  State [All ▾]  Period [Dec 2026 ▾]  Export│
│ Date   Job / client   Talent   Base     Rate  Commission  State
│ 12-03  Acme logo      Ana    1000.00   10%     100.00    Confirmed
│ 12-05  Acme logo      Ana   -1000.00   10%    -100.00    Reversal ↩ (refund)
│ Totals EUR: accrued 0.00 · confirmed 0.00 · paid externally 0.00
│ Empty: "No managed payment recorded yet." Error: "Couldn't load — not zero."
└─────────────────────────────────────────────────────────────┘
```
Touch targets 48 px; tabs scroll horizontally on 390 px; every number has a text label (not colour alone); the example box on the talent screen uses the talent's own currency.

## 7. Data model (all additive; nothing renamed or dropped; applied by Noé's manual paste)

Existing `talent_managers`, `talent_referrals`, `referral_commissions`, `milestone_commission_transfers` **stay as they are** (legacy, still read by the v1 dashboard). v2 adds:

| Table | Key columns | Notes |
|---|---|---|
| `manager_representations` | `id`, `manager_id → talent_managers`, `talent_user_id`, `status` (invited, active, paused, ended), `invited_at`, `accepted_at`, `ended_at`, `ended_by`, `end_reason` | One **active** per talent (partial unique index) unless D4 allows multi-manager. |
| `representation_terms` | `id`, `representation_id`, `version`, `commission_bps` (0–10000), `base` (`talent_net`, `gross`), `bearer` (`talent`, `client`), `scope` (`managed_jobs`, `all_jobs`), `proposed_by`, `proposed_at`, `accepted_at`, `effective_from` | **Immutable rows.** Active terms = latest accepted. CHECK `commission_bps <= cap` (D3). |
| `manager_invitations` | `id`, `manager_id`, `token_hash`, `email_hash?`/`profile_id?`, `terms_id`, `expires_at`, `revoked_at`, `accepted_representation_id` | Token stored hashed. |
| `manager_clients` | `id`, `manager_id`, `name`, `company`, `email`, `currency`, `notes`, `created_at` | Owner-only. Optional later: link to existing `clients` table (decision after reading how `/clients` stores rows). |
| `project_management_links` | `project_id`, `manager_id`, `representation_id`, `client_id?`, `terms_id` (snapshot), `source` (own_client, opportunity, smart_match, browse), `created_at`, `revoked_at` | The tag on a normal project. Revocable. |
| `commission_ledger` | `id`, `manager_id`, `representation_id`, `terms_id`, `project_id`, `milestone_id`, `payment_ref`, `livemode bool`, `kind` (accrual, reversal, paid_external, confirmation), `reverses_id?`, `currency`, `base_minor bigint`, `rate_bps`, `commission_minor bigint`, `recorded_at`, `recorded_by`, `note` | **Append-only**: triggers refuse UPDATE, DELETE, TRUNCATE (same pattern as `krepay_journal_entries`). Unique `(milestone_id, kind)` for accrual and unique `reverses_id` give idempotency. Integer minor units, one currency per row. |
| `commission_disputes` | `id`, `ledger_id`, `raised_by`, `reason`, `status`, `resolved_by`, `resolved_at` | F8. |

Computation (deterministic, in one SQL function `record_managed_payment(milestone_id, payment_ref, livemode)` called when a payment is recorded or confirmed, plus one for reversals): `commission_minor = round_half_even(base_minor × rate_bps / 10000)`; base per `representation_terms.base`; snapshot copied onto the row. A payment on a project with no active management link writes nothing. A `livemode = false` (test) row is stored and **never displayed as earnings** (shown only in an explicit "Test data" filter). Sums are `GROUP BY currency`, never across.

**Where it plugs in:** `capture-milestone-payment` already records `referral_commissions`; v2 adds a call to `record_managed_payment` in the same place, inside a feature flag, and does **not** change what Stripe charges. Whether the amount charged changes (D1) is a separate decision.

## 8. Security and RLS (summary; full policy text goes in Step B, with cross-tenant tests)

| Table | Manager | Talent | Brand / others | Service role |
|---|---|---|---|---|
| `manager_representations`, `representation_terms` | read/insert/propose own; end own | read own; accept/leave own | none | all |
| `manager_invitations` | own | via token RPC only | none | all |
| `manager_clients` | own rows only | none (never) | none | all |
| `project_management_links` | own | read for own projects | read the managed-by label on projects they belong to | all |
| `commission_ledger` | read own rows; insert only through the function | read rows where they are the talent (their own split) | none | insert via function |
| `commission_disputes` | read/insert on own rows | read/insert on own rows | none | all |

Rules: no table grants to `anon`; every function `SECURITY DEFINER` with fixed `search_path`; invitation acceptance and ledger writes only through RPCs that check `auth.uid()`; **cross-tenant tests** (manager A cannot read manager B's clients, jobs, ledger; talent T cannot read another talent's rows; manager cannot read a talent's non-managed income or private clients; ended representation cannot write new accruals). Two-account tests for each slice.

## 9. Decisions needed (Ethan unless noted) — recommended default first

| # | Question | Options and effect on a 1,000.00 EUR talent rate, 10% platform fee, 10% commission | Recommendation |
|---|---|---|---|
| **D1** | **Who bears the commission?** | **A (today):** client pays 1,000 + 100 fee + 100 commission = **1,200**; talent receives 1,000; manager 100. The manager's cut is an extra cost to the client, the talent loses nothing. **B:** client pays 1,100; talent receives **900**; manager 100 (deducted from the talent's share, which they accepted in advance). | **B** for represented talent (it is what "a % of what the talent makes" means and it keeps the client's price unchanged by who manages). Only valid because the talent sees and accepts the split first. A stays available as a per-representation `bearer = client` for agencies that want to add their fee to the client. |
| **D2** | **Commission base** | `talent_net` (what the talent receives before commission, after the platform fee if it is ever charged to the talent) vs `gross` (the job amount). Under today's pricing the platform fee is billed to the client, so `talent_net` = talent rate and the two differ only if the fee model changes. | **`talent_net`**, stored explicitly on each terms version so a later fee change cannot silently alter existing agreements. |
| **D3** | **Rate rules** | Rate per representation (default) or per job; maximum allowed rate; minimum notice to change. | Per representation, per-job override allowed only with the talent's acceptance of that job; **cap 20%** enforced by `CHECK` in the DB; changes prospective only. (Ethan decides the cap.) |
| **D4** | **One manager per talent or several?** | Single active (simple, clear) vs several (agent + booker). | **Single active** in v2. |
| **D5** | **Refunds and disputes** | Commission follows the payment: full refund → full reversal; partial → proportional; dispute lost → reversal; paid-out-externally lines are not clawed back automatically, they show as a negative balance for the manager to settle. | As stated. |
| **D6** | **Does the manager see a talent's non-managed income?** | Never vs aggregate vs full. | **Never.** Only managed jobs. |
| **D7** | **Eligibility to become a manager** | Anyone vs verified (identity, payout account) vs invited. | Anyone may *explore*; **inviting talent and creating managed jobs requires** a completed profile and a connected payout account (reduces the self-referral risk in the 7 Dec audit). Noé/Ethan. |
| **D8** | **Legacy referral commission** | Keep v1 (10% on top, `referral_commissions`) for link-attributed talents until migrated, or freeze it when v2 launches. | Keep running unchanged behind v1; new representations use v2 only; show both in Earnings, labelled, never merged. |
| **D9** | **Payout** | The ledger records; a manager is paid outside Kretopia until a real payout path exists (Stripe LIVE is off). The existing Connect transfer in `capture-milestone-payment` stays as is for v1. | Ledger only in v2; copy says "recorded", not "paid". (Noé decides when real transfers can resume.) |

## 10. Step B plan (starts only after "go" on this document and D1–D9)

All behind `FEATURE_MANAGER_V2` (default off, same registry as `src/lib/featureFlags.ts`). Slices, each a small branch, each with two-account tests and a rollback:

1. **Schema + RLS + cross-tenant tests** (paste script under `docs/security/`, header with precheck/postcheck/rollback; local throwaway PostgreSQL test like `scripts/test-booking-sql.sh`). Includes the already drafted `20261207110000` fix, if Noé wants it first.
2. **Roster + invites** (F1–F4), including the talent accept page and the "leave" path.
3. **Clients + jobs** (F5, F6), Studio project tagging, the four entry points.
4. **Ledger + Earnings dashboard** (F7, F8): `record_managed_payment`, reversals, CSV export, per-currency totals, Test-data filter, empty/error states.
5. **Polish**: notifications (existing system), Kreto assist hooks, onboarding of the talent view, accessibility pass, Lighthouse.

Not built in v2: automatic payouts, tax documents, multi-manager, white-label agency pages, agency staff sub-accounts (propose later: `manager_members`).

## 11. Risks

| Risk | Mitigation |
|---|---|
| Changing who pays (D1) changes prices already seen by clients | Flag; legacy path unchanged; migrate nobody automatically. |
| A manager invites a fake "talent" they control | D7 eligibility, payout-account match check (see 7 Dec audit options 1–2), review window before any real payout. |
| Rounding drift | Half-even rounding on integer minor units; each row stores the exact result; reversal mirrors the original row, not a recomputation. |
| Two backends | Everything here is for the legacy backend by paste; nothing for the Cloud backend. |
| Legal | A commission on a creative's income is a contractual relationship; the acceptance text and the "leave any time" rule need a legal read before launch (Ethan). |

## 12. What I need from Noé now

1. "Go" or changes on sections 4–8.
2. Answers (or "use your defaults") on D1–D9; D1, D3 (cap) and D7 matter most.
3. Whether the unapplied `20261207110000_talent_referrals_own_insert_only.sql` should be pasted first (it is independent and closes a real hole today).
