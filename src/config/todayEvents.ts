// The events Today shows in its mission-control panel. Public by design: nothing personal lives here.
//
// Facts come only from what the team supplied or from repo config. Anything still unknown is `null` and marked TODO: an event whose
// REQUIRED fields (title, start date, place) are not all filled in is not published to members (see `visibleTodayEvents`), so no
// placeholder text ever reaches a screen. Fill the fields in here, in a pull request, and the event appears.

import { seeAwardsConfig, isAwardsStage } from "@/config/seeAwards";

export type TodayEventStatus = "UPCOMING" | "LIVE" | "PAST" | "ARCHIVE";

export interface TodayEventConfig {
  id: string;
  title: string | null;
  /** First day, YYYY-MM-DD (Bali time unless `startAt` carries an offset). */
  date: string | null;
  /** ISO start/end with an offset, when known: they decide LIVE. */
  startAt?: string | null;
  endAt?: string | null;
  place: string | null;
  /** One short line, in the team's words. */
  blurb: string | null;
  /** External page. */
  href: string | null;
  /** Page inside Kretopia (preferred for the call to action when set). */
  internalHref?: string | null;
  cta: string;
  /** Optional cover image path (under /public or an https URL). Missing, it is drawn as brand art. */
  image?: string | null;
  /** Which icon the art wears. */
  art: "trophy" | "spark" | "wave";
  /** SEE Awards only: also LIVE when its SoundStage is live. */
  awards?: boolean;
}

/** Past this many days an ended event is shown as ARCHIVE rather than PAST. */
export const ARCHIVE_AFTER_DAYS = 30;

export const TODAY_EVENTS: readonly TodayEventConfig[] = [
  {
    id: "see-awards-2026",
    title: "SEE Events Bali Awards 2026",
    date: "2026-12-02",
    startAt: "2026-12-02T17:00:00+08:00",
    endAt: "2026-12-03T01:00:00+08:00",
    place: "Double Six Rooftop, Seminyak, Bali",
    blurb: "Kretopia attends as a team.",
    href: "https://seeeventsbaliawards.com/",
    internalHref: "/see-awards",
    cta: "Open the awards",
    art: "trophy",
    awards: true,
  },
  {
    // TODO(CEO): exact name, date, place, link and result of the Kretopia Buildathon we took part in. No placard or ranking is claimed
    // until these are supplied; with `title`/`date`/`place` null the event stays hidden.
    id: "kretopia-buildathon",
    title: null,
    date: null,
    place: null,
    blurb: null,
    href: null,
    cta: "See the recap",
    art: "spark",
  },
  {
    // TODO(CEO): Ethan's event in Canggu (Bali): name, date, venue and link. Hidden until all three required fields are filled.
    id: "ethan-canggu",
    title: null,
    date: null,
    place: null,
    blurb: null,
    href: null,
    cta: "View the event",
    art: "wave",
  },
];

export interface TodayEvent extends Required<Pick<TodayEventConfig, "id" | "cta" | "art">> {
  title: string;
  place: string;
  blurb: string | null;
  /** Epoch ms of the start (from `startAt`, else noon-of-the-day in Bali time). */
  start: number;
  /** Epoch ms of the end, when known. */
  end: number | null;
  status: TodayEventStatus;
  href: string | null;
  internalHref: string | null;
  image: string | null;
}

const BALI_NOON = "T12:00:00+08:00";
const DAY = 86_400_000;

const has = (v: string | null | undefined): v is string => typeof v === "string" && v.trim().length > 0;

/** An event is publishable only when its required fields are real. */
export const isPublishable = (e: TodayEventConfig): boolean => has(e.title) && has(e.place) && (has(e.date) || has(e.startAt));

export function statusOf(start: number, end: number | null, now: number, live: boolean): TodayEventStatus {
  if (live) return "LIVE";
  const over = end ?? start + DAY;
  if (now >= start && now <= over) return "LIVE";
  if (now < start) return "UPCOMING";
  return now - over > ARCHIVE_AFTER_DAYS * DAY ? "ARCHIVE" : "PAST";
}

const RANK: Record<TodayEventStatus, number> = { LIVE: 0, UPCOMING: 1, PAST: 2, ARCHIVE: 3 };

/**
 * The events to show, in order: LIVE first, then upcoming by date (soonest first), then past (most recent first), then archive.
 * `liveStages` are the Stages live right now (id, title): the awards event is LIVE while its Stage is.
 */
export function visibleTodayEvents(
  now: number,
  liveStages: ReadonlyArray<{ id: string; title: string | null }> = [],
  events: readonly TodayEventConfig[] = TODAY_EVENTS,
): TodayEvent[] {
  const awards = seeAwardsConfig();
  const out: TodayEvent[] = [];
  for (const e of events) {
    if (!isPublishable(e)) continue;
    // The awards times come from the hub's own config when it has them, so the two never disagree.
    const startAt = (e.awards && awards.startAt) || e.startAt || null;
    const endAt = (e.awards && awards.endAt) || e.endAt || null;
    const start = Date.parse(startAt ?? `${e.date}${BALI_NOON}`);
    if (Number.isNaN(start)) continue;
    const parsedEnd = endAt ? Date.parse(endAt) : NaN;
    const end = Number.isNaN(parsedEnd) ? null : parsedEnd;
    const live = !!e.awards && liveStages.some((s) => isAwardsStage(s.id, s.title, awards.stageId));
    out.push({
      id: e.id,
      title: e.title as string,
      place: e.place as string,
      blurb: has(e.blurb) ? e.blurb : null,
      cta: e.cta,
      art: e.art,
      start,
      end,
      status: statusOf(start, end, now, live),
      href: has(e.href) ? e.href : null,
      internalHref: has(e.internalHref) ? e.internalHref : null,
      image: has(e.image) ? e.image : null,
    });
  }
  return out.sort((a, b) => {
    if (a.status !== b.status) return RANK[a.status] - RANK[b.status];
    return a.status === "UPCOMING" || a.status === "LIVE" ? a.start - b.start : b.start - a.start;
  });
}
