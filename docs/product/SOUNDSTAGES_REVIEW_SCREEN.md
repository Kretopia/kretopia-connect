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

## Not in this slice (needs your go)

- The consent notice in the apply flow, the host's switch for `review_enabled`, and the gate that stops a turn for a candidate without consent.
- The candidate's own "result" line and the host's "share a result" control (the migration has `stage_audition_release` and `stage_audition_my_result`; without a candidate surface, a share button would do nothing visible, so it is not shown).
- One-tap outcomes of the live console are unchanged (Ethan's decision on the automatic connection and notification).

## Known limits

- Turn positions need the migration's `recording_started_at`, filled by the webhook for new recordings (and by "Sync now" for earlier ones if Daily still lists them). Older recordings may show "position unknown".
- A turn started on a recording that spans several recordings is matched to the one that contains its start.
- Not verified: anything against the real backend, a real Daily file, mobile Safari video seeking.
