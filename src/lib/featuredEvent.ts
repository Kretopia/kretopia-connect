/** Which upcoming event Events puts first: the soonest one that is still open to the person, preferring one with a cover image. Never invented: no event, no feature. */
export interface FeaturableEvent {
  id: string;
  start_time: string;
  status?: string | null;
  cover_image_url?: string | null;
  max_participants?: number | null;
  participant_count?: number | null;
}

const isFull = (e: FeaturableEvent) => (e.max_participants ?? 0) > 0 && (e.participant_count ?? 0) >= (e.max_participants ?? 0);

export function pickFeaturedEvent<T extends FeaturableEvent>(events: readonly T[], isEnded: (e: T) => boolean): T | null {
  const open = events.filter((e) => e.status !== "cancelled" && !isEnded(e) && !isFull(e) && Number.isFinite(Date.parse(e.start_time)));
  if (open.length === 0) return null;
  const bySoonest = [...open].sort((a, b) => Date.parse(a.start_time) - Date.parse(b.start_time));
  // A cover makes a better feature, but only among events that start within a week of the very next one: a distant event is not "next up".
  const horizon = Date.parse(bySoonest[0].start_time) + 7 * 86_400_000;
  return bySoonest.find((e) => !!e.cover_image_url && Date.parse(e.start_time) <= horizon) ?? bySoonest[0];
}
