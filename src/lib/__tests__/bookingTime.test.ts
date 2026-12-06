import { describe, expect, it } from "vitest";
import { addDays, dayKey, differsFromVisitor, formatClock, formatCountdown, formatDayLong, groupSlotsByDay, slotView, zoneLabel, BALI_TZ } from "@/lib/booking/bookingTime";

const slot = (start_at: string, resource_id = "r1") => ({ start_at, end_at: start_at, resource_id, time_zone: BALI_TZ });

describe("booking time", () => {
  it("shows an instant on the professional's own clock (Bali is UTC+8)", () => {
    expect(formatClock("2026-12-14T02:00:00Z", BALI_TZ)).toBe("10:00");
    expect(formatDayLong("2026-12-14T02:00:00Z", BALI_TZ)).toBe("Monday 14 December");
    expect(zoneLabel("2026-12-14T02:00:00Z", BALI_TZ)).toBe("Bali time");
  });

  it("puts a late evening in Bali on the next calendar day relative to UTC", () => {
    expect(dayKey("2026-12-14T17:00:00Z", BALI_TZ)).toBe("2026-12-15");
    expect(dayKey("2026-12-14T17:00:00Z", "UTC")).toBe("2026-12-14");
  });

  it("adds days on the calendar, across month and leap boundaries", () => {
    expect(addDays("2026-12-30", 3)).toBe("2027-01-02");
    expect(addDays("2028-02-28", 1)).toBe("2028-02-29");
    expect(addDays("2026-03-01", -1)).toBe("2026-02-28");
  });

  it("only shows the visitor's clock when it differs", () => {
    expect(differsFromVisitor("2026-12-14T02:00:00Z", BALI_TZ, BALI_TZ)).toBe(false);
    expect(slotView("2026-12-14T02:00:00Z", BALI_TZ, BALI_TZ)).toEqual({ pro: "10:00", visitor: null });
    expect(slotView("2026-12-14T02:00:00Z", BALI_TZ, "Europe/Paris")).toEqual({ pro: "10:00", visitor: "03:00 your time" });
  });

  it("flags a different day for the visitor even at the same clock time", () => {
    expect(differsFromVisitor("2026-12-14T16:30:00Z", BALI_TZ, "UTC")).toBe(true);
  });

  it("groups slots by the professional's day, in time order", () => {
    const days = groupSlotsByDay([slot("2026-12-15T03:00:00Z"), slot("2026-12-14T02:00:00Z"), slot("2026-12-14T05:00:00Z")]);
    expect(days.map((d) => [d.key, d.slots.length])).toEqual([["2026-12-14", 2], ["2026-12-15", 1]]);
    expect(days[0].slots[0].start_at).toBe("2026-12-14T02:00:00Z");
  });

  it("formats a countdown and never goes negative", () => {
    expect(formatCountdown(24 * 60_000 + 59_000)).toBe("24:59");
    expect(formatCountdown(3_723_000)).toBe("1:02:03");
    expect(formatCountdown(-5000)).toBe("0:00");
  });
});
