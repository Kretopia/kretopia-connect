import { describe, expect, it } from "vitest";
import { durationFromTitle, overlapsExisting } from "../../../supabase/functions/_shared/meetingOverlap";

const at = (hhmm: string) => Date.parse(`2026-12-14T${hhmm}:00Z`);
const call = (hhmm: string, mins: number | null) => ({ scheduled_for: `2026-12-14T${hhmm}:00Z`, title: mins ? `Dewi ↔ Noé — ${mins}m` : "Studio session" });

describe("an overlapping call", () => {
  it("is caught when a longer existing call is still running (the old ±duration check missed this)", () => {
    expect(overlapsExisting(at("10:45"), 30, [call("10:00", 60)])).toBe(true);   // 10:00-11:00 vs 10:45-11:15
  });
  it("is caught when the new call runs into one that starts later", () => {
    expect(overlapsExisting(at("09:30"), 60, [call("10:00", 30)])).toBe(true);
  });
  it("allows back-to-back calls and distant ones", () => {
    expect(overlapsExisting(at("11:00"), 30, [call("10:00", 60)])).toBe(false);
    expect(overlapsExisting(at("09:00"), 60, [call("10:00", 30)])).toBe(false);
    expect(overlapsExisting(at("15:00"), 30, [call("10:00", 60)])).toBe(false);
  });
  it("reads a length from the title, and assumes 60 minutes when there is none", () => {
    expect(durationFromTitle("Dewi ↔ Noé — 45m")).toBe(45);
    expect(durationFromTitle("Studio session")).toBeNull();
    expect(durationFromTitle("x — 999m")).toBeNull();
    expect(overlapsExisting(at("10:50"), 10, [call("10:00", null)])).toBe(true);    // assumed 10:00-11:00
    expect(overlapsExisting(at("11:00"), 10, [call("10:00", null)])).toBe(false);
  });
  it("ignores an existing call with no usable start", () => {
    expect(overlapsExisting(at("10:00"), 30, [{ scheduled_for: null }, { scheduled_for: "not a date" }])).toBe(false);
  });
});

describe("the booking page's view of busy time", () => {
  const rec = (start: string, end: string | null) => ({ scheduled_for: `2026-12-14T${start}:00Z`, scheduled_end: end ? `2026-12-14T${end}:00Z` : null });
  it("hides a slot inside a longer recorded call, but not the one right after it", () => {
    expect(overlapsExisting(at("10:30"), 30, [rec("10:00", "11:00")], 30)).toBe(true);
    expect(overlapsExisting(at("11:00"), 30, [rec("10:00", "11:00")], 30)).toBe(false);
  });
  it("without a recorded end, assumes the window's own slot length", () => {
    expect(overlapsExisting(at("10:00"), 30, [rec("10:00", null)], 30)).toBe(true);
    expect(overlapsExisting(at("10:30"), 30, [rec("10:00", null)], 30)).toBe(false);   // a 30-minute call is over by 10:30
    expect(overlapsExisting(at("10:30"), 30, [rec("10:00", null)])).toBe(true);        // the server's default of 60 is stricter
  });
  it("ignores a recorded end that is not after the start", () => {
    expect(overlapsExisting(at("10:30"), 30, [rec("10:00", "10:00")], 30)).toBe(false);
  });
});
