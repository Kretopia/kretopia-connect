// The Daily meeting-token properties for joining a Sound Stage. Pure, so the viewer rule is tested rather than trusted.
//
// A "viewer" is for a large public audience (the SEE Events Bali Awards): they watch and listen and can send nothing. Daily enforces this on
// its side with `permissions.canSend: false` (the browser cannot publish even if the client is modified), and `hasPresence: false` keeps a
// large audience out of the participant list. The host is never a viewer, and nothing else about the normal stage changes: an ordinary
// audience member still starts muted and can be promoted by the host.

export interface StageTokenInput {
  roomName: string;
  userName: string;
  userId: string;
  exp: number;
  mode: string | null | undefined;
  isHost: boolean;
  /** Asked for by the joiner; honoured only for someone who is not the host. */
  viewer?: unknown;
}

export function stageTokenProperties(i: StageTokenInput): Record<string, unknown> {
  const base = {
    room_name: i.roomName,
    user_name: i.userName || "Guest",
    user_id: i.userId,
    exp: i.exp,
    start_video_off: i.mode === "audio" || !i.isHost,
    start_audio_off: !i.isHost,
    is_owner: i.isHost,
  };
  if (i.viewer === true && !i.isHost) {
    return { ...base, start_video_off: true, start_audio_off: true, is_owner: false, permissions: { canSend: false, hasPresence: false } };
  }
  return base;
}

// ── Session length for the SEE Awards Stage ───────────────────────────────────────────────────────────────────────────
// The shared ceiling (4 h, roomSessionLimits.ts) would end an 8-hour ceremony (17:00 to 01:00) at 21:00: the room, the host's token and every
// viewer's token all stop. A Stage whose title says it is the SEE Awards runs up to 10 hours. Only that exception: every other Stage keeps its
// ceiling. (The title test is the same as the client's isAwardsStage in src/config/seeAwards.ts; the two cannot share a file.)
export const AWARDS_SESSION_SECONDS = 10 * 60 * 60;
export const isAwardsStageTitle = (title: string | null | undefined): boolean => /\bsee\b.*\bawards?\b/i.test(title ?? "");
export const stageSessionSeconds = (title: string | null | undefined, defaultSeconds: number): number =>
  isAwardsStageTitle(title) ? Math.max(defaultSeconds, AWARDS_SESSION_SECONDS) : defaultSeconds;
