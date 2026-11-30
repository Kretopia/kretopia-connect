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
 *   startAt   ISO start with its offset; "" shows only the date
 *   endAt     ISO end with its offset: after it the page says the awards are over; "" never says so
 *   stageId   the awards SoundStage id (from its /circle/stage/<id> address); "" hides the join button
 *   youtubeId backup stream video id (11 characters); "" shows none
 */
export const SEE_AWARDS_PUBLISHED = {
  enabled: true,
  // Wednesday 2 December 2026, 17:00 to 01:00 the next morning, Bali time (WITA, UTC+8).
  startAt: "2026-12-02T17:00:00+08:00",
  endAt: "2026-12-03T01:00:00+08:00",
  // The Stage from the awards link. A Stage can be replaced on the day without publishing: /see-awards?stage=<id> overrides it.
  stageId: "1ca033d2-9fae-41a7-b304-f05d0d36ffe5",
  youtubeId: "",
};

/** True when the event pages are on: the published setting above, or VITE_FEATURE_SEE_AWARDS=true in the build environment. */
export const seeAwardsEnabled = (): boolean => SEE_AWARDS_PUBLISHED.enabled || import.meta.env.VITE_FEATURE_SEE_AWARDS === "true";

export interface SeeAwardsConfig {
  /** ISO start with its offset, e.g. 2026-12-02T18:00:00+08:00. Null until the organisers confirm the time. */
  startAt: string | null;
  /** ISO end with its offset. Null when not set. */
  endAt: string | null;
  /** The SoundStage the awards run on (the primary live experience). */
  stageId: string | null;
  /** Backup stream (YouTube video id), used only when the stage is not live. */
  youtubeId: string | null;
}

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
const YOUTUBE_ID = /^[\w-]{11}$/;

export function readSeeAwardsConfig(env: Record<string, string | undefined>): SeeAwardsConfig {
  const start = (env.VITE_SEE_AWARDS_START || SEE_AWARDS_PUBLISHED.startAt).trim();
  const end = (env.VITE_SEE_AWARDS_END || SEE_AWARDS_PUBLISHED.endAt).trim();
  const stage = (env.VITE_SEE_AWARDS_STAGE_ID || SEE_AWARDS_PUBLISHED.stageId).trim();
  const youtube = (env.VITE_SEE_AWARDS_YOUTUBE_ID || SEE_AWARDS_PUBLISHED.youtubeId).trim();
  return {
    startAt: start && Number.isFinite(Date.parse(start)) ? start : null,
    endAt: end && Number.isFinite(Date.parse(end)) ? end : null,
    stageId: stage && UUID.test(stage) ? stage : null,
    youtubeId: youtube && YOUTUBE_ID.test(youtube) ? youtube : null,
  };
}

export const seeAwardsConfig = (): SeeAwardsConfig =>
  readSeeAwardsConfig({
    VITE_SEE_AWARDS_START: import.meta.env.VITE_SEE_AWARDS_START,
    VITE_SEE_AWARDS_END: import.meta.env.VITE_SEE_AWARDS_END,
    VITE_SEE_AWARDS_STAGE_ID: import.meta.env.VITE_SEE_AWARDS_STAGE_ID,
    VITE_SEE_AWARDS_YOUTUBE_ID: import.meta.env.VITE_SEE_AWARDS_YOUTUBE_ID,
  });

/** The Stage to use: a valid `?stage=` id from the link wins over the published one, so a Stage can be replaced on the day without a publish. */
export const resolveAwardsStageId = (published: string | null, fromLink: string | null | undefined): string | null =>
  fromLink && UUID.test(fromLink.trim()) ? fromLink.trim() : published;

/** The Stage is the awards Stage when it is the configured one, or its name says so ("SEE Awards", "SEE Events Bali Awards"). */
export const isAwardsStage = (stageId: string | null | undefined, title: string | null | undefined, configuredId: string | null): boolean =>
  (!!stageId && stageId === configuredId) || /\bsee\b.*\bawards?\b/i.test(title ?? "");

/** What the awards QR opens for a given Stage: the awards page, already pointed at that Stage. */
export const awardsQrUrl = (stageId: string | null | undefined): string =>
  stageId && UUID.test(stageId) ? `${SEE_AWARDS_QR_URL}?stage=${stageId}` : SEE_AWARDS_QR_URL;
