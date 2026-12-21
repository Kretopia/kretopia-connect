# Overhaul SQL pack, 2026-12-21: nine lots for the production database

Written for review. **Nothing here has been run on production.** Each lot was rehearsed on a throwaway local PostgreSQL 16 built from
the repository's definitions (`scripts/test-overhaul-sql.sh`): preflight, apply, verify, a refused second apply, rollback, apply again,
then 90 behaviour checks as a visitor, a member and the server (`supabase/tests/overhaul_2026_12_21.sql`). The rehearsal database is a
small copy, not production: the preflight of each lot is what shows whether production matches.

## Where, how

* Only in the SQL Editor of the Lovable project **kretopia-app** (the one wired to production). Never from this project: its database is
  a separate, empty one.
* One lot at a time, in the order below. For each lot:
  1. Run `01_preflight.sql`. It only reads. Paste the whole result back in the chat before going on.
  2. Run `02_apply.sql`. It is one transaction: an error means nothing changed. A second run is refused.
  3. Run `03_verify.sql`. Every line must say `PASS`. Paste the result back.
  4. `04_rollback.sql` only if something is wrong. It refuses to delete records that already hold data.
* S1, S3, S4 and S5 keep what they replace in `public.overhaul_sql_backup` (no member can read it). Keep that table until the lots are accepted.

## Order

| Lot | Card | What changes for people | Needs | Changes existing behaviour |
|---|---|---|---|---|
| S1 meeting membership | SEC-06, SEC-07, read side of SEC-10 | A denied or removed person stops seeing the meeting, its recordings and transcripts. Nobody changes their own role. | none | Yes |
| S2 meeting link rotation | SEC-08 | The host can replace a meeting link. | none | No, until the app calls it |
| S3 Kreto memory access | SEC-12 | Kreto's memory functions answer the server only. | none | Only for a member-token caller (none in the repository) |
| S4 account insert lock | SEC-14 | A member cannot create their account row with a paid plan or a verified status. | none | Yes. Does nothing if `profile_account` is absent |
| S5 event match access | SEC-15, part of SEC-16 | Only the event owner and accepted collaborators manage guest matches. | none | Yes |
| S6 company workspace and plan | Plans engine, 30-day evaluation | Company, members, plan state (Free, Pro, evaluation). | none | No: new objects |
| S7 company usage counters | Plans engine (quotas) | Talent invitations and Kreto text actions counted per company and pool. | S6 | No: new objects |
| S8 partner commission ledger | Commission ledger, accepted-lead register | Introductions and an append-only ledger. | S6 | No: new objects |
| S9 recording consent | UX-04 | Who agreed to a recording, when, to which wording. | best after S1 | No: new objects |

S6 to S9 are inert until server code calls them: applying them changes nothing a person sees.

## What `03_verify.sql` cannot prove

The SQL Editor bypasses row-level security, so verify proves the objects and the rights, not what a member sees. After each lot that
changes behaviour, check in the app with real accounts:

* S1: a removed attendee signs in and opens the meeting, its recording and its transcript: nothing. An invited attendee still joins.
* S3: Kreto still recalls and updates memories in a normal conversation (the server path).
* S4: a brand-new account completes sign-up and onboarding.
* S5: an accepted collaborator of an event still sees guest matches; an invited one does not.

## Decisions written into the SQL (change them before applying if they are wrong)

* **S6** members never write a membership from the app: seats are limited by the plan, so adding or removing a member belongs to the
  server. If the company tables already exist in production they are kept untouched, including the older rule that lets a company admin
  write memberships directly; the preflight flags it for a separate decision.
* **S6/S7** limits and pool rules mirror `supabase/functions/_shared/companyPlan.ts`. The Kreto allowances (10 / 100) are still provisional.
* **S7** seats, live jobs and active Studios are levels counted from existing rows; they have no counter here and stay unenforced in the database.
* **S8** terms mirror `supabase/functions/_shared/referralCommission.ts` and are pending commercial sign-off. The lot pays nothing. The
  ledger has no foreign key to accounts or companies, so deleting either never deletes or blocks on a financial record.
* **S9** a consent is deleted with its meeting or its account. The consent wording itself is not in this lot and needs legal review.

## Not in this pack

* **SEC-13** (claim token and date of birth readable): the app reads both fields directly. Closing them first would break claiming an
  imported profile and the age check before a fund. The app must change first.
* **Private Circles (rest of SEC-16)**: needs a founder decision on invitation-only membership.
* **SEC-09, SEC-11**: code fixes already written, waiting for deployment; no SQL.
* Link expiry (S2 adds the column only), plan enforcement, the usage counters and the consent record all need server code that calls
  these objects. That code is not deployed.
