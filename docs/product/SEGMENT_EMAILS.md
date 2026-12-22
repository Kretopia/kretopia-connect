# Segment emails (slice 4)

Status: **four DRAFT texts, wired to the guarded campaign command, and refused by it. Nothing is applied, deployed, approved or sent.**

## What exists

- **One audience query.** `fc__email_audience(template)` already decided who the guarded campaign command may write to. Migration `20261222140000_segment_email_audience.sql` teaches it the segments, so the dry run and a future send read the same list. The two older templates keep their rules (their whole SQL suite is re-run with this migration on top).
- **The existing guards apply unchanged:** closed database window, deployment switch, exact phrase, exact approved number, 30 people a day, once per person, stop at the first failure.
- **A new guard: drafts are refused.** While a text carries `draft: true`, the campaign command and `send-transactional-email` both refuse it, whatever the switches say.
- **Both frequency-cap lists know the four names**, so a segment email counts against, and is stopped by, the same cap as the others.

| Template | For | Subject (DRAFT) |
|---|---|---|
| `segment-dormant-thrivein` | dormant, account created before the cutover | Your ThriveIN account is now on Kretopia |
| `segment-dormant-kretopia` | dormant, created since | Your Kretopia account is still here |
| `segment-low-activity` | signed up, did little | Your Passport has room for your work |
| `segment-active` | did things | Thank you, and one question |

Each says why the person gets it and shows an unsubscribe link. Two invite a reply, which works only because a founder email is refused unless a Reply-To is set.

## Segments (first match wins, everyone is in exactly one)

1. **unknown**: no profile, or no recorded sign-in. Never emailed, never guessed.
2. **dormant**: last sign-in more than `dormant_days` ago, whatever they did before.
3. **active**: Passport at or above `active_passport_pct` **and** at least one project (owned or accepted) or Co-Sign (requested, or received and accepted).
4. **low_activity**: Passport under `low_passport_pct` **and** no project.
5. **in_between**: none of the above, for example a full Passport with nothing done, or a thin one with a project. **Not emailed**, because no text would be true for them.

A Studio project is a row in `projects`, so it counts as a project; no other Studio action has a reliable source. Passport completion is the app's own rule, with the credits count (what Today shows); a test compares the two.

## Decisions the database waits for

All are **empty** in `segment_email_policy()`. An empty one refuses the templates that need it, by name.

`dormant_days`, `low_passport_pct`, `active_passport_pct`, `thrivein_cutover` (a date; no column records the origin), `thrivein_signup_allows_email` (only `true` releases the ThriveIN-era people).

To fill them, re-paste that one function with values, then look at `select public.segment_email_counts();` (counts only).

## Dry run

```bash
npx tsx scripts/segment-emails-dry-run.ts --demo --out-dir ~/kretopia-exports/segments-demo
```

With real data (read-only; `SUPABASE_URL` and `SUPABASE_SERVICE_ROLE_KEY` in the environment, never in a chat):

```bash
npx tsx scripts/segment-emails-dry-run.ts --out-dir ~/kretopia-exports/segments
```

It writes `segments-masked.csv` (template, masked address, decision, reason; no name or id), `summary.json` (counts) and one sample per text. The folder must be new and outside the repository. The CSV lists at most 2,000 people per text; the counts are always complete.

## Before a first send (each step needs its own approval)

1. The CEO fills the five decisions; the CEO and legal approve each text.
2. DNS proof and founder test sends (`EMAIL_SENDING_IDENTITY.md`).
3. Remove `draft: true` from the approved template and its name from `DRAFT_TEMPLATES`, then deploy `send-transactional-email` and the campaign function.
4. The usual campaign steps (`FOUNDING_CIRCLE_EMAILS.md`): dry run, approve the exact number, open the window, send.

At 30 people a day, a large segment takes a long time. Whether to raise that is a decision, not a setting to change quietly.

## Not verified

The production database (columns, volumes, speed of the query on all accounts), a real mail client, a real send. The samples use stand-ins for the email components, so their layout is close, not exact. "ThriveIN is now called Kretopia, and your account came with it" is our understanding from the code: the CEO must confirm it.
