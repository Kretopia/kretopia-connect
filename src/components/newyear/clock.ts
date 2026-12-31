/** The year the film is made for. The counter itself keeps working for the years after. */
export const FILM_YEAR = 2027;

/** Midnight at the start of 2027 in the visitor's own time zone: everyone counts down to their own New Year. */
export const NEW_YEAR_AT = new Date(2027, 0, 1, 0, 0, 0).getTime();
/** The New Year Kreto replaces the hero drawing on 31 December and 1 January only (the visitor's own days), so the Christmas drawing keeps its own days. */
export const NEW_YEAR_PARTY_FROM = new Date(2026, 11, 31, 0, 0, 0).getTime();
export const NEW_YEAR_PARTY_UNTIL = new Date(2027, 0, 2, 0, 0, 0).getTime();
/** The strip goes away a week into the year. */
export const NEW_YEAR_STRIP_UNTIL = new Date(2027, 0, 8, 0, 0, 0).getTime();

export interface NewYearClock {
  /** The New Year being counted to, or, on 1 January, the one that has just begun. */
  year: number;
  /** It is 1 January in the visitor's own time zone. */
  newYearsDay: boolean;
  /** Whole seconds until local midnight of that New Year (0 once it has arrived). */
  left: number;
}

/** Everything is read in the visitor's own time zone, offset changes included: `new Date(year, 0, 1)` is local midnight. */
export function newYearClock(now: number): NewYearClock {
  const date = new Date(now);
  const newYearsDay = date.getMonth() === 0 && date.getDate() === 1;
  const year = date.getFullYear() + (newYearsDay ? 0 : 1);
  const left = Math.max(0, Math.ceil((new Date(year, 0, 1).getTime() - now) / 1000));
  return { year, newYearsDay, left };
}

export function clockParts(left: number): [number, number, number, number] {
  return [Math.floor(left / 86400), Math.floor(left / 3600) % 24, Math.floor(left / 60) % 60, left % 60];
}
