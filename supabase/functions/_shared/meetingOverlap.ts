// book-meeting overlap rule. `meetings` stores only the START of a call, so the length of an existing call is read from where it is known:
// the title book-meeting writes ("... — 30m"), else a conservative default. Pure and dependency-free so it is tested without Deno.
export const DEFAULT_MEETING_MINUTES = 60;
export const MAX_MEETING_MINUTES = 240;

export interface ExistingMeeting { scheduled_for: string | null; title?: string | null; scheduled_end?: string | null }

/** `Dewi ↔ Noé — 45m` -> 45; null when the title carries no length. */
export function durationFromTitle(title: unknown): number | null {
  if (typeof title !== "string") return null;
  const m = /—\s*(\d{1,3})m\s*$/.exec(title.trim());
  const n = m ? Number(m[1]) : NaN;
  return Number.isFinite(n) && n >= 1 && n <= MAX_MEETING_MINUTES ? n : null;
}

/** How far before a new start an existing call can begin and still run into it. */
export const LOOKBACK_MS = MAX_MEETING_MINUTES * 60_000;

/** Does a call of `durationMinutes` starting at `startMs` overlap any existing one? Back-to-back (one ends exactly when the next starts) is allowed. */
/** `assumedMinutes` is used for a call with neither an end time nor a length in its title (the function assumes 60). */
export function overlapsExisting(startMs: number, durationMinutes: number, existing: readonly ExistingMeeting[], assumedMinutes: number = DEFAULT_MEETING_MINUTES): boolean {
  const endMs = startMs + durationMinutes * 60_000;
  return existing.some((e) => {
    if (!e.scheduled_for) return false;
    const s = Date.parse(e.scheduled_for);
    if (!Number.isFinite(s)) return false;
    const recordedEnd = e.scheduled_end ? Date.parse(e.scheduled_end) : NaN;
    const eEnd = Number.isFinite(recordedEnd) && recordedEnd > s ? recordedEnd : s + (durationFromTitle(e.title) ?? assumedMinutes) * 60_000;
    return s < endMs && eEnd > startMs;
  });
}
