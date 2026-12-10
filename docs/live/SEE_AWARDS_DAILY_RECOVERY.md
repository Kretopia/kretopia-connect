# Recover what Daily still holds for the SEE Awards live

For Noé. Read-only calls. They use the Daily API key, which is a secret: keep it in your shell environment (`export DAILY_API_KEY=…`), never paste it into a chat, a ticket or the repo. I have not run any of this.
Daily's documentation does **not** state how long recordings, meeting analytics or participant data are kept, so do this **today**.

## 1. Find the room (our database, SQL editor on the production backend, read-only)

```sql
select id, title, room_name, room_url, created_at, ended_at, participant_count, host_user_id
  from public.sound_stages
 where title ilike '%awards%' or title ilike '%see%'
 order by created_at desc limit 10;
```
`room_name` starts with `ss-`. Note it as `ROOM`.

Also check whether a recording row exists:
```sql
select id, call_kind, status, recording_id, duration_seconds, created_at
  from public.call_transcripts
 where call_kind = 'sound_stage' and call_id = '<stage id from above>';
```
No row = the webhook never received a finished recording for it (not recorded, or Daily has it but the webhook failed).

## 2. Ask Daily for recordings (dashboard first, then API)

Dashboard: Daily → **Recordings** tab → filter by room name. If a recording exists, **download it now** and store it in our own storage.

API (same information):
```bash
curl -s -H "Authorization: Bearer $DAILY_API_KEY" "https://api.daily.co/v1/recordings?room_name=ROOM&limit=50" | python3 -m json.tool
```
Each item: `id`, `status` (`finished` is good), `duration`, `start_ts`, `max_participants`. Then a download link for one recording:
```bash
curl -s -H "Authorization: Bearer $DAILY_API_KEY" "https://api.daily.co/v1/recordings/RECORDING_ID/access-link"
```
If there are recordings but we have no `call_transcripts` row, the webhook missed it. Tell me the recording ids and I will give the exact insert (read-only until you approve).

## 3. Ask Daily for the sessions and participants (the numbers)

List the meetings (sessions) of the room around the event:
```bash
curl -s -H "Authorization: Bearer $DAILY_API_KEY" "https://api.daily.co/v1/meetings?room=ROOM&limit=50" | python3 -m json.tool
```
For each meeting `id`, the participants (join_time, duration, user_id, user_name):
```bash
curl -s -H "Authorization: Bearer $DAILY_API_KEY" "https://api.daily.co/v1/meetings/MEETING_ID/participants?limit=100" | python3 -m json.tool > participants-MEETING_ID.json
```
If there are more than 100, page with the `joined_after` parameter (pass the `joined_at`/join time of the last row you got) until the list is empty; the parameter names are from Daily's current docs, check the response if one is rejected. Daily's docs say participant records appear after ~10 s in the room and have ~15 s granularity.

**Important caveat**: audience tokens were minted with `hasPresence: false`. Daily's docs say such users do not appear in `participants()`; they do **not** say whether those users appear in `/meetings/…/participants`. So the numbers may count only the host, speakers and any non-viewer joiners. Treat a low number as "possibly incomplete", not as the audience size. Dashboard route for a second opinion: Daily → **Meetings**/**Logs** (per session, peak participants).

Count what you get:
```bash
python3 - <<'PY'
import json,glob,collections
rows=[]
for f in glob.glob("participants-*.json"):
    rows += json.load(open(f)).get("data", [])
users={r.get("user_id") or r.get("participant_id") for r in rows}
print("rows:",len(rows),"distinct users:",len(users))
print("longest minutes:",round(max((r.get("duration",0) for r in rows),default=0)/60,1))
PY
```

## 4. Our own number (signed-in joins), from the stage row
`participant_count` on `sound_stages` is "number of token mints" (racy, never decremented). Use it only as an upper hint for signed-in joins.

## 5. What to send me
Room name, stage id, the recordings list (ids/status/duration), the meetings list (ids, start, duration, max participants). No API key. I will turn it into the post-event summary and, if a recording exists without a row, the exact repair.
