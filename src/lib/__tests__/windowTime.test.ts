import { describe, expect, it } from "vitest";
import { fitsAnyWindow, instantFromZoned, safeZone, zonedParts } from "../../../supabase/functions/_shared/windowTime";

const BALI = "Asia/Makassar";   // UTC+8, no daylight saving
const monday = { weekday: 1, start_minute: 9 * 60, end_minute: 17 * 60, timezone: BALI };
// Monday 14 December 2026

describe("booking windows are read on their own clock", () => {
  it("09:00 in Bali is 01:00 UTC, and the way back agrees", () => {
    const ms = instantFromZoned(2026, 12, 14, 9 * 60, BALI);
    expect(new Date(ms).toISOString()).toBe("2026-12-14T01:00:00.000Z");
    expect(zonedParts(ms, BALI)).toMatchObject({ weekday: 1, minute: 540, y: 2026, m: 12, d: 14 });
  });
  it("accepts a Bali slot that UTC maths rejected, and rejects the slot UTC maths wrongly accepted", () => {
    const nineBali = Date.parse("2026-12-14T01:00:00Z");     // 09:00 Bali: inside 09:00-17:00
    const nineUtc = Date.parse("2026-12-14T09:00:00Z");      // 17:00 Bali: after the window
    expect(fitsAnyWindow(nineBali, 30, [monday])).toBe(true);
    expect(fitsAnyWindow(nineUtc, 30, [monday])).toBe(false);
  });
  it("respects the end of the window and the whole duration", () => {
    expect(fitsAnyWindow(Date.parse("2026-12-14T08:30:00Z"), 30, [monday])).toBe(true);   // 16:30-17:00 Bali
    expect(fitsAnyWindow(Date.parse("2026-12-14T08:30:00Z"), 60, [monday])).toBe(false);  // would end 17:30 Bali
  });
  it("uses the weekday of the window's zone: 00:30 Tuesday in Bali is still Monday in UTC", () => {
    expect(zonedParts(Date.parse("2026-12-14T16:30:00Z"), BALI).weekday).toBe(2);
    const tuesday = { ...monday, weekday: 2 };
    const tenTuesdayBali = Date.parse("2026-12-15T02:00:00Z");   // Tuesday 10:00 in Bali, Tuesday 02:00 in UTC
    expect(fitsAnyWindow(tenTuesdayBali, 30, [tuesday])).toBe(true);
    expect(fitsAnyWindow(tenTuesdayBali, 30, [monday])).toBe(false);
    expect(fitsAnyWindow(Date.parse("2026-12-14T23:30:00Z"), 30, [tuesday])).toBe(false);   // 07:30 Tuesday in Bali: before 09:00
  });
  it("falls back to UTC for a missing or unreadable zone, as before", () => {
    expect(safeZone(undefined)).toBe("UTC");
    expect(safeZone("Not/AZone")).toBe("UTC");
    expect(fitsAnyWindow(Date.parse("2026-12-14T09:00:00Z"), 30, [{ ...monday, timezone: null }])).toBe(true);
  });
  it("is stable across a daylight-saving zone", () => {
    const ms = instantFromZoned(2026, 7, 6, 9 * 60, "Europe/Paris");
    expect(new Date(ms).toISOString()).toBe("2026-07-06T07:00:00.000Z");
  });
});
