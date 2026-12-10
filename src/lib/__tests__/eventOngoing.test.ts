import { describe, expect, it } from "vitest";
import { getEventTiming } from "../eventTime";
import { ONGOING_LOOKBACK_MS, isMissingEndAndOld } from "../eventOngoing";

const now = Date.parse("2026-12-10T20:00:00Z");
const keep = (e: { start_time: string; end_time: string | null }) => !getEventTiming(e, now).ended && !isMissingEndAndOld(e, now);

describe("ongoing events stay in the list", () => {
  it("keeps an event that started an hour ago and ends in an hour", () => {
    expect(keep({ start_time: "2026-12-10T19:00:00Z", end_time: "2026-12-10T21:00:00Z" })).toBe(true);
  });
  it("drops an event that already ended", () => {
    expect(keep({ start_time: "2026-12-10T16:00:00Z", end_time: "2026-12-10T18:00:00Z" })).toBe(false);
  });
  it("keeps a no-end event for 3 hours after it starts, then drops it", () => {
    expect(keep({ start_time: "2026-12-10T18:30:00Z", end_time: null })).toBe(true);
    expect(keep({ start_time: "2026-12-10T16:00:00Z", end_time: null })).toBe(false);
  });
  it("keeps upcoming events", () => {
    expect(keep({ start_time: "2026-12-11T10:00:00Z", end_time: null })).toBe(true);
    expect(ONGOING_LOOKBACK_MS).toBe(10_800_000);
  });
});
