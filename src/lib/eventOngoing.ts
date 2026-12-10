// "Upcoming" lists used `start_time >= now`, so an event that had started but not finished vanished from the list the minute
// it began. The list now looks back and keeps whatever has not ended. An event with no end time is assumed to last 3 hours.
export const ONGOING_LOOKBACK_MS = 3 * 60 * 60 * 1000;

export function isMissingEndAndOld(e: { start_time: string; end_time?: string | null }, now: number = Date.now()): boolean {
  if (e.end_time) return false;
  const start = Date.parse(e.start_time);
  return Number.isFinite(start) && now - start > ONGOING_LOOKBACK_MS;
}
