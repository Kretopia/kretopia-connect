# User export (slice 3)

Status: **built and tested on synthetic accounts only. Never run against a real backend by us; nothing sent, applied or deployed.** Read-only by construction.

## What it is

`scripts/export-users.ts` reads the account tables with a service-role key and writes one CSV for a restricted audience (Ethan and Noé). It is run **by Noé, by hand, on his own machine**. We have no key and do not need one.

- **Read-only.** The only calls are paged `select` queries and the auth user listing. A test fails if the script contains `insert`, `update`, `delete`, `upsert`, `rpc`, a function call, a mail send or any other secret than the two it names.
- **Output outside the repository.** `--out` is required; a path inside the repo is refused, so a real export can never be staged. The file and a small `.meta.json` (counts only) are created with mode `0600`, and an existing file is never overwritten (`--force` to override on purpose).
- **Counts only on screen.** No name, address or row is printed. The service key is read from the environment and never printed.
- **No partial export.** Any failed read stops the run before a file is written.
- **Spreadsheet-safe.** A cell starting with `=`, `+`, `-`, `@`, tab or carriage return is prefixed with an apostrophe (names are free text typed by strangers).

## Run it

Rehearse first, with fictional accounts and no network:

```bash
npx tsx scripts/export-users.ts --demo --preset full --out ~/kretopia-exports/demo.csv
```

Then, on the backend whose users you want (production is the legacy backend; the key is that project's service-role key):

```bash
export SUPABASE_URL='https://<project-ref>.supabase.co'
export SUPABASE_SERVICE_ROLE_KEY='<read from the project settings, do not paste it in chat>'
npx tsx scripts/export-users.ts --out ~/kretopia-exports/users-2026-12-22.csv
```

Options: `--preset minimum|full` (default minimum), `--include-opted-out`, `--completion-input credits|portfolio`, `--era-cutover YYYY-MM-DD`, `--dormant-days N`, `--low-passport-pct N`, `--active-passport-pct N`, `--force`.

When done: `unset SUPABASE_SERVICE_ROLE_KEY`, share the file only with the two named people, and delete it when the decision it served is made. **Rollback: delete the file; nothing else was touched.**

## Columns

Minimum (default): `name, email, signup_date, source, last_login, opted_out, segment`.
Full adds: `user_id, account_type, passport_completion_pct, passport_sections_done, projects_owned, projects_member, cosigns_sent, cosigns_received_accepted, match_rows, email_preferences_off`.

An **empty cell means unknown, never zero and never today.** Rules worth knowing:

| Column | Where it comes from | Limits |
|---|---|---|
| `signup_date` | auth account creation date | |
| `last_login` | auth last sign-in | A silent session refresh does not move it. Null stays empty. This export has no visit count. `user_session_pings` (one row per person per day) exists in the code and could be a better "last seen"; it is not used here until production is checked (`PRODUCT_ANALYTICS.md`). |
| `source` | `unknown` unless `--era-cutover` is given, then `before_cutover` / `on_or_after_cutover` | **No reliable field records whether an account came from ThriveIN or Kretopia**, so the file never says either. Only a date comparison, once the CEO fixes the cutover date. |
| `opted_out` | suppressed address OR unsubscribe link used OR newsletter unsubscribed | By default these people are **left out** (count in the summary). Per-category switches (matches, messages, projects, opportunities) are not exclusions; the full preset shows `email_preferences_off`. |
| `passport_completion_pct` | the app's own Passport completion function, fed with all credits (what Today uses) or only portfolio credits (what Profile loads) | The two pages disagree today; `--completion-input` picks one. Unknown without a profile row. |
| `projects_*`, `cosigns_*` | owned projects; accepted invites; co-sign requests sent; **accepted** co-signs received | Pending items are not activity. |
| `name` | profile name | The placeholder "New User" is written as unknown. |

Not exported, because no reliable source exists: Studio creations, Scout use, visits.

## Segment rules (the three numbers are the CEO's; none is built in)

Without all three options, every row says **not_set**. With them, first match wins and everyone is in exactly one:

1. **unknown**: no profile row, or no readable last sign-in. Never guessed.
2. **dormant**: last sign-in more than `--dormant-days` ago, whatever the person did before.
3. **active**: Passport at or above `--active-passport-pct` **and** at least one project (owned or accepted) or Co-Sign (requested, or received and accepted).
4. **low_activity**: Passport under `--low-passport-pct` **and** no project.
5. **in_between**: none of the above, for example a full Passport and nothing done, or a thin one with a project.

A Studio project counts as a project; no other Studio action has a reliable source. The numbers used are written into the `.meta.json`, marked as not approved.

## Tables read (all verified in `supabase/migrations/`)

`auth` users; `profiles`; `credits`; `credit_endorsements`; `projects`; `project_collaborators`; `matches`; `suppressed_emails`; `email_unsubscribe_tokens`; `newsletter_subscribers`; `notification_preferences`. The legacy backend may differ in columns; a missing table or column stops the run with its name and writes nothing.

## NOT verified

- No run against a real backend: column names are checked against the repo's migrations, not against production.
- Row counts, real segment sizes and real completion figures are unknown until Noé runs it.
- A very large account list is paged by 1,000; not load-tested.

## OPEN DECISIONS (for Ethan; nothing here is approved)

- The three numbers: days without a sign-in, "low" Passport %, "active" Passport %.
- What to do with in_between people.
- Which Passport completion input (all credits or portfolio only).
- The ThriveIN/Kretopia cutover date (needed for the "account origin" wording in slice 4), or confirmation that origin stays unknown.
- Whether opted-out people should ever appear in an export (default: no).
- Who may receive the file, how long it is kept, and where it is stored.
