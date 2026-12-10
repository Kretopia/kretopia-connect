# Manager Mode v2, Step B: what was built, what was not, and what Noé must do (2026-12-10)

Branch `claude/ws3b-manager-v2` (local until Noé says push). Design: `docs/ux/MANAGER_MODE_V2.md`. Everything is behind `FEATURE_MANAGER_V2` (off by default) and the SQL is NOT applied anywhere.

## Built
| Slice | What | Evidence |
|---|---|---|
| 1 Schema | `docs/security/MANAGER_V2_PASTE.sql`: 7 tables, RLS, append-only ledger and immutable terms (triggers), 17 functions, header with precheck, postcheck and rollback. v1 tables and payment functions untouched. | 91 cases on a throwaway PostgreSQL 16 (`scripts/test-manager-v2-sql.sh`): cross-tenant reads and writes, invitations (expired, revoked, wrong profile, reuse), one live manager per talent, cap in DB, half-even rounding, idempotent accruals, proportional reversals, ledger UPDATE/DELETE/TRUNCATE refused, anon has nothing. |
| 2 Roster and invites | Manager tab "Representation": invite with exact terms + preview of what the talent sees, represented talents, propose new terms (talent must accept), end representation, withdraw invitation. Talent page `/representation` and `/representation/:token`: exact split shown BEFORE accepting, accept, decline, pause, leave, accept a proposal. | 21 component and page tests; tsc clean for these files. |
| 3a Clients | Manager tab "Clients": add and remove, owner-only. | RLS tested in SQL. |
| 4 Ledger (read side) | Manager tab "Commission ledger" and the talent's lines: one block per currency, never added; test-mode lines hidden unless asked; failed read says so (not zero); empty is "No managed payment recorded yet"; "Mark settled" (manager) and "Question this line" (talent). Copy says recorded, never paid. | UI tests. |

## Not built (and why)
- **Job creation for a client (F6) and project tagging.** `projects` has no owner column in the original schema, so who may tag a project needs a decision (project owner? collaborator?). `project_management_links` exists and is read by RLS, but no function writes it yet.
- **Nothing writes the ledger in production yet.** `record_managed_payment` / `record_managed_reversal` exist (service role only) but no edge function calls them. Wiring them into `capture-milestone-payment` touches a payment function: PROPOSAL below, needs Noé's explicit go.
- **Invitation by e-mail** (would send a real e-mail): link and by-profile only.
- **D7 eligibility** is only "has an active manager profile" (`mv2_manager_is_eligible()`); payout-account and complete-profile checks need the table/columns Noé names.
- **Browser check at 390 px and 1440 px: not done.** Layout reuses `FeaturePanel` / `FeatureTabBar` (the v2 tabs make the tab bar two rows of three), but I have not looked at it.
- The two-tab-row bar, the empty `/representation` state and the dialogs have no screenshots.

## Differences from the design document
- Ledger kinds are `accrual`, `reversal`, `paid_external` (no separate `confirmation`: an accrual is written only after a payment is captured, so "recorded" already means confirmed).
- Terms live on the invitation and the representation is created at acceptance (a link invitation has no talent yet); status `invited` stays allowed but is unused.
- A representation that ends keeps its already-linked jobs (F4: started jobs keep their snapshot); it only blocks new proposals, and new links must check it is live once job creation exists.
- Disputes are resolved by support with the service role; no app path resolves them.

## PROPOSAL (money, waits for "go"): feed the ledger from `capture-milestone-payment`
After the existing v1 commission block, inside the same `try`, best effort, never changing what Stripe charges:
```ts
if (Deno.env.get('MANAGER_V2_LEDGER') === 'on') {
  const { error } = await supabaseAdmin.rpc('record_managed_payment', {
    p_project: milestone.project_id, p_milestone: milestoneId,
    p_base_minor: Math.round(talentRate * 100), p_currency: 'USD', p_payment_ref: paymentIntentId,
    p_livemode: paymentIntent.livemode,
  });
  if (error) logStep('WARNING: managed ledger not written', { error: error.message });
}
```
Evidence to read first: this function stores `currency: 'USD'` for every v1 commission (`capture-milestone-payment/index.ts` around line 184), so a non-USD milestone would be recorded in the wrong currency. The currency has to come from the payment intent before this is switched on. Refunds need the same call to `record_managed_reversal` in the refund path (not located yet).
Also: v1 writes `status: 'paid'` on a commission when the manager has a Stripe account, before the transfer is confirmed; v2 never says paid for the same reason. Not changed here.

## Paste order and checks for Noé (do NOT do before saying go)
1. Decide D1 (who bears it; default talent), D3 (cap; default 20%, edit `mv2_max_commission_bps()` in the script first) and D7.
2. Optionally paste `20261207110000_talent_referrals_own_insert_only.sql` first (separate, unapplied hole).
3. Run PRECHECK from the script header, paste `MANAGER_V2_PASTE.sql`, run POSTCHECK (expect 7 / 7 and two false).
4. Deploy the frontend, then set `VITE_FEATURE_MANAGER_V2=true` for a test build only. Rollback: unset the flag; drop script is in the header.
5. Two-account smoke test: manager creates invitation, second account accepts, ends, second manager cannot read the first's data.
Ethan: legal read of the acceptance text and "leave any time" before anything goes live.
