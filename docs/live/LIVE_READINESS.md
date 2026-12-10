# Live readiness (Sound Stages) — findings, what changed, what needs a decision

Date: 2026-12-10. Scope: Sound Stages (`sound_stages`, Daily rooms `ss-…`). Not verified against a live Daily account from here: nothing in this document was tested with a real room.

## 1. Why SEE Awards had no viewer count and no recording (from the code, not from Daily)

| Symptom | Cause in the code | Evidence |
|---|---|---|
| **Not recorded** | Recording never starts by itself. The room is created with `enable_recording: "cloud"`, which per Daily's docs only **allows** recording ("allow any participant to start a recording"). Nothing calls `startRecording` except the host pressing **Record** in the room. A host who did not press it (or pressed it and got an error toast that disappears) gets no recording and no trace. | `create-sound-stage/index.ts:109`, `SoundStageRoom.tsx` `toggleRecording`; Daily docs: room `enable_recording`, token `start_cloud_recording` ("Start cloud recording when the user joins the room", paid plans) |
| **Failure invisible** | A recording error only produced a toast. The webhook ignores `recording.started` and `recording.error` (it logs a warning). No state is stored. | `SoundStageRoom.tsx` `recording-error` handler; `daily-recording-webhook/index.ts` ("`recording.error` carries no recording id") |
| **No viewer count** | The awards audience joins with `permissions: { canSend: false, hasPresence: false }`. Daily defines `hasPresence:false` as "does not appear in `participants()`". Whether such viewers show in `/presence` or in meeting analytics is **not stated in Daily's docs** (read 2026-12-10). The only count we keep is `sound_stages.participant_count`, a read-then-write `+1` on each token mint: racy, never decremented, counts joins not people, and only for signed-in users. | `_shared/stageToken.ts`, `join-sound-stage/index.ts` "Best-effort bump" |
| **No post-live stats** | No join/leave table exists; ended stages are not listed anywhere for the host. | audit 2026-12-10 |
| **Ceiling drift** | The repo already uses one constant (`ROOM_SESSION_CEILING_SECONDS` = 4 h; awards stage 10 h via `stageSessionSeconds`). The **production copy** of `join-sound-stage` was a 2 h version (audit), so a viewer token minted there expires after 2 h while the room lives 10 h. | audit; `docs/platform/DEPLOYMENT_RUNBOOK.md` "production is a hand-pasted copy" |

## 2. What changed in code (branch `claude/ws4-live-readiness`, local, nothing deployed)

| Area | Change | Files |
|---|---|---|
| Pre-live check (host) | List under the mic check: microphone (unknown until heard), camera, connection (browser estimate, "unknown" when the browser cannot tell), recording ("Not recording… press Record, wait for the red REC badge"), participant notice, session length (4 h / 10 h for the awards stage, read from the same server constants). Informative, does not block Go live. | `src/lib/liveReadiness.ts`, `LivePreflightPanel.tsx`, `SoundStageRoom.tsx` (`MicCheckScreen`) |
| "Recording armed" | There is no "armed" claim. Recording is shown as on only after Daily's `recording-started` event. Request → "Starting the recording…" → confirmed → REC badge. | `reduceRecording` + tests |
| REC indicator + failure alert | The red REC badge already existed. Added a persistent host banner: **Not recording** (amber) when the stage is live and nothing is saved, **Recording failed** (red, role=alert) with Daily's message. The toast no longer says "Recording started" before confirmation. | `RecordingStatusBanner` |
| Consent notice | Mic-check screen for participants: "The host may record this stage. A red REC badge shows to everyone while recording is on." Same sentence in the welcome notice for audience and viewers. (Meetings already have a consent flow; stages had none.) | `SoundStageRoom.tsx`, `stageNotices.ts` |
| Own attendance record | `useStageAttendance`: join, 30 s heartbeat, leave (also on `pagehide`) through three RPCs. **Fail-safe**: if the functions do not exist on the backend, nothing happens and the room is unaffected. | `src/hooks/useStageAttendance.ts` |
| Post-live report | New section on `/recordings`: the host's last 10 ended stages with "Recording ready / Processing or not recorded / No recording found / Unknown", plus Joins, Different people, Most at once, Average time. **Unknown is never zero**: a missing backend function or a stage that ran before tracking shows "Not available… This is not zero". Signed-in people only, stated on the card. | `StageReports.tsx` |
| Ceiling | `promote-raised-hand` minted speaker tokens with a fixed 1 h expiry (a promoted speaker would be thrown out of a long stage after an hour). Now `roomSessionExpiry()`. | `promote-raised-hand/index.ts` |

Tests: `liveReadiness.test.ts` (22), `LivePreflightPanel.test.tsx` (5), `StageReports.test.tsx` (4); existing circle and Recordings tests still pass (see report in the chat for the run).

## 3. Needs Noé's "go" (RLS / new table / data deletion): `docs/security/LIVE_ATTENDANCE_PASTE.sql`

Not applied, not in `supabase/migrations/`. One table `stage_attendance` (RLS on, **no policies**, all grants revoked) and four functions: `stage_attendance_join`, `stage_attendance_ping` (own rows only), `stage_host_stats` (host only, **aggregates only**: total joins, different people, peak concurrent, average time, 5-minute join/leave timeline), `purge_stage_attendance` (service role only, refuses < 7 days, **not scheduled**). Rows cascade-delete with the account. Header has precheck, postcheck and rollback. Tested with `docs/security/LIVE_ATTENDANCE_TEST.sql` on a throwaway local PostgreSQL 16: 20 cases pass (host-only access, cannot self-assign host, rejoin reuse, peak/average maths, no identities in output, ended stage refused, privileges, purge, account deletion cascade).

Consequences until it is pasted: the report shows "Not available", the room behaves exactly as today.

Limits that remain honest: only signed-in joins are recorded (the stage join requires an account). Guest/anonymous viewers are not counted. Accuracy of leave time is ±30 s (heartbeat). A browser that dies without `pagehide` ends at its last heartbeat.

## 4. Proposals (not built)

| # | Proposal | Why / risk | Decision |
|---|---|---|---|
| L1 | **Auto-start recording** for stages that opt in (and always for the SEE Awards stage) with the host token property `start_cloud_recording: true` (Daily docs: requires `enable_recording: cloud`; paid plan). Edit in `stageTokenProperties`/`join-sound-stage`. | Removes the "host forgot to press Record" failure. It is a consent decision: guests must be told (notice above covers the room; a pre-registration notice is better for an event). Cost: recording minutes on Daily. | Ethan/Noé |
| L2 | **Recording webhooks into our DB**: handle `recording.started` and `recording.error` in `daily-recording-webhook` (events exist per Daily docs) and store `recording_state` per stage so the host sees "Recording failed at 18:03" after the fact, not only live. Needs a column/table → migration. | Closes the gap where a failure during the event is lost. | Noé "go" (schema) |
| L3 | **Optional 10 s test recording** in the pre-live check. Needs a call joined first (Daily cannot record before join), so it belongs after "Go live" in a private/backstage state (`isBackstage` already exists for event stages). | Real provider call: only after Noé's approval, and costs a few seconds of recording. | Noé |
| L4 | **Reconcile with Daily**: a scheduled function that pulls `GET /meetings/{id}/participants` after a stage ends and compares with `stage_attendance` (viewer counts of `hasPresence:false` are unverified in the docs). | Cross-check only; provider calls. | Noé |
| L5 | **Retention**: proposal rows 90 days, then only aggregates (add a `stage_report` table written at end of stage) kept 12 months; recordings follow `purge-expired-recordings` (90 days, **currently unscheduled**). Needs a legal read (recordings of identifiable people) and a user-visible statement. | Data deletion → decision. | Ethan + legal |
| L6 | **Show names to the host**: only with an in-room notice ("the host can see who joined"). Not built; no function returns identities today. | Privacy. | Ethan |
| L7 | **Server-side ceiling per stage**: store `max_session_seconds` on `sound_stages` instead of the title regex `/\bsee\b.*\bawards?\b/` (a rename of the stage changes the ceiling). | Fragile but working. | Noé |
| L8 | `participant_count` is racy and over-counts; stop writing it once `stage_attendance` is live and read counts from the RPC. | Small cleanup after paste. | After L-paste |

## 5. Deploy order if Noé approves

1. Paste `LIVE_ATTENDANCE_PASTE.sql` (precheck first, postcheck after). 2. Deploy the frontend (the room and report already tolerate the missing functions). 3. Paste `promote-raised-hand`. 4. Re-paste `join-sound-stage` **from `main`** so production no longer has the 2 h token. 5. Run the smoke test in `GO_LIVE_CHECKLIST.md`. 6. Only then consider L1.
