# Founding Circle pilot: emails to existing accounts (Step 8)

**Status: prepared. Nothing has been sent, and nothing can be sent yet.** No sender exists for any email in this file. A real send needs the CEO's explicit approval,
in writing, for a named email, a named audience size and a date. Until then every item below is a draft or a read-only preview.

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
- [ ] The migration `20261209160000_founding_circle_email_prep.sql` has been pasted on the production backend (its header has the precheck, postcheck and rollback).
- [ ] The DNS checks in section 5 pass.
- [ ] The legal basis for writing to existing accounts is confirmed (see section 6).
- [ ] You name the email, the day and the number of people. Claude then builds the smallest possible sender (service-role only, reads the dry run, 30 a day), shows you the diff, and does not run it until you say go.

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
