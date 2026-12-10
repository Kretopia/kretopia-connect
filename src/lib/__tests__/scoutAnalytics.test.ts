import { describe, it, expect } from "vitest";
import { byField, bySource, changeFraction, countFound, foundSeries, funnel, previousFoundSeries } from "../scoutAnalytics";

const NOW = new Date(2026, 11, 10, 15, 0, 0);
const day = (offset: number) => new Date(2026, 11, 10 - offset, 10, 0, 0).toISOString();

describe("scoutAnalytics", () => {
  it("counts gigs found per day with a running total, and nothing outside the window", () => {
    const gigs = [{ scouted_at: day(0) }, { scouted_at: day(0) }, { scouted_at: day(2) }, { scouted_at: day(9) }];
    const s = foundSeries(gigs, 7, NOW);
    expect(s).toHaveLength(7);
    expect(s[6].found).toBe(2);
    expect(s[4].found).toBe(1);
    expect(s[6].cumulative).toBe(3);
  });

  it("reads the period before as its own window and compares counts", () => {
    const gigs = [{ scouted_at: day(1) }, { scouted_at: day(8) }, { scouted_at: day(9) }];
    expect(countFound(gigs, 7, 0, NOW)).toBe(1);
    expect(countFound(gigs, 7, 7, NOW)).toBe(2);
    expect(previousFoundSeries(gigs, 7, NOW).reduce((a, p) => a + p.found, 0)).toBe(2);
    expect(changeFraction(1, 2)).toBe(-0.5);
    expect(changeFraction(3, 0)).toBeNull();
  });

  it("builds the funnel from distinct gigs on the list only", () => {
    const gigs = [{ id: "a" }, { id: "b" }, { id: "c" }];
    const actions = [
      { scouted_gig_id: "a", action: "saved", outcome: null },
      { scouted_gig_id: "b", action: "apply_clicked", outcome: null },
      { scouted_gig_id: "c", action: "applied", outcome: "won" },
      { scouted_gig_id: "gone", action: "applied", outcome: "won" },
    ];
    const f = Object.fromEntries(funnel(gigs, actions).map((s) => [s.key, s.count]));
    expect(f).toEqual({ listed: 3, saved: 1, started: 2, applied: 1, won: 1 });
  });

  it("ranks sources and folds the tail into Other", () => {
    const gigs = ["a", "a", "b", "c", "d", "e", "f", "g", "h"].map((s) => ({ source: s, source_name: s.toUpperCase() }));
    const rows = bySource(gigs);
    expect(rows[0]).toMatchObject({ label: "A", count: 2 });
    expect(rows[rows.length - 1].label).toBe("Other");
    expect(rows.reduce((s, r) => s + r.share, 0)).toBeCloseTo(1);
  });

  it("groups by the family the title names", () => {
    const rows = byField([{ title: "Senior Graphic Designer", description: null }, { title: "Video Editor", description: null }, { title: "Brand Designer", description: null }]);
    expect(rows.reduce((s, r) => s + r.count, 0)).toBe(3);
    expect(rows[0].count).toBeGreaterThanOrEqual(1);
  });
});
