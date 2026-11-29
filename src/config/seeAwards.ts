// SEE Events Bali Awards 2026: public configuration of the /see-awards hub. Everything here is public by design (it is shown on the
// page). Nothing personal lives here: no winner names, contacts or codes.

export const SEE_AWARDS_TIME_ZONE = "Asia/Makassar"; // Bali (WITA, UTC+8)
export const SEE_AWARDS_DATE_LABEL = "Wednesday 2 December 2026";

export interface SeeAwardsConfig {
  /** ISO start with its offset, e.g. 2026-12-02T18:00:00+08:00. Null until the organisers confirm the time. */
  startAt: string | null;
  /** The SoundStage the awards run on (the primary live experience). */
  stageId: string | null;
  /** Backup stream (YouTube video id), used only when the stage is not live. */
  youtubeId: string | null;
}

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
const YOUTUBE_ID = /^[\w-]{11}$/;

export function readSeeAwardsConfig(env: Record<string, string | undefined>): SeeAwardsConfig {
  const start = env.VITE_SEE_AWARDS_START?.trim();
  const stage = env.VITE_SEE_AWARDS_STAGE_ID?.trim();
  const youtube = env.VITE_SEE_AWARDS_YOUTUBE_ID?.trim();
  return {
    startAt: start && Number.isFinite(Date.parse(start)) ? start : null,
    stageId: stage && UUID.test(stage) ? stage : null,
    youtubeId: youtube && YOUTUBE_ID.test(youtube) ? youtube : null,
  };
}

export const seeAwardsConfig = (): SeeAwardsConfig =>
  readSeeAwardsConfig({
    VITE_SEE_AWARDS_START: import.meta.env.VITE_SEE_AWARDS_START,
    VITE_SEE_AWARDS_STAGE_ID: import.meta.env.VITE_SEE_AWARDS_STAGE_ID,
    VITE_SEE_AWARDS_YOUTUBE_ID: import.meta.env.VITE_SEE_AWARDS_YOUTUBE_ID,
  });
