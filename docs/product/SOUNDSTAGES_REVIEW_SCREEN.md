# SoundStages auditions: the review screen

Companion to `docs/product/SOUNDSTAGES_AUDITIONS.md` (audit, design) and the audition review migration (`supabase/migrations/20261216110000_stage_audition_review.sql`, PR #503). Status: built behind `VITE_FEATURE_STAGE_AUDITION_REVIEW=true` (off). Not switched on, not run against a real backend.

## What the host gets

A private screen at `/stages/stage/:id/review` (signed in; the database answers the host alone). A "Review the auditions" button appears under the live console on the host's own Scout stage page, only while the flag is on.

- **Queue**: one row per turn, in the order the candidates went on: name, decision (Undecided, Shortlist, Pass), rating summary, position in the recording, note count, consent chip.
- **Player**: the same signed recording link as every replay (`get-recording-link`, host only for stages), moved to the start of the selected turn. Previous and next candidate.
- **Rubric**: the host's own criteria (default four: Craft, Presence, Fit, Reliability; editable 1 to 6 until a rating exists), 1 to 5, each criterion "Not rated" until scored.
- **Decision**: one of three, private, no side effect.
- **Notes**: private, 500 characters, each with a position in the recording; tapping a note's time jumps the player there; "Use player time" fills the position.
- **Compare**: pick two or three candidates and read them side by side on the rubric, with decisions and notes.

## Rules the screen keeps (each is tested)

- Truthful saving: every change is a database call and the screen shows what the database returns. A failed save shows "That didn't save. Nothing changed." and the control does not move.
- Unknown is not zero: an unrated criterion reads "Not rated" everywhere (list, panel, comparison) and is left out of totals.
- A position is shown only when it is real: when a recording has no start time, or when a turn was recorded without being started (the live one-tap outcomes create such a turn, whose start is the moment the outcome was tapped), the player is not moved and the screen says why.
- A backend without the review functions says "isn't switched on for this account yet"; it never shows an empty queue as if nobody had auditioned.
- "Consent missing" appears only on stages that collect consent (`review_enabled`); on others the screen says the stage keeps no per-candidate consent record, instead of flagging everyone.
- Nothing here is sent, created or ranked: no notification, connection, credit, co-sign or public list, and no wording about verification.
- 48px targets, semantic tokens, 390px and 1440px checked in Daylight and Midnight (no page overflow; the comparison table scrolls inside its own frame).

## Consent and what a candidate sees (slice S3, same flag)

Everything below is behind `FEATURE_STAGE_AUDITION_REVIEW` (off) and needs the audition migration pasted.

- **Host switch** "Review the auditions afterwards" (stage page, Scout stages that record, not after the stage ended) sets `curated_stages.review_enabled`. The switch only moves after the database confirmed; a refusal says so and leaves it where it was.
- **Notice** (draft wording pending Legal, `src/content/stageAuditionConsent.ts`, version `recorded-and-reviewed.v1`): the stage is recorded; the host listens back to choose who to follow up with; ratings and notes are private, nobody ranks publicly, no score is shown; the host may share a short result label. A change of meaning bumps the version, never edits v1.
- **Where a candidate accepts**: a required checkbox inside the application sheet (saved first, so a failed save stops the application with "Your application wasn't sent"), and a card on the stage page for someone who already applied or wants to raise a hand. The acceptance is the append-only `stage_audition_consents` row.
- **The gate** (`supabase/functions/_shared/stageConsent.ts`, used by `start-stage-turn`, `promote-raised-hand` and `raise-hand-stage`): on a stage that records AND has review on, nobody is pulled up, promoted or allowed to raise a hand without a saved acceptance (HTTP 409 with the reason). Review off, or a backend without the new column: not required, nothing changes. A lookup that fails on a reviewed stage refuses ("couldn't check"), never lets through. The host console shows "Hasn't accepted the recording notice yet" and disables "Pull up" / "Bring up" only when it knows the person hasn't accepted; when it can't read the list it leaves the button on and lets the server decide.
- **Candidate result line** on the stage page: "The host shared a result with you: Shortlisted / Not this time", only if the host released it. The candidate never receives a score, a note or the decision; nothing is read or shown when the host shared nothing, and a failed read shows nothing (silence is not a verdict).
- **Host "Share a result with this candidate"** (disclosure under the decision): offers only the label that matches the decision, says what the candidate will see, and "Take back" removes it. Nothing is pushed to the candidate (no email, no notification): they see it when they open the stage.

## Not in this slice (needs your go)

- Legal's final consent wording, and whether a candidate who is recorded without having accepted (stages that started before review was switched on) needs a separate path.
- Telling the candidate by notification when a result is shared (today: they see it on the stage page only).
- One-tap outcomes of the live console are unchanged (Ethan's decision on the automatic connection and notification).

## Known limits

- Turn positions need the migration's `recording_started_at`, filled by the webhook for new recordings (and by "Sync now" for earlier ones if Daily still lists them). Older recordings may show "position unknown".
- A turn started on a recording that spans several recordings is matched to the one that contains its start.
- Not verified: anything against the real backend, a real Daily file, mobile Safari video seeking.
