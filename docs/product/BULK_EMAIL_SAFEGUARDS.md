# Bulk-email safeguards (slice 1)

Status: **built, tested on a throwaway database, NOT applied, NOT deployed, NOT enabled.** Nothing in this slice sends an email.

## What it does

One decision, asked by every bulk sender immediately before a message leaves: `bulk_email_gate(email, template, message_id)`. It returns nothing when the send may go ahead, otherwise one reason:

| Reason | Meaning |
|---|---|
| `no_email` | empty or malformed address |
| `suppressed` | in `suppressed_emails` (unsubscribe, bounce, complaint) |
| `unsubscribed` | the person's unsubscribe link was used (`email_unsubscribe_tokens.used_at`) |
| `email_preferences_off` | any of the four email categories in `notification_preferences` switched off (same rule the Founding Circle audience already uses) |
| `recently_emailed` | another bulk email was sent or is pending within the cap window, across **all** bulk templates; a retry of the same message does not count against itself |

A template that is not bulk is never gated. A template declares itself bulk with `bulk: true` in its own file; the five that do are the kinds the existing 30-day cap already covers (`re-engagement`, `fc-update-passport`, `fc-request-cosign`, `onboarding-reminder`, `day2-engagement`). A new campaign template sets `bulk: true` and is added to `bulk_email_policy()` in the same change (a test fails if the two differ, or if the five differ from the Founding Circle cap list). The sender passes the marker to the queue (`bulk: true` in the payload) so the dispatcher can gate without loading the template registry; messages queued before the deploy carry no marker and are not gated (the queue TTL is 60 minutes).

Where it runs (only when the secret `BULK_EMAIL_GATE` is exactly `on`; otherwise nothing changes):
1. `send-transactional-email`, after its existing suppression check, before rendering or enqueueing. Refused: logged as `suppressed` with `error_message = bulk_gate:<reason>`, answer `200 {success:false, reason:"bulk_gate_<reason>"}`.
2. `process-email-queue`, again right before the message is sent (transactional queue only; auth emails are never gated). This is what makes an opt-out apply to a message that was already waiting in the queue. A refused message is dropped and logged; if the gate cannot be asked, the message stays in the queue and is not sent now (the TTL still expires it).
3. **Fail-closed:** with the switch on, if the database function is missing or errors, the bulk message is not sent (the sender answers 503).

`bulk_email_record_optout(email, source)` records an opt-out that arrived outside the link (for example someone replies "please stop" to the CEO's mail): it suppresses the address (a bounce or complaint already on file is not downgraded) and marks the token used. Idempotent.

**Opt-out timing ("two days"):** an opt-out is written once and read at the moment of each send, so for anything not yet delivered the lag is zero; 48 h (`optout_honour_max_hours`) is the stated upper bound, not a delay.

**Unsubscribe link:** every bulk template renders a visible "Unsubscribe" link to the URL it receives (test renders all five). The one-click POST path (RFC 8058) of `handle-email-unsubscribe` now reads its token through a tested helper (`_shared/unsubscribeRequest.ts`); behaviour is unchanged.

## Deploy order (Noé)

1. Review, then paste `supabase/migrations/20261222100000_bulk_email_safeguards.sql` into the **legacy production backend**. PRECHECK / POSTCHECK / ROLLBACK are in its header. It creates three functions and touches no table.
2. Deploy `send-transactional-email`, `process-email-queue`, `handle-email-unsubscribe` (and the new `_shared` files they import).
3. Only when you decide: set the secret `BULK_EMAIL_GATE=on`. Until then every existing flow behaves as before.

**Turning it on changes today's flows:** `onboarding-reminder` and `day2-engagement` currently have no shared cap with each other or with `re-engagement`; with the gate on, a person who got one of the five within the cap window will not get another. That is the intended rule (it is the Founding Circle rule), but it is a behaviour change you should accept explicitly.

**Rollback:** unset `BULK_EMAIL_GATE` (instant, no deploy). Full removal: `drop function if exists public.bulk_email_record_optout(text, text), public.bulk_email_gate(text, text, text), public.bulk_email_policy();`

To record an opt-out by hand (SQL editor): `select public.bulk_email_record_optout('<address>', 'reply');`

## Verified

- `scripts/test-bulk-email-sql.sh` (throwaway Postgres 16, fictional `.invalid` addresses): all checks pass; applying the migration twice is safe. 12 deliberate mutations of the migration (suppression branch removed, cap reversed, retry exclusion removed, grant widened, template dropped, bounce downgraded, pending ignored, token ignored, lower-casing removed, gate applied to everything, token not marked, preferences ignored) were each caught.
- `src/lib/__tests__/edge/bulkEmailPolicy.test.tsx` (18 tests): off by default (only the exact value `on`), fail-closed, wired before send and before enqueue, TS list equals the SQL list and equals the Founding Circle cap list, every bulk template renders a visible unsubscribe link, one-click token reading. 19 mutations (including a template that stops rendering the link, a template losing or wrongly gaining the bulk marker, and the sender or dispatcher ignoring it) were each caught.

## NOT verified

- Nothing was run against the real legacy backend, a real provider or a real address. No email was sent.
- **The `List-Unsubscribe` / `List-Unsubscribe-Post` headers (RFC 8058)** are added by the external Lovable dispatcher from the `unsubscribe_token` we pass; the repo cannot show them. They are proven only by looking at the headers of a real message, which is part of slice 2 (test send to the two founder addresses, after approval).
- Whether `bulk_email_gate` runs correctly against the production schema (`notification_preferences` columns, `email_send_log` statuses) is checked only against the repo's own definitions. Run the PRECHECK first.
- The direct-Resend functions (`send-broadcast-email`, `send-notification-email`, `send-user-email`, `send-invoice-email`) do **not** use the gate. `send-broadcast-email` still emails every profile with no suppression check, no unsubscribe link and no cap. **Not changed in this slice**: it is your call (open decision 9).

## OPEN DECISIONS (placeholders, none approved)

1. `cap_days = 30` (**PLACEHOLDER_BULK_CAP_DAYS**): reused from the existing re-engagement cooldown. Your number?
2. `honour_category_preferences = true` (**PLACEHOLDER**): a person who switched any email category off is excluded from bulk mail. Keep, or only honour unsubscribe and suppression?
3. `optout_honour_max_hours = 48`: taken from the brief's "two days"; confirm it means "at the latest", as implemented.
4. Is `send-broadcast-email` disabled, or put behind the same gate?
5. Whether to turn `BULK_EMAIL_GATE` on for the existing `onboarding-reminder` / `day2-engagement` flows now, or only when the first campaign is approved.

---

## Cadence conflict and options (slice 2 audit; the CEO decides, nothing here is implemented)

State: the gate and the SQL are live on the backend, `BULK_EMAIL_GATE` is not set, nothing has been sent. With the gate ON and `cap_days = 30` across all five bulk templates:

| Flow | Path | Frequency | Counted / gated today | Blocked with gate ON? |
|---|---|---|---|---|
| `onboarding-reminder` | queue, bulk | once per person (1 to 7 days after an abandoned start) | gated | **Yes** if any bulk email in the last 30 days; blocks others for 30 days |
| `day2-engagement` | queue, bulk | once per person, daily job, 2 to 4 days after signup | gated | **Yes**, e.g. right after an onboarding reminder |
| `re-engagement` | queue, bulk | cron removed 2026-06-15 | gated | Yes after any other bulk email |
| `fc-update-passport`, `fc-request-cosign` | queue, bulk | once each | gated | Yes (same 30-day rule they already use) |
| Weekly update (`weekly-update`) | direct Resend | weekly | **not gated, not counted** | No today; if made bulk: **yes, about 3 weeks in 4** |
| Activity digest, admin drip/broadcast | direct Resend | per cron / admin | not gated | No today (and unprotected) |
| Weekly newsletter (planned) | would be bulk | weekly | n/a | **Yes: 3 weeks in 4** |
| Monthly founder email (planned) | would be bulk | about every 30 days | n/a | **Yes** if any bulk email fell in the last 30 days; borderline at exactly 30 |
| The 3 segment emails (slice 4) | bulk | one-off | n/a | Yes for anyone with a bulk email in the last 30 days |

**Side effect:** a refusal answers HTTP 200 `{success:false}`; `send-day2-engagement` and `send-onboarding-reminders` only look for a transport error, so they **mark the person as sent** (`day2_engagement_sent_at`, `onboarding_reminder_sent`) although nothing was sent. With the gate on, a refused lifecycle email is lost for good. (A temporary "gate unavailable" answers 503 and is retried.) Not changed in this slice.

| Option | A. Per-category caps | B. Lifecycle outside the cap; cap for broadcast, newsletter and founder email | C. Separate opt-in categories (newsletter, founder), each with its own cap and unsubscribe |
|---|---|---|---|
| User trust | good | good while lifecycle stays one-off | best: people choose what they get |
| Complexity | medium (policy per template; the SQL list becomes a map) | low (three templates leave the list) | highest (category storage, preference UI, per-category unsubscribe, backfill of choices) |
| Fixes weekly newsletter | yes | yes | yes |

**Recommendation (the CEO's decision): B now, C when the newsletter ships.**

**Unsubscribe is not category-aware for what is planned.** `/email-unsubscribe` is all-or-nothing per address; `/unsubscribe` has `matches`, `messages`, `projects` only (Settings also has `opportunities`, which the weekly update reuses). Neither has a newsletter or founder-email category.

**Unsubscribe link:** the visible link pointed at a page that could not read its token (code reading); slice 2 makes `/unsubscribe` hand such tokens to `/email-unsubscribe`. Still to be proven by a real click.

### OPEN DECISIONS added by slice 2
Final sender address and display name (placeholders only in code); who owns the reply inbox; cap value; option A, B or C; whether the weekly update and a newsletter are exempt or have their own cap; whether the founder monthly email is its own category; whether `send-broadcast-email` and the other direct-Resend senders go through the gate or are retired for bulk; when to set `BULK_EMAIL_GATE=on`; which sender domain pair is live on the legacy backend.

**Slice 4 update:** migration `20261222140000` (review file, not applied) adds the four segment drafts to `bulk_email_policy()`, so the list holds nine names. The cap value and every other rule are unchanged. See `SEGMENT_EMAILS.md`.

---

## The two admin senders behind the gate (slice 5, 25 Dec 2026)

Status: **built and tested locally, NOT applied, NOT deployed, NOT enabled.** This PROPOSES an answer to open decision 4, "behind the same gate", under the same switch. Not approved yet.

`send-broadcast-email` (Admin, "Broadcast Email") and `process-drip-campaign` (Admin, campaigns) send straight through Resend. They now ask the gate through `_shared/bulkDirectSend.ts`. With `BULK_EMAIL_GATE` off, what they send is identical to before. With it on:

- a person who opted out, switched an email category off, or got any bulk email within the cap window is skipped and logged;
- each message carries that person's own unsubscribe link, in the body and in the `List-Unsubscribe` header; no link, no message;
- each message is written to `email_send_log` before it leaves, so it counts for the cap. Running the same broadcast again does not email the same people twice;
- if the check or the log is unavailable, or the database does not list the two names yet, nothing is sent.

**Consequence of the unchanged 30-day cap:** with the switch on, a person gets at most one of all these emails per 30 days. A campaign contact skipped for that reason is not retried by the same campaign.

**Order:** paste `20261225120000_bulk_direct_senders.sql`, deploy the two functions with `bulkEmailPolicy.ts` and `bulkDirectSend.ts`, then set `BULK_EMAIL_GATE=on`. On production the switch affects only these two functions as long as `send-transactional-email` and `process-email-queue` have not been redeployed with the gate.

**Still outside the gate:** weekly digest and weekly matches (they have their own opt-out check and unsubscribe link, no shared cap), activity digest (to be handled in its own slice), emails members send to their own contacts (scheduled campaigns, outreach), one-to-one notifications.

**OPEN DECISIONS added by slice 5:** `[COMPANY_POSTAL_ADDRESS]` (many countries require a postal address in marketing email; none is shown today, for the lawyer); the activity digest: stop it, or connect it, and with which cadence.

