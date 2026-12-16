# Founding Circle pilot: emails to existing accounts (Step 8)

**Status: prepared, with a guarded sender. Nothing has been sent.** The sender (`fc-email-campaign`, section 7) exists in the repository but is not deployed, and it cannot send
until five independent guards are opened by hand. A real send needs the CEO's explicit approval, in writing, for a named email, a named audience size and a date, and a
separate command from you (section 7). Until then every item below is a draft or a read-only preview.

## 1. What is prepared

| Item | Where | What it does |
|------|-------|--------------|
| "Update your Passport" | `supabase/functions/_shared/transactional-email-templates/fc-update-passport.tsx` | One action to the signed-in Passport. No mention of the Circle. |
| "Request a co-sign" | `.../fc-request-cosign.tsx` | Explains a co-sign and links to the Passport where requests are made. No mention of the Circle. |
| Personal invitation draft | `src/content/foundingCircle.ts` (`INVITATION_DRAFT`), console button "Draft the message" on an **invited** candidate | One message for one person, for a reviewer to copy and send from their own mailbox. No send button, no recipient list. |
| Dry run | `supabase/migrations/20261209160000_founding_circle_email_prep.sql` (`fc_email_dry_run`), console panel "Email preparation" (administrators) | Read-only: who would get an email, who would be skipped and why. Masked addresses only. Writes nothing. |
| Preview and CSV | `scripts/render-founding-circle-emails.tsx`, console "Export dry run (CSV)" | Rendered samples (words, order, links) and the dry-run CSV. |

Both templates are registered in the template registry so the existing preview function can render them, but the browser policy (`transactionalEmailPolicy.ts`) refuses any template that
is not one of its four client templates, and a test fails if any function, hook or page other than the registry names either template.

## 2. The rules a real send must follow (all enforced in the dry run)

- Skip anyone who is suppressed (unsubscribe, bounce, complaint), has used an unsubscribe link, has no address, or has switched off any kind of email in their settings.
- One email of these kinds per person per **30 days** across re-engagement, both new emails, onboarding reminder and day-2 engagement. Each new email goes to a person **once**.
- At most **30 people a day** while the sending reputation is rebuilt. These are the existing re-engagement job's own numbers (`COOLDOWN_DAYS`, `DAILY_CAP`), PROPOSED until you approve them.
  That job was stopped on 2026-06-15 after 1,414 sends reached just 106 people; the cap and the once-per-person rule exist because of that.
- "Update your Passport" goes only to Passports untouched for 30 days. "Request a co-sign" goes only to people with at least one credit and no confirmed co-sign.
- Individual accounts that finished onboarding only (not companies).
- Send exactly the rows the dry run marks `would_send`, through `send-transactional-email` with an idempotency key per person and campaign. It re-checks suppression and adds the one-click unsubscribe.
- Resolve real addresses on the server at send time. The dry run and the CSV never contain them.

## 3. How to review (nothing leaves your machine)

```bash
npx vite-node --config vitest.config.ts scripts/render-founding-circle-emails.tsx ./email-previews [saved-dry-run.json]
```

The HTML uses plain stand-ins for the email components, so it shows the words, order and links, **not the final look**. For the real look, call the deployed `preview-transactional-email` function
(it needs the Lovable API key; it is not available to Claude).

In the console (administrators): Email preparation > pick an email > Run dry run > Export dry run (CSV). It is safe to run repeatedly.

## 4. Approval gate (before any send)

- [ ] You have read both emails (rendered samples) and the personal-invitation draft, and approved the words.
- [ ] You have approved the limits in `fc__email_policy()` (30 days, 30 a day, once each), or changed them.
- [ ] You have run the dry run on production and read the counts and the CSV.
- [ ] The migrations `20261209160000_founding_circle_email_prep.sql` and then `20261216100000_founding_circle_email_sender.sql` have been pasted on the production backend (each header has its precheck, postcheck and rollback).
- [ ] The DNS checks in section 5 pass.
- [ ] The legal basis for writing to existing accounts is confirmed (see section 6).
- [ ] You have deployed `fc-email-campaign` by hand and run the dry run through it (section 7), and read the CSV it wrote.
- [ ] You name the email, the day and the number of people. Only then do you open the guards in section 7. Claude never runs the send.

## 5. Sender DNS checklist (SPF, DKIM, DMARC)

The code sends from the sending domain `notify.thrivein.io` with the display domain `kretopia.com` (`_shared/emailSender.ts`; the EMAIL_RELEASE_AUDIT notes both are intentional). The audit also found a second path
(a direct Resend account) whose authentication was **not verifiable from the code**. Claude cannot see your DNS or your email provider dashboards, so none of this has been checked.

- [ ] **Which path will send?** Use only `send-transactional-email` (the managed path). Do not send these through `send-notification-email`, `send-invoice-email` or `send-user-email`.
- [ ] **SPF** for the sending domain: exactly one SPF record, including the provider's include, ending `~all` or `-all`.
  ```bash
  dig +short TXT notify.thrivein.io
  dig +short TXT kretopia.com
  ```
- [ ] **DKIM**: the provider dashboard shows the sending domain as **Verified** for DKIM, and a test message's headers show `dkim=pass` with `header.d=` matching the sending or display domain.
- [ ] **DMARC** on the display domain, at least `p=none` with a report address, moving to `quarantine` once reports are clean:
  ```bash
  dig +short TXT _dmarc.kretopia.com
  ```
- [ ] **Alignment**: in a test message's headers `dmarc=pass`. Send one to a Gmail and one to an Outlook address you control and read "Show original" / message headers.
- [ ] **One-click unsubscribe**: the test message shows `List-Unsubscribe` and `List-Unsubscribe-Post: List-Unsubscribe=One-Click`, and the link marks the address suppressed.
- [ ] **Seed test**: send each email to 3 to 5 of your own addresses first and check inbox, not spam.
- [ ] **Watch after the first day**: bounce and complaint counts in the provider dashboard (stop at the first complaint spike) and the rows in `suppressed_emails`.

## 6. Not decided here (your call)

- **Legal basis and wording of the footer** for writing to existing accounts (consent or legitimate interest, and the rules where your users live). Ask counsel; this is not legal advice.
- **Email preferences**: the dry run skips anyone who switched off *any* kind of email. That is conservative; say if "all kinds off" is enough.
- **Whether the emails should mention the Circle at all.** They do not: the pilot is not announced and no public claim may be made before the go/no-go decision.
- **The personal invitation** is only for people a reviewer has already invited (state "invited"). It is never bulk and Kretopia never sends it.
- **Live schema is unverified**: the dry run reads `profiles` (onboarding_completed, account_type, updated_at, full_name, username), `credits`, `credit_evidence`, `notification_preferences`, `email_send_log`, `suppressed_emails`,
  `email_unsubscribe_tokens`. The migration header lists a precheck for each.

## 7. The sender: trigger, guards and the exact commands (nothing here has been run)

**What it is.** One edge function, `supabase/functions/fc-email-campaign`, with its decision logic in `_shared/fcEmailCampaign.ts` and its database side in
`supabase/migrations/20261216100000_founding_circle_email_sender.sql`. Nothing else calls it: no page, no hook, no cron, no other function (a test fails if anything does).
It answers only the project's service-role key. It sends only through `send-transactional-email`, which checks suppression again, adds the personal unsubscribe link and queues
the message through the existing dispatcher.

**The segment query** is one SQL function, `fc__email_audience`, used by both the administrators' dry run and the sender, so what you preview is what is sent.

**Safeguards that exist before any send (all tested on a throwaway Postgres, not on production):**

| Safeguard | Where | Behaviour |
|---|---|---|
| Suppression list | `suppressed_emails`, `email_unsubscribe_tokens` (used), `notification_preferences` | Excluded in the segment query; checked again by `send-transactional-email`. |
| Unsubscribe link | `send-transactional-email` injects `unsubscribeUrl`, both templates render it | A test pins that both emails carry it. The `List-Unsubscribe` *header* is added by the dispatcher outside this repository: **not verified** (section 5 checks it on a test message). |
| Per-user frequency cap | `fc__email_policy()` and `fc_email_claims` | One email of any capped kind per person per 30 days, counting both the send log and the claims. |
| Idempotent per person and template | `fc_email_claims` primary key `(user_id, template)`, plus the idempotency key `fc:<template>:<user_id>` | A person is claimed once; two runs at the same moment claim the group once (parallel race tested). |
| Daily cap | 30 people in 24 h, counting claims | Over the cap are held back, not dropped. |
| Exact approved number | `fc_email_claim_batch(template, expected)` | Refuses unless exactly that many people would be sent right now. |
| Failure handling | `runCampaign` | Stops at the first failure, keeps that claim, gives back only the people it never tried. |

**The five guards, each fails closed (a send needs all of them):**
1. Function secret `FC_EMAIL_SEND_ENABLED` is exactly `true` (you set it, and remove it afterwards).
2. Database window open: `fc_email_switch.sending_enabled_until` is in the future (it closes by itself).
3. `confirm` equals `SEND <template> TO <n> PEOPLE`.
4. `<n>` is exactly the number the dry run says would be sent today.
5. `<n>` is at most 30 (a ceiling in the code, whatever the database policy says).

### Commands (yours to run; Claude does not run any of them)

0. Paste the two migrations, deploy the function `fc-email-campaign` from the Lovable editor or your usual route for the production backend.
1. Dry run (safe, repeatable): writes the masked recipient CSV and the rendered samples.
   ```bash
   FC_SUPABASE_URL=https://<project>.supabase.co FC_SERVICE_KEY=<service-role key> scripts/founding-circle-email-dry-run.sh fc-update-passport ./email-previews
   ```
   Read `email-previews/dry-run.fc-update-passport.csv` and the samples. The counts it prints are the number `<n>` you will approve.
2. Approve in writing (CEO): the email, the number `<n>`, the date.
3. Seed test first (section 5): send each email to 3 to 5 of your own addresses through the normal path and read the headers.
4. Open the database window for one hour (SQL editor):
   ```sql
   update public.fc_email_switch set sending_enabled_until = now() + interval '1 hour';
   ```
5. Set the function secret `FC_EMAIL_SEND_ENABLED=true`.
6. The send (one command, one template, one day):
   ```bash
   curl -sS -X POST "$FC_SUPABASE_URL/functions/v1/fc-email-campaign" \
     -H "Authorization: Bearer $FC_SERVICE_KEY" -H 'Content-Type: application/json' \
     -d '{"mode":"send","template":"fc-update-passport","expected":<n>,"confirm":"SEND fc-update-passport TO <n> PEOPLE"}'
   ```
   The answer has counts only: `queued`, `skipped`, `failed`, `released`, `stopped_early`.
7. Close everything again, always:
   ```sql
   update public.fc_email_switch set sending_enabled_until = null;
   ```
   and remove the `FC_EMAIL_SEND_ENABLED` secret.
8. Watch bounces and complaints in the provider dashboard for a day before the next run (stop at the first complaint spike). The next day's run needs a new dry run and a new approval.

**Kill switch at any moment:** run the SQL in step 7. A closed window refuses every claim, even with the secret set.

### SPF, DKIM and DMARC: what to check in the dashboards (not checked by Claude)

Claude cannot see your DNS or your email provider. The code sends from the sending domain `notify.thrivein.io` with the display domain `kretopia.com` (`_shared/emailSender.ts`).
- [ ] In the email provider dashboard (the one behind the Lovable email setup), the sending domain `notify.thrivein.io` shows **Verified** for SPF and for DKIM.
- [ ] DNS for `notify.thrivein.io`: one SPF TXT record only; the provider's DKIM records (usually CNAMEs) present; the return-path (bounce) record present. `dig +short TXT notify.thrivein.io`.
- [ ] DNS for `kretopia.com`: a DMARC TXT at `_dmarc.kretopia.com`, at least `v=DMARC1; p=none; rua=mailto:<a mailbox you read>`; move to `quarantine` only after two weeks of clean reports.
- [ ] A test message to Gmail and to Outlook shows `spf=pass`, `dkim=pass`, `dmarc=pass` in "Show original", and `From` aligned with the signing domain.
- [ ] The same test message carries `List-Unsubscribe` and `List-Unsubscribe-Post: List-Unsubscribe=One-Click`, and the link inside the email marks the address suppressed.
- [ ] Bounce and complaint webhooks reach `handle-email-suppression` (send a test bounce, then look for the row in `suppressed_emails`).

### What is not verified

Everything above was tested with unit tests and on a throwaway Postgres only. Not verified: the deployed function, the real queue and dispatcher, `List-Unsubscribe` headers, DNS, deliverability, the real shape of `profiles`, `credits` and `credit_evidence` on the production backend (the migration headers list prechecks), and the legal basis for writing to existing accounts (section 6).
