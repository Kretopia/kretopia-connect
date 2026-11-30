# SEE Awards: viewer-only SoundStage join (what was traced, what changed, what to paste)

## Behaviour BEFORE this change (traced in code; no live call was possible from here)
| Question | Finding |
|---|---|
| Signed-out join | `join-sound-stage` needs a signed-in user (401 otherwise) and the stage list is readable by members only. `/circle?join=<id>` sends a visitor to `/auth?redirect=…` and brings them back to the same stage, then joins automatically. Taps from the QR: hub → "Join the SoundStage" → sign-up/sign-in → back (the account form is the unavoidable part). |
| Can a joiner speak? | A non-host token starts muted and camera-off but **can unmute and turn the camera on** (no send restriction), and everyone goes through a mic check that **asks the browser for the microphone**. Not viewer-only. |
| Echo / duplicate audio | Cannot be tested without a rehearsal. Code-level risks: (1) a joiner in the same room as the venue speakers who unmutes = feedback loop: removed for viewers (they cannot send); (2) the hub shows the YouTube embed only when the stage is not live, and "Join" leaves the page, so two audios do not play on one tab. Two tabs would. |
| Host spotlight | Roles come from the Daily owner flag / host user id; the host row is first in `SoundStageRoom`. Not changed. |
| Token lifetime | Repo: 4 h (`roomSessionExpiry`). **Production's copy: 2 h**: a ceremony longer than 2 h would drop viewers at the 2 h mark. |

## What changed (repo)
- `_shared/stageToken.ts`: viewer token = `permissions: { canSend: false, hasPresence: false }` + muted + camera off + not owner. Only an explicit `viewer: true` from a non-host; the host is never a viewer; ordinary audience tokens are unchanged (they can still be promoted).
- `join-sound-stage` accepts `viewer`. `?viewer=1` on `/circle?join=<id>` (the hub link) asks for it; the sign-in round trip keeps it.
- `SoundStageRoom viewerOnly`: no mic check (and no microphone prompt, not even for one render: caught by a test), Daily created with no media source, no mute / camera / raise-hand controls, "You're watching live."

## Paste into production (`kretopia-app`, `join-sound-stage`): production's copy is older, so patch it, do not replace it
1. Add `_shared/stageToken.ts` (new file).
2. In `join-sound-stage/index.ts`: `import { stageTokenProperties } from "../_shared/stageToken.ts";`, read `viewer` with `stage_id` and `user_name`, and replace the `properties: { … }` object by
   `stageTokenProperties({ roomName: stage.room_name, userName: user_name, userId, exp, mode: stage.mode, isHost, viewer })`.
3. Set `exp` to `Math.floor(Date.now() / 1000) + 4 * 60 * 60` (production has 2 h). Check `create-sound-stage` for the room's own expiry too.
4. Do not POST-probe it. Rehearse (below).

## Rehearsal checklist (NOT TESTED until done on real devices)
Host opens the stage; a second account opens the hub link on a phone (mobile data) and a laptop; confirm: no microphone prompt, stage audio plays, the host is heard once (no echo with the venue PA), the viewer is absent from the host's participant list, the host's mute/camera work, a viewer cannot unmute or publish even from the browser console, a 3 h session does not drop viewers, and ~100 simultaneous viewers on venue Wi-Fi (Daily plan limits to confirm with Daily).

## Added 2026-11-30: the ceremony is 17:00 to 01:00 Bali time (8 hours)
- **The 4 h ceiling would end it at 21:00.** `create-sound-stage` gives the Daily room AND the host's token `exp = now + 4 h`; `join-sound-stage` gave every joiner 4 h (2 h in the older production copy). When the room expires, everyone is dropped.
- **Repo fix (this PR):** a Stage whose title matches /see … award(s)/ (for example "SEE Events Bali Awards 2026") gets 10 h for the room and every token (`_shared/stageToken.ts`, `stageSessionSeconds`). Every other Stage keeps 4 h.
- **Production:** (1) patch `create-sound-stage` and `join-sound-stage` the same way, and (2) for a Stage that already exists, extend its Daily room: `POST https://api.daily.co/v1/rooms/<room_name>` with `{"properties":{"exp":1796238000}}` (1796238000 = Thursday 3 Dec 2026 03:00 Bali time) and the Daily API key as a Bearer token. `room_name` is in `sound_stages` for that Stage id.
- **Create the Stage on the day (about 16:30), name it "SEE Events Bali Awards 2026", open the doors for the 17:00 start.** Hosts leaving ends a Stage for good; a dropped host re-enters from the Stage list.
- **Capacity:** an Audience Stage is capped at 200 participants by `create-sound-stage`; whether hidden (viewer) participants count towards Daily's limit is NOT verified. Check the expected audience size against that cap and your Daily plan.
