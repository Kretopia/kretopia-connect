import { describe, expect, it } from "vitest";
import { statusOf, TODAY_EVENTS, visibleTodayEvents, type TodayEventConfig } from "../todayEvents";

const base = (over: Partial<TodayEventConfig>): TodayEventConfig => ({ id: "x", title: "T", date: "2026-12-02", place: "P", blurb: null, href: null, cta: "Go", art: "spark", ...over });
const at = (iso: string) => Date.parse(iso);

describe("Today events", () => {
  it("shows the SEE Awards and hides the events whose facts are still to be supplied", () => {
    const ids = visibleTodayEvents(at("2026-11-30T00:00:00Z")).map((e) => e.id);
    expect(ids).toEqual(["see-awards-2026"]);
    // the two placeholders really are placeholders in the shipped config
    expect(TODAY_EVENTS.filter((e) => e.title === null).map((e) => e.id)).toEqual(["kretopia-buildathon", "ethan-canggu"]);
  });

  it("gives the awards the supplied venue and both links", () => {
    const [awards] = visibleTodayEvents(at("2026-11-30T00:00:00Z"));
    expect(awards).toMatchObject({ title: "SEE Events Bali Awards 2026", place: "Double Six Rooftop, Seminyak, Bali", href: "https://seeeventsbaliawards.com/", internalHref: "/see-awards", status: "UPCOMING" });
  });

  it("an event with any required field missing is never shown", () => {
    const events = [base({ id: "no-title", title: null }), base({ id: "no-place", place: "  " }), base({ id: "no-date", date: null }), base({ id: "ok" })];
    expect(visibleTodayEvents(at("2026-11-01T00:00:00Z"), [], events).map((e) => e.id)).toEqual(["ok"]);
  });

  it("is LIVE during the ceremony window and PAST after it, then ARCHIVE after 30 days", () => {
    expect(visibleTodayEvents(at("2026-12-02T10:30:00Z"))[0].status).toBe("LIVE"); // 18:30 in Bali
    expect(visibleTodayEvents(at("2026-12-03T02:00:00Z"))[0].status).toBe("PAST"); // 10:00 the next morning in Bali
    expect(visibleTodayEvents(at("2027-02-01T00:00:00Z"))[0].status).toBe("ARCHIVE");
  });

  it("is LIVE while its Stage is live, even before the start time", () => {
    const live = [{ id: "a-stage", title: "SEE Events Bali Awards 2026" }];
    expect(visibleTodayEvents(at("2026-12-01T00:00:00Z"), live)[0].status).toBe("LIVE");
    expect(visibleTodayEvents(at("2026-12-01T00:00:00Z"), [{ id: "b", title: "Open mic" }])[0].status).toBe("UPCOMING");
  });

  it("orders LIVE, then upcoming soonest first, then past most recent first, then archive", () => {
    const now = at("2026-12-10T00:00:00Z");
    const events = [
      base({ id: "arch", date: "2026-01-01" }), base({ id: "past-old", date: "2026-12-01" }), base({ id: "past-new", date: "2026-12-08" }),
      base({ id: "up-late", date: "2027-03-01" }), base({ id: "up-soon", date: "2026-12-20" }),
    ];
    expect(visibleTodayEvents(now, [], events).map((e) => e.id)).toEqual(["up-soon", "up-late", "past-new", "past-old", "arch"]);
  });

  it("statusOf treats an event with no end as a one-day event", () => {
    const start = at("2026-12-02T00:00:00Z");
    expect(statusOf(start, null, start + 3_600_000, false)).toBe("LIVE");
    expect(statusOf(start, null, start + 2 * 86_400_000, false)).toBe("PAST");
  });
});
