# WS6 proposals (UX, performance, quick-win status) — 2026-12-10

Branch `claude/ws6-ux-perf`. Nothing here is deployed. Items touching money, auth, RLS or
data deletion are PROPOSALS ONLY and wait for Noé's "go".
(WS1 keeps its own `docs/ux/PROPOSALS.md` on `claude/ws1-routes`; this file is separate to avoid a merge conflict.)

## A. Fixed on this branch (low-risk, reversible)
| Bug (Oct-29 list) | Status | Evidence |
|---|---|---|
| Messages ignored `?to/with/c/match` | Fixed, guard test scans src for unknown keys | `src/lib/messagesDeepLink.ts` |
| Credits "add" went to a route that never existed | Fixed, `/credits/new` redirects | `AddCreditSection.tsx`, `App.tsx` |
| "Post as gig" / "Duplicate gig" lost the brief | Fixed via session draft; duplicate no longer inserts an orphan row | `opportunityDraft.ts` |
| EventConfirmed said "You're going!" for anyone | Fixed: needs an RSVP row or guest token | `EventConfirmed.tsx` |
| Ongoing events filed as past / hidden | Fixed (3 h look-back) | `eventOngoing.ts` |
| Today signals: failed query rendered as 0 | Fixed: shown as "could not load, so this is not zero" (degraded path has no unit test) | `today.selectors.ts` |
| `/leads`, `/rolodex`, `/outreach` aliases | Now open the right Sales tab | `SalesDashboard.tsx` |
| Favicon 102 KB on every cold load | 64 px copy, 3.7 KB | `public/favicon-64.png` |

## B. Not reproduced / not verified (needs a browser session I do not have)
- Backstage group navigation; company re-entry into creator onboarding; guest Studio permanent skeleton
  (read path: `/studio` -> ProtectedRoute -> AuthGate pass-through -> WorkHome -> useAccountTone; loading only while user is pending, so I could not reproduce it by reading).
- Scout `/scout` vs `/opportunities`: BottomNav and Navbar both label "Gigs" and go to `/opportunities`; I did not investigate whether `/scout` is still linked.
- Event time zones: fixed on EventConfirmed only; other surfaces not audited.
- PaymentSuccess copy looks honest in code (active only after verification); not seen in a browser.

## C. Performance (Lighthouse mobile, local `vite preview`, simulated throttling, single run each)
| Metric | Before | After |
|---|---|---|
| Score | 0.63 | 0.67 |
| FCP | 1.1 s | 1.1 s |
| LCP | 10.8 s | 9.6 s |
| TBT | 420 ms | 270 ms |
| Speed Index | 3.8 s | 4.5 s |
Single runs vary by several hundred ms; treat the gain as "small, unproven", not as a result. The favicon change cannot explain LCP; the spread is mostly noise.
Root cause of LCP: the LCP element is the animated H1 ("Find Your") in `KretopiaHero.tsx`, revealed word by word with framer-motion, so it is gated by JS execution, not by network.
Ranked proposals (impact / effort / risk):
1. Render the H1 server-visible (opacity animation only after hydration, no `opacity:0` initial state). High / S / low. Brand motion unchanged after first paint.
2. Split the entry chunk (107 KB unused on `/`); UnifiedHome static imports to lazy where below the fold. High / M / medium (startup-cycle history, see `plugins/vendor-chunks.ts`).
3. Image delivery est. 118 KiB savings (serve responsive sizes of hero/cutouts). Medium / M / low.
4. Wordmark `<img>` in BrandLogo has no width/height (CLS currently 0.004, so low priority). Low / XS / none.
5. Re-run on a real device profile and a production deploy before claiming anything.

## D. Decisions for Noé
1. **Sales vs Clients.** The brief said alias to `/clients`, but `/clients` is client records while SalesDashboard is leads/pipeline/outreach. I kept `/sales?tab=` to avoid losing function. Proposal: merge Sales into Clients as tabs (Clients, Leads, Pipeline, Outreach). Medium / M / low.
2. **Conversion funnel instrumentation** (no new vendor, no PII, consent-aware): events `landing_view`, `cta_click{id}`, `signup_start`, `signup_done`, `onboarding_step{n}`, `first_value{kind}` through the existing analytics path, gated by cookie consent. Needs your OK on the consent behaviour.
3. **Unverifiable money claim**: "no platform fee on first $1k raised" in `afterClaimNudges.ts:128` (see `docs/naming.md`). Needs Ethan to confirm it is a real, enforced policy, otherwise remove it. Money copy = proposal only.

## E. 14-Sep quick wins: status read from code today (read-only, nothing changed)
| Item | Status |
|---|---|
| `ticket_success` URL bypass | Mitigated client-side: comment in `SessionsSection.tsx:181-190` says the param is untrusted; success_url still carries `session_id`. Server verification not re-checked. |
| Idempotency keys on checkout | **Still missing on 5 functions**: `guest-wallet-topup`, `join-paid-circle`, `purchase-digital-product`, `purchase-event-ticket`, `wallet-topup`. Double-click = possible duplicate Stripe session. PROPOSAL (money): add `idempotencyKey` derived from user + target + minute bucket. |
| Hardcoded Gemini 2.5 strings | **Still present**: `agent-orchestrator/index.ts` lines 136, 860, 1065 hard-code `google/gemini-2.5-flash-lite`; `_shared/aiModels.ts:3` itself says 2.5 flash/pro retire. Proposal: use the shared constants and update when the replacement id is confirmed (the id must come from you; I will not guess it). |
| ViewProfile safe view; comp-card/website anon RLS; subscription price IDs live vs test; milestone payout attribution | Not checked: RLS and Stripe configuration need production access. Covered by `docs/security/MIGRATION_HEALTH_READONLY.sql` for the RLS part. |
