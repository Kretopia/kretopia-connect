# Trello traceability matrix (audit of 2026-12-21)

Scope and limits, stated plainly:

- **Board read:** "Kretopia - Features Improvement Sprint" (https://trello.com/b/Tl4cRFjg), from its public JSON export: 150 cards, of which 87 sit on open lists and 63 sit on archived lists (the earlier sprint's lists, most of them duplicated by a newer card). Descriptions, checklists and comments were read for every card.
- **Second board read:** "Kretopia - Product Intelligence Sprint" (https://trello.com/b/Edj5nxMX) is private; it was read from the JSON export the owner attached on 2026-12-21: 49 cards, 40 open. Its cards are in the last section. They were mapped to the first board's findings; the cards that are not carried over from it were **not** separately audited in code in this pass, and are marked so.
- **Repository:** the state below was established by reading the code of this repository (client, edge functions, migrations, paste scripts, tests). A migration or a document in the repository is not proof that it is applied in production.
- **Production:** `https://www.kretopia.com` answers 200 on `/`, `/pricing`, `/auth`, `/scout`, `/robots.txt`, `/sitemap.xml` and the manifest, with HSTS, `nosniff` and a strict referrer policy. The production database, its policies, grants and deployed functions were **not** readable from this environment, so no card is marked VERIFIED_DONE on production evidence.
- **Statuses:** WORKING, PARTIAL, BROKEN, MISSING, BLOCKED_EXTERNAL as found by the audit, before the changes listed in the next section. No card was moved to VERIFIED_DONE: that needs production evidence nobody could collect from here.
- **Tests at the start:** 7,110 passed, 38 failed, all 38 in two suites that need git write access in the sandbox (`gitGuards`, `pasteKitCompare`).

## Changed on 2026-12-21 (code and tests in this repository; nothing deployed, nothing published)

| Card(s) | Change | Evidence |
|---|---|---|
| Audit authentication and legacy user access | A password-recovery link no longer navigates away before the new password is typed; an expired or used email link says so instead of "Sign-in cancelled"; the post-sign-in destination is followed only when it is inside the app | `src/pages/Auth.tsx`, `src/lib/oauthSignIn.ts`, `src/lib/eventAuthRedirect.ts`; `oauthSignIn.test.ts`, `eventAuthRedirect.test.ts` |
| Unify project access rules (SEC-04) | A project call follows the project: a host or participant removed from the project can no longer act on its recordings | `supabase/functions/_shared/projectAccess.ts`; `projectAccess.test.ts` (not deployed) |
| Bind each recording to its exact call session (REL-02) | `transcribe-call` refuses a recording id that is not the one stored on the transcript row | `supabase/functions/transcribe-call/index.ts` (not deployed; no new test) |
| One audience rule for recaps (SEC-11, part) | Action items are matched on the whole name, not the first name | same file (not deployed) |
| Lock invitation self-acceptance (SEC-03, hardening) | Duplicate invitations are rejected only while still pending; server errors no longer return database messages | `supabase/functions/accept-project-invitation/index.ts` (not deployed) |
| Transactional email truth and preview auth (AUX-06) | The preview endpoint requires the exact `Bearer` header | `supabase/functions/preview-transactional-email/index.ts` (not deployed) |
| Recordings list and recap states (UX-06, UX-07), Recap action items (UX-08) | A failed read is shown as an error with a retry, not as "not found"; the previous recap is cleared when another is opened; an accepted item with no project no longer says "Added" | `src/components/calls/CallRecapSheet.tsx`; `CallRecapSheet.states.test.tsx` |
| Applicant review pipeline | The board view is available on every plan; Accepted and Closed are separate views; a rejection is confirmed before anything is written or sent; shortlisting says it sends no offer; opaque "Perfect/Great/Good match" labels removed | `src/pages/OpportunityDashboard.tsx` |
| Workspace switch | Switching mode drops every cached list of the mode being left and keeps the current page when both modes have it; the top bar names the acting company | `src/lib/accountSwitch.ts`, `src/components/AccountSwitcher.tsx`, `src/components/company/CompanyModeBadge.tsx`, `src/components/Navbar.tsx`; `accountSwitch.test.ts` |
| Mobile: the moments that can't wait | Company phone navigation is Home / Jobs / Studio / Inbox / More (More holds Hire talent, Match, Pay) | `src/components/nav/KretopiaBottomNav.tsx`; `KretopiaBottomNav.test.tsx`; browser check at 390 px |
| Studio: free guests and versioned approvals (part) | Approvals are no longer behind a plan gate | `src/components/project/DeskTabContent.tsx` |
| Public company profile | The invented "average response: 2 days" value is gone | `src/components/profile/CompanyProfileView.tsx` |
| Plans and entitlements engine; 30-day Pro evaluation | One tested definition of the Free, Pro and evaluation limits, pool resets, invite and Kreto counting, the evaluation and the downgrade rule. **Not wired**: the company tables, counters and server checks do not exist in production | `supabase/functions/_shared/companyPlan.ts`; `companyPlan.test.ts` (17 tests) |
| Commission ledger; Accepted-lead register; Check: Referral ledger | One tested calculator: net base, 20%, 45-day hold, 12 calendar months, 90-day attribution, reversals that cannot exceed the commission. **Not wired**: no ledger table, no payout | `supabase/functions/_shared/referralCommission.ts`; `referralCommission.test.ts` (11 tests) |
| Lock referral rewards authority (AUX-01, client half) | A partner's own link is never attached to their own account; "test my link" no longer stores the code | `src/lib/ambassadorAttribution.ts`, `AmbassadorAttributionVerifier.tsx`; `ambassadorSelfReferral.test.ts` |
| Upgrade moment and usage UX (part) | Unused upgrade dialog with stale prices ("$12", "8% fee") deleted, with the unused legacy bottom bar | deleted `src/components/UpgradeDialog.tsx`, `src/components/BottomNav.tsx` |

## What still blocks "all cards Done"

1. **Production database access.** Every card whose remaining work is SQL (policies, grants, constraints, company tables, quota counters, ledger tables, consent records) needs someone who can run reviewed SQL on the production backend and read back the result. Nothing of that kind was applied.
2. **Function deployment.** Edge-function changes in this repository, including today's, reach production only through the `kretopia-app` project.
3. **Decisions owed by the founders:** company semantics D1 to D5 (`docs/roadmap/company-experience-gate-status.md`), the commercial terms of the referral pilot, the Kreto cost ceiling, the trial on the existing individual checkout (it collects a card and bills after 7 days, against "trials never auto-bill"), and the ambassador tier rewards, which still reward registrations.
4. **People work:** recruiting partners, the paid pilot, demo rehearsals, pricing copy sign-off.
5. **The second board's own product cards** (KT-08, KT-10, KT-11, KT-13, KT-17): read, not yet audited in code.

---

# Card by card (state found by the audit, before the changes above)

## Security, access and ground truth

Method: static reading of /dev-server only. No database, no deploy, no runtime. A migration or paste script in the repo is NOT proof it is applied. "not verified" = not read in this session.

### Run final security audit — https://trello.com/c/uKPNJ985
- Status: PARTIAL
- Repo evidence: definer lockdown `supabase/migrations/20261009090000_lock_down_public_definer_functions.sql:69-97`; open-write closure `20261009090100_close_open_write_policies.sql:1-30`; client secret scan `src/lib/__tests__/security/clientSecretsGuard.test.ts:1-40`; client uses only publishable key `src/integrations/supabase/client.ts:6-7`, `legacyClient.ts:5-6`; `.env` holds only VITE_SUPABASE_URL / PUBLISHABLE_KEY / PROJECT_ID. Mapbox `pk.` public tokens hard-coded in `src/components/sessions/LocationSearchInput.tsx:22`, `src/hooks/useCurrentGeoCountry.ts:3`, `src/components/nearby/NearbyCreatorsMap.tsx:42`, `src/components/membership/MembershipMap.tsx:18` (public by design, not a server secret). Migration health report `docs/audit/MIGRATION_HEALTH_2026-12-10.md`.
- Criteria: no unresolved Critical -> not met (open P1s below, e.g. SEC-06 SQL, SEC-08, SEC-11, SEC-13); high-risk findings have owners -> met (per card, not verifiable from repo); no service-role key in frontend -> met in repo (no SERVICE_ROLE read in src/, guard test exists) — bundle not inspected; ownership checks verified -> not met (static only, no two-identity runtime); findings in SECURITY_RELEASE_GATE.md -> not met (no file of that name in repo; closest is docs/security/SECURITY_BASELINE.md).
- Remaining: (a) fix the Top code gaps below; add SECURITY_RELEASE_GATE.md (doc). (b) all SQL items of the P1 cards below; run `docs/security/MIGRATION_HEALTH_READONLY.sql` and `PRIVILEGE_VERIFICATION_QUERIES.sql` read-only on prod. (c) staging/two-account environment; sign-off.
- Tests: clientSecretsGuard.test.ts, noBrowserAdminAuth.test.ts, security/*.test.ts exist. Missing: any two-identity RLS test against a real DB.

### [P1] Bind Copilot memory RPCs to the caller — SEC-12 — https://trello.com/c/rxNgqrxw
- Status: PARTIAL (repo side mostly done; live state not verified)
- Repo evidence: bodies `supabase/migrations/20260504115911_438c709c-...sql:56-99` (match filters on supplied `p_user_id`; touch has no ownership check; both SECURITY DEFINER, `search_path = public`). `20261009090000_...sql:80-96` REVOKE ALL FROM PUBLIC, anon, authenticated + GRANT service_role for both. Only callers use service role: `supabase/functions/thrive-ai-chat/index.ts:249,471,484`, `embed-copilot-memory/index.ts:61`, `extract-copilot-memory/index.ts:151`. `docs/roadmap/schema-impact-report.md:3` claims M0c closed in prod (doc claim, not verified).
- Criteria: identity from auth.uid() OR service-role only -> met in repo (service-role-only path); touch ownership check -> met indirectly (service-role-only) — no in-body check; REVOKE + search_path pinned -> met in repo; test cross-user search returns nothing -> not met (no test).
- Remaining: (a) static test asserting every `rpc("match_copilot_memories"|"touch_copilot_memory")` call site uses the admin client and passes the authenticated user id. (b) migration exists (20261009090000); verify applied with `has_function_privilege('authenticated', ...)`. Optional defence: add `WHERE id = p_memory_id AND user_id = p_user_id` to touch (new migration needed). (c) none.
- Tests: none specific (src/pages/__tests__/CopilotMemory.test.tsx is UI). Missing: grant/privilege test.

### [P1] Align policy names with their predicates — SEC-15 · SEC-16 — https://trello.com/c/pLqIBcYx
- Status: PARTIAL
- Repo evidence: deal memo policy recreated `TO service_role` in `20260910120100_fix_storage_policy_missing_role_scope.sql:16-20` and dropped/handled in `20261009090100_close_open_write_policies.sql:22-25,43`. Event matches: policy is actually named "Hosts can manage matches" `20260508013501_133cd73a-...sql:42-45` using `is_event_project_member` (lines 22-32) which joins `project_collaborators` with NO status filter -> pending/rejected collaborators pass. spark_room_members: `20260419145505_7eea5611-...sql:1-41` drops all policies and uses SECURITY DEFINER `is_room_member` (fixed search_path) -> non-recursive. Note: "Users can join rooms" `WITH CHECK (user_id = auth.uid())` (line 28-30) lets anyone self-join any room incl. private.
- Criteria: names match predicates -> not met (event matches); deal memo TO service_role -> met in repo; non-recursive spark_room_members -> met in repo; lint pass -> partially (MIGRATION_HEALTH report §3 static scan), not a full name/predicate lint.
- Remaining: (a) none client-side. (b) new migration needed: `is_event_project_member` add `pc.status = 'accepted'`; consider restricting self-join of private circles; no paste script exists. (c) decide if Circle membership should be invite-only.
- Tests: none. Missing: policy lint test over migrations (static).

### [P2] Make engagement provenance mandatory & immutable — PROD-01·02·03 — https://trello.com/c/offOqemB
- Status: BROKEN (rule not enforced)
- Repo evidence: `20260913140000_create_engagements_table.sql:19-36` (UNIQUE project_id, ON DELETE SET NULL on sources vs mode CHECK requiring them), `:62-65` UPDATE policy with USING only, no WITH CHECK/column lock; hire RPC `:105-193` reuse branch (133-134) does not create an engagement, and `:167-169` re-accepts any non-accepted collaborator (silent restore). Engagement writers: `StartProjectDialog.tsx:250`, `StartProjectFromMatchDialog.tsx:271`, `VoiceFirstCreateModal.tsx:776`. Project writers WITHOUT engagement: `src/lib/createEventStudio.ts:37`, `src/components/home/ThrivePromptHero.tsx:249`, `src/components/project/ProjectTemplates.tsx:183`, `src/components/messages/GroupChatPanel.tsx:160`, `supabase/functions/import-run/index.ts:37`, `copilot-executor/index.ts:45`, `agent-orchestrator/index.ts:590`, `desk-agent/index.ts:359` (= the 8).
- Criteria: every writer creates engagement -> not met; provenance not member-writable -> not met; FK behaviour consistent -> not met; hire reuse never re-accepts removed -> not met.
- Remaining: (a) add `direct` engagement insert to the 8 writers + tests. (b) new migration: trigger or deferred constraint, column lock on UPDATE, FK change, hire RPC fix — none exists. (c) product rule for re-hiring a removed collaborator.
- Tests: none found. Missing: writer coverage test.

### Audit authentication and legacy user access — https://trello.com/c/Js6UeRJZ
- Status: PARTIAL (real bugs in reset / expired-link handling)
- Repo evidence: `src/App.tsx:218-232` ProtectedRoute (AuthGate when no session); `src/contexts/AuthContext.tsx:150-200` onAuthStateChange (autoRefreshToken in `legacyClient.ts:21-24`); `src/components/auth/ForgotPasswordDialog.tsx:35-36` redirect `/auth?reset=true`; `src/pages/Auth.tsx:158` isPasswordReset, `:212-262` signed-in effect navigates away with no reset guard, `:681-691` updateUser; `src/lib/oauthSignIn.ts:17-24` maps `error=access_denied` to "cancelled" (Supabase expired links arrive as error=access_denied&error_code=otp_expired); `src/lib/eventAuthRedirect.ts:24-35` returns `next`/`redirect` unvalidated.
- Criteria: existing users can log in -> not verifiable from repo; redirects work -> partially (tests exist; reset redirect bug); protected routes protected -> met in code (client gate only; data protection depends on RLS); expired links fail safely -> not met (wrong message, reset form shown without session); session refresh -> met in config, not runtime-verified.
- Remaining: (a) gaps #1–#3 below + ProtectedRoute tests. (b) none. (c) legacy-account migration test accounts; Supabase Auth URL allow-list config (not in repo).
- Tests: AuthSignUp*.test.tsx, AuthGoogle.test.tsx, AuthContext.google.test.tsx, authRedirect.test.ts, eventAuthRedirect.test.ts, oauthSignIn.test.ts, LegacyRedirect.test.tsx, routes.guard.test.ts. Missing: reset flow, expired link, ProtectedRoute, session refresh.

### ① Establish ground truth: deployed policies, grants, triggers & migrations — https://trello.com/c/CCjfNDHv
- Status: BLOCKED_EXTERNAL
- Repo evidence: read-only scripts exist `docs/security/MIGRATION_HEALTH_READONLY.sql`, `PRIVILEGE_VERIFICATION_QUERIES.sql`, `docs/roadmap/m-a-preflight-is-meeting-member.md`, `docs/security/phase5/lot0_sec01_sec02_catalog_check.sql`. "Missing implementations" all exist now: `supabase/functions/accept-call-action-item/index.ts`, `src/components/calls/AdmitQueue.tsx`, `CallPreflightGate.tsx`, `WatchReplayButton.tsx`, `src/lib/dailyFrame.ts`.
- Criteria: P1 cards re-graded with evidence -> not met; two-identity harness -> not met (none in repo); missing implementations located -> met (list above).
- Remaining: (a) a vitest/deno harness skeleton that takes two JWTs from env (skipped when absent). (b) run the read-only scripts on prod (they exist). (c) staging project + test accounts; prod read access.
- Tests: none.

### [P1] Make meeting membership revocable — SEC-06·07·08 — https://trello.com/c/ZFYQG5E3
- Status: PARTIAL
- Repo evidence: token half `supabase/functions/_shared/meetingParticipantAccess.ts:16-28`, `mint-meeting-token/index.ts:60-75,123-131`. SQL half unchanged: `is_meeting_member` `20260512184606_bccd1043-...sql:86-94` (no status), used by meetings/participants/recordings/transcripts/storage policies `:106-188`; own-row policy `:122-126` pins only user_id. Share-token enrollment persists `mint-meeting-token/index.ts:76-85`. No rotation or Daily eviction function found. Proposals only: `docs/roadmap/schema-policy-impact-meetings.md`.
- Criteria: status-aware everywhere -> not met (SQL); own-row cannot change role/status/meeting -> not met; link enrollment revocable + eviction -> not met; test removed participant cannot read/mint -> half (mint tested; read not).
- Remaining: (a) gap #6 (stop persisting link-derived rows), Daily eject edge function. (b) new migration for is_meeting_member + own-row WITH CHECK/trigger; SQL proposal in docs/roadmap/schema-policy-impact-meetings.md, not a migration. (c) product rule for 'knocking'/'left'.
- Tests: src/lib/__tests__/meetingParticipantAccess.test.ts. Missing: read-path test, share rotation test.

### ③ Capability inventory — https://trello.com/c/ln791r7s
- Status: PARTIAL
- Repo evidence: `docs/roadmap/gate-audit-company-experience-execution-matrix.md` rows 1–35; `supabase/functions/_shared/orgAccess.ts:1-60` (pure, unwired).
- Criteria: each capability tagged -> partially (7 untagged per card; matrix covers company rows, not Co-Sign/Scout/referral/credits explicitly); Stage 1/2 estimate -> not met (none in repo).
- Remaining: (a) none. (b) none. (c) Noé to write estimate and tag remaining 7.
- Tests: n/a.

### [P1] One audience rule for recordings, transcripts & recaps — SEC-09·10·11 — https://trello.com/c/7Njvl8lz
- Status: PARTIAL
- Repo evidence: SEC-09 done in code `supabase/functions/_shared/recordingAccess.ts:46-75`, `get-recording-link/index.ts:69-131`. SEC-10: two stores remain (`call_transcripts`; `meeting_transcripts`/`meeting_recordings` with status-blind `is_meeting_member`, `20260512184606:128-188`). SEC-11: `transcribe-call/index.ts:443-674` `distributeBrief` posts to Circle as host (549-557) and notifies every jsonb participant (560-608) with no rights re-check.
- Criteria: written audience matrix -> not met; same rule everywhere -> not met (distribution); one canonical store -> not met; removed participant gets no link/recap -> link met, recap not met.
- Remaining: (a) gap #4. (b) status-aware meeting policies (same migration as SEC-06). (c) Jefferson's audience matrix.
- Tests: recordingAccess.test.ts, edge/getRecordingLink.test.ts, recordingTranscript.test.ts. Missing: distributeBrief audience test.

### [P1] Unify project access rules — SEC-01·02·04 — https://trello.com/c/WWvkvriN
- Status: PARTIAL
- Repo evidence: strict edge helper `_shared/projectAccess.ts:57-109`; SQL `user_has_project_access` narrowed to accepted but still admits match participants `20261009090200_...sql:38-63`; guest tokens still on that helper for SELECT/INSERT/UPDATE/DELETE `20260505125513_451ed218-...sql:21-35`; project-files storage `20260420201228_fd8792d3-...sql:68-101` (not re-read in detail); `userMayActOnCall` host/participant before project `_shared/projectAccess.ts:145-176`, callers `sync-daily-recordings/index.ts:111`, `start-stage-transcription/index.ts:128`.
- Criteria: one canonical contract -> not met (match branch, role-blind SQL); pending = banner only -> met in repo (`has_pending_project_invite` 20261009090200:65-90); historical call rule documented -> not met; two-identity tests -> not met.
- Remaining: (a) gap #5. (b) new migration: guest_studio_tokens/folder/storage to `is_project_member` (+role); none exists. (c) decide match-participant and historical-call semantics.
- Tests: projectAccess.test.ts, studioAccess.test.ts. Missing: userMayActOnCall ordering test.

### [P1] Protect sensitive profile data & trusted fields — SEC-13·14 — https://trello.com/c/BpxGub6F
- Status: PARTIAL
- Repo evidence: `profiles` column grant excludes phone_otp, phone_otp_expires_at, phone_number, stripe ids `20260803091710_8f59697e-...sql:1-21` — but claim_token and date_of_birth (present in `src/integrations/supabase/legacyTypes.ts:12731,12751`) stay granted; broad SELECT policy `20260408214234_fa20e89a-...sql:19-23` ("Authenticated users view safe profiles" USING true) dropped by `20260502224404_d273510f-...sql:17-19`; profile_core lock guarded no-op if table absent `20260910160000_lock_profile_split_tables.sql:80-108` (revokes only phone_otp*, claim_token readable); profile_account UPDATE column lock `:144-175`, INSERT not locked. OTP hashing `_shared/phoneOtp.ts`, `send-phone-otp/index.ts:74-242`.
- Criteria: OTP/claim token unreadable -> OTP met in repo for profiles; claim_token not met; phone & DOB owner-only -> phone met (profiles), DOB not met; subscription/verification server-only -> UPDATE met in repo, INSERT not; SELECT narrowed / safe view -> not verified (remaining profiles SELECT policies not enumerated); second-user test -> not met.
- Remaining: (a) none required; audit client selects for date_of_birth/claim_token. (b) new migration: REVOKE SELECT (claim_token, date_of_birth) on profiles (+profile_core), lock profile_account INSERT — none exists. (c) none.
- Tests: phoneOtp.test.ts, ownProfileWrite.test.ts. Missing: column-grant test.

### [P2] Contribution & credit evidence model — PROD-06·AUX-08·AUX-12 — https://trello.com/c/GKAz90FE
- Status: PARTIAL
- Repo evidence: `supabase/migrations/20260914100000_create_credit_evidence.sql`; trust vocabulary `src/lib/passport/__tests__/creditsTrust.test.ts`, `creditEvidence.test.ts`; import dedupe `20260406203200_412486be-...sql:67` uses `c.source_id = vc.source_id` (NULL never equal); partial unique index only `WHERE source_id IS NOT NULL` `20260425173333_76f0097f-...sql:1-3`. Co-sign suggestions matched by first name `transcribe-call/index.ts:588-590`.
- Criteria: one evidence model -> not met (no client-confirmed type found); suggestions never verified -> not verified (UI not read); enum server-controlled statuses -> not verified/not met per card; NULL dedupe -> not met.
- Remaining: (a) gap #10. (b) migration for enums and NULL-safe dedupe (`IS NOT DISTINCT FROM` or hash key) — none found. (c) Jefferson display rules.
- Tests: creditsTrust, creditEvidence, creditTrustGuard, creditStatusWrites tests.

### ② Triage & sequence the 68 audit findings + daily go/no-go — https://trello.com/c/ECD8Bu1q
- Status: PARTIAL
- Repo evidence: `docs/roadmap/security-deployment-bundle.md`, execution matrix mapping table.
- Criteria: P1s ordered by Stage 1 -> partial (bundle order); cards -> Launch Gate map -> not met; Ethan deferral call -> not verifiable; go/no-go criteria -> not met (not found); final review per P1 -> not verifiable.
- Remaining: (c) human decisions; doc writing.

### ⑤ Review proposed migrations M0–M4 — https://trello.com/c/eQ1EqpT3
- Status: WORKING (as a review document)
- Repo evidence: `docs/roadmap/schema-impact-report.md` (header line 1-5 lists applied M0a, M5, M6...; claims are not verifiable).
- Criteria: each checklist item covered in the report -> met as documentation; nothing is a safeguard until applied.
- Remaining: (b) applying M1–M4 remainder (no migration files for M2–M4 seen). (c) approvals.

### ⑥ Fix documentation contradictions — https://trello.com/c/JugmQXJ5
- Status: BROKEN (card ticked Done, docs not changed)
- Repo evidence: `git log` last change of `docs/roadmap/canonical-product-and-permission-map.md` is 2026-10-03; matrix 2026-10-13.
- Criteria: all 5 doc items -> not met (no edits since the audit).
- Remaining: (a) doc edits only. (c) Jefferson product map.

### Main test suite: the last red test — New Room "How this works" — https://trello.com/c/j4MSDJGa
- Status: PARTIAL (decision still owed; tests not run in this session)
- Repo evidence: `src/components/project/studio/VoiceFirstCreateModal.tsx:57-62` still defines TUTORIAL_STEPS. Which test expects the button was not identified; suite not executed (read-only audit).
- Criteria: decision -> not met (dead code still present).
- Remaining: (a) delete dead code + update test, or restore button. (c) Noé decision.

### Confirm production migrations and schema integrity — https://trello.com/c/FSFSNB0B
- Status: PARTIAL
- Repo evidence: duplicate versions in repo: 20260910140000 (2 files), 20260910150000 (2), 20260910160000 (2), 20260915100000 (3); `docs/audit/MIGRATION_HEALTH_2026-12-10.md` §0-1 says repo is not the full history; read-only checker `docs/security/MIGRATION_HEALTH_READONLY.sql`.
- Criteria: prod schema verified -> not verifiable; no duplicates -> not met; no drift -> not verifiable; types regenerate -> not verified; no destructive migration unapproved -> not verifiable.
- Remaining: (b) run the read-only script and compare ledger. (c) decision on duplicate pairs (do not rename applied files).

### Permissions matrix: Owner / Internal member / Project guest / Referral partner — https://trello.com/c/fhL1EViD
- Status: PARTIAL (card says Done; helper unwired)
- Repo evidence: `supabase/functions/_shared/orgAccess.ts:1-60` pure decisions, header "wired to nothing yet"; test `src/lib/__tests__/orgAccess.test.ts`.
- Criteria: server policies + helpers -> helper only, no RLS; role labels UI -> not verified; removal revokes immediately -> not met (no wiring); tests seat≠access / domain≠ownership / partner≠access -> partial (orgAccess tests; partner not modelled per matrix row 25).
- Remaining: (a) wire orgAccess into a first edge function. (b) org RLS migration (none). (c) D2/D4 decisions.

### [P1] Lock invitation self-acceptance — SEC-03 — https://trello.com/c/oaj46hhe
- Status: WORKING (in repo; prod not verified)
- Repo evidence: trigger `20261009090200_...sql:126-171` freezes role/project/email/invited_by, allows only pending->accepted/rejected; policy `20260413014116_d60f676d-...sql:1-7`; email invites claimed server-side with confirmed email + CAS `supabase/functions/accept-project-invitation/index.ts:56-125`.
- Criteria: only status flips -> met in repo; email invites covered -> met (edge function path); test -> met (`src/lib/__tests__/edge/acceptProjectInvitation.test.ts`, `acceptInvitation.test.ts`; content not read in detail).
- Remaining: (a) minor: extras rejection lacks `.eq("status","pending")` (index.ts:120-125); 500 echoes e.message (146). (b) verify trigger live.

### [P1] Validate meeting creation context — SEC-05 — https://trello.com/c/JwYr1Ll1
- Status: PARTIAL (card says Done)
- Repo evidence: project + circle checks `supabase/functions/create-meeting/index.ts:74-104`, `_shared/meetingContextAccess.ts:29-35`; `conversation_id`, `event_id` written unchecked `create-meeting/index.ts:153-154`; `invited_user_ids` inserted unchecked `:178-190`; no FK migration found.
- Criteria: each id checked -> not met (2 of 4); FKs -> not met; 403/422 on foreign ids -> partial; outsider test -> partial (`meetingContextAccess.test.ts`).
- Remaining: (a) gap #7. (b) FK migration + block direct inserts (M-E proposal in docs only). (c) none.

### Confirm transactional email delivery and branding — https://trello.com/c/L8ltCqMg
- Status: PARTIAL (not verified end to end)
- Repo evidence: `src/lib/__tests__/transactionalEmailPolicy.test.ts`, `supabase/functions/_shared/emailSender.ts`, `email-templates/` — not read in detail this session.
- Criteria: all six -> not verifiable from repo in this session (sender-domain status, delivery are provider-side).
- Remaining: (c) provider/domain verification evidence.

## Calls, recordings, recaps and secondary systems

Read-only. "Migration exists" never means "deployed". Line refs are from this session's reads.

### [P1] Bind each recording to its exact call session — REL-01 · REL-02 — https://trello.com/c/FkKVZKxB
- Status: MISSING
- Repo evidence: supabase/functions/_shared/findCallByRoom.ts:68-74 (project rooms: `ilike room_url %/<room>` + `order started_at desc limit 1`; same "latest row" pattern for direct 86-92, circle 103-108, meetings 48-54). create-video-room/index.ts:~100-150 reuses/patches an existing room name; call row stores room_url + participants only. transcribe-call/index.ts:49-81 takes transcript_id and recording_id from the body independently; claim (59-64) filters by id/status only, never checks call_transcripts.recording_id = recording_id.
- Criteria: session id stored at start -> not met (no column in migrations); match by session id -> not met; server-side transcript↔recording association -> not met; back-to-back test -> not met.
- Remaining: (a) transcribe-call: select `recording_id` in the claim `.select("id, recording_id")` and refuse (409, release claim) when it differs from the body, or ignore body recording_id and use the stored one; findCallByRoom: when the webhook carries `start_ts`, pick the call row whose [started_at, ended_at] contains it instead of the latest; tests in src/lib/__tests__/edge/transcribeCall.test.ts + new findCallByRoom test. (b) SQL: `daily_session_id`/`mtg_session_id` column on project/direct/circle_video_calls + call_transcripts — no migration or paste script exists. (c) none.
- Tests: transcribeCall.test.ts, dailyRecordingWebhook.test.ts, syncDailyRecordings.test.ts exist; no two-calls-same-room attribution test.

### [P3] Accessibility pass on icon controls — UX-16 — https://trello.com/c/FtLQ6g6n
- Status: PARTIAL
- Repo evidence: CallRecapSheet.tsx:280-287 dismiss button is icon-only `<X>` with no aria-label (0 aria-labels in file). Recordings.tsx: 0 aria-labels (its buttons have text). VideoIntroSection.tsx:149 `aria-label="Play video intro"`, 222 trim range labelled. VideoCallSheet.tsx:520-562 record/more/leave have aria-labels.
- Criteria: icon-only controls named -> not met (recap dismiss); video intro preview label -> met (149); keyboard/contrast check -> not verifiable (no record); touch targets -> not met (recap buttons h-7 = 28px, CallRecapSheet.tsx:272,283).
- Remaining: (a) aria-label="Dismiss <title>" on CallRecapSheet dismiss, min 44px targets, test with getByRole name. (b) none. (c) manual keyboard/contrast pass (Jefferson).
- Tests: none for recap a11y.

### [P2] Recap action items: real destination & no double submits — UX-08 · UX-09 — https://trello.com/c/NZlUZUaX
- Status: BROKEN
- Repo evidence: CallRecapSheet.tsx:70 single `pushingId`; 120-140 any non-error invoke → item set "pushed", fallback toast "Marked as actioned."; 233 `isDone` = pushed|dismissed (no `accepted`); 278 "Add to project" shown for every task regardless of `t.project_id`; 280-287 dismiss not disabled during accept. accept-call-action-item/index.ts:44-106: no status check, insert results unchecked (66-79, 82-92), always writes `pushed` (99-106) even when nothing was created; replay creates a second project_task.
- Criteria: "Added to <dest>" only when returned -> not met; hide Add to project w/o project -> not met; per-item pending & disabled conflicts -> not met; accepted treated as done -> not met; server idempotency -> not met.
- Remaining: (a) edge: claim with `update({status:'accepted'}).eq('id').eq('status','pending').select()`; 0 rows → return current pushed_to_*; check insert errors, roll status back to pending on failure; return `pushed:false` when no destination. Client: `Set<string>` pending ids, disable both buttons, isDone includes accepted, label by `t.project_id`. Tests: new edge test + CallRecapSheet test. (b) optional unique partial index on pushed_to_id — none exists. (c) none.
- Tests: none for accept-call-action-item or CallRecapSheet actions.

### [P2] Meeting invite, lobby & presence flow — UX-01 · UX-02 · UX-14 · UX-15 — https://trello.com/c/eUZT9Nzq
- Status: PARTIAL
- Repo evidence: StartMeetingDialog.tsx:157, PersonalRoom.tsx:125, book-meeting/index.ts:160 build `/meet/<id>?t=<share_token>` (host). CallPage.tsx:163 passes `window.location.href` as meetingShareUrl to every role (host opening /meet/:id without ?t copies a tokenless link; guests can re-share the token); VideoCallSheet.tsx:448 falls back to raw Daily roomUrl. mint-meeting-token/index.ts:123-132 still writes status "joined"/joined_at at mint. VideoCallSheet.tsx:181-218 `cancelled` guard + destroy, 187 recording reset, 298 "Live" only after join(), 380-390 provider cleanup. VideoCallSheet.tsx:329-341 local cleanup writes ended_at + duration_seconds on project/direct call rows.
- Criteria: invite includes token, host-only -> partially met (create flows yes; CallPage no); joined on Daily joined-meeting -> not met; stale guard/reset/Live after connect -> met in VideoCallSheet; local leave ≠ end of call -> not met.
- Remaining: (a) CallPage: pass share URL only when `creds.isHost`, built from server share_token (return it from mint-meeting-token for host); move "joined" write to a client call on `joined-meeting` (new small edge action) and remove mint write; VideoCallSheet: write ended_at only when isHost (or via server). Tests: VideoCallContext.meeting.test.tsx extension, mint test. (b) none required. (c) none.
- Tests: src/contexts/__tests__/VideoCallContext.meeting.test.tsx, StudioCallLifecycle.test.tsx; none for presence/ended_at.

### [P2/P3] Call identification & recap terminology — UX-13 · UX-10 — https://trello.com/c/xN8G8yOy
- Status: PARTIAL
- Repo evidence: Recordings.tsx:45-54 and RecentRecordingsRail.tsx:27-36 cover 8 kinds but map `curated_stage` → "Showcase" always; cards show kind + date only (Recordings.tsx:265-273). CallRecapSheet.tsx:38 union and 51-55 RECAP_KIND_LABEL cover 3 kinds → WatchReplayButton title undefined for meeting/event/stage (175). loadRecordings.ts:17 selects no title/participants.
- Criteria: title, participants, date on cards -> not met; Scout label -> not met; 8 kinds + fallback -> not met in CallRecapSheet (met in list pages).
- Remaining: (a) shared `src/lib/recapKinds.ts` with 8 labels + `?? "Call"` fallback used by all three files; select `participants` (exists on call_transcripts) and show names; Scout: needs curated_stages.type lookup (client join by call_id). Tests: unit for label map. (b) none. (c) none.
- Tests: Recordings.test.tsx exists; no label test.

### [P2] Relational consistency constraints — AUX-04 — https://trello.com/c/m4nr69fR
- Status: MISSING
- Repo evidence: no composite `REFERENCES t(a,b)` / validating trigger found in supabase/migrations for track↔release↔project or application↔opportunity (rg returned nothing). No profile_id vs user_id rule document found in docs/.
- Criteria: composite FKs (both) -> not met; documented rule -> not met.
- Remaining: (a) none meaningful. (b) migration with composite FKs/triggers — none exists. (c) decide canonical identity rule (Noé).
- Tests: none.

### [P2/P3] Notification helpers & type mismatches — AUX-11 — https://trello.com/c/WQZpvamY
- Status: BROKEN
- Repo evidence: supabase/migrations/20260809070000_match_email_respect_preferences.sql:33 (and 20260211…, 20260413015316, 20260428000159:47, 20260428001208, 20260503163349) hardcode `https://kwmcocsitwssrtzkdojh.supabase.co`, while supabase/config.toml:1 is `czpucbhnmcudggydwxlg`. profiles.referred_by_ambassador is text (20260502231733:63) vs profile_account.referred_by_ambassador uuid (20260708150000:272), compared with text code (20260502234214:25,35). Connection links matched by ±5 s window (20260413013354:39-59).
- Criteria: URL from per-env config -> not met; type consistent -> not met; explicit IDs -> not met.
- Remaining: (a) none (all SQL). (b) migration reading URL from vault/app setting, type fix, notification link by id — none exists. (c) confirm which project ref is production.
- Tests: none.

### [Obs] Lead Scout tests against a real database — AUX-13 — https://trello.com/c/Ps8loBna
- Status: MISSING
- Repo evidence: no LeadScout source or test file found (`rg --files | rg -i leadscout` empty). Related: src/components/thrive-ai/__tests__/LeadsTab.duplicates.test.tsx (mocked). .github/workflows contains deploy/search workflows; no vitest CI job seen (only names checked).
- Criteria: existing tests green in CI -> not met (no CI test job found); branch integration tests -> not met; concurrent-save test -> not met.
- Remaining: (a) add a `vitest run` GitHub workflow; (b) server-side unique dedupe key for leads (docs/roadmap/leads-duplicates-merge.PROPOSED.sql is a proposal, not applied); (c) Supabase branch credentials.
- Tests: LeadsTab.duplicates.test.tsx only.

### Accepted-lead register & consent-based introductions (Stage 3) — https://trello.com/c/aTAghiqs
- Status: MISSING
- Repo evidence: no introductions/register table, function or UI found (rg for partner_introductions/accepted_introduction empty).
- Criteria: register -> not met; accept/reject -> not met; 90-day window -> not met; no reward for registration -> not verifiable (nothing exists).
- Remaining: (a) UI after schema; (b) schema — none exists; (c) Ethan: acceptance rules, partner terms.
- Tests: none.

### [P1] Lock referral rewards authority — AUX-01 · AUX-02 — https://trello.com/c/M3kgpr9H
- Status: PARTIAL
- Repo evidence: 20260904200000_lock_referral_network_writes.sql:25-28 revokes client INSERT/UPDATE; 20261009090000_lock_down_public_definer_functions.sql:88 lists record_referral for EXECUTE revoke. record_referral (20260411192609:136-175) still `ON CONFLICT (referred_id) DO NOTHING` then unconditional `referral_count + 1`; trigger 130-133 `BEFORE UPDATE OF referral_count` only (INSERT path skips tier). No later redefinition found.
- Criteria: server-only counters -> met in migration (deploy not verified); EXECUTE restricted -> met in migration (not verified deployed); increment only on insert -> not met; rewards on INSERT -> not met; replay test -> not met; pilot terms -> not verifiable.
- Remaining: (a) none. (b) migration: `GET DIAGNOSTICS`/`RETURNING` guard on chain insert, trigger `BEFORE INSERT OR UPDATE` — none exists. (c) Ethan: confirm 20%/12m/45-day terms (current tiers are points/pro-months, not 20%).
- Tests: src/lib/__tests__/referralEngine.test.ts (not read); no SQL replay test.

### Kreto metering: 10 / 100 actions counted atomically — AUX-07 — https://trello.com/c/BgPTapPi
- Status: PARTIAL
- Repo evidence: 20261028120000_atomic_ai_quota_consume.sql:117-162 single-statement INSERT…ON CONFLICT…WHERE, NULL user/key rejected (130), cap NULL/≤0 handled (148); 20261031090000 also redefines consume_ai_feature_call; paste docs/security/phase5/manual-sql/F_atomic_ai_quota/apply-atomic-ai-quota-2026-10-28.sql. PREMIUM_ENFORCED=false (supabase/functions/_shared/premiumSwitch.ts:19, src/lib/premiumSwitch.ts:16). No refund function found. src/hooks/useAiAllowance.ts + KretoQuotaIndicator expose allowance.
- Criteria: atomic -> met in SQL (deploy not verified); reject NULL -> met in SQL; count only successful/refund -> not met; expose remaining -> met (useAiAllowance); concurrency test -> partial (atomicAiQuota.test.ts, security/atomicRateLimit.test.ts are repo tests, not DB concurrency).
- Remaining: (a) call a refund after Kreto failure once SQL exists; (b) refund RPC — none; confirm which of the two migrations is live; (c) decision to switch on caps.
- Tests: src/lib/__tests__/atomicAiQuota.test.ts, aiAllowance.test.ts, security/atomicRateLimit.test.ts.

### [P2] Booking, availability & session limits — REL-09 · REL-10 · PROD-08 — https://trello.com/c/BYwtquYS
- Status: PARTIAL
- Repo evidence: book-meeting/index.ts:146-149 writes scheduled_end (fallback without it); 20261207130000_meetings_profile_no_overlap.sql exclusion constraint ("REVIEW FILE: not applied anywhere", line 1). book-meeting:87-93 overlap query selects `scheduled_for, title` but NOT `scheduled_end`, so meetingOverlap.ts:24-30 never sees the recorded end. windowTime.ts:34-38 applies host timezone; slot_minutes is selected (book-meeting:80) but not used (no grid alignment). Expiry: book-meeting:101 room exp = end+30 min; create-meeting:115-120 exp = scheduled start + 4 h; mint-meeting-token:106 exp = now + 4 h (roomSessionLimits.ts). `duration_minutes` NaN not guarded (book-meeting:50).
- Criteria: duration stored + exclusion -> partial (column written; constraint unapplied); timezone -> met; slot grid -> not met; expiry aligned -> not met; 4 h documented in Gate 1 -> not verified (only in roomSessionLimits.ts comment).
- Remaining: (a) add `scheduled_end` to the select at book-meeting:90; enforce `minute % slot_minutes === start_minute % slot_minutes` in fitsAnyWindow; mint-meeting-token exp = min(now+4h, scheduled_end+30m) when scheduled; Number.isFinite guard on duration. Tests: meetingOverlap.test.ts, bookingTime.test.ts. (b) apply 20261207130000 (exists, not applied). (c) none.
- Tests: src/lib/__tests__/meetingOverlap.test.ts, bookingTime.test.ts, SlotPicker.test.tsx.

### Evidence that buyers trust Co-Sign / contribution records — https://trello.com/c/9theJVPh
- Status: BLOCKED_EXTERNAL
- Repo evidence: research task; nothing to verify in code.
- Criteria: interviews, trust-signal test, positioning -> not verifiable from repo.
- Remaining: (a) none; (b) none; (c) Ethan/Jefferson interviews and test.
- Tests: n/a.

### [P2] Enforce check-in tokens & curated invitations — AUX-09 — https://trello.com/c/xJ5Cl5k4
- Status: PARTIAL
- Repo evidence: guest pass: check_in_guest_by_token (20260512154211:6-61) host-only, event-scoped, reports reuse. Registered participant path: EventCheckInDialog.tsx:273-289 matches token client-side against a list loaded by the host and updates jam_participants directly; 323-329 check-in by id without token or participant status check. Curated stage rule: _shared/stageTicket.ts (not re-read this session).
- Criteria: handler validates token+status -> partial (guest yes; participant no server validation); revoked curated invites refused -> not re-verified this session; tests valid/reused/revoked/foreign -> partial (stageTicket.test.ts, EventCheckInDialog.passLink.test.tsx; none for foreign participant token).
- Remaining: (a) client: route participant token check-in through an RPC once it exists; test foreign/reused tokens. (b) RPC `check_in_participant_by_token` — none exists. (c) none.
- Tests: src/components/sessions/__tests__/EventCheckInDialog.passLink.test.tsx, src/lib/__tests__/stageTicket.test.ts.

### [P2] Persist & surface all produced recap data — REL-13 — https://trello.com/c/KOmsOxXu
- Status: PARTIAL
- Repo evidence: transcribe-call/index.ts:273-275 persists chapters, highlights, co_sign_suggestions; 283-291 action items without due_hint (comment 289); call_action_items has `due_at` but no due_hint column (20260504121038:75). distributeBrief select (446) omits `recording_url`, so `t.recording_url` at 493 is always undefined and curated_stages.recording_url is never written. CallRecapSheet.tsx renders summary/transcript/actions only.
- Criteria: due_hint persisted -> not met; recording_url propagated -> not met (bug); product decision -> not verifiable; render retained fields -> not met.
- Remaining: (a) add `recording_url` to select at transcribe-call:446; put due_hint into `detail` suffix until a column exists; render chapters/highlights tabs from existing columns. Tests: transcribeCall.test.ts. (b) optional `due_hint text` column — none. (c) Jefferson decision.
- Tests: src/lib/__tests__/edge/transcribeCall.test.ts.

### [P2] Runtime validation of inputs & AI output — REL-11 · REL-12 · REL-14 — https://trello.com/c/xV5HRtrf
- Status: PARTIAL
- Repo evidence: transcribe-call:33 now uses requireServiceRole (guard.ts:63-67 constant-time exact `Bearer <key>`) — the card comment about `includes()` is stale here; refresh-my-universe/index.ts:92 still uses `authHeader.includes(SUPABASE_SERVICE_ROLE_KEY)`. transcribe-call:90-98 streams nothing: without Content-Length the full arrayBuffer is loaded. 234 `JSON.parse(...) as {...}` no validation. sync-daily-recordings:71 limit NaN-safe? `Number("x")`→NaN → Math.min/max yields NaN → `?limit=NaN`. accept-call-action-item:44 body unchecked; errors → 500 uniformly.
- Criteria: streamed byte cap -> not met; AI output validated -> not met; request bodies validated -> partial (guard.readJson exists, not used here); exact service-role compare -> met for transcribe-call, not met refresh-my-universe; 4xx/5xx mapping -> partial.
- Remaining: (a) read audio via body reader with running cap (pattern in guard.ts:70-87); validate parsed AI output (kind enum, string lengths, finite seconds) and drop bad items; `Number.isFinite` guard on limit; replace includes() in refresh-my-universe. Tests: transcribeCall.test.ts, syncDailyRecordings.test.ts. (b) none. (c) none.
- Tests: transcribeCall.test.ts, syncDailyRecordings.test.ts, extractBrief.test.ts.

### [P2] Idempotent, replay-safe recording ingestion — REL-03 · REL-04 · REL-05 — https://trello.com/c/9lVWTsUX
- Status: PARTIAL
- Repo evidence: recordingRow.ts:59-132 insert/re-read/23505 handling (unique index migration 20261020160000 referenced, deploy not verified); transcribe-call:59-72 claim pending|failed only. Effects not deduplicated: transcribe-call:282-293 action items, 307-314 memories, distributeBrief 550-672 messages/notifications — a `failed` row re-claimed after a late failure re-inserts all. daily-recording-webhook:71-97 still accepts raw-body signature (no time bound); webhookFreshness 900 s for timestamped form; no Daily event ledger (webhookLedger.ts is Stripe-only). REL-05: recordingRow.ts:146-185 awaits fetch and checks res.ok inside waitUntil; timeout treated as dispatched (182).
- Criteria: unique + atomic upsert -> met in code (index deploy not verified); dedupe effects -> not met; stale/raw-body/ledger -> partial (freshness yes; raw-body & ledger no); hand-off awaited & checked -> met (background, status checked); concurrent webhook+sync test -> not met.
- Remaining: (a) reject raw-body signature when `x-webhook-timestamp` absent (behind env flag); delete prior action items for the transcript before insert on re-run (or skip insert if any exist); test webhook‖sync race. (b) Daily event ledger table — none. (c) decide 900 s vs 300 s.
- Tests: dailyRecordingWebhook.test.ts, syncDailyRecordings.test.ts, webhookFreshness.test.ts, recordingSync.test.ts, recordingTranscript.test.ts.

### [P1] Recording consent must be explicit — UX-04 — https://trello.com/c/f8Gtaets
- Status: PARTIAL
- Repo evidence: book-meeting:105 hasExplicitRecordingConsent; create-meeting:110-111 requires recording_enabled===true && consent; StartMeetingDialog.tsx:148 sends consent only when switched on. No consent who/when/text column in migrations (rg record_consent/consented_at in migrations: none). Other room creators not re-read.
- Criteria: server === true -> met; unchecked control -> not re-verified this session (BookingPage not read); consent stored -> not met; tests -> met (recordingConsent.test.ts, meetingClientConsent.test.ts, stageRecordingConsent.test.ts).
- Remaining: (a) none until schema; (b) consent record columns/table — none; (c) consent wording (legal).
- Tests: src/lib/__tests__/recordingConsent.test.ts, meetingClientConsent.test.ts, stageRecordingConsent.test.ts.

### [P1] Separate membership from decision authority — AUX-03 · PROD-04 — https://trello.com/c/1ZCMB1xX
- Status: PARTIAL
- Repo evidence: music_splits "Members update" policy USING is_project_member (20260508141059:96), no column restriction; deal_memos UPDATE policy 20260426020106:43; content_approvals only updated_at trigger seen (20260508135047:132), policy not located. docs/roadmap/exact-version-approval-mvp.md: display-only rule (approvalValidity.ts), "not enforced by the database". removeSubmission client-only (DeliverablesBoard.tsx:776). shareLinkScope.ts exists.
- Criteria: authority defined -> not met; decision fields restricted -> not met; version binding append-only -> not met (display only); removeSubmission server -> not met.
- Remaining: (a) none meaningful client-side. (b) policies/triggers + ScopeVersion — none. (c) Jefferson authority matrix.
- Tests: approvalValidity.test.ts, approvalHardening.test.ts, shareLinkScope.test.ts.

### [P2] Recording controls & honest product promises — UX-03 · UX-05 — https://trello.com/c/ekt0Sfe9
- Status: PARTIAL
- Repo evidence: VideoCallSheet.tsx:516-529 Record button rendered for anyone when `!backstage` (no isHost / recording_enabled check); callCredentials.ts:26 drops `recording_enabled` returned by mint-meeting-token:140. Recordings.tsx:25 "Every call gets recorded", 26 "transcribed and summarized automatically", 165 "Every call, revisited."; CallRecapSheet.tsx:201 "usually takes 1–3 minutes".
- Criteria: server-checked authority + keep recording_enabled -> not met; Record only for authorized -> not met; copy rewritten -> partial; Ethan sign-off -> not verifiable.
- Remaining: (a) add `recordingEnabled` to CallCredentials, pass `canRecord={isHost && recordingEnabled}` to VideoCallSheet; rewrite the copy lines. Tests: CallMediaControls.test.tsx / new VideoCallSheet test. (b) none. (c) Ethan claims sign-off.
- Tests: useLiveRecording.test.ts, RecordingReminder tests.

### [P2] Recordings list & recap states — UX-06 · UX-07 · UX-11 · UX-12 — https://trello.com/c/sgFO4hY0
- Status: PARTIAL
- Repo evidence: Recordings.tsx:81-90,189-199 error state with retry; 101-114 15 s polling (UX-12). CallRecapSheet.tsx:85-91 ignores both query errors → "Recap not found" (192-195) for RLS/no-access/error; 72-118 does not reset t/items on transcriptId change (stale content shown while loading, 188). Skipped-transcript rows show "Couldn't process" (204-208) instead of the skip copy. Recordings.tsx:125 `added` counts every transcript_id without skipped — sync returns transcript_id for re-queued existing rows too (sync-daily-recordings:166) → overcounts "new"; unavailable= skips uncounted; 120 limit 50, no pagination; RecentRecordingsRail.tsx:71-84 ignores error.
- Criteria: distinct states -> partial; surface loader errors -> partial (list yes, recap no); reset on change -> not met; sync summary added/skipped/failed + pagination -> not met; polling -> met.
- Remaining: (a) see Top gaps #2, #8. (b) none. (c) Jefferson state copy.
- Tests: Recordings.test.tsx, loadRecordings.test.ts, recordingState.test.ts.

### Partner links & attribution record — https://trello.com/c/pLmuu3ef
- Status: MISSING (card is in Done)
- Repo evidence: no `/r/` route in src/App.tsx (rg `path="/r/` empty). Related but different: talent manager referrals (20261207110000_talent_referrals_own_insert_only.sql, 20261207120000_referral_link_visits.sql, TalentManager.tsx) and founding-circle referrals (20261209150000).
- Criteria: partner route + code through signup -> not met; attach to company/owner confirm -> not verified/none found; manual code -> not verified; first accepted wins -> not met; exclusions -> not met.
- Remaining: (a) route after schema; (b) schema; (c) depends on AUX-01/02 and Stage 3 terms.
- Tests: referralVisit.test.ts (talent manager visits), foundingCircle referrals.separation.test.ts — not partner attribution.

### [P2/P3] Profile video removal & unsupported "3x" claim — AUX-14 — https://trello.com/c/YmWgsBSB
- Status: PARTIAL (card in Done)
- Repo evidence: VideoIntroSection.tsx:46-49 save checks DB error; 101-106 remove shows success only after save — met. No storage remove on removal (101-106). "3x" copy not found in src/components/profile (rg). Server-side: portfolio bucket 100 MB + MIME allowlist (20251213113954), not 50 MB; client check introVideoUpload.ts:5,15-19.
- Criteria: DB error checked -> met; storage deleted -> not met; MIME+size server-side -> partial (100 MB bucket); accurate states -> met; 3x removed -> met.
- Remaining: (a) `supabase.storage.from("portfolio").remove([path])` after successful save(null) (path from URL), test in VideoIntroUpload.test.tsx. (b) per-path 50 MB storage policy — none. (c) none.
- Tests: src/components/profile/__tests__/VideoIntroUpload.test.tsx.

### [P2/P3] Transactional email truth & preview auth — AUX-05 · AUX-06 — https://trello.com/c/tYuCx7Ac
- Status: PARTIAL (card in Done)
- Repo evidence: _shared/transactionalEmailPolicy.ts:237 status from caller (allowlist only); 159-160 checkInToken format-only regex; caps only on event-registration (151-153) and application-confirmation (200-202), none on new-applicant-notification (210-226) / application-status-update (230-250); 122 service caller allow-all. preview-transactional-email/index.ts:27-29 `replace(/^Bearer\s+/i,'')` accepts raw key.
- Criteria: status from DB -> not met; check-in token vs DB -> not met; caps every branch -> not met; strict Bearer -> not met.
- Remaining: (a) Top gaps #6, #7. (b) none. (c) none.
- Tests: src/lib/__tests__/transactionalEmailPolicy.test.ts.

### [P2] Honest "ready" status & Daily/SQL consistency — REL-06 · REL-07 · REL-08 — https://trello.com/c/iWsZ2xoj
- Status: PARTIAL (card in Done; most criteria unmet)
- Repo evidence: transcribe-call:267-278 ready update result unchecked and written before action items (282-293, error only warned) and distribution. create-meeting:146-168 Daily room created, `if (insErr) throw` with no room delete; 171-176 host participant insert unchecked. book-meeting:150-156 deletes room only on 23505/23P01, other insert errors orphan it. create-video-room returns `call_id: callRow?.id ?? null` (~line 206). accept-room-knock:49 reads pending, 89-105 creates room+meeting, 110-117 update without `.eq('status','pending')`, error unchecked.
- Criteria: every write checked -> not met; ready after essential writes -> not met; room compensation & call_id -> not met; atomic knock -> not met.
- Remaining: (a) Top gaps #3, #4, #5. (b) none. (c) none.
- Tests: transcribeCall.test.ts; none for create-meeting/accept-room-knock.

## Company workflow (Stage 1) and launch checks

What this covers: I read code, migrations and docs in this session. Nothing was checked at runtime or on production. Some migration headers say production runs a legacy backend that cannot receive migrations from this repo (`supabase/migrations/20261106100000_cosign_recipient_authority.sql:3`). So no migration here counts as proof that it is deployed. If I didn't read something, it is marked "not verified".

Cross-cutting fact: there is **no company (organization) boundary in code**. `organizations` / `organization_members` / `projects.org_id` are created in `supabase/migrations/20260912130000_minimal_org_workspace_layer.sql` and are inert. No file in `src/` or `supabase/functions` queries them. The only consumer is the pure, unwired helper `supabase/functions/_shared/orgAccess.ts`, tested in `src/lib/__tests__/orgAccess.test.ts`. Today "Company" means `profiles.account_type = 'company'` on one personal account (`src/hooks/useAccountTone.ts:57-78`).

---

### Workspace switch: the acting company is visible everywhere — https://trello.com/c/yYyAwyY3
- Status: PARTIAL
- Repo evidence: `src/components/AccountSwitcher.tsx:83-113` flips `profiles.account_type` between individual and company. `src/hooks/useAccountTone.ts:83-89` only updates the tone query. `src/components/company/CompanyModeBadge.tsx:5-12` shows a generic "Company mode" badge (used in `src/components/Navbar.tsx:33`).
- Criteria:
  - Switcher lists personal + company workspaces with role, plus Create / Join → **not met**. It is a two-way toggle with no list, no role and no create/join. No org membership is read.
  - Acting company shown in Jobs, messages, Kreto and billing; messages show the human sender → **not met**. The badge says "Company mode", not a company name. No company inbox exists.
  - Keep compatible routes on switch; warn about unsaved edits → **not met**. It always calls `navigate(ROUTES.studio)` (`AccountSwitcher.tsx:102`) and never warns.
  - Clear cached data and re-check server permissions on every protected request → **not met**. No `queryClient.clear/reset` on switch; only `setQueryData` on the tone key (`useAccountTone.ts:85-88`). No server-side workspace exists to re-check.
- Remaining:
  - (a) Code: switch handler that resets user-scoped React Query caches, keeps the current path when it exists in both modes, and runs a dirty-form guard. Show `company_name` in the badge.
  - (b) SQL: everything that makes "company" real: org RLS, membership RPCs, `org_id` use (no migration or paste script exists; the decisions D1–D5 in `docs/roadmap/company-experience-gate-status.md` §4 are still owed).
  - (c) Product decisions D1–D6 (what a company is, roles at launch, billing per company).
- Tests: `src/components/__tests__/AccountSwitcherSettings.test.tsx` (rendering only), `src/lib/__tests__/orgAccess.test.ts` (pure helper). Missing: cache reset on switch, route kept, unsaved-edit warning, two-account org test.

### Post a job: guided brief (Scope → Timing & budget → Review) — https://trello.com/c/HB9qAtqv
- Status: PARTIAL
- Repo evidence: `src/pages/PostOpportunity.tsx` (single long form). Draft autosave to localStorage at `:36-56, 98-100`. Moderation then direct insert at `:230-272`. Validation at `:289-292`. Server caps: `supabase/migrations/20260910170000_opportunity_publish_cap_infra.sql:45-56` sets the live cap to a **999999 placeholder**. `20260912100000_enforce_opportunity_monthly_posting_cap.sql` adds a monthly count cap. Client limits are in `src/lib/subscriptionLimits.ts:55-58`.
- Criteria:
  - 3-step form → **not met** (single form, `step` is only form/sent/error, `:63`).
  - Rights & terms section (usage, revisions, expenses) → **not met** (no such fields).
  - Required-field validation → **not met**. Only company name, email, title and description are required (`:289`). No date, time zone, currency, payment basis or deadline fields exist.
  - Draft autosave → **met** for the client (localStorage). Not saved server-side.
  - Publish checks: acting company + live capacity Free 3 / Pro 20 → **not met**. The company name is free text in `tags` (`:266`). The live cap is 999999 (placeholder). The monthly cap is a different rule.
- Remaining:
  - (a) Code: stepper UI, required-field validation over existing columns, rights block in the description, and a "Live jobs: N of cap" readout on Review.
  - (b) SQL: columns for dates/time zone/currency/payment basis/deadline/rights, and set `get_opportunity_publish_cap` to 3/20 by tier. No migration exists. Whether the two cap migrations are applied in production: not verified.
  - (c) Confirm the Free 3 / Pro 20 numbers, and whether the monthly cap stays.
- Tests: `src/pages/__tests__/PostOpportunity.defaultType.test.tsx`, `src/lib/__tests__/opportunityPostError.test.ts`, `src/lib/__tests__/publicSearchOpportunityPost.test.ts`. Missing: validation, steps, capacity readout, SQL cap test.

### Applicant review pipeline: every applicant reviewable on Free — https://trello.com/c/howikwoY
- Status: PARTIAL
- Repo evidence: `src/pages/OpportunityDashboard.tsx` (statuses `pending/shortlisted/accepted/rejected`, `:58`). Pipeline board at `src/components/opportunity/ApplicantPipeline.tsx:52-55` (Applied / Shortlisted / Hired / Rejected). Accept goes to RPC `accept_application_and_create_studio` (`supabase/migrations/20260913140000_create_engagements_table.sql:101-205`).
- Criteria:
  - Pipeline New → Shortlisted → Talking → Offer sent; Accepted & Closed as separate views → **not met**. There is no Talking or Offer sent stage. The board view is **Pro-only** (`OpportunityDashboard.tsx:708`, `viewMode === 'pipeline' && isPro`). The list tabs have no Rejected/Closed view (`:715-755`). No Job details / Conversations / Activity tabs.
  - Private hiring notes scoped to the hiring team → **not met**. The only notes column is the applicant's own `applications.application_notes` (`20251001050214_*.sql:41`).
  - Rejection message reviewed before sending → **not met**. "Reject" (`:1030`) updates the status, then fires an RPC notification, email and push straight away (`:422-446`). The same happens when a card is dragged to Rejected.
  - Shortlisting never sends an offer; no unlock fee → **partly met**. Shortlist does not create an offer, but it immediately notifies the applicant (`:441-446`). "Accept" creates the Studio and adds the applicant as an accepted collaborator in one step, with **no offer the talent can accept**. I found no unlock fee. Opaque "Perfect Match" score badges and an automatic AI ranking for Pro exist (`:298-304, 452-458`).
- Remaining:
  - (a) Code: rejection review dialog, remove the Pro gate on the board, add Rejected/Closed views, replace score badges with evidence reasons.
  - (b) SQL: Talking / Offer sent statuses (the `applications` status constraint is not verified), plus an `application_private_notes` table with hiring-team RLS. No migration exists.
  - (c) Rejection wording.
- Tests: none for OpportunityDashboard or ApplicantPipeline (searched `__tests__`). Missing: everything above.

### Engagement proposal & two-sided acceptance — https://trello.com/c/JubCPrxu
- Status: MISSING
- Repo evidence: no proposal, offer or terms object. Searched `propose engagement|engagement_offer|accept terms|request changes` in `src` and `supabase`: only deliverable "Request changes" matched. Acceptance is one-sided: the poster calls `accept_application_and_create_studio`, which creates the project, the `engagements` row (`mode/status` only) and the collaborator row (`20260913140000_*.sql:137-171`). `engagements` has no fee, usage or payment-terms columns (`:17-37`). There is a separate payment-truth display: `src/lib/ledgerStatus.ts:7-29` (provider_confirmed vs recorded_by_issuer).
- Criteria:
  - Propose engagement form → **not met**.
  - Talent view: Request changes / Accept terms → **not met**.
  - On acceptance, create a Studio with the agreed brief → **not met**. The Studio is created on the poster's accept, and its brief is only "Project created from opportunity: <title>" (`:139-142`).
  - Separate states: agreement, completion, payment, credit → **partly met** (payment display only, `ledgerStatus.ts`). No agreement state.
- Remaining:
  - (a) Code: UI and an edge function once the schema exists. The pure state-machine plus tests can be written now.
  - (b) SQL: an `engagement_terms` / `engagement_offers` table with versioning and RLS, plus an RPC that creates the Studio only after the talent accepts. None exists. PROD-01/02/03/05 are open per `docs/roadmap/gate-audit-company-experience-execution-matrix.md` rows 3, 14.
  - (c) Legal: whether accepted terms are a contract. Payment-terms wording.
- Tests: none. Missing: all.

### Studio: company-scoped projects, free guests & versioned approvals — https://trello.com/c/zF8gr9Q8
- Status: PARTIAL
- Repo evidence: `src/pages/ThriveDesk.tsx`. Sidebar `src/components/project/StudioSidebar.tsx:12-13` has Overview / Brief / Tasks / Files / Approvals / Snapshot / Chat / Schedule / Crew / More. Approvals are display-only time comparisons (`src/lib/approvalValidity.ts:4-11`, `docs/roadmap/exact-version-approval-mvp.md`). Project access: `supabase/functions/_shared/projectAccess.ts` (accepted collaborators only).
- Criteria:
  - Company-scoped Studio; guests see only assigned work → **not met** for company scope (`projects.org_id` unused). The guest side depends on SEC-02 / `20261009090200_*`, whose deployment is not verified.
  - Accepted terms become the brief with version history → **not met** (there are no terms. ScopeVersion is absent per `docs/roadmap/canonical-product-and-permission-map.md`).
  - Approvals name asset + version → **not met** (`deliverable_versions` has no writer, the `version` column is always 1).
  - Project tabs Brief / Tasks / Files / Approvals / Team / More → **largely met** (`StudioSidebar.tsx:12-13`). "Team" is labelled "Crew".
  - Active Studio limits Free 1 / Pro 10 → **not met**. `activeProjects: 1` is declared (`subscriptionLimits.ts:44`) but no `useFeatureGate("activeProjects")` exists, and there is no SQL limit. The Approvals tab is wrapped in a localStorage FreeTierGate that shows an upsell on Free (`src/components/project/DeskTabContent.tsx:187`), and nothing increments `approvalRequests`.
- Remaining:
  - (a) Code: remove the Approvals upsell gate; rename Crew to Team if wanted.
  - (b) SQL: org scoping, a version-bound approval (M2 in `docs/roadmap/schema-impact-report.md`, not applied), and an active-Studio count trigger. None exist as migrations.
  - (c) Confirm the 1 / 10 limits.
- Tests: `src/lib/__tests__/approvalValidity.test.ts`. Missing: guest scoping, limits, version binding.

### Mobile: the moments that can't wait — https://trello.com/c/UBSDF0Ra
- Status: PARTIAL
- Repo evidence: the mounted nav is `src/components/nav/KretopiaBottomNav.tsx` (`src/App.tsx:22,316`). Company items at `:26-32` are Studios / Gigs / Hire / Match / Pay. `src/components/BottomNav.tsx` is dead code (not imported anywhere). Invitation notification text: `src/components/project/InviteToProjectDialog.tsx:169`.
- Criteria:
  - Bottom nav Home / Jobs / Studio / Inbox / More → **not met** (no Home, Inbox or More for companies).
  - New-applicant card → open application → **not verified** (no dedicated card found).
  - Project-invitation review ("this project only, no paid seat required") → **not met** (that copy is not found).
  - Accessible labels and touch targets → **partly met** (`aria-label`, `min-h-[48px]` in the nav). Not audited app-wide.
- Remaining:
  - (a) Code: company nav items, invitation review screen copy, applicant card.
  - (b) SQL: none.
  - (c) Accessibility audit sign-off.
- Tests: `src/components/nav/__tests__/KretopiaBottomNav.test.tsx`. Missing: company nav items, invitation screen.

### [Stretch] Events as multi-role projects — https://trello.com/c/84p2SzfM
- Status: BLOCKED_EXTERNAL (Ethan's scope call). The code is mostly missing.
- Repo evidence: an event becomes a Studio via `src/lib/createEventStudio.ts:22-40` (`workspace_type='event'`, trigger links `creative_jams.project_id`). Crew view at `/studio/:projectId/crew` (`src/App.tsx:479`). There is no role-job ↔ Studio link (`opportunities` has no project_id in the migrations searched).
- Criteria:
  - Decision → **not met** (human).
  - Roles board with per-role status → **not met**.
  - One role job per role feeding one Studio; private crew scopes → **not met**.
  - Optional Stages event link → **partly met** (event ↔ project link exists).
- Remaining:
  - (a) Code: roles board UI after the schema exists.
  - (b) SQL: `opportunities.project_id` / event_role table. None exists.
  - (c) Ethan: Stage 1 or Later.
- Tests: none found for multi-role. Missing: all.

### ✅ Check: Switch & revocation — https://trello.com/c/H8OP5h1s
- Status: MISSING (no evidence; the prerequisites do not exist)
- Repo evidence: no company data scope to load. Revocation for meetings is partly in code (`supabase/functions/_shared/meetingParticipantAccess.ts`), but the matrix row 4 says link-derived enrolment persists and the SQL half (M-C/M-D) is open. Deployment not verified.
- Criteria:
  - Switching loads only that company's data → **not met** (there is no company scope, and no cache reset, see card 1).
  - Removed member loses access on the next request → **not verifiable** (there are no members).
  - Revoked link stops working, including link-derived enrolments → **not met** per matrix row 4. Not verified in production.
  - Repeatable test + result recorded → **not met**.
- Remaining:
  - (a) Code: switch cache reset and a test.
  - (b) SQL: M-C/M-D meeting membership plus org RLS. Proposals only; no paste script found.
  - (c) Run a two-account test on staging.
- Tests: `meetingParticipantAccess` tests (referenced in the matrix). Missing: switch and revocation e2e.

### ✅ Check: AI & messaging — https://trello.com/c/qoAzLulu
- Status: MISSING
- Repo evidence: Kreto is per user (`supabase/functions/_shared/copilotContext.ts`, money as counts). `match_copilot_memories` takes a caller-supplied `p_user_id` (`20260504115911_*.sql:56-81`). It is called only from service-role functions (`thrive-ai-chat/index.ts:471`), and EXECUTE was revoked in `20261009090000_*` (applied state not verified). The brief audience: `supabase/functions/transcribe-call/index.ts:547-608` posts the full recap into the whole Circle chat and notifies everyone ever listed in `participants`, with no current-membership check.
- Criteria:
  - Kreto shows acting company and sources → **not met** (no company).
  - Each action shows cost and remaining allowance → **not verified** (none found in `src/pages/KretoTab.tsx`).
  - Review before send → **partly met** (approval binding in `executionGuard` tests). Not mapped for every sender.
  - No cross-company data → **not verifiable** (no company).
- Remaining:
  - (a) Code: SEC-11 audience filter in `transcribe-call`, and a cost/allowance readout.
  - (b) SQL: grants on memory RPCs (migration exists, applied state not verified).
  - (c) Kreto pricing per action.
- Tests: `src/lib/__tests__/executionGuard.test.ts`, `agentDmBinding.test.ts`, `kretoContext.test.ts`. Missing: transcribe-call audience test, company-scope test.

### ✅ Check: Record & publication (in Done) — https://trello.com/c/xFaL33TS
- Status: PARTIAL
- Repo evidence: co-sign recipient authority is in `supabase/migrations/20261106100000_cosign_recipient_authority.sql` + `20261106130000_*`, both marked "PREPARED FOR REVIEW, NOT APPLIED" (`:3`). Credit status mapping in `src/lib/passport/creditRewards.ts:10`. Dispute pages are `src/pages/DisputeCredit.tsx` and `DisputeManage.tsx`.
- Criteria:
  - Only authorized confirmers → **met in an unapplied migration**. Production not verified.
  - Evidence and version history → **not verified** (no history table found).
  - Disputes / revoked show explicit states → **partly met** (disputed exists; revoked not found for credits).
  - Publication requires consent → **not met for credits**. Consent-to-publish exists only for booking reviews (`20261206130000_booking_trust.sql:17-22`).
- Remaining:
  - (a) Code: UI for revoked state.
  - (b) SQL: apply the co-sign migrations (paste needed), plus a credit history table and a publication-consent column.
  - (c) Record pass/fail evidence.
- Tests: none found for co-sign authority in `src`. Missing: SQL tests and an evidence record.

### Company Overview: a list of decisions, not vanity metrics (in Done) — https://trello.com/c/eDVpZ1yF
- Status: PARTIAL
- Repo evidence: the company home is `src/pages/BrandWorkHome.tsx:4`, which renders `CreatorWorkHome company` plus the action links `src/components/company/CompanyWorkspaceActions.tsx:10-18`. Today has `src/components/today/ModeEntryStrip.tsx`. `src/components/dashboard/CompanyHiringDashboard.tsx` has counters but is **imported nowhere**. It is also buggy: `activeJobs` counts `status === 'open'` (`:54`) while posts are inserted as `'active'` (`PostOpportunity.tsx:263`), and applications are limited to 10 globally *before* filtering to the company's jobs (`:41-47`).
- Criteria:
  - Counters for live jobs, applicants to review, active Studios → **not met** (none mounted).
  - Next-actions list → **not met**.
  - Empty state "Post your first job" / "Start a project" → **partly met** (action links exist; not a true empty state).
  - Quiet usage indicator → **not verified**.
- Remaining:
  - (a) Code: a mounted overview with correct queries and next actions.
  - (b) SQL: none needed for the owner-scoped version.
  - (c) none.
- Tests: `src/components/company/__tests__/CompanyWorkspaceActions.test.tsx`. Missing: overview counters and next actions.

### 🎬 Demo storyboard: Harbour House hires Maya Chen (in Done) — https://trello.com/c/2g8whngn
- Status: MISSING (in the repo)
- Repo evidence: no seed data or script. "Harbour House" / "Maya Chen" appear only in test fixtures and email templates (`src/components/project/studio/__tests__/StudioPulse.test.tsx`, `supabase/functions/_shared/transactional-email-templates/credit-chain-invite.tsx`).
- Criteria:
  - Storyboard frames → **not verifiable** from the repo.
  - Seed labelled fictional data → **not met** (no seed).
  - Narration script → **not verifiable**.
  - Rehearsal + fallback video → **not verifiable**.
  - Sign-off → **not verifiable**.
- Remaining:
  - (a) Code: a labelled demo seed script (dry-run only).
  - (b) SQL: seeding staging (human-run).
  - (c) Ethan's sign-off, and the rehearsal. The flow itself cannot pass because cards 2-5 are partial or missing.
- Tests: none.

### Public company profile: Overview / Work / Opportunities / About (in Done) — https://trello.com/c/nhVI0y2a
- Status: PARTIAL
- Repo evidence: `src/components/profile/CompanyProfileView.tsx`. Tabs are About / Opportunities / Reviews / Perks (`:191-230`). Average rating at `:246`, star ratings at `:403-425`. Team members come from the company-set `team_member_ids` (`:129-136`, public fields only). A placeholder `avgResponseDays: talentsHired > 0 ? 2 : 0` is at `:125`.
- Criteria:
  - Header with real-openings CTA and Domain-confirmed explainer → **not met** for the explainer (no "Domain confirmed" anywhere in `src`).
  - Overview & Opportunities with honest empty states, filter without signup → **partly met** (Opportunities tab, active only). No Overview tab, no filter.
  - Work tab separating self-reported / confirmed / disputed → **not met** (no Work tab).
  - About with opt-in team, no personal emails → **partly met**. No emails are selected, but team membership is not member opt-in.
  - Private notes never public → **met by construction** (there are no private notes).
  - "No public star ratings" → **violated** (`:246, 403-425`).
- Remaining:
  - (a) Code: remove ratings and Reviews, add Overview and Work tabs from existing credits, remove the placeholder stat.
  - (b) SQL: member opt-in flag and domain verification. None exists.
  - (c) The domain verification method.
- Tests: none for CompanyProfileView. Missing: no-ratings test, Work tab separation.

### Signup: three entry paths + two-screen company setup (in Done) — https://trello.com/c/yLAY95Iq
- Status: PARTIAL
- Repo evidence: `src/pages/CompanyOnboarding.tsx:22-25`, two steps: Company Info, then Details & Goals. The goal is saved to `primary_intents` (`:124-148`).
- Criteria:
  - "Hire for a company" path → **not met** (that string is not found in `src`).
  - Two setup screens → **met** (`:22-25`). Screen 2 is goals, not the hire / run / explore choice exactly.
  - Duplicate check + request to join; domain suggests only → **not met**.
  - Teammate invitations with role and scope → **not met** (no org members).
  - Referral survives sign-in and attaches to the company → **not met** (`src/lib/referralVisit.ts` is per visit and per user).
  - Gmail legitimacy path + owner attestation → **not met**.
- Remaining:
  - (a) Code: the entry-path CTA and an attestation checkbox (client only is weak).
  - (b) SQL: org create/join RPCs, a duplicate index, invitation tokens, `organizations.referral_code`. None exist.
  - (c) Legitimacy review process.
- Tests: `src/pages/__tests__/CompanyOnboarding.test.tsx`, `src/lib/__tests__/onboardingDeadEnds.test.ts`. Missing: the entry paths, dedupe and invitations.

### Find talent (Scout): free discovery with honest matches (in Done) — https://trello.com/c/p1rz17u6
- Status: PARTIAL
- Repo evidence: `src/pages/TalentFinder.tsx`. Criteria-based matching with no percentage shown (`:315`). Shortlist upsert at `:113-126`.
- Criteria:
  - Skill + location search → **met** (per the TalentFinder code and test).
  - Evidence-based cards → **met** per the card comment and test `src/pages/__tests__/TalentFinder.test.tsx`. Not re-verified line by line.
  - Outbound invite counter Free 5/month → **not met** (no code anywhere).
  - No opaque scores → **met in TalentFinder**, **violated in applicant review** (`OpportunityDashboard.tsx:452-458`).
- Remaining:
  - (a) Code: remove scores in OpportunityDashboard.
  - (b) SQL: an invite counter table and an RPC, counted per distinct profile. None exists.
  - (c) Deploy `kreto-structure-need` to production (human).
- Tests: `src/pages/__tests__/TalentFinder.test.tsx`. Missing: invite counter.

### ✅ Check: Complete Free loop (in Done) — https://trello.com/c/HkBPS7TE
- Status: BROKEN (the loop cannot be completed as specified)
- Repo evidence: there is no talent-side acceptance of terms (card 4). Accept creates the Studio directly (`20260913140000_*.sql:137-171`). The pipeline board is Pro-only (`OpportunityDashboard.tsx:708`). The Approvals tab shows an upsell on Free (`DeskTabContent.tsx:187`). No recorded evidence exists in the repo.
- Criteria:
  - Full flow on Free → **not met** (the "agree" step is missing).
  - No access leaks at each step → **not verified** (no two-account test).
  - No payment required → **partly met** (the gates are localStorage-only, so they don't hard-block, but they show upsells).
  - Evidence recorded → **not met**.
- Remaining:
  - (a) Code: remove the Free gates on the pipeline and Approvals; build card 4's UI.
  - (b) SQL: card 4's schema.
  - (c) Run and record the test.
- Tests: none end-to-end.

---

## Plans, billing, Kreto in company context and referrals

Repo: /dev-server at HEAD f2ac03239 (read-only). Everything below comes from reading code in this session. A migration or paste file in the repo does NOT mean it is applied in production. Production state was not checked.

Cross-cutting facts (reused in every card):
- F1 Premium is switched off: `PREMIUM_ENFORCED = false` in src/lib/premiumSwitch.ts:16 and supabase/functions/_shared/premiumSwitch.ts:35. While it is off, `hasProAccess`/`getMonthlyCapForFeature` return "unlocked" (src/lib/subscriptionConfig.ts:252-263, src/lib/subscriptionLimits.ts:109, :374).
- F2 Billing is per USER, not per company. It is stored in `profiles.subscription_tier/status` (check-subscription/index.ts:79-83, 208-213; _shared/paddleEntitlements.ts:38-47). Execution matrix row 30 says the same: "Company Money / billing … ABSENT" (docs/roadmap/gate-audit-company-experience-execution-matrix.md:66).
- F3 There are no Free Company / Company Pro / $99 products. The company products are "Brand Pro" $59 and "Brand Enterprise" $129, each with a yearly price and `trialDays: 7` (src/lib/subscriptionConfig.ts:53-78).
- F4 The Stripe checkout adds `trial_period_days: 7` for new subscribers (supabase/functions/create-checkout/index.ts:94-99). With Stripe Checkout in subscription mode, the card is collected and charged when the trial ends, unless the code sets otherwise, and it does not. So trials auto-bill.
- F5 The organization layer is inert. `organizations`/`organization_members` come from supabase/migrations/20260912130000_minimal_org_workspace_layer.sql. `_shared/orgAccess.ts` is imported only by its test (src/lib/__tests__/orgAccess.test.ts). The owed decisions D1–D6 are in docs/roadmap/company-experience-gate-status.md:44-53.
- F6 AI quotas are per user and per DAY (atomic since supabase/migrations/20261028120000_atomic_ai_quota_consume.sql:1-25, not verified as applied). There is no monthly company-pooled pool.
- F7 `resolveEntitlement` (with grace period) in supabase/functions/_shared/krepay/entitlements.ts:43-60 is used only by its test (src/lib/__tests__/krepay/entitlements.test.ts). No function calls it.

---

### 30-day Pro evaluation (no card) & downgrade that protects work — https://trello.com/c/sXNqFjLO
- Status: MISSING
- Repo evidence: no company trial exists. Related code: Stripe 7-day card trial (create-checkout/index.ts:94-99, F4). `ProTrialBanner` returns null (src/components/profile/ProTrialBanner.tsx:1-5). A reusable no-card, once-ever 30-day trial pattern exists for the **booking** workspace only: supabase/migrations/20261206160000_booking_trust_plans_kreto.sql:113-160 (REVIEW FILE, not applied) and src/components/booking/studio/StudioPlan.tsx:21-50. Downgrade copy: src/lib/billingStatus.ts:17-31.
- Criteria:
  - One evaluation per legitimate company, no card, started when work is ready -> not met (no company entity, F5; the existing trial is 7 days with a card, F4)
  - Single trial pool 3 seats / 10 Studios / 50 invites / 100 text actions -> not met
  - Trial entry & trial-end screens -> not met
  - Never auto-bill at trial end -> not met (F4: the opposite is implemented)
  - Downgrade keeps records/read/export/conversations, blocks only new activity above Free -> not met as a rule. The copy says "work and data stay" (billingStatus.ts:27-28) but no limit engine exists to "block only new activity" (F1).
- Remaining work: (a) a pure `companyTrial` state machine (not_started → active → ended, ends_at = start + 30d, one pool with no reset) plus tests; remove `trial_period_days` from the Stripe checkout, or set `payment_method_collection: 'if_required'` + `trial_settings.end_behavior.missing_payment_method: 'cancel'`; entry/end screens. (b) company trial table + `start_company_trial` RPC modelled on booking_start_trial (none exists for companies; it needs the org migration first). (c) what a "legitimate company" means (anti-abuse rule); D1/D6.
- Tests: none for the company trial. paddleBilling.test.ts:126 covers Paddle "trialing" only.

### Pro sourcing: advanced filters, saved searches, shared lists & hiring notes — https://trello.com/c/vrUqMJyd
- Status: PARTIAL
- Repo evidence: saved searches exist for every user, with no Pro gate: `saved_creator_searches` in src/components/discover/BrowseCreators.tsx:52-58, 129-135, 343-366. Filters are role/location/skill/verified/minRating only (BrowseCreators.tsx:60-70). Shortlists are per user: `talent_shortlist` keyed on `company_user_id` (supabase/migrations/20260326215352_…sql:3-41) with a `notes` column. `talent_shortlists`/`_items` are owner-only "private by design" (20260426135409_…sql:2-60). TalentFinder reads `talent_shortlist` by `company_user_id = user.id` (src/pages/TalentFinder.tsx:64-65, 117-122).
- Criteria:
  - Reliable data for rate, availability freshness, tools, confirmed roles -> not met (no such filters)
  - Advanced filters UI, Pro-gated -> not met (basic filters, no gate)
  - Saved searches -> met functionally, but not Pro-gated
  - Shared talent lists + hiring notes scoped to the hiring team -> not met (owner-only RLS, no team)
  - 50 outbound invites / month counter -> not met (no invite counter anywhere)
- Remaining work: (a) filter UI for rate/availability/tools/confirmed roles, using fields that already exist (needs a data-quality check first); an invite counter component. (b) team-scoped shortlist/notes policies (they depend on organization_members) and an invite usage table plus an atomic RPC. No paste file exists. (c) which filters are "trustworthy enough to sell".
- Tests: none found for saved searches or shortlists. Missing: Pro gate, team sharing, invite counting.

### 3 internal seats & assigned hiring-team access — https://trello.com/c/ZbMfPsY5
- Status: MISSING
- Repo evidence: orgAccess.ts (pure, 21 tests, unused; F5). `organization_members.role in (owner, admin, member)` is in 20260912130000. No seat count, no members screen, no invite/remove route.
- Criteria: seat count enforced server-side -> not met; members screen -> not met; owner-only management -> rule encoded in `decideOrgAccess` (company-experience-gate-status.md:31) but wired to nothing, so not met; removal revokes access immediately -> encoded (404 for a removed member) but unwired, so not met.
- Remaining work: (a) a `company-members` edge function (invite/remove) that calls decideOrgAccess, plus tests; the members screen. (b) RLS for organizations/organization_members, a seat-limit trigger, and an assigned-scope table. Only the inert migration exists. (c) D1–D4.
- Tests: src/lib/__tests__/orgAccess.test.ts. Missing: seat limit, guest-doesn't-count, two-account revoke test.

### Validate Kreto unit cost (≤ $5 per company-month) — go/no-go — https://trello.com/c/9c71O8dN
- Status: BLOCKED_EXTERNAL
- Repo evidence: provider usage tracking exists (src/lib/__tests__/providerUsage.test.ts). No benchmark harness or cost report for draft-brief / explain-shortlist / summarize-project was found.
- Criteria: benchmark -> not met; retry rate/quality -> not met; average cost vs $0.05 -> not met; go/no-go -> human.
- Remaining work: (a) a scripted benchmark (scripts/) that calls extract-brief / kreto-structure-need with maximal context and records tokens and retries. (b) none. (c) Ethan's decision, plus API credentials for the runs.
- Tests: none.

### Pricing page & launch-offer copy — https://trello.com/c/YecCJsIf
- Status: PARTIAL (the Trello comment "no /pricing route" is wrong)
- Repo evidence: a public `/pricing` route exists (src/App.tsx:441, `<Subscription publicPricing />`), so pricing is visible before signup. The company tab shows "Company Access" / "Team & Organisation Access", both "Pricing by enquiry" (src/components/pricing/pricingContent.ts:40-53; src/pages/Subscription.tsx:294-308). The creative tab has a yearly toggle (Subscription.tsx:284-288) and yearly FAQ (pricingContent.ts:78).
- Criteria:
  - Free vs Pro cards with exact entitlements -> not met
  - Tested features only, no annual plan, no auto trial charge, "Larger teams: discuss requirements" -> not met (yearly plans F3; 7-day auto-billing trial F4). "Discuss Team Requirements" CTA exists (pricingContent.ts:51), which is close.
  - Kreto footnote after the cost gate -> not met (blocked by the cost card)
  - Pricing visible before signup -> met (App.tsx:441)
- Remaining work: (a) a Free Company / Company Pro card pair in pricingContent.ts behind a flag, plus a copy-lint test ("Pro never buys a badge", no "yearly" for company). (b) none. (c) final copy and Ethan's sign-off.
- Tests: no pricing page test found for company copy.

### Commission ledger: 20% of collected revenue, 45-day hold, 12 months — https://trello.com/c/0PAtFXPu
- Status: MISSING (building blocks only)
- Repo evidence: KrePay double-entry ledger plus Paddle subscription revenue, refund and chargeback reconciliation: supabase/migrations/20261203130000_krepay_ledger_foundation.sql:1-25, 20261203180000/190000/210000/220000 (all say "REVIEW FILE: not applied anywhere"). Shadow recording in _shared/paddleWebhook.ts:13,56 → _shared/krepay/recordSubscription.ts. `splitPayment` has recruiterCommissionBps and self-referral blocking (_shared/krepay/commissions.ts:10-60). This is the talent-manager **milestone** commission and not subscription referral: docs/security/MANAGER_V2_PASTE.sql:1-40, 144-217 (DRAFT, not applied). The legacy `referral_commissions` is 10% on milestones (docs/ux/AUDIT_2026-12-10.md:73).
- Criteria: ledger with net base -> not met (the net-revenue building blocks exist only as review files); 45-day hold -> not met; 12-month window -> not met; refund/chargeback reversals for commissions -> not met (they exist for revenue only, in review files); Ethan's sign-off -> human.
- Remaining work: (a) a pure `referralCommission.ts` (net base = collected − tax − discount − credits − refunds − chargebacks; eligible_at = collected_at + 45d; window = first_paid_invoice + 12 calendar months, with no restart) plus tests. Nothing else is possible until (b). (b) `partner_attributions` + `referral_commission_ledger` tables (append-only, reversals), applied after the krepay review files. None exists. (c) terms sign-off; AUX-01/02 authority decision.
- Tests: krepay ledger tests exist under src/lib/__tests__/krepay/. No referral commission tests.

### Partner dashboard (pilot) — https://trello.com/c/Ff17GFru
- Status: PARTIAL (the wrong model exists)
- Repo evidence: `/ambassador` (src/App.tsx:474; src/pages/Ambassador.tsx). It has a link plus Copy (Ambassador.tsx:112-118) and signup counts from `get_ambassador_referral_stats` (supabase/migrations/20260502234214_…sql:1-45), which returns referred people's first names and signup dates. Its TIERS reward **signups** with ThriveCoins, Pro months and a 5% revshare (Ambassador.tsx:27-32). That contradicts "no reward for registrations".
- Criteria: link + copy -> met; KPIs accepted leads / paying companies / pending reward -> not met (signups only); recent referrals table with attribution and reward status -> not met; partner-scoped own data -> met for counts (SECURITY DEFINER keyed on auth.uid()); never expose budgets/applicants/projects/contacts -> met in the RPC, which exposes first name + signup date only. Whether first names are "consented company identity" is not verified.
- Remaining work: (a) remove or flag off the signup-reward TIERS copy; a dashboard view model for the new KPIs (once the ledger exists). (b) partner-scoped ledger/attribution read RPC. (c) consent wording.
- Tests: none for Ambassador.tsx found. Missing: no-registration-reward copy test.

### Recruit 2 referral partners & sign the pilot terms — https://trello.com/c/oHsENH7R
- Status: BLOCKED_EXTERNAL
- Repo evidence: n/a. The ambassador application/approval flow exists (Ambassador.tsx:82-110; mint trigger 20260502231733_…sql:85-119) but has no per-partner cap of 10 accepted companies or a 90-day window.
- Criteria: terms draft / select partners / cap / invite-only kick-off -> not verifiable from the repo (human). Cap enforcement -> not met in code.
- Remaining work: (a) none until the ledger exists. (b) a cap check in the attribution RPC. (c) everything else.
- Tests: none.

### Monthly reconciliation & first payout — https://trello.com/c/HpraTgFJ
- Status: MISSING
- Repo evidence: revenue-side reconciliation functions exist as review files (20261203180000…220000). There is no invoice ↔ commission ledger ↔ payout report.
- Criteria: reconciliation report -> not met; refund/chargeback reversals end-to-end -> not met (for commissions); first payout -> human; payout process doc -> not met.
- Remaining work: (a) a report script/pure function once the ledger exists. (b) the ledger and the krepay review files. (c) payout execution and documentation.
- Tests: none.

### ✅ Check: Referral ledger — https://trello.com/c/O0jhKnuD
- Status: MISSING
- Repo evidence: the only duplicate/self-referral checks are in Founding Circle (`fc__identity_key`, `fc_record_referral` in 20261209150000_founding_circle_referrals.sql:44-93) and in krepay `splitPayment`. Ambassador attribution is client-written: `referred_by_ambassador` is deliberately left client-writable (20260904150000_lock_profiles_privileged_columns.sql:24-30) and set from the browser (src/lib/ambassadorAttribution.ts:66-101). Self-referral is possible (see Top gap 3).
- Criteria: duplicates/ineligible rejected -> not met; invoice → hold → payout reconcile -> not met; refund reverses commission -> not met; sign-off -> human.
- Remaining work: as for the ledger card.
- Tests: none.

### Paid pilot: 20 companies in Bali & the Caribbean — https://trello.com/c/ZGSvPLDr
- Status: BLOCKED_EXTERNAL
- Repo evidence: n/a. Objection logging has no code.
- Criteria: all four -> not verifiable from the repo.
- Remaining work: (a) optionally an "objection" field in admin CRM. (b) none. (c) all.
- Tests: n/a.

### Pilot gates & weekly → 30 / 60 / 90-day review — https://trello.com/c/o6F4pymP
- Status: MISSING (instrumentation) / BLOCKED_EXTERNAL (reviews)
- Repo evidence: booking metrics exist only for booking (20261206170000_booking_metrics.sql). No company activation/conversion/renewal/repeat-work metrics were found.
- Criteria: instrument metrics -> not met; weekly / 30-60-90 reviews / founder-assisted flag -> human.
- Remaining work: (a) pure metric definitions plus tests (activation = published real brief or a started engagement). (b) a read-only metrics view. (c) review ritual.
- Tests: none.

### 🧊 Later — evidence-led expansion (parked) — https://trello.com/c/D98PaTcu
- Status: PARTIAL as a parking rule; the repo does not respect it
- Repo evidence: some parked items are already built or being built. Service booking: migrations 20261206100000…170000 (review files) and src/components/booking/*. Annual plans are live in config (F3). Ticketing: checkout-event-tickets, checkout-stage-ticket. "Autonomous Project Agent" and "Multi-seat team access" are advertised in CREATOR_PRO_FEATURES (src/lib/subscriptionConfig.ts:150-176).
- Criteria: none (a parking card). Contradiction noted: parked scope is shipped or advertised.
- Remaining work: (c) Ethan decides whether booking, ticketing and annual plans move out or get hidden. (a) remove the advertised "Autonomous" and "Multi-seat" lines if they stay parked.
- Tests: n/a.

### Billing: checkout, cancellation & payment failure ($99 / month) — https://trello.com/c/nEwPC1KM
- Status: PARTIAL (the three ticked items are over-claimed)
- Repo evidence: Stripe checkout (create-checkout/index.ts:16-120); Paddle checkout and webhook (_shared/paddleCheckout.ts, _shared/paddleEntitlements.ts:93-183, paddle-webhook); customer portal (Subscription.tsx:180, 268); status copy (billingStatus.ts:17-31); subscription columns locked from clients (20260904150000_lock_profiles_privileged_columns.sql; PADDLE_BILLING_LEGACY_PASTE.sql:11). There is **no Stripe subscription webhook**: no `customer.subscription.*` / `invoice.payment_failed` handler (searched supabase/functions). Stripe state is reconciled only when the client calls check-subscription.
- Criteria:
  - Stripe product $99/month per company + tax, no annual -> not met (F3)
  - [ticked] owner-only checkout & cancellation -> not met as specified. Each user buys for themselves; there is no company owner (F2, F5).
  - Retry/grace policy -> not met (human); `graceEndsAt` is modelled but unused (F7)
  - [ticked] past-due state that never deletes work -> partial. Paddle records past_due (paddleEntitlements.ts:105-121). The Stripe path in check-subscription only lists `active`/`trialing` subs (check-subscription/index.ts:145-151). A past_due Stripe sub is either downgraded to `free/none` (lines 167-171) or, when the profile still says active, kept on the paid tier indefinitely (lines 155-164; see Top gap 1).
  - [ticked] billing & usage page in Settings -> partial. Settings has a Billing card with two links (src/pages/Settings.tsx:526-545) and no usage.
- Remaining work: (a) fix check-subscription status handling; a Stripe subscription webhook (signature + event ledger) or a Paddle-only decision; a usage section. (b) company billing columns once the org exists; `grace_ends_at`. (c) Stripe vs Paddle, tax, grace policy, $99 product creation (credentials).
- Tests: src/lib/__tests__/paddleBilling.test.ts, billingStatus.test.ts, checkoutReturn.test.ts, subscriptionSession.test.ts, premiumSwitch.test.ts. Missing: check-subscription past_due/canceled tests.

### Company & membership data model (organization scoping) — PROD-07 — https://trello.com/c/fJiZB5PP
- Status: BLOCKED_EXTERNAL (D1–D6) with a code stub
- Repo evidence: F5. projects.org_id is excluded from the client grant (20260913100000_exclude_org_id_from_projects_grant.sql). No later org migration (the migration list was searched for org/company/member).
- Criteria: activate orgs + memberships -> not met; organization_id on every private company object -> not met; status-aware RLS -> not met; person-linked contributions -> not met as a model (credits stay per user by default); external buyer + creative cycle with no leaks -> not met.
- Remaining work: (a) wire decideOrgAccess into a first read-only route behind a flag, plus tests. (b) org RLS migration (none exists beyond the inert one). (c) D1–D6.
- Tests: orgAccess.test.ts. Missing: two-account RLS tests.

### Company profile editor: explicit publication & verification drawer — https://trello.com/c/Bkz0vUf9
- Status: MISSING (a basic editor exists)
- Repo evidence: src/components/profile/CompanyProfileEditDialog.tsx (272 lines). It edits fields and gallery previews (lines 30-70, 177-181), with no draft/preview/publish and no module toggles. Brand credit verification exists separately (src/pages/BrandVerify.tsx:22-25 → supabase/functions/verify-brand-credit).
- Criteria: draft → preview → publish -> not met; module toggles -> not met; verification facts stored separately -> not met (no columns found for company control / domain / work confirmation); private by default -> not verified.
- Remaining work: (a) a draft state in the dialog and a preview using the public page component, plus tests. (b) a draft/published columns or table, plus verification fact columns. (c) which verification facts to offer.
- Tests: none for the dialog.

### ④ Confirm launch decisions: Free Company + Company Pro $99 + referral pilot — https://trello.com/c/BcVThF4s
- Status: BLOCKED_EXTERNAL
- Repo evidence: the repo contradicts the proposed offer today (F3, F4, Ambassador TIERS).
- Criteria: all decisions -> not verifiable from the repo. "Mark capability gaps" -> this file serves as that input.
- Remaining work: (c) all. (a) once decided, encode the entitlements table as config (see the entitlements card).
- Tests: n/a.

### Plans & entitlements engine (Free vs Pro, pooled per company) — https://trello.com/c/22KEV6mr
- Status: MISSING
- Repo evidence: per-user tier tables (src/lib/subscriptionLimits.ts:38-130); per-user daily AI caps (F6); premium off (F1). Free caps use different numbers from the card (opportunityPostings 5/month vs "3 live jobs"; activeProjects 1). The server has its own copy for some caps only (premium-switch-evidence.md).
- Criteria: entitlements as config single source -> not met (client and server have separate copies, F1 header); company-pooled counters with reset rules -> not met; server enforcement on jobs/Studios/invites/seats/Kreto -> not met (desk-agent create_project creates projects through the service role with no cap: supabase/functions/desk-agent/index.ts:341-370); invite counting rules -> not met; advertise only passing entitlements -> not met (F3, Later card).
- Remaining work: (a) a shared pure `companyEntitlements.ts` (Free / Pro / Trial table, `periodStart(plan, billingAnchor, now)` with the reset rules, `canConsume`), mirrored to `_shared/`, plus parity tests. (b) `company_usage` table + atomic consume RPC (the pattern is in 20261028120000). (c) final numbers.
- Tests: subscriptionLimits.test.ts, atomicAiQuota.test.ts. Missing: company pool, reset boundary, invite dedupe.

### ✅ Check: Mobile & recovery — https://trello.com/c/yBy0MZWg
- Status: PARTIAL (draft recovery exists for some forms; no recorded evidence)
- Repo evidence: src/hooks/useAutoSaveDraft.ts:1-30 (localStorage, 2 s debounce) and useDraftRecovery.ts, used by UnifiedWorkHistory, ProjectNotes, InvoiceGenerator and PostOpportunity. Test: src/lib/__tests__/draftAndNoteSave.test.ts. There is no upgrade flow that a draft could be preserved across.
- Criteria: keyboard pass -> not verifiable; touch pass -> not verifiable; drafts survive error / expired sign-in / cancelled upgrade -> partial (only the forms above; the brief/search on TalentFinder is not saved); evidence recorded -> not met.
- Remaining work: (a) add useAutoSaveDraft to TalentFinder/BrowseCreators search and New Room brief, plus tests. (c) manual device passes.
- Tests: draftAndNoteSave.test.ts.

### Positioning: "continuity of work" — partner & judge narrative — https://trello.com/c/OVmc8WmI
- Status: BLOCKED_EXTERNAL (business deliverable, outside the repo; Done in Trello)
- Repo evidence: none needed. docs/reports/INVESTOR_DECK_350K.md exists but was not compared.
- Criteria: three items -> not verifiable from the repo.
- Remaining work: (c) only.
- Tests: n/a.

### ✅ Check: Paid limits & checkout — https://trello.com/c/qV5aPG2f
- Status: BROKEN (one ticked item is false)
- Repo evidence: atomic AI quota (20261028120000, not verified as applied; test atomicAiQuota.test.ts). Stripe trial (F4).
- Criteria: concurrent actions counted once -> met for daily AI counters in SQL (if applied); not met for company quotas, which don't exist. [ticked] trial ends without any charge -> **not met**: the Stripe 7-day trial auto-bills (create-checkout/index.ts:94-99), and nothing in the repo proves otherwise. Cancellation preserves work -> not verified (copy only). $99 buy/cancel -> not met.
- Remaining work: (a) fix the trial (Top gap 2); a test asserting the checkout params. (c) sign-off.
- Tests: see the Billing card.

### Upgrade moment & usage UX — https://trello.com/c/jldDI7r0
- Status: MISSING
- Repo evidence: src/components/UpgradeDialog.tsx (stale "$12"/"8% fee" copy, lines 17-52) is imported by nothing. DiscoveryGate.tsx:55-76 has a generic "Upgrade to Pro" blur. There are no "X of Y" usage indicators except storage (src/components/storage/StorageMeter.tsx).
- Criteria: actual limit / remaining / exact benefit -> not met; preserve search/brief/draft -> not met; usage in context and in Settings -> not met; drafts survive -> partial (see Mobile).
- Remaining work: (a) a `LimitPrompt` component that takes {limit, used, benefit} plus tests; delete the dead UpgradeDialog. (b) usage read RPC. (c) copy.
- Tests: none.

### Kreto: bounded, reviewable actions in company context — https://trello.com/c/ubk2EgC1
- Status: PARTIAL
- Repo evidence: approval binding for delete_project/remove_collaborator (_shared/agentAuthority.ts:1-60, agentActionBinding.ts:32,141). The tool policy floor puts apply_to_gig/publish_credit/forget_memory at requires_approval (_shared/kretoToolPolicy.ts:103,117,137); handler-side binding for those was not verified. desk-agent `create_project` inserts a project through the service role with no approval and no plan cap (desk-agent/index.ts:341-370). kreto-structure-need never sees profiles (kreto-structure-need/index.ts:1, 155).
- Criteria: reads only the active company's records + sources -> not met (no company context, F5); preview destination/content/permissions -> not met beyond New Room; human approval for messages/publishing/commitments -> partial; action cost + remaining -> not met.
- Remaining work: (a) gate desk-agent create_project behind agentAuthority/confirm_token; a cost chip. (b) Kreto monthly company pool. (c) model retirement choice.
- Tests: agentActionBinding tests (per the Trello comment; the file was not re-run here).

### [P1] Distinguish "paid" attestation from provider confirmation — PROD-05 — https://trello.com/c/DjE5I2iz
- Status: PARTIAL
- Repo evidence: docs/roadmap/paid-state-writers-map.md:17-61 (PM-1…PM-6); src/lib/invoiceProvenance.ts:1-30 (isProviderConfirmedPaid/isSelfReportedPaid), used by MoneySection, FinanceHub and InvoiceGenerator; the public chip counts provider-referenced paid only (src/components/passport/BookedThisMonthChip.tsx:38-42); supabase/migrations/20261015100000_invoices_provider_reference.sql (not verified as applied). Private money summaries still add every `status = 'paid'` as collected with no split: MoneyBrief.tsx:63, WeeklyMoneyInsights.tsx:39, TodayStrip.tsx:88.
- Criteria: inspect handlers -> met (the map); separate self-reported vs provider-confirmed -> partial (readers on public surfaces; not the dashboards; no schema state); Ethan wording sign-off -> human; agreement/completion/payment/credit independent -> not met for agreement/completion.
- Remaining work: (a) split "collected (confirmed)" and "marked paid by you" in MoneyBrief/WeeklyMoneyInsights/TodayStrip using invoiceProvenance, plus tests. (b) apply 20261015100000; PM-3 proposal #160. (c) wording.
- Tests: invoiceProvenance.test.ts, MoneySectionProvenance.test.tsx.

### Contribution record: confirm a role with evidence — https://trello.com/c/leBlWane
- Status: PARTIAL
- Repo evidence: evidence states claimed / publicly_sourced / evidence_backed / co_signed / organization_confirmed / pending_review (src/lib/creditEvidence.ts:12-36); brand confirmation via verify-brand-credit (token emailed to the brand; index.ts:20-30). No who/which-version/when confirmer record, no revoke/dispute states, no publication permission, no rehire.
- Criteria: record view -> partial (proof status per credit); confirmer authority & evidence -> not met; explicit edit/revoke/dispute -> not met; publication with separate permission -> not met; rehire -> not met.
- Remaining work: (a) a "Rehire" action that copies the team and brief into the New Room draft (no DB change), plus tests. (b) a confirmation history table. (c) dispute policy.
- Tests: creditTrustGuard.test.ts, creditStatusWrites.test.ts, kretoCreditGate.test.ts.

---


---

## Cards on archived lists (63)

These sit on lists archived when the board was reorganised; most are restated by a card above. They were read; none carries acceptance criteria beyond its newer counterpart.

- [✅ Done (ARCHIVED LIST)] Run cross-product UX consistency pass
- [✅ Done (ARCHIVED LIST)] Validate project completion loop
- [✅ Done (ARCHIVED LIST)] Test hiring and opportunity-to-Studio handoff
- [✅ Done (ARCHIVED LIST)] Validate Kreto V1 capabilities
- [✅ Done (ARCHIVED LIST)] Instrument the core funnel
- [✅ Done (ARCHIVED LIST)] Fix and test VideoCall
- [✅ Done (ARCHIVED LIST)] Stabilize Studio New Project flow
- [✅ Done (ARCHIVED LIST)] Test invoices and payout flows
- [✅ Done (ARCHIVED LIST)] Confirm production migrations and schema integrity
- [✅ Done (ARCHIVED LIST)] Test Passport sharing and public EPK
- [✅ Done (ARCHIVED LIST)] Test milestone payment lifecycle
- [✅ Done (ARCHIVED LIST)] Audit authentication and legacy user access
- [✅ Done (ARCHIVED LIST)] Confirm transactional email delivery and branding
- [✅ Done (ARCHIVED LIST)] Fix disabled pinch-zoom + caption contrast (WCAG). Owner : Jefferson
- [🛠️ In Progress (ARCHIVED LIST)] Add bug reporting and feedback
- [🛠️ In Progress (ARCHIVED LIST)] Test SoundStages Speed Sessions and Auditions
- [🛠️ In Progress (ARCHIVED LIST)] Trust and safety review
- [🛠️ In Progress (ARCHIVED LIST)] Validate Studio core workspace
- [🛠️ In Progress (ARCHIVED LIST)] Validate Verified Credits and Co-Signs
- [🛠️ In Progress (ARCHIVED LIST)] Run final security audit
- [🛑 Blocked (ARCHIVED LIST)] Test creator application flow
- [🛑 Blocked (ARCHIVED LIST)] Storyboard and script the live demo walkthrough. Owners: Jefferson / Ethan
- [🛑 Blocked (ARCHIVED LIST)] Record an offline backup video of the full live demo. Owners: Jefferson / Ethan
- [🛑 Blocked (ARCHIVED LIST)] Team can deliver the narrative even if the live platform crashes
- [✅ Done (ARCHIVED LIST)] Test Search → Passport end-to-end
- [✅ Done (ARCHIVED LIST)] Review Passport as the core product
- [✅ Done (ARCHIVED LIST)] Audit mobile UX
- [✅ Done (ARCHIVED LIST)] Optimize Today command center
- [✅ Done (ARCHIVED LIST)] Unify Home vs. About brand voice, type, and accent color. Owners: Jefferson / Ethan
- [✅ Done (ARCHIVED LIST)] Final QA sweep — Mobile & Desktop (Open bug count at zero P0/P1). Owners: Kaen / Jefferson
- [✅ Done (ARCHIVED LIST)] Validate opportunity ingestion and matching
- [✅ Done (ARCHIVED LIST)] Datas Migration from ThriveIN to Kretopia. Only non sensitive content in a first time.
- [✅ Done (ARCHIVED LIST)] Scout : Scoped daily refresh (Match screen claims with runtime code). Owners: Kaen / Jefferson
- [✅ Done (ARCHIVED LIST)] Two full-team dress rehearsals (Confident, timed run-throughs). Owners: All Team
- [✅ Done (ARCHIVED LIST)] Zero known ways to forge trust or move money.
- [✅ Done (ARCHIVED LIST)] Fix Studio desktop navigation for business accounts. Owners : Noé / Kaen
- [✅ Done (ARCHIVED LIST)] Align Scout’s data schema with 7 downstream consumers. Owner: Kaen
- [✅ Done (ARCHIVED LIST)] Patch the 6 payment/verification exploits. Owner : Kaen
- [✅ Done (ARCHIVED LIST)] Rotate exposed partner OAuth secret. Owner : Noé
- [✅ Done (ARCHIVED LIST)] Server-verify Studio’s invoice “paid” state. Owner: Kaen
- [✅ Done (ARCHIVED LIST)] The first 10 seconds and full demo path are boardroom-clean
- [✅ Done (ARCHIVED LIST)] Visual polish pass across the 5 priority surfaces (Spacing, typography, motion). Owner: Jefferson
- [✅ Done (ARCHIVED LIST)] Fix Co-Signs constraint & column bugs. Owner : Kaen
- [✅ Done (ARCHIVED LIST)] Full regression pass on every patched security item. Owners: Noé / Kaen
- [✅ Done (ARCHIVED LIST)] The Loop (Passport → Scout → Studio) runs live smoothlyDue
- [✅ Done (ARCHIVED LIST)] Swap the Kreto mount (Legacy component → Branded wrapper) Owner : Noé
- [P0 Core Product Loop (ARCHIVED LIST)] Test Search → Passport end-to-end
- [P0 Core Product Loop (ARCHIVED LIST)] Validate Verified Credits and Co-Signs
- [P0 Core Product Loop (ARCHIVED LIST)] Review Passport as the core product
- [P0 Core Product Loop (ARCHIVED LIST)] Test Passport sharing and public EPK
- [List 8 — Demo, Documentation & Release (ARCHIVED LIST)] Prepare the core product demo
- [List 8 — Demo, Documentation & Release (ARCHIVED LIST)] Prepare technical demo environment
- [List 8 — Demo, Documentation & Release (ARCHIVED LIST)] Prepare product narrative and visuals
- [List 8 — Demo, Documentation & Release (ARCHIVED LIST)] Final full regression
- [List 8 — Demo, Documentation & Release (ARCHIVED LIST)] CEO acceptance review
- [List 8 — Demo, Documentation & Release (ARCHIVED LIST)] August 31 submission and release
- [P0 Scout & Opportunity (ARCHIVED LIST)] Validate opportunity ingestion and matching
- [P0 Scout & Opportunity (ARCHIVED LIST)] Test creator application flow
- [P0 Scout & Opportunity (ARCHIVED LIST)] Test hiring and opportunity-to-Studio handoff
- [P0 Studio & Calls (ARCHIVED LIST)] Stabilize Studio New Project flow
- [P0 Studio & Calls (ARCHIVED LIST)] Validate Studio core workspace
- [P0 Studio & Calls (ARCHIVED LIST)] Fix and test VideoCall
- [P0 Studio & Calls (ARCHIVED LIST)] Test SoundStages Speed Sessions and Auditions


---

## Second board: Product Intelligence Sprint (40 open cards)

| Card | State and evidence | Status |
|---|---|---|
| KT-07 · Homepage search lands on the right page | Code: hero searches open Scout with the exact words (earlier work, tests in the repository). Live site: not checked in a browser in this pass; the card itself says nothing was published | PARTIAL (needs a check on the published site after publishing) |
| FIX-00 · Confirm what is really live | Needs two real accounts and read access to the production database; neither is available from here | BLOCKED_EXTERNAL |
| FIX-01 · Only the right people can see, join and decide in a project | Same findings as SEC-01, SEC-02, SEC-04, SEC-06 to SEC-08, AUX-03, PROD-04 above. Today: a project call now follows project membership (code, not deployed) | PARTIAL |
| FIX-02 · Recordings: consent first, right audience | Same as UX-04, SEC-09 to SEC-11, REL-01, REL-02, UX-03, UX-05 above. Today: transcript bound to its stored recording, exact-name action items (code, not deployed) | PARTIAL |
| Weekly rhythm: user conversations + numbers review | Team practice, no code | BLOCKED_EXTERNAL |
| KT-10 · Onboarding: goal, real work, one first action | Not audited in code in this pass | NOT AUDITED |
| KT-11 · A short, available shortlist of three | Not audited in code in this pass | NOT AUDITED |
| KT-13 · One weekly digest, with notification preferences | Not audited in code in this pass | NOT AUDITED |
| FIX-05 · Recordings and recaps complete, never twice | Same as REL-03 to REL-05, REL-11 to REL-14 above. Today: recap load errors and reset between recaps (client) | PARTIAL |
| KT-16 · Paid, scoped pilot to one real buyer | Commercial work | BLOCKED_EXTERNAL |
| Review the numbers, then decide | Leadership decision | BLOCKED_EXTERNAL |
| Guide one real collaboration | Needs real pilot users | BLOCKED_EXTERNAL |
| KT-19 · Show how a piece of media was made | Parked by the card itself (later, only if proven) | PARKED |
| FIX-07 · Keep the work record honest | Same as PROD-01 to PROD-03, PROD-06, AUX-08, AUX-12 above. Today: first-name matching removed from recap suggestions (code, not deployed). Eight project writers still skip engagement provenance | PARTIAL |
| Set our starting line: known problems and running costs | Known problems: this document. Running costs: cannot be read from here (provider invoices) | PARTIAL |
| FIX-06 · Bookings, availability and check-in | Same as REL-09, REL-10, PROD-08, AUX-09 above; no change today | PARTIAL |
| KT-08 · Start counting what matters | Not audited in code in this pass | NOT AUDITED |
| KT-20 · Outside AI assistants can find Kretopia | Parked by the card itself | PARKED |
| KT-17 · All cards look and behave the same | Not re-audited in this pass; the card lists the job-listing card, Nearby rows, Talent Finder rows and Shortlist rows as still to move | PARTIAL (per the card) |
| KT-09 · Recruit a small pilot group | Needs a founder decision on the first market | BLOCKED_EXTERNAL |

On the board's Done list, **not re-verified in this pass** (their state is the board's own claim): KT-15, KT-04, FIX-04, KT-18, KT-06, KT-01, KT-02, FIX-03, KT-21, KT-12, KT-05, KT-14, KT-03, Freeze the December 2 showcase.

Three "Start here" cards and three role cards carry no work item.
