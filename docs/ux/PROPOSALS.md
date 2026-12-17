# Proposals (ranked by impact, effort, risk). Nothing here is applied unless marked.

Format: **ID. Title**: evidence, recommendation, impact / effort / risk. Anything touching money, auth, RLS or data deletion waits for a "go".

## P1. `/profile` vs `/passport` naming (decision needed)
Evidence: `App.tsx` `/profile` = own Passport editor, `/profile/:userId` = public EPK; `/passport` is a redirect to `/match?tab=browse&view=grid` (the Passport *directory*), `/passport/:passportId` resolves a handle, `/passport/comp-card` is the builder; the sitemap lists `/passport` (a redirect). Renaming `/profile` to `/passport` would collide with the directory.
Options: **A (recommended, no change):** keep `/profile`; drop `/passport` from the sitemap. **B:** `/passport` becomes the own-Passport page and the directory moves to `/match/browse` (or `/directory`), then `/passport/:id` stays a handle resolver: three moves, collides with shared links in the wild. **C:** `/me` for own Passport (new, no collision), `/profile/:userId` unchanged.
Impact medium / effort B 2 days, A 0 / risk B high (every shared `/passport/...` link).

## P2. Capacitor production config points at the preview URL
Evidence: `capacitor.config.ts` `server.url` = the `lovableproject.com` preview with `cleartext: true`; no native projects in the repo. If a native build ships with this, the app loads the preview host. Recommendation: confirm how the store build is produced; remove `server.url` and `cleartext` for production builds. Impact high (if shipped) / effort small / risk low.

## P3. Dead links to routes that never existed
Evidence: `/events/<id>` (`CirclesTab.tsx`, `EventHeroCard.tsx`) now redirects to `/event/<id>` through the legacy map (WS1); `/thrivefund` in `NewMemberStarterCard.tsx:103` (route is `/fund`): fix to `/fund` (tiny, safe, to do in WS6).

## P4. Sitemap lists a redirect and 20 individual profiles
Evidence: `public/sitemap.xml` has `/passport` (redirect) and ~20 `/epk/<uuid>`. Recommendation: drop `/passport`; generate profile entries from public profiles instead of a hard-coded list. Which profiles are public is a privacy decision, so it waits for your go.

## P5. Username reservations apply to new handles only
WS1 reserves `studio, krepay, events, event, meetup, meetups, thrivepay, soundstages, crew, crews, purchases, accounting, thrivemoney` (repo and `username-auth`). An existing profile already holding one of these stays unreachable at `/:username` (a static route wins). Run the read-only username query from the audit (decision 3) before the paste.

## P6. Managed job creation for clients (Manager v2, WS3): needs your go
Status: **built (PR #479, merged), flag off, SQL not applied** after Noé's go on 12 Dec. See `docs/ux/MANAGER_MODE_V2_JOBS.md`. Correction to the evidence below: `projects` DOES have `created_by` (legacyTypes.ts); my claim "no owner column" was wrong. The open question was only who may tag a project: answered by letting only `respond_managed_job` create AND link the project, so a manager can never link a project they do not own.

Original proposal text:
Evidence: `project_management_links` exists with RLS and a unique live link per `(project_id, talent_user_id)`, but no function writes it. `projects` has no owner column in the original schema, so "who may tag a project" is open. The accept-page copy already promises "you see the exact split on each job before you accept that job" (see `MANAGER_V2_LEGAL_NOTES.md` L1).
Proposed slice (additive, behind `FEATURE_MANAGER_V2`):
1. SQL (paste script, header with precheck / postcheck / rollback): `propose_managed_job(client_id, talent_user_id, title, brief, amount_minor, currency)` creates the Studio project and a link in state `proposed`, snapshotting the live accepted `terms_id`; `accept_managed_job(link_id)` (talent only) activates it. Both check that the representation is `active`, the manager owns the client, and the currency matches the client's. No payment is created or captured.
2. UI: manager "Jobs" tab with a four-step form (client, brief, talent, rate) showing the split in the job's own currency; talent sees the same split and accepts or declines on `/representation`.
3. Tests: cross-tenant SQL cases (manager B cannot link manager A's client; talent cannot accept someone else's job; ended or paused representation cannot propose; terms snapshot unchanged after a later proposal).
Not included: ledger writes from real payments (needs the `capture-milestone-payment` hook, USD hard-coded today) and payouts.
Needs from you: a go on this slice; **D1** (who bears), **D3** (cap), **D7** (eligibility) from Ethan, because the job screen shows the split; and the rule for who may tag a project (proposal: the manager creates the project, so the manager is its owner).
Impact high / effort about 2 days / risk medium (money-adjacent, RLS).

## P7. `PREMIUM_ENFORCED` was flipped to `true` on 3 Dec, against the owner's instruction: restored to `false` (PR pending), Noé said go on 12 Dec
Evidence: `docs/roadmap/premium-switch-evidence.md` records the owner instruction "every functionality of Kretopia must be free until we decide to apply the Premium kick-off", with `PREMIUM_ENFORCED = false` in `src/lib/premiumSwitch.ts` and `supabase/functions/_shared/premiumSwitch.ts`. Commit `1cc6c24f6` (3 Dec, bot "Fix 24 selected security findings ...") changed both to `true` as a side effect of a security batch; nothing in its message mentions Premium. The test suite shows it: `src/lib/__tests__/premiumSwitch.test.ts` (4) and `src/lib/__tests__/edge/thriveAiChatProfiles.test.ts` (3) fail on `main`, because they assert the switch is off.
What it changes while `true`:
- Client (published through Lovable, so probably live): free accounts lose "Pro-level access" (`hasProAccess`, `hasCreatorProAccess`) and get monthly caps on profile views, active projects, milestones, contracts, invoices, approval requests, template uses, smart briefs and expenses (`getMonthlyCapForFeature`); paid tags show in Kreto's model picker (`SHOW_PAID_TAGS`).
- Server (only once those functions are pasted/deployed): `scout-gigs` gives a free account ONE Scout gig per week (`isFree = PREMIUM_ENFORCED && tier === "free"`), which would defeat the "100+ opportunities" work for free accounts; `thrive-voice-turn` and the AI caps use the free daily limits.
- The Match deck is not affected (`swipesPerDay` is defined but nothing reads it).
Recommendation: restore `false` in both files, in one tiny PR (plus no test change: the tests already expect `false`). If the owners did decide to start Premium, say so and I will instead update the tests and the evidence file to say "enforced since <date>".
Needs from you: confirm which it is. Also check on the live backend which version of `scout-gigs` is deployed.
Impact high (every free account) / effort 5 minutes / risk low (reverts to the documented state; no data, SQL or payment touched).

## P8. Kreto and financial data: what the model may see (go given 16 Dec; option A built in slice C4)
Evidence: `_shared/copilotContext.ts:503-519,575-586` sends invoice totals, per-invoice number, amount and recipient name to the model when the money section is in detail (auto mode includes it as soon as a message mentions money or "today/overview"); `scan-receipt/index.ts:56-75` and `kreto-invoice-prefill/index.ts:30-60` send receipt images and invoice documents to the model, on the person's request. The brief says never send receipts, raw financial data or health details to the model.
Options: **A (recommended):** the chat context carries only counts and states for money ("2 invoices waiting, 1 draft"); Kreto answers "how much am I owed" by pointing to KrePay, where the figures are shown by the app, not generated. Receipt and invoice extraction stay, but behind a one-line consent on each use that says the document is read by an outside model provider, with no retention by us beyond the extracted fields. **B:** same, but extraction is removed until a no-model path exists. **C:** keep amounts for chat but strip recipients and invoice numbers.
Impact: removes the largest sensitive-data exposure; A changes Kreto's money answers (a product decision) / effort small (context) + small (consent) / risk medium (answers get less specific). Legal to confirm the consent wording.

**Status (C4):** option A is implemented. The chat context carries counts and states only; the loader no longer reads amounts, currencies, invoice numbers or recipients into the context at all; notifications about money or quoting an amount are not read out; receipt photos, document photos and pasted invoice text ask for a per-use "Send to be read" before anything leaves the device; health details are never stored by the memory extractor. Wording of the notice is a draft for Legal. Details: `docs/product/KRETO_EXECUTIVE_PRODUCER.md` section 3.3.

**Status (C6):** the two extraction functions now refuse to read without the confirmation marker the dialog sends, `scan-receipt` is metered and validated like the invoice prefill (and no longer accepts a link or invents a USD currency), and `scan_receipt` asks each time as a Kreto tool. Needs one paste on the Cloud backend (`docs/security/RECEIPT_SCAN_CREDIT_FEATURE_PASTE.sql`). Section 3.3a.

## P9. Kreto usefulness measurement table (needs your go: schema + RLS)
Evidence: nothing records proposals shown, opened, accepted, edited or dismissed (`agent-orchestrator/index.ts:722` always stores `edited_args: null`; drafts in `src/lib/kretoDraft.ts` never report back); `ai_model_calls` has no workspace or run id.
Proposal: one append-only table `kreto_proposal_events` (owner id, kind enum, surface enum, event enum (`shown`, `opened`, `drafted`, `accepted`, `edited`, `dismissed`, `completed`), `draft_changed` boolean, `edit_ratio` 0-1, optional `action_id`, created_at), written only through a `security definer` RPC `log_kreto_event(kind, surface, event, ...)` that accepts enums and numbers only (no free text, no content), owner-readable, never deletable by the owner except through account deletion. Optional additive columns `run_id`, `profile`, `effort` on `ai_model_calls` for cost per run. Paste script with precheck, postcheck and rollback, written after your go.
Impact: makes "drafts accepted vs edited, actions completed, cost" measurable / effort medium / risk medium (RLS review). Time saved is shown only as an estimate from a fixed table Jeff approves.

## P10. Kreto plans from the inline page (low risk, listed for visibility)
Evidence: `InlineKretoChat.tsx:52,457` tells the person "I can't run plans from this page yet, so nothing was started". Recommendation: link to the page that renders the existing whole-plan approval card instead of the dead end (slice C3), no new approval logic. Impact medium / effort small / risk low.

## P11. SoundStages audition review tables (go given 16 Dec; migration written, not applied)
Evidence: `curated_stage_turns` holds one untimed `host_note` and an outcome with side effects (`end-stage-turn/index.ts:44-62`); nothing stores rubric, ratings, timestamped notes or consent; `call_transcripts` does not store the recording start (`_shared/recordingRow.ts`, webhook payload `start_ts` is dropped), so "jump to this candidate" cannot be exact.
Proposal (additive, paste script with precheck, postcheck, rollback, written after your go): `call_transcripts.recording_started_at`; `stage_audition_rubrics`, `stage_audition_reviews` (decision `undecided|shortlist|pass`, scores, released label), `stage_audition_notes` (`at_seconds`, 500 chars), `stage_audition_consents`; host-only RLS with no applicant policy; candidate reads only a released label through a security definer function. Design in `docs/product/SOUNDSTAGES_AUDITIONS.md`.
Impact: the CEO's review mode becomes possible without new streaming / effort about 2 days / risk medium (RLS, consent wording needs Legal).

## P12. A candidate can read the host's private note and outcome today (go given 16 Dec; in the P11 migration, not applied)
Evidence: policy "Host or applicant can view turn" on `curated_stage_turns` (`supabase/migrations/20260517145121_*.sql:192`) grants applicants `SELECT` on their own row including `host_note` and `outcome`; `end-stage-turn` also quotes the note in a notification and creates a pending connection for any positive outcome.
Recommendation: (1) code only, no SQL: stop quoting the note and stop creating the connection from a note-taking click (needs Ethan's agreement and a manual redeploy); (2) SQL: make the table host-only and expose only released results through a function. Existing candidates would stop seeing their outcome in the API until the function exists, so ship together with P11.
Impact: closes a privacy gap against the "private notes, no scores to candidates" rule / effort small / risk medium (RLS on a table with live data).

## P13. Other features that give amounts to a model (found while building C4; not changed, needs your go)
Evidence (each is a feature whose purpose is a money summary or reminder, so P8's chat rule does not settle them): `krepay-ai-insights/index.ts:54-60,142-143` (invoice numbers, brand names, amounts and expenses in the prompt, on the person's request from KrePay); `ai-finance/index.ts:90-118` (income, expense totals and categories to a "financial advisor" prompt); `weekly-recap/index.ts:107,149,193` (unpaid amounts and currencies in a recap that is sent); `ep-daily-briefing/index.ts:127,236` (invoice numbers, totals and due dates in a daily briefing); `money-agent-watch/index.ts:37,74` (invoice number, amount and brand name in a chase draft, automation); `thrive-creative-tools/index.ts:121` (client names, emails and totals of overdue invoices for follow-up drafts); `desk-ai/index.ts:97-100` (milestone amounts, already limited to members who may see money).
Options: **A (recommended):** treat them like the chat: the person's own KrePay "explain my numbers" actions stay, behind the same per-use "Send to be read" notice, and the automatic ones (weekly recap, daily briefing, chase drafts) send counts, states and dates only, with the figures filled in by the app after the model returns text with placeholders. **B:** leave as is and state in the privacy notice that money summaries are written by an outside model provider. **C:** remove the money parts of the automatic ones until a no-model path exists.
Impact: closes the remaining routes by which raw financial data reaches a model / effort medium (six functions, each with its own prompt and tests) / risk medium (the summaries get less specific). 

**Status (slice P13, option A built):** the automatic and drafting functions no longer give the model an amount, an invoice number or a recipient (the words come from the model, the figures are filled in from the person's records); the two "explain my numbers" actions ask each time and send totals per currency; the weekly recap no longer invents prices. Details and what is deliberately left: `docs/product/KRETO_EXECUTIVE_PRODUCER.md` section 3.3b.
