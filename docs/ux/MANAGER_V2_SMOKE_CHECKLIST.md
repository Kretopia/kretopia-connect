# Manager Mode v2: smoke test, screen by screen (2026-12-10)

Who: Noé (or anyone with two test accounts). Time: about 45 minutes. Nothing here needs a payment, an e-mail or a provider dashboard.
Rule of the test: **write down what you SEE, not what you expect.** A box you cannot tick is a finding, not a failure of yours.

## 0. Before you start (5 minutes)

**0.1 Confirm the SQL really landed (run in the production SQL editor, read-only):**
```sql
-- expect: 7 | 7
select count(*) filter (where c.relrowsecurity) as rls_on, count(*) as tables from pg_class c
 where c.relnamespace = 'public'::regnamespace and c.relname in ('manager_representations','representation_terms','manager_invitations',
   'manager_clients','project_management_links','commission_ledger','commission_disputes');
-- expect: false | false
select has_function_privilege('anon', 'public.accept_manager_invitation(text)', 'EXECUTE') as anon_can_accept,
       has_function_privilege('authenticated', 'public.record_managed_payment(uuid,uuid,bigint,text,text,boolean)', 'EXECUTE') as user_can_write_ledger;
-- expect: true | false  (authenticated can run the invitation function, not the ledger writer)
select has_function_privilege('authenticated', 'public.manager_create_invitation(integer,text,text,text,uuid,integer)', 'EXECUTE') as can_invite,
       has_function_privilege('authenticated', 'public.record_managed_reversal(uuid,text,bigint,text)', 'EXECUTE') as can_reverse;
-- expect: the 4 grants of the paste appear for authenticated, none for anon
select grantee, count(*) from information_schema.role_table_grants where table_schema='public'
   and table_name in ('commission_ledger','representation_terms','manager_invitations') and grantee in ('anon','authenticated') group by 1;
```
- [ ] 7 | 7  - [ ] false | false  - [ ] true | false  - [ ] anon has no row in the last query (authenticated: select only)

**0.2 Two real test accounts** (use addresses you control; they stay in production, so name them clearly):
- **Ana** = manager. Must have an ACTIVE manager profile: open `/talent-manager` once and press "Activate manager profile" if she has none.
- **Bo** = talent. A normal account, no manager.
- **Eve** (optional) = a third account, to prove a stranger sees nothing.

**0.3 The flag is a build setting, not a per-user switch.** `VITE_FEATURE_MANAGER_V2=true` turns v2 on **for everyone who loads that build**.
Do NOT set it on the published production site for this test. Set it only on the Lovable **preview** build (same backend, so the rows you create are real production rows for your test accounts), then remove it after the test unless you decide to launch.
- [ ] Preview URL noted: ____________  - [ ] flag set on preview only

**0.4 Devices.** Use the browser's device toolbar at **390 x 844** (phone) and a **1440 x 900** window. Run the whole list once at 390 px, then repeat sections 3, 5, 7 and 9 at 1440 px. Check **Daylight and Midnight** once on each page.

**0.5 What this test does NOT cover (so do not expect it):** the ledger will stay **empty**, because no payment function writes to it yet (the hook into `capture-milestone-payment` is only a proposal). There is no job creation for a client and no e-mail invitation in v2. Section 9 shows how to see a non-empty ledger if you want to.

## 1. Control: the flag off must change nothing (production build or flag-off preview)
Page `/talent-manager` as Ana.
- [ ] Exactly the three v1 tabs: Roster, Earnings, Invite.
- [ ] `/representation` and `/representation/anything` send you to the home page.
- [ ] Nothing says "Representation", "Commission ledger" or "Clients" anywhere in Talent Manager.

## 2. Flag on: the tab bar (Ana, `/talent-manager`)
- [ ] Six tabs: Roster, Earnings, Invite, Representation, Clients, Commission ledger. On 390 px they form **two rows of three**, no horizontal page scroll, nothing cut off.
- [ ] Each tab is reachable by keyboard (Tab, arrows) and the active one is obvious without colour alone.
- [ ] Switching tabs changes the address (`?tab=representation`) and Back returns to the previous tab.
- [ ] v1 tabs still show your real v1 numbers and are not merged with anything from v2.

## 3. Representation tab, manager side (Ana)
**Empty state**
- [ ] "Represented talents" says "No one yet." and "Invitations" says "No invitation yet." (not a spinner forever, not a zero count).

**The invite form**
- [ ] Defaults: 10, "Deducted from the talent's share". The preview box shows: example job of **1,000.00**, talent receives **900.00**, agency commission **100.00**, "The client's price does not change."
- [ ] Type `12,5`: preview becomes **875.00 / 125.00**. Type `12.5%`: same.
- [ ] Choose "Added to the client's price": preview shows talent **1,000.00**, commission **100.00** (at 10%), and a line "Added to the client's price 100.00".
- [ ] Type `35`: a red message says the rate must be between 0 and 20%, the button is **disabled**, and nothing is sent.
- [ ] Also refused: `abc`, `-1`, `5.123`, empty.
- [ ] Copy check: the box says amounts are "in the job's own currency" and "not a payment". Nowhere does it say funds are held, split or paid by Kretopia.

**Create**
- [ ] "Create invitation link" shows a spinner (the K-mark, not a ring), then a framed "Your invitation link" with a full address ending in a long token, an expiry date about 14 days away, and "It is not shown again."
- [ ] "Copy link" copies it (paste it somewhere to check).
- [ ] **Reload the page:** the link is gone from the screen (expected). The "Invitations" list shows one row: `10% · from the talent's share · expires in 14 days` with a **Withdraw** button.
- [ ] Keep the copied link for section 5.

## 4. Control for strangers and bad links (before Bo accepts)
Open the link as each of these, from a private window:
- [ ] **Signed out:** you land on the sign-in page; after signing in as Bo you come back to the **same invitation page** (not the home page). If you sign up as a new account, check the same.
- [ ] A made-up link `/representation/abc123`: "This invitation isn't available to you…", **no** Accept button.
- [ ] Ana opens her own link: the page offers Accept. **Press it:** you get "You can't be represented by your own manager profile." and nothing is created. (This proves the server refuses even when the screen allows.)

## 5. The talent's acceptance page (Bo, signed in, 390 px first)
`/representation/<token>`
- [ ] Title "<agency or name> invites you" and a valid-until date.
- [ ] The split box shows **900.00 / 100.00** with the wording for "deducted from the talent's share".
- [ ] Four plain statements: only for jobs created after you accept; you see the exact split per job; you can leave any time; recorded as a line, Kretopia does not hold or pay this money.
- [ ] Buttons: "Accept 10% terms" and "Decline", each at least 48 px tall, reachable with the thumb, labelled for a screen reader.
- [ ] **Do not press anything yet:** Ana's roster must still be empty (refresh her page to check). Looking is not consent.
- [ ] Press **Accept**. You land on `/representation` and see the agency, "Active since <today>", "Current terms (v1)" with the same 900 / 100.

## 6. The talent's own page (Bo, `/representation`)
- [ ] "Pause new jobs" turns the badge to "Paused by you: no new managed jobs." and the button becomes "Resume". Resume it.
- [ ] "Leave this agency" opens a confirmation that says: stops for new jobs right away, jobs already started keep their terms, recorded lines stay visible. **Choose "Stay".**
- [ ] The ledger block underneath says "No managed payment recorded yet." (not "0.00").

## 7. Back to the manager (Ana)
- [ ] Refresh `/talent-manager?tab=representation`: Bo appears under "Represented talents" with name (or "Talent (profile not public)" if his profile is private), "10% · deducted from the talent's share · v1", badge **Active**.
- [ ] The invitation row now reads "accepted" and has no Withdraw button.
- [ ] "Propose new terms" opens a small form. Send **15** (talent's share). Expect the toast "Proposal sent. It applies only if the talent accepts." and the row now says "Waiting for the talent: 15% (v2). The current terms stay in force until they accept." and the Propose button is gone.
- [ ] Try to send a second proposal: not possible from the screen (button gone).

## 8. The talent accepts new terms (Bo)
- [ ] `/representation` shows a framed "The agency proposes new terms" with the 15% example (**850.00 / 150.00**), and says it applies only if you accept and only to jobs created afterwards.
- [ ] "Current terms (v1)" still shows 10% until you accept.
- [ ] Press "Accept the new terms": current terms become v2 / 15%, the framed block disappears.
- [ ] Ana refreshes: "15% ... v2", no "Waiting" text.

## 9. Clients and the ledger (Ana)
**Clients tab**
- [ ] Add "Acme" with company, an e-mail and currency `eur`: saved, toast "Only you can see it." The currency shows as EUR.
- [ ] Currency `euro` or `12`: refused with "Use a 3-letter code such as EUR or USD."
- [ ] Remove it with the trash button (its label for a screen reader names the client).
- [ ] Bo and Eve have no Clients tab and cannot reach any client (the database refuses it too; this is covered by the SQL tests).

**Commission ledger tab (Ana) and the block at the bottom of /representation (Bo)**
- [ ] Both say "No managed payment recorded yet." No number, no "0".
- [ ] **Simulate a failure:** turn the network off in the browser tools, reload the tab. Expect "The ledger couldn't load… nothing is shown rather than a wrong number" with "Try again". It must not show an empty state or zeros.

*Optional, only if you accept that it is permanent: see a non-empty ledger.* The ledger refuses edits and deletes by design, so these rows can only be removed by the rollback script. Use a **test-mode** line (hidden by default). In the SQL editor, replace the three ids with real ones (Ana's manager row id, the representation id, the v1 terms id, Bo's user id):
```sql
insert into public.projects (id) values ('11111111-0000-0000-0000-0000000000f1') on conflict do nothing;
insert into public.project_management_links (project_id, manager_id, representation_id, talent_user_id, terms_id, source)
  values ('11111111-0000-0000-0000-0000000000f1', '<manager row id>', '<representation id>', '<Bo user id>', '<terms id of version 1>', 'own_client');
select public.record_managed_payment('11111111-0000-0000-0000-0000000000f1', '22222222-0000-0000-0000-0000000000f1', 100000, 'EUR', 'smoke-test-1', false);
```
Expect: no line is visible; a "Show test-mode lines" switch appears; turning it on shows one line "Recorded · test mode", 10% of 1,000.00 = 100.00 (the v1 snapshot, not 15%). Ana can press "Mark settled" only on a live-mode line, so it is hidden here (correct). Bo sees "Question this line".

## 10. Ending (Ana, then check Bo)
- [ ] Ana: "End representation" shows a confirmation saying recorded lines stay and started jobs keep their terms. Confirm.
- [ ] Bo, `/representation`: "No agency represents you"; the ledger block still shows whatever lines existed.
- [ ] Ana's roster no longer lists Bo; a line says "1 ended representation. Past records are kept as they were."
- [ ] Bo can now accept a different manager's link (he is free again).

## 11. Stranger, used and withdrawn links
- [ ] Eve opens the link Bo already used: "This invitation was already used." no Accept.
- [ ] Ana creates a new link and presses **Withdraw**; opening it shows "The agency withdrew this invitation."
- [ ] Eve's `/talent-manager?tab=representation`, `/talent-manager?tab=clients` show nothing of Ana's (Eve has no manager profile, so she sees the v1 activation screen).

## 12. Layout, access and honesty pass (each page: Talent Manager tabs, /representation, accept page)
- [ ] 390 px: no horizontal scroll, text wraps, buttons reachable, dialogs fit and can be closed with Escape and a visible button.
- [ ] 1440 px: content centred, nothing stretched edge to edge.
- [ ] Daylight and Midnight: no unreadable text, no white boxes on dark, focus ring visible.
- [ ] Keyboard only: you can create an invitation, accept, pause and open the leave dialog without a mouse.
- [ ] Screen reader (VoiceOver or NVDA) on the accept page: it reads the title, the split, the four statements and both buttons in order.
- [ ] Search every page for the words: "paid", "payout", "held", "escrow", "guaranteed", "automatic". The only allowed uses are "Settled outside Kretopia" and sentences that say Kretopia does **not** hold or pay this money. Anything else = a finding.
- [ ] Every wait uses the K-mark spinner or loader; no grey "Loading..." text, no spinning ring.

## 13. After the test
- [ ] Unset `VITE_FEATURE_MANAGER_V2` on the preview unless you are launching. Confirm `/representation` on production sends visitors home.
- [ ] Rows created by the test accounts remain (representations, terms, invitations; terms and ledger cannot be deleted by design). If that is not acceptable, say so before more testing: the cleanup path is the rollback script in the SQL header, which drops every v2 table.
- [ ] Fill in the report below and send it to me.

## 13. Managed jobs (ONLY after you pasted `docs/security/MANAGER_V2_JOBS_PASTE.sql`; otherwise the Jobs tab shows "Jobs aren't available yet")

**13.0 Confirm the second script landed (read-only):**
```sql
-- expect: true | true | false | false   (rls on, user can propose, anon cannot accept, user cannot insert directly)
select (select relrowsecurity from pg_class where oid = 'public.managed_job_proposals'::regclass) as rls_on,
       has_function_privilege('authenticated', 'public.propose_managed_job(uuid, uuid, text, text, bigint, text, date)', 'EXECUTE') as user_can_propose,
       has_function_privilege('anon', 'public.accept_managed_job(uuid)', 'EXECUTE') as anon_can_accept,
       has_table_privilege('authenticated', 'public.managed_job_proposals', 'INSERT') as user_can_insert_directly;
```
(`accept_managed_job` does not exist: the function is `respond_managed_job`; the query returns an error for it. Use `public.respond_managed_job(uuid, boolean)` and expect `false`.)

**13.1 Ana, Jobs tab.** Ana has Bo as an active talent and one client (with a currency).
- [ ] The form shows Bo and the client; with the client's currency set, the currency field is read-only.
- [ ] Type a rate: the box "What the talent will see" shows two lines (talent receives, agency commission), in the client's currency, and says it is a calculation, not a payment.
- [ ] "Send proposal" works; the list shows "Waiting for the talent"; **no new project exists yet** (check Studio for Ana and Bo).
- [ ] Withdraw a second proposal: status becomes "Withdrawn".

**13.2 Bo, /representation.** 
- [ ] "Job proposals" shows the job with the split BEFORE the buttons; the numbers equal what Ana saw.
- [ ] Decline one: nothing appears in Studio.
- [ ] Accept the other: toast says the project is in your Studio; "Open the project" opens it; Bo is a collaborator; **Ana is the project's creator**.
- [ ] Open the project as Bo and look for anything odd: missing tabs, an error about a missing owner, a payment/price field filled in (none should be: client price and creator payout stay empty).

**13.3 Eve (stranger).** [ ] Sees no proposal and no project; Ana's other clients are never visible to Bo.

**13.4 Edge.**
- [ ] Bo pauses the representation: Ana can no longer propose; an old open proposal cannot be accepted.
- [ ] If accepting FAILS on the real backend (the project insert is refused by a constraint or trigger the throwaway test cannot reproduce), write down the exact message: the whole accept is rolled back, nothing half-created. That is a finding for me, not a failure of yours.

## Report template
```
Build/preview URL, date, browser, device sizes:
0.1 queries: 7|7 ? false|false ? true|false ? anon grants ?
Sections 1-12: PASS / FAIL / NOT RUN, one line each; screenshot for every FAIL (390 px and 1440 px if layout)
Surprises (anything that confused you, even if it "worked"):
Wording I would change:
```

## What I will do with the results
Fix layout and copy findings myself. Anything touching money, auth, RLS or deletion (for example a screen that lets someone see rows they should not) is reported to you first and fixed only after your go. Still open and not part of this test: D1, D3 and D7 decisions, the ledger hook and the USD caveat, e-mail invitations, the legal read. (Job creation is section 13.)
