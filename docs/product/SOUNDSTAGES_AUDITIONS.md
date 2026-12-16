# SoundStages auditions: review mode (audit and design)

Status: audit and design only. Nothing is built, applied or deployed. Every statement below comes from reading code and migrations; nothing was run against a real backend or a real recording.

CEO brief (summary): one host reviews many candidates the way casting works. A session where the host opens several auditions, watches or listens in sequence, rates with one rubric, leaves timestamped notes, compares side by side, and advances or rejects with a recorded decision. A review mode on top of existing SoundStages rooms and recordings: a queue, a player, a rubric, a decision state (undecided, shortlist, pass), private notes. Candidates are told they are recorded and reviewed, with consent before capture. Host-only by default. No public ranking, no scores shown to candidates unless explicitly decided. No new streaming infrastructure.

## 1. What exists

Two stage families share the SoundStages name:

| | `sound_stages` | `curated_stages` |
|---|---|---|
| Room prefix | `ss-` | `cs-` |
| Nature | spontaneous audio room, raise-hand lives only in Daily app messages | scheduled Showcase / Scout stage, already an audition format |
| Candidates | none stored | `curated_stage_applications` (pitch, optional voice URL, status pending/accepted/declined/waitlist) and `curated_stage_raised_hands` |
| Turns | none | `curated_stage_turns` ("audition log"): `applicant_user_id`, `started_at`, `ended_at`, `outcome` (`co_sign`, `credit`, `rolodex`, `followup`, `pass`, `timeout`), `host_note` (500 chars) |
| Recording | room flag only | `recording_enabled` (default on in `CreateStageSheet.tsx`), Daily cloud recording started by `go-live-stage` |

The review mode belongs on `curated_stages`. `sound_stages` has no candidate identity to review, so it is out of scope (stated, not hidden).

Pieces that already work and are reused as they are:
- Applications: `apply-to-stage`, `review-stage-application`; RLS lets the applicant or the host read an application.
- Live turns: `start-stage-turn`, `end-stage-turn`, `record-stage-outcome`, `promote-raised-hand`; host UI in `src/components/circle/StageHostConsole.tsx`.
- Recording chain: `go-live-stage` creates the room with cloud recording; `daily-recording-webhook` -> `_shared/findCallByRoom.ts` (maps `cs-` rooms to `kind = curated_stage`) -> `_shared/recordingRow.ts` `ensureTranscriptRow` (one `call_transcripts` row per recording, transcription queued) -> `get-recording-link` (signed link) -> `RecordingReplayDialog`; `purge-expired-recordings` handles retention.
- Recording access, by reading `_shared/recordingRow.ts` and `_shared/recordingAccess.ts`: for a stage room the row is written with `created_by = host_user_id` and no `participants` and no project, so `decideRecordingAccess` allows only the creator (the host). That is host-only by default already. Read from code only; not confirmed against a real recording.
- Notice to everyone: `CuratedStage.tsx` shows "This stage is recorded. Everyone in the room sees a recording badge." before a spot is saved.

## 2. Gaps (A1-A7), with evidence

**A1. Review is live-only.** `StageHostConsole.tsx` lists applicants during the stage and records a one-tap outcome. After the stage there is no queue, no player tied to a candidate and no comparison. The recording is one mixed Daily recording of the whole room (`go-live-stage`: `enable_recording: "cloud"`), not one file per candidate. A candidate's segment is `curated_stage_turns.started_at/ended_at` relative to the recording start.

**Constraint (exact limitation).** The recording start time is not stored. `daily-recording-webhook` reads `room_name`, `recording_id`, `download_link`, `duration` and `ensureTranscriptRow` stores only recording id, URL and duration; `call_transcripts.created_at` is the webhook arrival, after the recording ended. Daily's recording object carries `start_ts` (`sync-daily-recordings/index.ts:100` already reads it) but it is dropped. Without it, "jump to this candidate" can only be approximated (end of recording minus duration, which is wrong whenever the host stopped late or Daily trimmed silence). Needed: one additive nullable column (`recording_started_at`) on `call_transcripts`, filled from `start_ts`, plus a backfill by `sync-daily-recordings`. No new streaming infrastructure is needed.

**A2. No rubric, no ratings.** Nothing stores scores. Needs a per-stage rubric (3 to 6 criteria, fixed 1-5 scale) and per-candidate ratings. New schema.

**A3. Private notes and decisions can reach the candidate today.** `curated_stage_turns` policy "Host or applicant can view turn" (`20260517145121_*.sql:192`) lets the applicant `SELECT` their own turn row, including `host_note` and `outcome`. Separately `end-stage-turn/index.ts:44-62` creates a pending `connections` row (context `stage`) and a notification that quotes `host_note` (140 chars) for every positive outcome. So a host note written as private reaches the candidate, and a decision is delivered the instant it is clicked. That contradicts "private notes" and "no scores shown to candidates unless explicitly decided". Connection is not consent (project rule): a pending connection created as a side effect of a note-taking click is the same trap. `record-stage-outcome/index.ts:107-117` also writes a `verified` credit for outcome `credit`; that is the host's own act and stays, but review mode must never reach it.

**A4. Single untimed note.** One `host_note` per turn. Needs notes with a position in the recording (seconds) and a body.

**A5. Consent is stage-level and not recorded.** The notice is shown, but there is no record that a candidate saw and accepted it, and the application sheet (`ApplyToStageSheet.tsx`) says nothing about recording or being reviewed. The brief asks for consent before capture (Product Bible gate, which is not in the repo: unverified). Needs wording in the apply flow plus an append-only consent record (candidate, stage, wording version, time). Legal must confirm the wording.

**A6. Host-only recording.** Holds by code (section 1). Review mode must not widen it: no candidate player, no shared link.

**A7. No public ranking exists.** Keep it that way: no ordering by score is ever exposed outside the host's own review screen.

## 3. Design

Everything is host-only. Nothing the host writes is readable by a candidate unless the host uses an explicit release action.

1. **Queue** (`/stages/:id/review`, host only): one row per candidate who has a turn or an accepted application, showing decision chip (Undecided, Shortlist, Pass), rubric total and turn length. Sorted by turn order; the host may also sort by their own total.
2. **Player**: the existing signed recording link, `<audio>`/`<video>` seeking to `turn.started_at - recording_started_at`, stopping at `ended_at`. Next/previous candidate buttons. No upload, no new transport. If `recording_started_at` is missing the screen says exactly that ("Start time unknown, jump to the right part by hand") and hides the seek buttons; it never fakes an offset.
3. **Rubric**: criteria set once per stage (default four: craft, presence, fit, reliability), 1-5. Unrated is shown as "not rated", never as 0, and not counted in totals.
4. **Notes**: timestamped (`at_seconds` into the recording), 500 chars, host-only, added from the player position.
5. **Decision**: `undecided` (default), `shortlist`, `pass`, with who/when. Changing it is allowed and logged by `decided_at`. A decision has no side effect: no connection, no notification, no credit.
6. **Compare**: pick 2-3 candidates, see rubric rows and notes side by side. Layout stacks at 390px.
7. **Release (optional, explicit)**: the host can send one candidate a message with a chosen decision label. Only that text and label become readable by the candidate, through a function that returns the released fields only. Scores and notes are never part of it.
8. **Consent**: the apply sheet shows "This stage is recorded. The host reviews recordings afterwards to choose who to follow up with. Notes and scores stay private to the host." with a required checkbox; accepting writes a consent row. A turn cannot start for a candidate without a consent row (the host sees "Consent missing" and the turn button is disabled).
9. **Truthful states**: a failed save never shows saved; empty states say what is missing; no "verified" wording anywhere.

## 4. Schema (all additive; proposals P11 and P12 in `docs/ux/PROPOSALS.md`, nothing written until the go)

- `call_transcripts.recording_started_at timestamptz null`.
- `stage_audition_rubrics (stage_id pk/fk, criteria jsonb)`, `stage_audition_reviews (id, stage_id, turn_id unique, candidate_user_id, host_user_id, decision enum, scores jsonb, decided_at, released_at, released_label)`, `stage_audition_notes (id, review_id, at_seconds, body)`, `stage_audition_consents (stage_id, user_id, wording_version, accepted_at)`.
- RLS: reviews, rubrics and notes readable and writable by the stage host only (no applicant policy at all). Consents insertable by the candidate for themselves, readable by the host. A security definer function `get_my_released_audition_result(stage_id)` returns only the released label for the caller.
- A3 fix (P12): replace the applicant `SELECT` policy on `curated_stage_turns` with host-only, and give the applicant a function that returns only their own turn times and outcome where the host chose to release it. Grep of `src` finds no client code reading `host_note` or querying `curated_stage_turns` (only comments and generated types), so no screen depends on the applicant policy; the only applicant-facing carrier today is the notification text from `end-stage-turn`. Direct API reads by a candidate remain possible until the policy changes.

## 5. Slices (each flagged `FEATURE_STAGE_AUDITION_REVIEW`, default off)

- **S1 (no schema, can ship first):** stop the leak in code: `end-stage-turn` stops quoting `host_note` in the candidate notification and stops creating a connection; Needs the redeploy of two functions by Noé, and Jeff's agreement that a positive outcome no longer auto-creates a pending connection.
- **S2:** consent wording in the apply sheet (UI only, shown) plus the consent write once the table exists.
- **S3 (needs P11):** queue, rubric, notes, decision, compare, player with seeking.
- **S4 (needs P12):** the candidate-side RLS fix and release function.
- **Not built:** per-candidate audio tracks, candidate-facing scores, public lists, ranking across stages, any model reading the recordings or notes.

## 6. Decisions needed

- Noé: go on P11 (review tables) and P12 (turn visibility fix, RLS change on a table with live data), and on the `recording_started_at` column.
- Ethan: whether a positive outcome keeps creating a pending connection and a candidate notification at all, and whether the host may release a decision (and with which labels).
- Jeff: default rubric criteria.
- Legal: consent wording and retention of reviews (suggest the recording's own retention).
- Unverified: the Product Bible consent gate (document absent), real behaviour of a Daily cloud recording that spans several turns, whether `start_ts` is present in every webhook payload (it is present in the Daily recordings list used by `sync-daily-recordings`).

## 7. Status after the go on P11 and P12 (backend slice; nothing applied, nothing deployed)

Built, in the repository only:
- **Migration** `supabase/migrations/20261216110000_stage_audition_review.sql` (paste by hand; precheck, postcheck and rollback in its header; additive, with the one deliberate P12 tightening). It adds `curated_stages.review_enabled` (off by default, so every existing stage behaves as before), `call_transcripts.recording_started_at`, the four host-only tables (rubric, reviews, notes, consents) and ten functions: consent, rubric, queue, save review, add and delete note, release, and `stage_audition_my_result` (a candidate reads only a released fixed label).
- **P12:** the policy "Host or applicant can view turn" is dropped, so a candidate can no longer read the host's private note and outcome. The host console never sent a note (searched), so no screen depended on the old policy.
- **Recording start:** `daily-recording-webhook` and `sync-daily-recordings` now record Daily's `start_ts` in a separate best-effort update, so a backend without the new column keeps storing recordings exactly as before. Until the column exists, or for recordings that arrived earlier, the position of a turn is reported as unknown.
- **No note quoted to a candidate:** `end-stage-turn` and `record-stage-outcome` use a fixed notification text. (The positive-outcome connection and notification of the live one-tap outcomes are unchanged: Ethan's call.)
- **Tests:** `supabase/tests/stage_auditions.sql` through `scripts/test-stage-auditions-sql.sh` on a throwaway Postgres: the real stage migration, host-only access for every table and function, a candidate and another host reading nothing, consent append-only, validated ratings, rubric locking, notes in recording order, release of one fixed label and nothing else, and no change to the live turn. Two mutations (restore the old policy; add scores to the candidate's result) were each caught, then reverted.

Not built yet (next slices, each needs your go): the review screen (queue, player seeking to a turn, rubric, notes, comparison), the host's switch to turn review mode on, the consent wording in the apply flow and the gate that stops a turn for a candidate without consent when `review_enabled`, and the candidate's "result" line. Not verified: anything on the real backend, a real Daily recording's `start_ts`, and the consent wording (Legal).
