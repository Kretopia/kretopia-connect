# Onboarding V2 — implementation plan (15 Dec 2026)

Basis: Onboarding V2 PRD, V2.1 Flow and the CTO Implementation Companion (all 14 Dec, "proposed for approval"), plus the
repository as of `origin/main` 8b5d29176. The documents describe the intent; **this file records what the code does
today and the cut we ship.** Where the documents and the code disagree, the code column says what is real. Nothing here
is deployed. The three landing-page / audit / bible documents named in the brief were not available; this plan does not
rely on them.

Principles carried from the documents (non-negotiable): value before registration; an identity match is never ownership;
authentication is not professional verification; nothing is published without explicit approval; an AI suggestion is
never a ledger entry or a verification; a failed import is a supported branch, not a failed onboarding.

## 1. What exists today (read from the code)

| Area | Reality |
|---|---|
| Creator onboarding | `src/pages/Onboarding.tsx`, 3 phases `discover → review → verify`; draft kept in browser storage keyed by user; milestones persisted via `profiles.onboarding_step`. |
| Claim flow | `components/onboarding/claim-flow/*` (`SearchOrPasteStep`, `DisambiguationStep`, `ProfilePreviewStep`, `VerifyMatchesStep`, `EmailSaveStep`), context `source: auth \| landing \| gig \| event`, `redirectAfter`. This is the closest thing to the V2.1 "choose method → resolve identity → preview" spine. |
| Company onboarding | `/company-onboarding` (separate page). `Auth.tsx` routes correctly at sign-in. |
| Completion gate | `useOnboarding` reads only `onboarding_completed`, `onboarding_step`. |
| Import | `import-profile-url` (onboarding) and `analyze-profile-url` (profile dialog) — see `ONBOARDING_IMPORT_TRACE.md`. |

**Defect found (company re-entry):** `DefaultRoute` (`src/App.tsx`, `/`) sends *every* user with
`onboarding_completed = false` to `/onboarding`. `useOnboarding` never reads `account_type`, so a company account that
returns to home before finishing is dropped into creator onboarding. Fix: read `account_type` in `useOnboarding` and
route `company` to `/company-onboarding`. Small, reversible, no schema change → slice 5.

## 2. Flows (V2.1 mapped to the product)

Four entries, one journey, intent preserved: **Home search**, **Sign up**, **Partner opportunity**, **Invite / Co-Sign**.
Invite/Co-Sign never forces Passport creation: the request is answered first.

```
entry (+intent, return) → 01 method (name/link/upload/manual) → 02 resolve identity
   → 03 private preview → 04 review & make it yours → 05 account & ownership
   → 06 visibility (private | unlisted | public) → 07 owner view → 08 one contextual next action
```

Step → today's screen → gap:

| V2.1 step | Today | Gap (P0 = in the first release) |
|---|---|---|
| 01 method | `SearchOrPasteStep` + Onboarding "discover" | Add upload (PDF) as a method — P1; link and manual exist. |
| 02 resolve identity | `DisambiguationStep` | One-question disambiguator + "None of these" must always exist — verify; name alone is never a match (P0). |
| 03 private preview | `ProfilePreviewStep` | Show real import progress and per-source status (P0, this slice's outcome model). |
| 04 review | Onboarding "review" | Per-field source + confidence; credits unselected by default (exists); contribution confirmation per credit (P0). |
| 05 account | Auth + claim `EmailSaveStep` | Bind draft once; repeat callbacks idempotent — needs a server draft (see §4); P1 if browser draft is kept for the pilot. |
| 06 visibility | Passport privacy settings | Three explicit states with preview of what is exposed (P0 verify; unlisted may not exist — to verify). |
| 07 owner view | `/profile` Passport | One next action; "Complete Passport" opens the owner's own Passport (defect list). |
| 08 next action | Today deck | Contextual: partner application first, else optional goals. P1. |

Company/brand path: `/company-onboarding` keeps its own flow; only the routing defect above is in scope.

## 3. State matrix (every screen that touches import or review)

| State | Rule |
|---|---|
| loading | `KretopiaSpinner`/`Loader` with the real step ("Reading your link…"), never a fake percentage. |
| empty (no link, no name) | Manual entry is open and primary-equal; nothing implies a failure. |
| partial (some fields found) | Show found fields with source; the rest stays editable; nothing auto-accepted. |
| import failed, can continue | Typed reason (§5 outcomes) + retry / another link / upload / continue manually. Link is kept. |
| blocked / login wall | "This site needs a login to show your profile" + manual path. Never extracted. |
| offline / network drop | "Connection dropped, your link is kept", retry. |
| timeout | One retry already happened server-side; offer retry. |
| resumed | Draft restored (user-keyed); a banner says so and offers "start over". |
| skipped | Skippable steps record `skipped`, not `completed`; they resurface once, in the owner view. |
| completed | Only after the owner row returned by the save is verified (existing rule). |

## 4. Data-model deltas (all additive; none applied)

Reuse first. Proposed, **not built, awaiting Noé's go** (legacy backend changes are manual paste):

1. `onboarding_drafts` (server): `id`, `owner_session_hash`, `revision`, `intent jsonb`, `return_intent jsonb`,
   `candidates jsonb`, `expires_at`, `bound_user_id null`, `bound_at null`. Needed only for cross-device return and
   guest-first drafting (V2.1 05). **P1.** For the pilot the existing user-keyed browser draft is kept.
2. `import_candidates` shape (JSON, no table in P0): `{field, value, source_url, strategy, confidence, retrieved_at}`.
3. Three scores (separate, never summed): *identity completeness* (fields the owner confirmed), *professional
   credibility* (credits with Co-Sign / evidence — existing), *product activation* (first value events). Computed
   client-side from existing rows in P0; no new column.
4. `profiles.account_type` is already present (read in `Auth.tsx`).

## 5. Import pipeline contract (slice 1)

Outcome codes: `ok`, `partial`, `login_wall`, `blocked` (403/999/bot wall), `not_found`, `timeout`, `empty`, `invalid_url`.
Strategies, in order: OpenGraph/Twitter meta → JSON-LD (`Person`, `ProfilePage`, `ProfessionalService`) → microdata →
readable main text (navigation removed) → Firecrawl if configured. Every candidate: field, value, source, strategy,
confidence (`high` structured data, `medium` readable text + model normalisation, `low` heuristics). The model may only
normalise supplied candidates and must return `null` for what is absent; it is never called on a login wall or an empty
page. Credits are produced only from structured data or readable text on the page; never from LinkedIn/Instagram shells.

## 6. Slices (each behind a flag or additive, each ends with a report and a stop)

| # | Slice | Flag | Risk |
|---|---|---|---|
| 1 | Import pipeline (server module + `import-profile-url` rewrite + client failure surfacing + URL normalisation) | server change is backward-compatible; client notice is plain copy | low; **needs Noé's manual function deploy** |
| 2 | Review screen with source/confidence, three truth labels | `FEATURE_ONBOARDING_V2_REVIEW` | medium |
| 3 | Optional intent step (skippable, resumable) | `FEATURE_ONBOARDING_V2_INTENT` | low |
| 4 | Personalised home + contextual handoff (one first action) | `FEATURE_ONBOARDING_V2_HANDOFF` | medium |
| 5 | Company routing fix + Passport dead ends (Credits Edit/Add, "Complete Passport", Co-Sign notification → exact request, no unfiltered "verified" directory) | none (bug fixes) | low |
| 6 | Server drafts (`onboarding_drafts`) | `FEATURE_ONBOARDING_V2_SERVER_DRAFT` + SQL paste + approval | **P1, built flagged, SQL not applied (§13)** |

## 7. Acceptance (mapped to the companion's T01–T09)

| Test | P | How it is proven in this repo |
|---|---|---|
| T01 fresh creation, wrong/no match can be rejected without invented fields | P0 | parser fixtures + review-screen test: fields absent from the page are absent from the draft. |
| T02 existing ownership, no duplicate | P0 | unit test on resolver; manual two-account check (not automatable here). |
| T03 auth recovery (expiry, refresh, wrong account) | P0 | **needs server draft (slice 6)** — until then P0 is held for guest-first; signed-in path verified. |
| T04–T05 visibility, canonical share | P0 | existing Passport tests + manual signed-out check on mobile and desktop. |
| T06 manual first credit survives save/reopen, labelled self-declared | P0 | component test + manual. |
| T07 failure safety (malicious URL, broken source, interrupted job) | P0 | SSRF guard tests (exist) + fixtures for login wall / empty shell / oversize. |
| T08–T09 partner, activation | conditional | only when the entry is enabled. |

Accessibility is checked per slice with keyboard, focus and announcements; no compliance claim without a test.

## 8. P0 / P1 cut

**P0:** slices 1, 2, 5, manual first credit, three visibility states, truthful states everywhere.
**P1:** upload (PDF) as a method, intent step, personalised handoff, server drafts + cross-device return, partner
return/attribution, Circle tracking.
**Held:** Pro websites, booking, organiser dashboard, SoundStages (separate gates, per the companion).

## 9. Decisions that are not engineering's

- Ethan/Jeff: P0 source scope (link + name + upload, or link + manual only); pilot size and success measures;
  Circle separation.
- Noé: server drafts (schema), retention and deletion policy for abandoned drafts, whether to drop the fetch allowlist
  (validated in the previous round), Firecrawl key presence.
- Legal: consent wording for marketing and editorial-use opt-ins.

## 10. Slice 5 status (15 Dec 2026)

Checked in the code before changing anything:

| Dead end named in the brief | Finding | Action |
|---|---|---|
| Company re-entering from home lands in creator onboarding | Real: `DefaultRoute` (`App.tsx`), `HomeEntry` and `/onboarding` itself ignored `account_type`. | Fixed: `useOnboarding.onboardingPath`, `lib/onboardingRoute.ts`, guard in `Onboarding.tsx`. |
| Credits Edit / Add open the real editor | Already works: `/profile/edit` → `?edit=true` and `?add=credit` are consumed by `Profile.tsx`, covered by `CreditsStampsPanel`/`AddCreditEntry` tests. Only the `#hire` fragment of `/profile/edit#hire` is dropped by the redirect (cosmetic). | None. |
| "Complete Passport" from Today | Opened `/profile` at the top. | Now opens the edit dialog (name/role/bio/photo/location/skills missing) or Add credit (no first work item): `lib/passportCompletePath.ts`. |
| Incoming Co-Sign notification opens the specific request | Already works: `notifyCosignRequest` links to `/credit-verify?token=…`, both call sites pass the token (falls back to `/profile` only without one). | None. |
| No unfiltered directory labelled "verified" | Real: landing tiles "Verified creators" / "Verified connections" counted all finished profiles / accepted connections, and a missing country count rendered as a made-up `23`; Today's starter card said "Browse verified creators" and opened the unfiltered Stages list. | Fixed: labels now say what is counted, unknown counts are omitted (`lib/publicStats.ts`), starter card says "Browse creators". |

Left for a product decision (not changed): marketing and invite copy that says "verified creatives" while matching is not
verification-gated (`InviteDialog`, `InviteCodesCard`, `InviteCard`, `CreativeCircle`, `BottomCTASection`,
`PostOpportunitySection`, `ThrivePromptHero`), and the Fund pages' "Verified creators only" (needs a check that the
campaign gate is a real server rule).

## 11. Slice 3 status (16 Dec 2026): optional intent step

Behind `FEATURE_ONBOARDING_V2_INTENT` (off). What exists today and what changed:

- Today the review step always shows the picker ("What are you here to do?"), saves `primary_intents` only when something is chosen, and promises "You can switch any time".
- With the flag on: the step is titled optional, can be skipped ("Skip for now", or "Clear and skip" after a choice), a skip is remembered in the resumable draft so a refresh does not ask again, and the copy says what the answer is used for: first steps and matching with people looking for the same thing. That second use is real: `UnifiedHome` reads other creators' `primary_intents` to boost their ranking (`intentBoostForCreator`). Skipping writes nothing; no column records "skipped" on the server (would need a schema change, not proposed unless Jeff wants to measure skips).
- `blurb` for "Hire creatives" no longer says "verified creators".

**Gap found, to fix in slice 4:** `WeeklyIntentCard` (the only other place that edits intents) is not mounted anywhere (`UnifiedHome.tsx` l. 42: "moved off Home"). After onboarding nothing lets a person set or change their intent, so the old line "You can switch any time" is false today. The flagged step therefore promises no later change. Slice 4 (personalised home / handoff) must mount a way to set intent first.

## 12. Slice 4 status (16 Dec 2026): saved Passport and one first action

Behind `FEATURE_ONBOARDING_V2_HANDOFF` (off). With the flag off the previous welcome card and Settings are unchanged.

- `lib/firstAction.ts` picks one next step, deterministically and from real fields only: Passport not usable yet → finish the basics (`/profile?edit=true`); otherwise the first goal the person chose (gigs → Scout, collaborate → Discover, hire → Post an opportunity, fund → Fund, manage → Studio); without a goal → add a first credit, then ask someone to confirm a credit. The action only opens the destination; every gate (payments, consent, invitations) stays with that destination.
- `PassportFirstActionCard` replaces the welcome card on Profile: "Your Passport is saved." (never "live" or "verified"), one button, "Not now", "How Passport works".
- Gap from slice 3 closed: Settings → preferences has `IntentSettingsCard` (also reachable by `/settings?section=preferences`). It is optional, loads the current choice, can clear it, and shows "Saved." only after `saveIntents` read the row back and it matches; a failed or mismatching write shows an error and keeps the choice on screen. `WeeklyIntentCard` stays unmounted and untouched.
- No schema change; `profiles.primary_intents` / `primary_intent` / `intent_set_at` / `intent_week_start` already exist.

Not verified: a real signed-in session with the flag on (card on a fresh Passport, Settings save against the legacy backend with RLS).

## 13. Slice 6 status (16 Dec 2026): server draft (proposal built, flagged, SQL NOT applied)

Noé asked to continue with slice 6, which §4 and §9 had marked "proposal first". It is built so that nothing changes until Noé pastes the SQL **and** turns the flag on.

**Scope chosen (smaller than §4).** One table, `onboarding_drafts`, keyed by `user_id` (one row per signed-in person), owner-only RLS, nothing for `anon`. The §4 design with `owner_session_hash` / `bound_user_id` (guest-first drafting) is **not** built: it needs writes for people with no account, which is a separate decision (abuse, rate limits, binding rules). Today onboarding already requires a signed-in user, so the owner-keyed table covers the real gap: the browser draft lives in `sessionStorage`, so a closed tab or another device starts from scratch.

**Paste script:** `docs/security/ONBOARDING_DRAFTS_PASTE.sql`, with precheck, postcheck and rollback. Creates one table, four policies and `purge_expired_onboarding_drafts()` (service_role only, not scheduled). Additive; touches no existing object.

**Client:** `lib/onboardingServerDraft.ts` + wiring in `Onboarding.tsx`, flag `FEATURE_ONBOARDING_V2_SERVER_DRAFT` (off).
- Restore: the server draft is read with a 3 s bound; the more recent of browser and server draft wins (`pickDraft`); DB profile fields still take priority over any draft, as before.
- Save: 1.5 s after the last edit, only when the form holds something, and only reported as saved when the database returned the owner's row. No screen claims the draft is saved: the profile is still written only by the final save, which then deletes the draft.
- Table missing (legacy backend without the paste): the first call gets 42P01 / PGRST205, every later call is skipped, and the browser draft behaves exactly as before. A permission refusal or any other failure is an error, never "unavailable" and never a success.

**Defaults Noé may change before pasting:** retention 30 days from the last edit; payload at most 64 KB; the draft is deleted with the account. Nothing purges abandoned rows until Noé schedules the purge function (or decides to).

**What is stored:** what the person typed or imported in onboarding (name, link, role, location, bio, skills, avatar URL, username, discovered credits, chosen intents, where each value came from). It is the person's own data, readable only by them. Legal may want one line in the privacy text about onboarding drafts being kept up to 30 days.

**Known limits:** a save in flight at the moment of the final save can land after the delete and leave an orphan row until it expires (harmless: the person has completed onboarding, and the row expires). There is still no "resumed, start over" banner (§3 matrix); not added here.

**Seen, not changed:** after the final save the toast says "Your Creative Passport is live." Whether the Passport is public is the person's own visibility choice (slice 4 says "saved" for that reason); the toast copy is a product decision for Jeff.

**Not verified:** the SQL has not been run anywhere (no throwaway database here); only its text is tested (precheck/postcheck/rollback present, owner-only, nothing for anon). The RLS behaviour against the real backend must be checked with the postcheck and by saving a draft as two different users.
