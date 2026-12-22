# User export and engagement: Phase 0 audit (22 Dec 2026)

Read-only. Evidence is the repository at `origin/main` (0386f6557). **No production database, provider dashboard or DNS was queried.** Everything about the live legacy backend is therefore marked *Unknown (not verified against production)*. No personal data was read or written, and nothing was sent, pushed or deployed.

Legend: **Exists** = the column/table is defined in the repo. **Reliable** = I can tell from code that it is written consistently. **Verified how** = what I actually looked at. Missing / Unreliable / Unknown are never filled in by guess.

---

## 1. Data inventory

### 1.1 Fields requested for the CEO export (decision A)

| Field | Where it lives | Exists | Reliable | Verified how | Status |
|---|---|---|---|---|---|
| Name | `profiles.full_name` (placeholder value `'New User'` exists in app logic) | Yes | Partly: may be the placeholder or empty | `legacyTypes.ts`, `profileCompletion.ts` | OK, export raw and flag placeholder |
| Email | `auth.users.email` (service role only; not in `profiles`) | Yes | Yes | `send-reengagement-emails` resolves it with `auth.admin.getUserById` | OK, service role only |
| Signup date | `profiles.created_at` (and `auth.users.created_at`) | Yes | Yes for both, but may differ for admin-imported/claimed profiles | `legacyTypes.ts` | OK; use `auth.users.created_at`, show both if they differ |
| **Source: ThriveIN vs Kretopia** | **No such column.** `profiles.profile_source` (default `'user_created'`) only says how a *profile row* was made (admin import, claim, user). `Auth.tsx` computes a referrer-based `entry_source` but only sends it into `analytics_events`, only with cookie consent, and not into the account. `invite_code_used`, `invited_by`, `referred_by_ambassador` are acquisition hints, not brand. | **Missing** | n/a | grep of `profiles` Row type, `Auth.tsx` sign-up call (`options.data` carries only `account_type`, `invite_code`, post-signup destination) | **Missing.** A cutover date on `created_at` would be a proxy, not a fact. Needs the CEO's rule (OPEN DECISION 2) |
| Last login | `auth.users.last_sign_in_at` (Supabase-managed). Secondary: `profiles.last_active_date` (DATE) | Yes (auth); `last_active_date` column yes | **Unknown.** `last_sign_in_at` moves on sign-in, not on silent session refresh, so a person who stays signed in can look dormant. No writer of `last_active_date` exists in repo migrations/functions (only readers), so it is written by something on the legacy backend I cannot see | grep `last_sign_in_at` (only OAuth identity code), grep `last_active_date` (readers only) | **Unknown / Unreliable for "visit".** Export both, labelled, never as "visits" |
| Opted-out flag | No single column. Four places: `suppressed_emails` (reason `unsubscribe`/`bounce`/`complaint`), `email_unsubscribe_tokens.used_at`, `notification_preferences.email_matches/messages/projects/opportunities` (per-category booleans, default true), `newsletter_subscribers.is_active/unsubscribed_at` | Yes, scattered | Partly. The Founding Circle audience function already combines the first three plus preferences (`unsubscribed`, `suppressed`, `email_preferences_off`) | `20261216100000_founding_circle_email_sender.sql`, `legacyTypes.ts` | **Needs a definition** (OPEN DECISION 4). Proposed: opted_out = suppressed OR token used OR newsletter unsubscribed; show `email_preferences_off` as a separate column |

### 1.2 "If easy" fields

| Field | Source | Status |
|---|---|---|
| Passport completion | **Already defined in the app:** `checkProfileCompletion()` in `src/lib/profileCompletion.ts`: seven equal-weight checks (name not `'New User'`, role not `'Creator'`, bio > 20 chars, avatar, location, 3+ skills, ≥ 1 work item), `percentage = round(done/7×100)`. The export should **import that function**, not re-implement it. **Inconsistency to decide:** Profile page passes `portfolio_items.length`, Today passes the user's `credits` count, so the same person can score differently. `meetsDiscoveryRequirements` is a different rule (avatar + bio + work item) | Exists, with the caller inconsistency. Which input counts is OPEN DECISION 5 |
| # projects | `projects.created_by`, `project_collaborators` (`user_id`, `status`, `accepted_at`) | Exists. Owner vs member must be stated; collaborator rows include pending invites |
| # Co-Signs sent / received | `credit_endorsements`: sent = `requested_by`, received = `endorser_id` with `status` in (`pending`,`accepted`,`declined`,`expired`). `credit_vouches` (peer vouches) and `credit_evidence` (append-only mirror) are different things | Exists. "Sent" = requests made; "received" should count only `accepted`. Needs confirmation |
| # Studio creations | "Studio" projects are rows in `projects`; `studio_ai_generations` is not in the legacy type file | **Unknown** what the CEO means (projects created in Studio? generations?). OPEN DECISION 5 |
| # matches / Scout use | Matches: `matches` (`user1_id`, `user2_id`, `status`). Scout: `scouted_gigs` rows are what was *shown* (`target_user_id`), not what the person *used*; saves/applications live elsewhere | Matches exist. **Scout use is Missing as a reliable measure**; will not be derived from gigs shown |
| Visit counts | **Corrected 22 Dec 2026.** Visits as such are not counted, but days with a visit are: `public.user_session_pings`: one row per signed-in person per UTC day, written by the app (`useActivityPing` calling `record_session_ping`, migration `20260504222202`). This audit first said no history exists; that was wrong. Whether production holds the rows, and since when, is **to be checked** with the queries in `PRODUCT_ANALYTICS.md` | **Exists in code; production unverified.** Never faked or back-filled |

### 1.3 Fields needed for analytics (decision B)

| Need | Today | Status |
|---|---|---|
| Signup | `analytics_events` `sign_up` (consent-gated, client side) and `auth.users.created_at` (complete) | Use `created_at` for signup truth |
| Passport started / completed | `passport_build_started`, `passport_build_completed`, `onboarding_started/completed` events (consent-gated); `profiles.onboarding_started_at`, `onboarding_completed` (complete) | DB columns are complete, events are partial |
| First project | `project_created` event; `projects.created_at` | DB is complete |
| First Co-Sign | `credit_endorsements.requested_at` / `responded_at` | DB is complete |
| Return visit / WAU / retention | `auth.users.last_sign_in_at` only keeps the latest value. **Corrected 22 Dec 2026:** `user_session_pings` keeps one row per person per day (see 1.2) | Own history exists in code, production unverified. PostHog itself starts empty: it cannot show visits from before it is switched on |

---

## 2. Email stack

**Providers (three paths, not one):**
1. `send-transactional-email` → RPC `enqueue_email` → pgmq → `process-email-queue` → `sendLovableEmail` from `@lovable.dev/email-js` (Lovable-managed sending). Payload fields: `to, from, sender_domain, subject, html, text, purpose, label, idempotency_key, unsubscribe_token, message_id`. **There is no `reply_to` field.** Whether the SDK supports one is Unknown (package not inspectable here).
2. Direct Resend (`RESEND_API_KEY`) in `send-notification-email`, `send-user-email`, `send-invoice-email`, `send-broadcast-email`, all with `From: Kretopia <noreply@kretopia.com>`, no Reply-To.
3. `auth-email-hook` (auth mails, signed webhook).

**From / Reply-To:** From is hard-coded `noreply@<FROM_DOMAIN>`; no per-campaign From, no Reply-To anywhere. On `main` `SENDER_DOMAIN=notify.kretopia.com`, `FROM_DOMAIN=kretopia.com`; `emailSender.ts` states the legacy backend keeps `notify.thrivein.io` / `thrivein.io` until kretopia.com is verified in Cloud. Sends failed with `sender_domain_mismatch` from 2026-08-17 to 2026-10-07 (documented). Current live state: Unknown.

**Guarded sender (merged earlier):** `fc-email-campaign` + `_shared/fcEmailCampaign.ts`. Five guards (secret `FC_EMAIL_SEND_ENABLED`, DB window `fc_email_switch`, confirm phrase, exact count, `MAX_PER_RUN=30`). The "one shared audience query" is `fc__email_audience(p_template)`. **Limits for this brief:** it is hard-wired to the two Founding Circle templates (`fc_email_claims` has a CHECK on them) and requires `onboarding_completed is true`, so it **cannot serve segment 2 ("signed up but did little") or segment 1 as is**.

**Templates:** the registry holds **25** entries (you said 24; I count 25 by grep, so one was added since or the count differs by definition: to confirm). Seven carry a visible unsubscribe link: `welcome, re-engagement, onboarding-reminder, day2-engagement, universe-scan-findings, fc-update-passport, fc-request-cosign`. The others are transactional and have none.

**Scheduled jobs ("3"):** I could **not** identify them from the repo. Cron jobs on the legacy backend are created by paste/editor and are not in migrations. What the repo shows: `process-email-queue` (5 s, per `email_infra` comments), `reconcile-stale-orch-runs`, `prune-cron-run-details`; `send-reengagement-emails` and its daily job were **unscheduled on 2026-06-15** after 1,414 sends reached 106 people. To list the real ones, Noé can run read-only: `select jobname, schedule, active from cron.job order by jobname;`

**Existing mass-send risk found (not touched):** `send-broadcast-email` (Resend, admin button in `Admin.tsx`, admin-or-cron guard) selects **every row of `profiles`** and sends, with **no suppression check, no unsubscribe link, no frequency cap** found by grep. It was used for a Christmas email on 2025-12-25. It would bypass every guard built for this brief. Recommendation for Noé to decide: disable or gate it behind the same switch before any campaign work (OPEN DECISION 9).

**Existing guards (repo only):** `suppressed_emails` checked fail-closed in `send-transactional-email`; one-click unsubscribe (RFC 8058 POST) in `handle-email-unsubscribe`; bounce/complaint/unsubscribe webhook in `handle-email-suppression`; 30-day cooldown + 30/day cap in `send-reengagement-emails` and in the FC claims; browser callers limited to 4 templates and 6 sends/recipient/hour. **The `List-Unsubscribe` header itself is emitted by the external Lovable dispatcher and cannot be verified from the repo.**

**What blocks a real send today (your 15 Dec list, updated):**

| Blocker | In repo | Live |
|---|---|---|
| Suppression/unsubscribe list | Exists for the queue path and FC; **absent** in direct-Resend functions | Unknown (migrations are pasted by Noé) |
| Frequency cap for bulk | Exists per template for FC and re-engagement; **no cross-template per-person cap** | Unknown |
| Sending domain SPF/DKIM/DMARC | Documented as unverified (`FOUNDING_CIRCLE_EMAILS.md` §5) | **Unknown, needs a real header check** |
| End-to-end test with a real address | Never done (`FINAL_SECURITY_EMAIL_PAYMENT_QA.md`: blocked) | Not done |
| Reply-To / CEO From | Not supported in code | n/a |
| Audience for the three segments | Not covered (see above) | n/a |
| Legal basis | "not decided" (`FOUNDING_CIRCLE_EMAILS.md` §6) | open |

---

## 3. Consent (facts only, no legal conclusion)

| Record | Where | Facts |
|---|---|---|
| Terms acceptance | Auth user metadata: `terms_version` (now `2026-10-07`) and `terms_accepted_at`, written at the end of onboarding (`Onboarding.tsx`, `termsAcceptance.ts`) | Exists only for people who went through onboarding **after** this was introduced. Older accounts have **no record** (Missing). No acceptance wording found in `Auth.tsx` sign-up by grep (not visually checked). |
| Cookie / analytics choice | `localStorage` key `kretopia:cookie-consent` (`analytics` true/false + `decidedAt`), **per device, never stored on the server** | No way to know who accepted. Dialog added in the 2026-11-26 merge (#402); behaviour before that is Unknown. |
| Marketing-email consent | **No dedicated column or record.** Only opt-out signals (section 1.1) | Missing as a positive record |
| Privacy Policy text | `src/content/legal/privacy.ts` | Says lawful basis "can vary… including consent, legitimate interests"; no statement found about promotional email; `LEGAL_PUBLICATION_NOTES.md` lists the entity, cookie inventory and basis decisions as still owed. |

**Per segment, what is known / not known:**
- **(1) Dormant earlier users, mostly ThriveIN era:** no Terms record, no marketing-consent record, and we do not know what the original ThriveIN signup said about email. **Flag: the CEO must answer what the old signup allowed** (OPEN DECISION 3) before this segment is even rendered as a sample. Also the account-origin cannot be stated in the email until "source" exists (1.1).
- **(2) Signed up, did little:** likely no Terms record (onboarding not completed), so no acceptance on file; consent for email not recorded.
- **(3) Did things:** Terms record likely present only if onboarded after the version was introduced; no marketing-consent record either.
- All three: the only protection in place is the opt-out machinery above.

---

## 4. Analytics

- **What exists:** `src/lib/analytics.ts` `trackEvent` inserts into `analytics_events` (`user_id, session_id, event_name, event_category, event_properties, page_path, referrer, user_agent`; an `ip_address` column exists, whether filled is Unknown). Gated by `hasAnalyticsConsent()`, throttled per tab (`analyticsThrottle.ts`; the throttle exists because 90 sessions wrote 1.2 M rows). About 50 event names (`sign_up, sign_in, session_start, onboarding_*, passport_build_*, profile_completed, project_created, credit_saved, credit_confirmed, match_created, page_view…`). Same gate protects `deckMetrics`, `profileViewTracking` and Sentry session replay.
- **Kreto:** `kretoProducerEvents.ts` and `kreto_proposal_events` (migration `20261217100000`, not yet pasted) cover Kreto proposals only; they are not product analytics.
- **No third-party analytics SDK** is in `package.json` (only `@sentry/react`).
- **Where a client SDK would load:** after `COOKIE_CONSENT_CHANGED` / `hasAnalyticsConsent()` in a lazy module (same pattern as `sentryInit.ts`, started from `main.tsx`). `index.html` CSP has no `connect-src`, so a new host is not blocked by CSP.
- **Problems to know before Phase 3:** (a) consent is per device, so funnels only cover consenting devices; (b) `NewsletterPopup.tsx` writes the visitor's **email into `event_properties`** (component is unmounted per AGENTS.md, but the code is there); (c) `searchStarted` sends only query length (good), but other call sites pass free properties: a typed allowlist is needed.
- **Must never be sent to a vendor:** email, name, free text (search/chat/bio), amounts and invoice figures, project titles, IP-derived data beyond what the EU host needs. Internal user ID only.

---

## 5. Christmas Kreto (decision E)

Nothing found, so **stopping here and asking**. Searched: all files for christmas/xmas/noel/santa/seasonal/holiday/festive (only unrelated hits: working-day logic and a bank name); file names for the same terms and winter/snow; every Kreto asset folder (`kreto/`, `library/` incl. `celebration.webp`, `scenes/`, `small/`), none seasonal; code for date-based theming (none); git history (only a **Christmas email broadcast on 2025-12-25**, not a Kreto look); `.lovable/` memory notes (nothing).

Questions: (1) what should change: Kreto poses, a hat/scarf overlay, the Landing hero, the in-app mascot, emails? (2) is there an existing asset or design, or must one be created (the brief forbids generating paid images)? (3) where is it visible: signed-in app, Landing, or both? (4) end date (proposal: a flag with a hard end date you give me)? (5) does "Day-mode/Midnight" need separate art?

---

## 6. Summary of gaps

| Item | Status |
|---|---|
| Signup source ThriveIN/Kretopia | **Missing** |
| Last login | Unknown reliability |
| Visit counts | Days with a visit: `user_session_pings` (corrected 22 Dec 2026, production unverified) |
| Opt-out flag | Needs a definition |
| Marketing-consent record | **Missing** |
| Terms record for older users | **Missing** |
| Passport completion | Exists; caller inconsistency |
| Scout use | **Missing** |
| Studio creations | Needs definition |
| Reply-To / CEO From | **Missing** in code |
| Domain verification | Unverified |
| Audience for segments 1 and 2 | **Not covered** by current shared query |
| Admin broadcast function | Unguarded mass-send risk |
| The "3 scheduled jobs" | Not identifiable from repo |
| Analytics SDK | None; consent is per device |
| Christmas Kreto | Nothing exists |

---

## OPEN DECISIONS

1. **Segment thresholds** (dormant after N days? "did little" = which events/fields? "did things" = which?). Placeholders only; none invented.
2. **Source rule:** how do we tell ThriveIN-era from Kretopia-era accounts? (A date on `created_at`? Which date? Or leave "Unknown".)
3. **Did the ThriveIN signup allow these emails?** Only the CEO can answer. Segment 1 stays blocked until then.
4. **Opted-out definition** (which of suppression / unsubscribe token / newsletter / per-category preferences count).
5. **Which fields the CEO truly needs** (and, for counts: which Passport completion input, what "Studio creations" and "Scout use" mean).
6. **From address and display name** (CEO's Kretopia address), Reply-To, and who owns the mailbox.
7. **Analytics vendor final choice and hosting region** (PostHog EU proposed).
8. **Export storage and access:** where the file lives (outside the repo, gitignored path), who can open it (two people).
9. **Existing `send-broadcast-email`:** disable or gate it now?
10. **Frequency cap value** per person across all bulk templates.
11. **Legal basis and wording** per segment (owned by legal; I make no conclusion).
12. **Christmas Kreto scope** (questions in section 5).
13. **Template count:** 24 vs 25 in the registry.

## Read-only checks Noé can run (no personal data returned)

```sql
select jobname, schedule, active from cron.job order by jobname;
select count(*) filter (where last_sign_in_at is null) as never_signed_in, count(*) as total from auth.users;
select count(*) filter (where last_active_date is null) as null_last_active, count(*) as total from public.profiles;
select to_regclass('public.suppressed_emails') as suppressed, to_regclass('public.fc_email_switch') as fc_switch, to_regclass('public.email_unsubscribe_tokens') as tokens;
```
