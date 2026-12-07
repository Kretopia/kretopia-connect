// Booking windows (creator_booking_windows) store weekday and minutes on the CLOCK OF THE WINDOW'S OWN TIME ZONE (`timezone`, for example
// Asia/Makassar). Slots must be read and built on that clock, not on UTC: 09:00 in Bali is 01:00 UTC. Pure and dependency-free (Intl only),
// shared by the booking page (to build slot instants) and the book-meeting function (to validate one), so the two can never disagree.

export interface BookingWindow { weekday: number; start_minute: number; end_minute: number; timezone?: string | null }

/** A zone name Intl accepts, else UTC (what every window did before this fix, so an unreadable zone behaves as it did). */
export function safeZone(zone: unknown): string {
  if (typeof zone !== "string" || !zone) return "UTC";
  try { new Intl.DateTimeFormat("en-US", { timeZone: zone }); return zone; } catch { return "UTC"; }
}

const WEEKDAYS = ["Sun", "Mon", "Tue", "Wed", "Thu", "Fri", "Sat"];

/** Weekday (0 = Sunday), minutes after local midnight and the local calendar date of an instant, in a zone. */
export function zonedParts(ms: number, zone: string): { weekday: number; minute: number; y: number; m: number; d: number } {
  const parts = new Intl.DateTimeFormat("en-US", { timeZone: zone, hourCycle: "h23", weekday: "short", year: "numeric", month: "numeric", day: "numeric", hour: "numeric", minute: "numeric" }).formatToParts(new Date(ms));
  const get = (t: string) => parts.find((p) => p.type === t)?.value ?? "0";
  return { weekday: WEEKDAYS.indexOf(get("weekday")), minute: Number(get("hour")) % 24 * 60 + Number(get("minute")), y: Number(get("year")), m: Number(get("month")), d: Number(get("day")) };
}

/** The instant (ms) at which the wall clock of `zone` reads y-m-d and `minute` minutes after midnight. */
export function instantFromZoned(y: number, m: number, d: number, minute: number, zone: string): number {
  const wall = Date.UTC(y, m - 1, d, Math.floor(minute / 60), minute % 60);
  let guess = wall;
  for (let i = 0; i < 2; i++) {   // the second pass settles a guess that landed across a daylight-saving change
    const p = zonedParts(guess, zone);
    guess += wall - Date.UTC(p.y, p.m - 1, p.d, Math.floor(p.minute / 60), p.minute % 60);
  }
  return guess;
}

/** Does a booking of `durationMinutes` starting at `startMs` lie inside one of the windows, read on each window's own clock? */
export function fitsAnyWindow(startMs: number, durationMinutes: number, windows: readonly BookingWindow[]): boolean {
  return windows.some((w) => {
    const p = zonedParts(startMs, safeZone(w.timezone));
    return p.weekday === w.weekday && p.minute >= w.start_minute && p.minute + durationMinutes <= w.end_minute;
  });
}
