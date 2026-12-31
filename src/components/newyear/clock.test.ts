import { describe, expect, it } from "vitest";
import { clockParts, FILM_YEAR, newYearClock } from "@/components/newyear/clock";

const at = (...args: [number, number, number, number?, number?, number?]) => new Date(...args).getTime();

describe("newYearClock", () => {
  it("counts to local midnight of the next 1 January", () => {
    const c = newYearClock(at(2026, 11, 31, 23, 59, 50));
    expect(c).toEqual({ year: FILM_YEAR, newYearsDay: false, left: 10 });
  });

  it("is New Year's Day from the first second, with nothing left to count", () => {
    const c = newYearClock(at(2027, 0, 1, 0, 0, 0));
    expect(c).toEqual({ year: 2027, newYearsDay: true, left: 0 });
    expect(newYearClock(at(2027, 0, 1, 18, 30)).newYearsDay).toBe(true);
  });

  it("goes on to the following year from 2 January", () => {
    expect(newYearClock(at(2027, 0, 2, 0, 0, 0)).year).toBe(2028);
  });

  it("splits seconds into days, hours, minutes and seconds", () => {
    expect(clockParts(2 * 86400 + 3 * 3600 + 4 * 60 + 5)).toEqual([2, 3, 4, 5]);
  });
});
