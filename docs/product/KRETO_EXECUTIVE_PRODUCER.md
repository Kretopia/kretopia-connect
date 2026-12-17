# Kreto as Executive Producer: audit and plan (Priority C)

Status: 16 Dec 2026, read-only audit of `origin/main` (after #496). Nothing here is built or applied. Brief: Jeff's "Kreto must be the creative's Executive Producer, not an import or search assistant" (PROMPT KRETOPIA CLAUDE CODE, Priority C). Builds on `docs/kreto/KRETO_OVERHAUL_PLAN.md` and `KRETO_SAFETY_GOVERNANCE.md` (15 Nov); several of their gaps were fixed since (listed in section 1).

## 1. What already exists (so we do not rebuild it)

| Brief requirement | Already on `main` | Evidence |
|---|---|---|
| Do not rebuild the chat shell | Composer = input + one control row, approval cards inline, answer-first replies | `components/kreto/InlineKretoChat.tsx`, AGENTS.md (Kreto composer rule), `kretoUiGuard.test.ts` |
| Never acts alone | Safe tools auto-run only if the policy floor says so; sends, publishes, invites, payments need approval; unknown tool = approval; locked tools leave only a blocked record | `_shared/kretoToolPolicy.ts` (`governedTier`, "unknown tool needs approval"), `agent-orchestrator/index.ts` |
| Inline proposal leads somewhere (old gap G1) | Inline Kreto now sends each proposed action to the orchestrator and renders approval cards in the thread | `InlineKretoChat.tsx:451-475`, `AgentApprovalCard` |
| Allowlisted tools, strict schemas | Each registry row has `args_schema`; `validateToolArgs` is a bounded JSON-Schema subset that fails closed (unknown keys, `anyOf`, `$ref` refused); keys starting `_` refused | `_shared/toolArgs.ts`, `agent-orchestrator/index.ts:523` |
| Server-side validation of user and status | Caller resolved server-side, action claimed with compare-and-swap on `status = 'proposed'`, approval recorded, args may not change the target (409) | `agent-orchestrator/index.ts:699-735` |
| Quotas and cost caps | Reservation gate per user and feature + daily envelope; weekly allowance by tier; receipts priced in credits (`ai_model_calls`), calls without a receipt block further gated calls | `_shared/aiRateLimit.ts`, `drizzle/migrations/0003`, `0007`, `thrive-ai-chat/index.ts:67-` |
| Context control | Auto / chosen / full context plan; memory switch blocks reading and learning; sources header | `_shared/kretoContext.ts` |
| One deterministic "next useful move" for the Passport | Pure function, no model call, no score | `src/lib/passport/nextUsefulMove.ts` (used by `NextUsefulMoveCard` on Profile) |

## 2. Gaps against the brief (verified in code)

| # | Gap | Evidence | Consequence |
|---|---|---|---|
| E1 | **Kreto does not know the signals Jeff names.** Its facts cover profile, top credits, active projects, hosted events, invoice counts/totals. They do not cover pending Co-Sign requests (received), unanswered enquiries, upcoming sessions the person attends, or stated intent. | `_shared/copilotContext.ts:47-84` (fields), grep for `primary_intent`, `credit_endorsements`, enquiries: none | Kreto cannot say "what is the next best move"; it can only react to a question. |
| E2 | **No proactive proposal.** The "next useful move" exists only on Profile, for the Passport. Nothing on the Kreto surface says "here is your next move" with a draft or destination. | `KretoTab.tsx`, `InlineKretoChat.tsx` (no suggestion except ghost-text autocomplete) | Kreto stays an assistant that waits to be asked. |
| E3 | **Raw financial data goes to the model.** With the money section in detail, the prompt carries invoice totals, per-invoice number, amount, recipient name and paid/sent dates. Auto mode adds it as soon as the message mentions money or "today/overview". | `copilotContext.ts:503-519` (totals), `575-586` (per-invoice amounts and recipients) | Contradicts "never send receipts, raw financial data or health details to the model". |
| E4 | **Receipts are sent to the model, on purpose, by two functions.** `scan-receipt` sends the receipt image to the model to extract vendor, total and items; `kreto-invoice-prefill` sends an uploaded document or text to the model to prefill an invoice. Both are user-initiated and metered. | `scan-receipt/index.ts:56-75`, `kreto-invoice-prefill/index.ts:30-60`; `scan_receipt` is `auto("own_record")` in the policy | Same contradiction. Cannot be fixed by prompt wording: it is the feature. Needs a decision (P8). |
| E5 | **Prompt header says "USER FACTS (verified, from database)"** over text that includes self-written bio and skills. The bio line itself says "not verified", the header does not. | `copilotContext.ts:454` | "Verified" used for self-declared data; the model can repeat it. Copy fix, low risk. |
| E6 | **No usefulness measurement exists.** No event for a proposal shown, opened, accepted, edited, dismissed or completed. `orch_actions.status` records approve/reject/execute for tool actions only; `orch_approvals.edited_args` is always inserted as `null`, and edited arguments that change the target are refused, so "accepted as drafted vs edited" is not recorded for anything. Drafts (applications, briefs) live in the client and never report back. | `agent-orchestrator/index.ts:722` (`edited_args: null`), `src/lib/kretoDraft.ts` (no event), grep for usefulness events: none | The brief says to ship the measurement with the feature. There is nothing to ship it on. |
| E7 | **Cost is per person, not per workspace.** `ai_model_calls` has `user_id`, `feature`, `model`, `credits`; no workspace/project/Studio column. | `drizzle/migrations/0007_provider_usage_receipts.sql` | "Cost per workspace" is undefined until Jeff says what a workspace is (account, Studio project, company). |
| E8 | **Plans cannot be run from the inline Kreto page.** A reply with a multi-step plan only shows "I can't run plans from this page yet, so nothing was started." | `InlineKretoChat.tsx:52,457` | The brief: the inline proposal must always lead to a reviewable destination. A plan currently leads nowhere. |
| E9 | **Nothing proves "AI output never becomes a ledger entry or a verification".** The policy classifies tools by risk, but no test asserts that no model-reachable tool writes verification or ledger columns without approval. | `_shared/kretoToolPolicy.ts` (risk classes only) | The rule holds today by classification (credits are `[claimed]`, `vouch_credit` needs approval) but is not enforced by a test that fails on drift. |
| E10 | Money signals use the right currency and provider-confirmation wording already (`isProviderConfirmedPaid`, `provider_confirmed` label), so the old "paid from status alone" gap is closed. | `copilotContext.ts:87,575-581` | None. |

## 3. Design

### 3.1 The producer brief (signals) and the one next move

- **Signals** (own data only, read with the person's session, no model): Passport gaps (reuse `nextUsefulMove`/`firstAction`), Co-Sign requests waiting for the person's answer, enquiries waiting for a reply (reuse `booking_attention_summary` data), the next upcoming session or event they attend or host, stated intent (`primary_intents`), pending Kreto approvals (`usePendingAgentActions`).
- **One move**: a deterministic ranking picks at most one, with a fixed order (something waiting on another person who answered you beats a Passport gap; an approval already proposed beats a new idea). It returns `{id, sentence, destination, draftable}`. The sentence is plain text from a template filled with real fields, so it needs no model and cannot invent. Same rules as the slice 4 card: no "verified", no score, no promise of an outcome.
- **Draft on demand**: when the move is draftable (Co-Sign reply, enquiry reply, Passport bio), the card has "Draft it with Kreto". That goes through the existing metered chat and the existing `kretoDraft.ts` DATA-block rules; the draft opens in the destination field for the person to edit. Nothing is sent.
- **Surface**: one proposal card in the existing Kreto empty state and above the composer, not a new panel; Today keeps its own TodayDeck (no duplicate dashboard, per AGENTS.md).
- **Chat awareness**: the same signals enter the preamble as one "Needs attention" block of counts and titles, no amounts, no personal details of third parties beyond a first name already on screen.

### 3.2 Measurement shipped with it

Events (append-only, no free text, no content): `proposal_shown | opened | accepted | edited | dismissed | completed`, with `kind` (an enum), `surface`, `tool_run_id` or `destination`, `draft_changed` (boolean plus a 0-1 edit ratio computed on the client, the text itself never leaves the browser), `created_at`. Derived: accepted vs edited vs dismissed rate per kind; actions completed (joined to `orch_actions.status = executed`); cost per person from `ai_model_calls` joined by `run_id` once added.
- **Time saved is an estimate, labelled so**: a fixed minutes-per-kind table (for example 5 minutes for an accepted application draft) multiplied by accepted events. Never shown as measured; the dashboard says "estimated".
- Needs a table and an RPC: proposal P9, SQL not written until Noé's go.

### 3.3 Sensitive data boundary (slice C4, built; option A of P8)

What reaches the model, and how a test keeps it that way:

- **Chat context (`_shared/copilotContext.ts`)**: money is counts and states only. The loader selects `status` for the invoice counts, a date and a confirmed-by-provider flag for paid invoices, and a date for sent ones; no amount, currency, invoice number or client name enters the context object, so none can be printed (tested twice: the loader source has none of those columns, and a fixture that still carries them renders none). The preamble tells the model it is not given any figure and that amounts are shown in KrePay, so it points there instead of estimating. "Paid" keeps its rule: only a provider reference makes an invoice provider-confirmed.
- **Notifications** read out in "what's new" skip any whose type is money-related or whose title quotes an amount. (Not caught: an invoice number or client name in an otherwise non-money title.)
- **Extraction (E4)**: `scan-receipt` (receipt photo), `kreto-invoice-prefill` (document photo, pasted text) and the expense form each ask first, every time: "To read the details, this receipt is sent to an outside AI model provider. Kretopia keeps only the details you choose to save, not the file." Buttons "Cancel" and "Send to be read"; nothing is remembered, cancel sends nothing. Neither function nor the three screens store the image or the text (checked in the code). The prefill's "Project" source reads the person's own records and calls no model, so it asks nothing. A guard test fails if a new call site invokes either function without asking.
- **Memory extractor**: health details (a condition, medication, diagnosis, therapy, pregnancy, disability) are never stored, even when the person says "remember". The plan said "unless asked, then flagged"; flagging needs a column, so the stricter rule ships now and can be loosened with a schema change. The extractor's prompt says the same.
- **Health fields**: a test scans the chat, context, orchestrator, resources, planner and extractor modules and fails if any reads a table or column named for health.
- **What a person types** in the chat still reaches the model and the memory extractor, as before (secrets excluded, money and contact details only on "remember").

Not covered here (P13, needs your go): the other features that summarise money with a model (KrePay insights, weekly recap, daily briefing, chase drafts, finance advisor).
Not verified: the legal wording, what the outside provider retains (not claimed anywhere in the notice), anything on the real backend, and a redeploy of the functions that import the context (`thrive-ai-chat`, `desk-ai`, `desk-agent`, `copilot-planner`, `thrive-memory-extract`).

### 3.3a Extraction functions (slice C6, built; the server side of E4)

C4 put the question on the screen. C6 makes the two functions that send a document to a model hold to the same rules as every other metered model call, and refuse to read without the question having been asked.

- **A confirmation marker, checked by the server.** Both functions refuse a request that does not carry `consent: "per_use"` (`scan-receipt` answers 400 with code `CONSENT_REQUIRED`). The three screens send it only after the "Send to be read" dialog. This is not proof against the account owner (who could set it by hand and is the one consenting): it stops an old page, a script or a Kreto tool from reading a document with no question asked. The value is the same on both sides (`_shared/externalReadConsent.ts`, mirrored in `src/content/externalReadConsent.ts`, a test keeps them equal).
- **`scan-receipt` now matches `kreto-invoice-prefill`** (`_shared/receiptScan.ts`, pure and tested): who is asking is validated first; the request takes one base64 image and the marker, nothing else (it used to accept an `image_url`, which made the provider fetch any link, and nothing used it); a daily allowance is reserved before the call and released if it fails (`receipt_scan` in the credit ledger); the provider's receipt is recorded; the model may only call one forced tool; every returned field is checked.
- **Unknown is not zero, and not USD.** A receipt amount that is zero, negative or absurd comes back `null`; a currency that is not a real code comes back `null` (it used to default to USD); a date that is not a real day, is more than a day ahead or older than five years comes back `null`. The review form names what to check ("Check before saving: amount, date."), because the form still fills today's date or a default currency so the person can save quickly, and that must not look like something Kreto read.
- **A reply that tries to act is refused whole** (a key such as status, payout, send, owner). Items are bounded (30, text cleaned of hidden characters).
- **`scan_receipt` is a Kreto tool that asks each time** (`kretoToolPolicy.ts`, risk `external`). It was `auto("own_record")`, which would let the orchestrator send a receipt to a provider without the question. No executor runs it today, so nothing changed in behaviour; the floor stops one being added by accident.

Not changed: the model and what the provider retains; the invoice prefill's own validation (already strict); the tax-deductible tick, which is still the model's suggestion for the person to review.
Order for Noé: paste `docs/security/RECEIPT_SCAN_CREDIT_FEATURE_PASTE.sql` on the Cloud backend first (without its row the receipt scanner refuses every call, fail closed), then let the app publish, then redeploy `scan-receipt` and `kreto-invoice-prefill`. Deploying a function before the page is published makes the old page's scan fail with a plain error until the page updates.
Not verified: anything on the real backend, the legal wording, a real receipt through the real provider, and the new line on screen at 390 and 1440 (covered by a component test only).

### 3.3b The other money features (slice P13, built; option A)

Rule: anything that runs on its own, or drafts to another person, gives the model counts, states and days, never an amount, an invoice number or a recipient. The model writes the words with `{{client}}`, `{{invoice}}`, `{{amount}}`, `{{due}}`; the function fills them in from the person's own invoice (`_shared/moneyDraft.ts`, pure and tested). A draft that writes a figure itself, forgets `{{amount}}` or uses another placeholder is thrown away and the fixed wording is used, so a made-up amount never goes out. When the person asks to have their own totals explained, a per-use "Send your totals to be explained?" comes first and the totals go per currency, never added across.

| Function | Before | Now |
|---|---|---|
| `money-agent-watch` (daily, automatic) | invoice number, amount, currency, due date and brand to the model | days overdue only; placeholders filled from the invoice; fixed wording when the model fails |
| `thrive-creative-tools` chase drafts | client name, amount, currency, due date to the model; USD assumed | same as above; no assumed currency; one failed draft no longer fails the batch |
| `weekly-recap` | unpaid amounts and currencies to the model; the model also invented prices and a total for an "invoice draft" | unpaid invoices as a count (no amount is read at all); the suggestion lists what to bill for, with no price; "Prices are yours to set" in the sheet |
| `ep-daily-briefing` | invoice numbers in the one-line brief | an invoice is "an invoice"; the number stays in the app's list |
| `krepay-ai-insights` (explain my numbers) | ran on its own whenever the card mounted; one total mixed all currencies and was labelled with the first one (or USD); wallet balance included | button "Explain my numbers", asks each time, server refuses without the marker; totals per currency, unreadable rows counted not summed; wallet balance no longer sent; a failed read is an error, not "no activity". (The card is not mounted on any page today; this makes it safe when it is.) |
| `ai-finance` insights (explain my numbers) | totals added across currencies and printed with a `$`; trusted what the page sent | asks each time, server refuses without the marker; per currency; `$` gone |
| `desk-ai` | milestone amounts, only for members allowed to see money | not changed (already limited to those members; Jeff's "workspace" decision applies) |

Left as is, on purpose: `ai-finance` "categorize" sends an expense title and vendor, no amount, on a button the person presses; `negotiate_rate` takes the rate the person typed into the request.
Needs: redeploy `money-agent-watch`, `thrive-creative-tools`, `weekly-recap`, `ep-daily-briefing`, `krepay-ai-insights`, `ai-finance`. For the last two, publish the app first (an old page would be refused with a plain message until it updates). No SQL.
Not verified: a real provider reply following the placeholder instructions (the fallback covers a reply that does not, but how often that happens is unknown), the new wording on a real device, anything on the real backend, Legal's reading of the "totals" notice.

### 3.4 Plans and destinations

Every proposal must have a reviewable destination. For an action: the approval card (exists). For a plan: a "Review plan" link to the page that already renders `CopilotPlanCard` with whole-plan approval (to be confirmed in slice C3), instead of the current dead-end note.

### 3.5 Enforcement tests

- A test that fails when a tool that can write a credit's verification state, a vouch, a ledger or payment record is `safe_auto` (E9).
- Tests that fail when the preamble prints a currency amount, an invoice number or a client name at any depth, or when the context loader reads those columns again (E3, done in C4).
- The Kreto UI guard (no AI/assistant wording, no hard-coded colours) keeps covering the new card.

## 4. Slices (each behind a flag or additive; each ends with a report and a stop)

| # | Slice | Needs Noé's go first? | Risk |
|---|---|---|---|
| C1 | Copy fix E5 + enforcement tests E9 (no behaviour change except the header word) | no | low |
| C2 | Signals + deterministic next move + proposal card on the Kreto surface (`FEATURE_KRETO_PRODUCER`, off), events fired through a function that does nothing while the table is missing | no (client only) | medium |
| C3 | Plans lead to a reviewable destination (E8) | no | low |
| C4 | Sensitive-data boundary for the chat context (E3) | **built (P8 option A)** | medium |
| C5 | Measurement table + RPC + estimated time saved + cost per person view | **yes, P9** (schema + RLS) | medium |
| C6 | Extraction features (E4) | **built (server side of P8)** | high |

## 5. Decisions that are not engineering's

- Jeff: what a "workspace" is for quotas and cost (account, Studio project, company); the minutes-per-kind table for "time saved"; whether the next move may ever be a Kreto-initiated notification (proposed: no, only on the Kreto surface).
- Noé: P8 and P9 below; the legacy backend needs the SQL pasted.
- Legal: whether a receipt or invoice document sent to a model provider needs its own consent line in the privacy text.

## 6. Slice C2 status (16 Dec 2026): the next-move card (flagged, off)

Behind `FEATURE_KRETO_PRODUCER` (`VITE_FEATURE_KRETO_PRODUCER=true`). Flag off: the Kreto page is exactly as before.

- `lib/kretoProducer.ts`: pure, model-free. Fixed order: a Co-Sign someone is waiting for you to answer, then unanswered booking enquiries, then a session within 48 h, then Passport basics or first proof, then the person's own goal (reuses `firstAction`), then asking for a confirmation. One sentence from real fields, a destination, and "Draft it" only where a draft makes sense (an enquiry reply, a missing bio); a Co-Sign answer is the person's own and is never drafted. A signal that could not be read is unknown (`null`) and offers nothing, never "zero waiting".
- `hooks/useProducerSignals.ts`: reads each part with the person's own session (row security applies) and independently, so one failing read does not hide the rest. Incoming Co-Signs are `credit_endorsements` rows where the person is the endorser and the status is pending; the move opens `/credit-verify?token=...` and is not offered when no token is readable (no reviewable destination).
- `components/kreto/KretoNextMoveCard.tsx`, mounted above the chat in `KretoTab.tsx` (the chat shell is untouched): one card, link, "Draft it" (hands the chat a request the person edits and sends; nothing is sent by the card), "Not now" (hides that kind for a day in this browser, and a hidden move is skipped, not replaced by a louder one). 48 px targets, semantic tokens, checked at 390 px light and dark; the Kreto UI guard covers it.
- `lib/kretoProducerEvents.ts`: `shown / opened / drafted / dismissed`, enumerated values only, sent through `log_kreto_event`, which exists only after P9 is applied. Until then (and on any failure) it does nothing and never affects the screen. P9's event list gains `drafted`.

Not in C2: pending Kreto approvals (they already have cards in the chat), events the person attends (needs its own query), time saved, cost (C5). The booking inbox call is made for everyone who opens the Kreto page with the flag on and reads as unknown for people with no booking studio; its cost should be checked once before the flag goes on for everyone.

Not verified: a real signed-in session with the flag on; RLS on `credit_endorsements` for the endorser's own pending rows and token column (if refused, the Co-Sign move is simply not offered); the event RPC (does not exist yet).

## 7. Slice C3 status (16 Dec 2026): plans lead to a plan card (E8, P10)

No flag: this replaces a dead end ("I can't run plans from this page yet, so nothing was started") with the same plan card the floating Kreto already uses.

- When a reply sketches a multi-step plan, the inline chat asks the planner to prepare it (`lib/kretoPlan.ts`: `copilot-planner`, surface `home`, no project) and shows `CopilotPlanCard` under the reply: steps to tick, Run n/m, Cancel. Preparing a plan runs nothing; the card is never auto-run from here (`autoRun` is forced to false), and what runs is decided by the plan executor and the tool policy exactly as in the floating Kreto.
- A planner that fails, or finds no steps, says "nothing was started" (with the planner's own words when it gave any) and shows no card. Nothing is described as started that was not.
- `CopilotPlanCard` touch targets raised to 48 px (Run, Cancel, Select all; each step row is now the tick target). This also applies where the floating Kreto and the desktop rail show the card.

Known limits: like approval cards, the plan card belongs to the live reply; after a reload the plan is still stored as "proposed" in `copilot_plans` but no screen lists it. A "pending plans" place (as `usePendingAgentActions` is for actions) is a follow-up, not built here. Plans from the inline page have no project (`project_id: null`), so plan steps that need a project must name it.

Not verified: a real planner and executor round trip (they are edge functions on the legacy backend; the tests mock them).
