# Email sending identity (slice 2)

Status: **built and tested; nothing is configured, applied, deployed or sent.** Every value below that is not in the code is a placeholder to be filled from a dashboard or by the CEO.

## What the code does

- A template opts in to the founder identity by declaring `sender: 'founder'` (it must also be `bulk: true`; a test fails otherwise). No template declares it yet; the three segment emails and the founder/newsletter emails will (slice 4). **Every other template keeps its historical sender line, character for character** (`Kretopia <noreply@<FROM_DOMAIN>>`).
- The founder identity comes from three secrets and has **no default** (no address or name exists in the code):

| Secret | Meaning | Checks (any failure = the message is not sent) |
|---|---|---|
| `BULK_SENDER_NAME` | name shown in the inbox, e.g. "Ethan from Kretopia" once approved | 1 to 80 chars; letters, digits, space, `. ' ’ & -` only; nothing that could close the name, start an address or add a header |
| `BULK_SENDER_ADDRESS` | the From address | one plain address; **on the backend's sending domain** (`FROM_DOMAIN` in `_shared/emailSender.ts`; not a subdomain, not another domain); not a free-mail provider; not a no-reply/system mailbox |
| `BULK_REPLY_TO` | where replies land | same rules, with their own error codes |

- A founder template is **also refused unless `BULK_EMAIL_GATE=on`** (it must never leave without the opt-out and frequency checks). Refusals answer HTTP 503 and are logged as `bulk_sender:<reason>` in `email_send_log` (status `failed`); callers treat that as a failure and retry later, they do not mark the person as "sent".
- `process-email-queue` forwards `reply_to` to the email provider only when the message carries one.
- **What the code cannot know:** whether the domain is *verified* at the provider. It only checks the address matches the configured domain. The legacy backend keeps its own `emailSender.ts`; the check follows whichever pair that file holds.
- Dry run (no network, no database, nothing sent): `npx tsx scripts/preview-bulk-headers.ts` prints From, Reply-To, sender domain and the visible link for every bulk template with `.invalid` recipients, plus one simulated founder row. `List-Unsubscribe` and `List-Unsubscribe-Post` are printed as **EXPECTED, UNVERIFIED**: the email provider writes them from our unsubscribe token, so only a real message proves them.
- Unsubscribe link: the app's `/unsubscribe` page now hands a token it does not know (HTTP 404) to `/email-unsubscribe`, the page that understands the per-address token the emails carry. Links already sent keep working. Email HTML is unchanged. **Proven only in tests; a real click on a test message is still required.**

## DNS request (copy and send to whoever manages the domain)

> Subject: DNS records to add so Kretopia's email authenticates
>
> We are about to send a small number of emails from `<FROM_DOMAIN>` (sending subdomain: `<SENDING_SUBDOMAIN>`). To make them pass spam checks we need the records below published. **Please copy the values exactly as shown by the email provider; do not retype them.**
>
> 1. **Where to read the exact records.** Provider for our app emails: open the project's email settings (Cloud > Emails), the page for `<SENDING_SUBDOMAIN>`; it lists every record to add. If a second provider is used for some emails (Resend), open its dashboard > Domains > `<FROM_DOMAIN>`; its records are different and both sets are needed. `<WHO_HAS_ACCESS_TO_THE_DASHBOARDS>` can share the screen.
> 2. **SPF** (a TXT record on `<SENDING_SUBDOMAIN>` and/or `<FROM_DOMAIN>`, as the dashboard says): add the provider's include value `<SPF_INCLUDE_FROM_PROVIDER_DASHBOARD>`. A domain may have only ONE SPF record: if one already exists, merge the include into it, do not add a second.
> 3. **DKIM**: add each record the dashboard lists (usually one to three CNAME or TXT records at a "selector" name): name `<DKIM_NAME_1>`, value `<DKIM_VALUE_1>` (repeat for each).
> 4. **DMARC**: a TXT record at `_dmarc.<FROM_DOMAIN>` with the value `v=DMARC1; p=none; rua=mailto:<DMARC_REPORT_MAILBOX>`. `p=none` means "report only, block nothing": we tighten it later, never now. `<DMARC_REPORT_MAILBOX>` must be a mailbox someone reads; reports are XML files from mailbox providers. If a DMARC record already exists, tell us instead of replacing it.
> 5. **Alignment**: the visible "From" domain (`<FROM_DOMAIN>`) must be the same as, or the parent of, the domain used for SPF and DKIM (the sending subdomain is fine). The dashboard's records already do this; please do not change the From domain.
> 6. When done, reply with the time of the change. Records can take from minutes to a day to appear. We will then send test emails to two people only and read the headers.

Values this document does **not** know and will not invent: the SPF include, the DKIM names and values, the sending subdomain actually live on the legacy backend (`notify.kretopia.com` by default on main; the legacy copy of `emailSender.ts` may still say `notify.thrivein.io`), the DMARC reporting mailbox, who owns the dashboards.

## Six-line proof after the DNS change (test sends go to the two founders only, after approval)

1. The provider dashboard shows the domain as verified (a hint, not proof).
2. Send ONE message through the normal queue to the two founder addresses only, never anyone else.
3. In the inbox open "Show original" / "View headers": read **SPF=pass, DKIM=pass, DMARC=pass**, and that the DKIM domain aligns with the From domain.
4. Confirm **From** shows the configured name and address and that **Reply-To** is the configured inbox (press Reply).
5. Confirm **List-Unsubscribe** and **List-Unsubscribe-Post: List-Unsubscribe=One-Click** are present, then click the visible link and the mail client's own unsubscribe button once.
6. Undo the test opt-out (below), and record the result (pass/fail per line, headers with addresses masked) in the PR; never paste raw headers or real addresses.

Undo after step 5, run by Noé in the SQL editor, for the founder test address only (`<TEST_ADDRESS>`): `delete from public.suppressed_emails where lower(email) = lower('<TEST_ADDRESS>'); update public.email_unsubscribe_tokens set used_at = null where lower(email) = lower('<TEST_ADDRESS>');`

**Until step 3 and 5 pass on a real message, nobody may say the domain is verified or that the unsubscribe headers work.**

## Test plan for the segment emails (slice 4; nothing is sent before approval)

- One test email **per version** of the three segment messages: segment 1 (dormant) in its two wordings (account created on ThriveIN / on Kretopia, once the origin rule is decided), segment 2 (signed up, did little), segment 3 (did things). The exact list is fixed in slice 4.
- Recipients: only `<FOUNDER_TEST_ADDRESS_1>` and `<FOUNDER_TEST_ADDRESS_2>` (Ethan and Noé), set by hand for the run, never read from the database.
- For each: the six-line proof above, plus the "why you receive this" sentence is true for that segment, the unsubscribe link works, a reply reaches the Reply-To inbox, and the message reads correctly in light and dark mail clients.
- Order: dry run to a masked CSV and rendered samples, then the founder test sends, then your "validated". No audience send happens in this slice.
