# Go-live checklist and smoke test (Sound Stage, with guests such as Shontelle)

Owner of the checklist: the host. Owner of the smoke test: Noé (or whoever has the provider dashboard). No step here is automated; none of it was run from the repo.

## A. One week before

- [ ] Decide who hosts and who speaks. Guests (e.g. Shontelle) get a **speaker** role by invitation (Invite to stage), not by raising a hand in public.
- [ ] Decide if it is recorded. If yes, tell guests in the invitation: "This session will be recorded and may be shared."
- [ ] Confirm the Daily plan allows cloud recording (Daily: "paid plans only") and check the remaining minutes in the Daily dashboard.
- [ ] Confirm the session length: 4 h for a normal stage, 10 h for the SEE Awards stage. For anything longer or with a different title, tell Noé **before**: the 10 h rule is attached to the title (see L7 in `LIVE_READINESS.md`).
- [ ] Confirm production runs the current `join-sound-stage` (not the 2 h copy). Noé compares the function in the Lovable editor with `main`.
- [ ] If `LIVE_ATTENDANCE_PASTE.sql` was approved and pasted, run its postcheck.

## B. Rehearsal (at least 24 h before) — 15 minutes, three real devices

1. Host on desktop Chrome, guest on **iPhone Safari**, a second guest on Android Chrome. All signed in on separate accounts.
2. Host creates the stage (backstage if available), runs the mic check. The **Before you go live** list must show: microphone "Ready" after speaking, camera "Ready" (video), connection note, recording "Not recording" (amber).
3. Host opens the doors / goes live. The amber **Not recording** banner shows. Press **Record**: banner says "Starting the recording…", then the red **Rec** badge appears for the host **and** on both guests' screens within a few seconds. **If the badge does not appear, recording is not on.**
4. Guests join as audience; host promotes one to speaker; guest unmutes; others hear them.
5. A viewer-only join (the awards link) on a different phone: sees and hears, cannot send, no mic prompt.
6. **Mobile Safari black-tile check**: on the iPhone, with video on, confirm every tile shows video (no black rectangles) after: joining, locking and unlocking the phone, switching to another tab and back, rotating, and when the host turns the camera off and on. If a tile stays black, note the exact step and stop: do not go live with iPhone speakers until fixed. (Video elements are created with `playsInline` and `autoPlay`; Safari still pauses them when the page loses focus.)
7. Stop the recording, end the stage. Open **Recordings → Your live stages**: the stage appears with the recording outcome (expect "Processing or not recorded" for up to an hour, then "Recording ready").
8. If attendance tracking is installed: the card shows Joins / Different people / Most at once. If not, it says "Not available… This is not zero".

## C. Day of the event

- [ ] 60 min before: host does the mic check again on the real network; wired or strong Wi-Fi; phone on charge; notifications off.
- [ ] 15 min before: second person (producer) watches from a viewer link on a phone, to see what the audience sees.
- [ ] Go live. **Press Record immediately and wait for the red Rec badge.** The producer confirms they see it.
- [ ] Say on air: "This session is being recorded."
- [ ] Every hour: producer glances at the badge (it must still be red) and at the amber/red banner (it must be absent).
- [ ] If the **Recording failed** banner shows: press Record again; if it fails twice, tell Noé (Daily plan/minutes) and keep a local backup recording on the host machine.
- [ ] End the stage from the host controls (not by closing the tab). Wait for the recording confirmation before shutting the laptop.

## D. After

- [ ] Within an hour: **Recordings** shows the replay; if "No recording found" and the badge never showed, nothing was recorded. Write down why.
- [ ] Same day: copy the numbers (Joins / Different people / Most at once / Average time) into the event debrief. They count **signed-in** people only.
- [ ] Noé: pull the Daily-side numbers (`SEE_AWARDS_DAILY_RECOVERY.md` queries) while they still exist; Daily's docs do not state a retention period.

## E. Can the CEO go live himself soon? (answer for Ethan)

Yes, with these conditions, in this order: (1) rehearsal B passes on an iPhone and an Android phone; (2) recording confirmed by the red badge in the rehearsal; (3) production `join-sound-stage` is the current version; (4) Daily minutes and plan checked; (5) a producer watching a viewer link during the live; (6) guests informed about recording. Not yet advisable: relying on automatic recording (L1) or on the attendance numbers for any commitment to a sponsor until the paste is done and one rehearsal's numbers were checked by hand against who actually joined.

## F. What nobody should promise

Do not promise sponsors a viewer count until the attendance table has been live for at least one rehearsal, and say "signed-in viewers" (guests are not counted). Do not promise a recording until the badge has been seen.
