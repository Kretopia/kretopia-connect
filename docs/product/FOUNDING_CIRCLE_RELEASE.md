# Founding Circle pilot (Cohort 001): release pack

Source: Founding Circle Bible v1.1 (05 Dec 2026). Branch: `claude/founding-circle-pilot-20261209`, 8 commits on top of `origin/main`.
Written 2026-12-09 after Step 9. **Nothing has been pushed, merged, deployed, applied to any database, or emailed.**

## 1. Where things stand, in five lines

1. Everything is built and tested locally, and **everything ships off**: no public page, no application, no badge, no admin console, no Google button until a flag is set.
2. The database part is seven SQL files marked "REVIEW FILE: not applied anywhere". Production's legacy backend only changes when a person pastes them (see section 3).
3. All eight decisions on Bible p.30 are still **Open**, and the Bible says no public claim before they are closed. The build therefore claims nothing: no counter, no "first 500", no partner or perk named.
4. Two things you asked for outside the Bible are prepared, not live: Google sign-in (needs the OAuth client from you) and two emails to existing accounts (needs your written approval; there is no sender).
5. Section 8 is the go-live checklist. Section 9 is a draft pull-request description, ready when you say push.

## 2. What is built

| Step | Commit | What it is | Flag | SQL |
|---|---|---|---|---|
| 1 | `eba09186a` | Core records, the application state machine, the two clocks (72 h to accept, 30 days from acceptance), the 500-number counter, audit log | none (SQL only) | `20261209100000_founding_circle_core.sql` |
| 2 | `a5bb80caf` | Admin review console `/admin/founding-circle`: candidates, mission decisions, exceptions, reviewer / backup / appeal contact, award, revoke, hold, CSV of reminder dates | `FEATURE_FOUNDING_CIRCLE_ADMIN` | `…110000_founding_circle_review.sql` |
| 3 | `d6225a220` | Mission evidence read from existing records (credits, co-signs, connections, projects), idempotent, flagged, plus manual evidence and its review | same (admin) | `…120000_founding_circle_evidence.sql` |
| 4 | `17078a0c2` | Programme page `/founding-circle`, application form `/founding-circle/apply`, invitation `/founding-circle/invitation`, candidate status `/founding-circle/status` | `FEATURE_FOUNDING_CIRCLE`, and `FEATURE_FOUNDING_CIRCLE_APPLY` for the form | `…130000_founding_circle_public.sql` |
| 5 | `e772cba1c` | "Founding Circle #NNN" badge on the Passport name line, shown only to an active member who chose to show it | `FEATURE_FOUNDING_CIRCLE_BADGE` | `…140000_founding_circle_badge.sql` |
| 6 | `355f887c4` | Referrals recorded by hand by a reviewer with a required note; no link, no code, nothing shared with the Talent Manager commission system | same (admin) | `…150000_founding_circle_referrals.sql` |
| 7 | `4688ae689` | Google sign-in restored behind its own flag, with a verified-email lock; Apple stays off | `FEATURE_GOOGLE_SIGNIN`, `FEATURE_APPLE_SIGNIN` | none |
| 8 | `6069c18a8` | Two emails for existing accounts (update your Passport, request a co-sign), a personal-invitation draft, a read-only email dry run | none; registered for preview only | `…160000_founding_circle_email_prep.sql` |

Single sources: every programme number is one PROPOSED rules row (`fc_rules_versions`, `v1.1-proposed`), stamped on each candidate as `rules_version` and immutable once used.
All public copy is in `src/content/foundingCircle.ts`; a lint test fails on any phrase the Bible retired, scarcity wording, a counter, a named partner, or a number that drifts from the SQL.

## 3. Migration paste order (production's legacy backend, by hand)

Merging to `main` does **not** reach the legacy backend (`docs/platform/DEPLOYMENT_RUNBOOK.md`, "Where things live"). Each file is idempotent and has its own PRECHECK, POSTCHECK and ROLLBACK in its header; run the precheck first, read it, paste, run the postcheck.

| # | File | Needs | Rollback destroys data? |
|---|---|---|---|
| 1 | `20261209100000_founding_circle_core.sql` | `auth.users`, `has_role(uuid, app_role)` | **Yes**: every Founding Circle row and the audit log. Export first if anything real exists |
| 2 | `20261209110000_founding_circle_review.sql` | 1 | Yes: mission decisions and exceptions |
| 3 | `20261209120000_founding_circle_evidence.sql` | 1, 2, and the existing credits / co-sign / connection / project tables | Functions only; evidence rows stay |
| 4 | `20261209130000_founding_circle_public.sql` | 1, 2, 3 | Drops the stored application answers |
| 5 | `20261209140000_founding_circle_badge.sql` | 1 only | Functions only; opt-in choices stay |
| 6 | `20261209150000_founding_circle_referrals.sql` | 1, 2 (3 for the Connector evidence row) and `credits` | Drops private referral notes; referral rows stay |
| 7 | `20261209160000_founding_circle_email_prep.sql` | 1, 2 and the existing email tables (send log, suppression, unsubscribe tokens, notification preferences) | Functions only |

Expected state after 1 to 7: `cohort-001` is **draft** (cap 25), the rules are **PROPOSED**, the counter is 0 of 500, and `fc_apply()` refuses everyone until a person approves the rules and opens the cohort. Applying the files changes nothing for a user.

Rows to check after the paste (core postcheck): every `fc_%` table has row-level security on; `anon` and `authenticated` hold only SELECT on them (staff and owner rows by policy); one rules row, one cohort, one capacity row.

**Open risk to settle before merging.** The runbook records that Kretopia Connect's *own* Cloud backend (`project_id` in `supabase/config.toml`) is updated by Lovable when a pull request is merged, "not re-checked". If Lovable applies `supabase/migrations/` there on merge, these seven files would run on the Cloud backend as well. They are written to be idempotent and to fail loudly at their prechecks, and other REVIEW FILE migrations already sit in the same folder, but nobody has confirmed what happens. Ask Lovable, or merge only once you accept that outcome.

## 4. Flags and safe defaults

All flags are read from the build environment as `VITE_<NAME>=true`. **Unset means off.** None is set anywhere in the repository.

| Flag | What it turns on | Also needs |
|---|---|---|
| `FEATURE_FOUNDING_CIRCLE_ADMIN` | `/admin/founding-circle` (review console, referrals, email preparation, invitation draft) | migrations 1 to 3, 6, 7 for the matching parts; the person must be on the review team (server-checked) |
| `FEATURE_FOUNDING_CIRCLE` | Programme page, candidate status, invitation page | migrations 1, 2, 4; copy decisions closed |
| `FEATURE_FOUNDING_CIRCLE_APPLY` | The application form and the "Apply now" button | the flag above, **and** the server answering "applications open" (an approved rules version **and** an open cohort). Either alone shows only "Explore the programme" |
| `FEATURE_FOUNDING_CIRCLE_BADGE` | The badge on the Passport name line | migration 5, and a member who opted in |
| `FEATURE_GOOGLE_SIGNIN` | "Continue with Google" on `/auth` and in the claim flow | the Google OAuth client configured on the backend (`GOOGLE_SIGNIN_CHECKLIST.md`) |
| `FEATURE_APPLE_SIGNIN` | Apple buttons | an Apple client that does not exist; leave unset |

With everything off (tests cover each): the Founding Circle routes send visitors home and read nothing; the Passport asks the server nothing about a badge; the application form is closed; the status call fails closed; no Google or Apple button appears anywhere; no email can be sent.

Suggested order to turn things on, each only after its gate in section 8: admin console (review team only) → programme page → application form → invitations → badge. Google sign-in is independent.

## 5. Open decisions (Bible p.30) and how the build treats each

| # | Owner | Decision | State | How the build treats it |
|---|---|---|---|---|
| 1 | All | Minimum challenge: approve the v1.1 pilot thresholds | Open | Thresholds are the PROPOSED rules row; nobody can apply until a person sets it APPROVED |
| 2 | All | Minimum promise: "Confirmed at award" benefits and cadence | Open | Benefits copy uses the three Bible tiers only; nothing is promised beyond "Confirmed at award" wording; no partner or perk named |
| 3 | CEO | The 500 lifetime definition, revoked-number rule, 25-person pilot | Open | Built as proposed: 500 lifetime numbers, a revoked number is retired for good and never reissued, cohort cap 25. The v1.0 headline "first 500" is retired in the copy and the lint. **Your call:** confirm revoked-numbers-retired and the opt-in directory label |
| 4 | CPO | Review period, exception rules, named reviewer, backup, appeal contact | Open | Review is 10 working days (proposed); exceptions are logged with reason and decision; the appeal contact can never decide on the same candidate; the three named people are assigned in the console |
| 5 | CTO | Referral attribution and capacity control, or the manual fallback | Open | **Manual fallback built.** The Step 0 audit found no attribution that can be trusted, so referrals are documented by a reviewer; capacity is a database counter with race tests. Connector and Ambassador missions are closed in the proposed rules |
| 6 | CEO / CPO | Live application destination, privacy notice, bilingual messaging, meetup date | Open | The application destination is the in-app form behind two flags. The privacy notice is a labelled **DRAFT**. No Indonesian copy exists. No meetup date appears |
| 7 | CPO | Refreshed campaign assets; retire old claims | Open | Old claims are retired in code and lint. The ring emblem asset is missing: the badge uses a placeholder (`data-emblem="placeholder"`) and no photography is used |
| 8 | All | Explicit go / no-go for opening candidate invitations | Open | Nothing opens without you: rules APPROVED, cohort set to open, flags on |

## 6. Verified and not verified

**Verified locally (2026-12-09, final run):**
- SQL behaviour suite `scripts/test-founding-circle-sql.sh` on a throwaway Postgres 16: 22 sections plus 3 parallel races (last number has one winner; one candidate awarded twice at once uses one number; last cohort place goes to one invitation). Several mutation checks (removing a guard) fail the suite as intended.
- Frontend: tsc clean; vitest 935 tests in 86 files across Founding Circle, copy lint, Passport, pages, auth, onboarding, contexts and email templates, all passing; eslint clean on the files I touched except warnings that every existing email template shares.
- Three Kreto tests in `src/lib/__tests__/edge/thriveAiChatProfiles.test.ts` fail with and without these changes (checked by running that file with this branch stashed). They are not mine and I did not touch them. The brief mentions seven failing tests in all; I did not run the whole repository's suite, so I cannot say whether these three are part of those seven.

**Not verified (do not assume):**
- No migration has been run on the legacy production backend or the Cloud backend. The live schema is unverified: the SQL reads `profiles`, `credits`, `credit_evidence`, `connections`, `projects`, `project_collaborators`, `notification_preferences`, `email_send_log`, `suppressed_emails`, `email_unsubscribe_tokens` as the generated types and migrations describe them. Every header has a precheck.
- No page has been looked at in a browser, on a phone, in dark mode, or with a screen reader. They use the shared tokens, a 44 px touch target class, labelled controls and `aria-live` regions, but that is not an accessibility audit.
- No real Google sign-in, no real email, no rendered email in its final look (the samples use plain stand-ins).
- Business behaviour that tests can only model: the real behaviour of the backend's identity linking for an unconfirmed email account (matrix case 4 in the Google checklist).
- Sender authentication for `kretopia.com` and `notify.thrivein.io` (SPF, DKIM, DMARC): not checkable from here.
- Performance under load beyond the three race tests.

## 7. Known placeholders and limits

- Ring emblem on the badge is a placeholder. Privacy notice is a DRAFT and needs counsel. No bilingual copy. Fictional users and dummy values only in tests.
- Referrals are manual; a qualified referral counts as mission evidence only if the candidate's rules mark Connector open (they do not).
- A cancelled Google sign-in inside the claim flow lands back on the page the person was on without a message.
- The email dry run is advisory; a future sender must send exactly the rows it marks `would_send`.
- Reminder dates are exported as a CSV for a person to act on. Nothing emails a candidate automatically.

## 8. Go-live gates (in order; none is done)

1. [ ] **CEO decisions 1 to 8** closed in writing, with the proposed numbers approved or changed (a change is a new rules version, never an edit).
2. [ ] **Copy**: privacy notice written and approved by counsel (removes the DRAFT label); Indonesian copy if wanted; meetup date if it is to be shown.
3. [ ] **People**: reviewer, backup and appeal contact named and added in the console; the appeal contact is a different person from both.
4. [ ] **Merge question settled** (section 3, open risk): you know what Lovable does with `supabase/migrations/` on merge.
5. [ ] **Pull request reviewed and merged** (draft below). Merging deploys nothing to the legacy backend.
6. [ ] **SQL pasted** on the legacy backend in the order of section 3, each with its precheck and postcheck run and read. Before the first paste, confirm no `fc_%` table exists yet (the core precheck lists them).
7. [ ] **Rules approved** (`status = APPROVED`) and **cohort opened** by an administrator, deliberately, as the last data step.
8. [ ] **Flags set** one at a time (section 4), each followed by a click-through on production with test accounts: admin console, programme page, a full application (apply, invite, accept, evidence, review, award), status page, badge opt-in and opt-out.
9. [ ] **Mobile and theme pass**: phone width, Daylight and Midnight, keyboard only, a screen reader on the form and the console.
10. [ ] **Google sign-in** only after its dashboard checklist; **emails** only after the approval gate in `FOUNDING_CIRCLE_EMAILS.md`.
11. [ ] **Incident plan**: how to turn it all off (unset the flags and publish; set the cohort to `closed`), who is on call during the pilot, and where the audit log is read.

To switch the pilot off quickly: unset the `VITE_FEATURE_FOUNDING_CIRCLE*` variables and publish (every public surface disappears), and close the cohort in the database (`update public.fc_cohorts set status = 'closed'`). Existing candidates and numbers are untouched.

## 9. Draft pull request description (not opened)

> **Title:** Founding Circle pilot (Cohort 001): built behind flags, nothing live
>
> **What this is.** The Founding Circle pilot from Bible v1.1, plus Google sign-in and prepared (unsent) emails to existing accounts. Every public surface is behind a feature flag that is off by default and unset in this repository. No database has been changed: the seven new SQL files are review files for a manual paste on the legacy backend.
>
> **What is in it.** Core records and state machine, admin review console, mission evidence, programme page, application form, invitation and status pages, Passport badge, manual referral attribution, Google sign-in behind `FEATURE_GOOGLE_SIGNIN`, two prepared emails with a read-only dry run. Detail and paste order: `docs/product/FOUNDING_CIRCLE_RELEASE.md` (force-added; `docs/` is git-ignored).
>
> **Not in it.** No email is sent and there is no sender. No push of any secret: Google client details go in the backend dashboard only. Nothing touches PR 457 or 458, `PREMIUM_ENFORCED`, or the existing Talent Manager commission system.
>
> **Please check.** (1) Whether Lovable applies `supabase/migrations/` to the Cloud backend on merge. (2) The proposed numbers in the `v1.1-proposed` rules row. (3) The draft privacy notice. (4) The copy against Bible p.30: all eight decisions are still open, so the pages claim nothing.
>
> **Tested.** SQL suite (22 sections, 3 races) on throwaway Postgres 16; 935 vitest tests across the touched areas; tsc clean. **Not tested:** the migrations on the live backend, browser, mobile and screen reader passes, real Google sign-in and email delivery. Three existing Kreto tests fail with and without this branch.
>
> 🤖 Generated with [Claude Code](https://claude.com/claude-code)

## 10. Things deliberately not touched

PR 457 and PR 458, `PREMIUM_ENFORCED`, the previously failing tests, the Talent Manager `/join/CODE` commission system and its tables, the existing re-engagement job and its templates, and Apple sign-in.
