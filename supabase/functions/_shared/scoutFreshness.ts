// Is a saved opportunity still current? Pure rules, used by the scan's revalidation and by the app's labels.
//
// Policy (the product brief): prefer the last 7 days, strongly prefer the last 14, leave out anything older than 30 unless it was
// checked and found open, and remove a closed posting as soon as it is seen closed. A date is never presented as newer than it is:
// "posted" is the board's own date, "found" is when Scout first saw it, "verified" is the last time its page answered as open.

export const FRESH_DAYS = 7;
export const RECENT_DAYS = 14;
export const MAX_DAYS = 30;

const DAY = 86_400_000;

/** Words a board prints on a posting that is over. Deliberately narrow: a phrase that could appear in a live job description is not here. */
const CLOSED_TEXT = /\b(no longer accepting applications|this (job|position|role|listing|posting|vacancy) (is|has been) (closed|filled|removed|expired|no longer available)|(job|position|role|listing|posting) (has )?expired|position (has been|is) filled|applications (are|have) (now )?closed|this job is no longer available|job not found|posting not found)\b/i;

export type ListingState = "open" | "closed" | "stale" | "unknown";

export interface ListingCheck {
  /** HTTP status of the posting's page, or null when it could not be reached (timeout, blocked, refused). */
  status: number | null;
  /** The page's text, when it answered. */
  text?: string | null;
  /** The board's own date, when it gave one. */
  postedAt?: string | null;
  /** When Scout first saw it. */
  scoutedAt: string;
  now: Date;
}

/**
 * What one look at a posting's page says about it.
 *  - closed: the page is gone (404 / 410) or says so.
 *  - open: the page answered and does not say it is over.
 *  - stale: past 30 days by its own date (or by the date Scout found it, when it has none) and not seen open.
 *  - unknown: the page could not be read (blocked, timed out, server error). Nothing is concluded from that.
 */
export function listingState({ status, text, postedAt, scoutedAt, now }: ListingCheck): ListingState {
  if (status === 404 || status === 410) return "closed";
  const answered = status !== null && status >= 200 && status < 300;
  if (answered && text && CLOSED_TEXT.test(text.slice(0, 200_000))) return "closed";
  if (answered) return "open";
  const since = Date.parse(postedAt || scoutedAt);
  if (Number.isFinite(since) && now.getTime() - since > MAX_DAYS * DAY) return "stale";
  return "unknown";
}

export type FreshnessTier = "week" | "fortnight" | "month" | "old";

export interface Freshness {
  tier: FreshnessTier;
  /** Which date the age is counted from. Only "posted" is the board's own. */
  basis: "posted" | "found";
  days: number;
}

/** How current a saved gig is, from the dates it really has. */
export function freshnessOf(gig: { posted_at?: string | null; scouted_at: string }, now: Date = new Date()): Freshness {
  const basis = gig.posted_at ? "posted" : "found";
  const at = Date.parse(gig.posted_at || gig.scouted_at);
  const days = Number.isFinite(at) ? Math.max(0, Math.floor((now.getTime() - at) / DAY)) : MAX_DAYS + 1;
  return { basis, days, tier: days <= FRESH_DAYS ? "week" : days <= RECENT_DAYS ? "fortnight" : days <= MAX_DAYS ? "month" : "old" };
}

/** The two dates a scan keeps in a row's `raw` column, read defensively: the column is free-form JSON. */
export function rawDates(raw: unknown): { verified_at: string | null; closed_at: string | null } {
  const rec = raw && typeof raw === "object" && !Array.isArray(raw) ? (raw as Record<string, unknown>) : {};
  const date = (v: unknown) => (typeof v === "string" && Number.isFinite(Date.parse(v)) ? v : null);
  return { verified_at: date(rec.verified_at), closed_at: date(rec.closed_at) };
}

/** True when a gig should no longer be listed: its board says it closed, or it is past 30 days and was not seen open since. */
export function isPastFreshness(gig: { posted_at?: string | null; scouted_at: string; raw?: unknown }, now: Date = new Date()): boolean {
  const { verified_at, closed_at } = rawDates(gig.raw);
  if (closed_at) return true;
  if (freshnessOf(gig, now).tier !== "old") return false;
  const verified = Date.parse(verified_at ?? "");
  return !(Number.isFinite(verified) && now.getTime() - verified <= RECENT_DAYS * DAY);
}
