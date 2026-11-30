// SEE Events Bali Awards 2026: public configuration of the /see-awards hub. Everything here is public by design (it is shown on the
// page). Nothing personal lives here: no winner names, contacts or codes.

export const SEE_AWARDS_TIME_ZONE = "Asia/Makassar"; // Bali (WITA, UTC+8)
/** What the SEE Awards QR code opens: the public awards page (watch live, claim a Passport). */
export const SEE_AWARDS_QR_URL = "https://www.kretopia.com/see-awards";
export const SEE_AWARDS_DATE_LABEL = "Wednesday 2 December 2026";

/**
 * The values of the published site. A published build receives no build variables (see vite.config.ts: public values are written in code),
 * so the event is switched on HERE, by a pull request. An environment value (local, CI, tests) still wins over these.
 *   enabled   true turns on /see-awards and /see-awards/claim
 *   startAt   ISO start with its offset, e.g. "2026-12-02T18:00:00+08:00"; "" shows only the date
 *   stageId   the awards SoundStage id (from its /circle/stage/<id> address); "" hides the join button
 *   youtubeId backup stream video id (11 characters); "" shows none
 */
export const SEE_AWARDS_PUBLISHED = { enabled: false, startAt: "", stageId: "", youtubeId: "" };

/** True when the event pages are on: the published setting above, or VITE_FEATURE_SEE_AWARDS=true in the build environment. */
export const seeAwardsEnabled = (): boolean => SEE_AWARDS_PUBLISHED.enabled || import.meta.env.VITE_FEATURE_SEE_AWARDS === "true";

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
  const start = (env.VITE_SEE_AWARDS_START || SEE_AWARDS_PUBLISHED.startAt).trim();
  const stage = (env.VITE_SEE_AWARDS_STAGE_ID || SEE_AWARDS_PUBLISHED.stageId).trim();
  const youtube = (env.VITE_SEE_AWARDS_YOUTUBE_ID || SEE_AWARDS_PUBLISHED.youtubeId).trim();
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
