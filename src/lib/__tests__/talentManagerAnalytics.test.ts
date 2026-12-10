import { describe, expect, it } from "vitest";
import {
  activeTalents, byStatus, bySourceType, commissionSeries, commissionTotals, countJoined, earningsByTalent, primaryCurrency, rosterSeries, previousRosterSeries,
  type Commission,
} from "../talentManagerAnalytics";

const NOW = new Date("2026-12-10T12:00:00Z");
const day = (n: number) => new Date(NOW.getTime() - n * 86_400_000).toISOString();
const com = (o: Partial<Commission>): Commission => ({ id: Math.random().toString(), gross_amount: 100, commission_amount: 10, commission_rate: 10, source_type: "gig", status: "pending", currency: "USD", created_at: day(0), ...o });

describe("roster series", () => {
  const refs = [{ referred_at: day(0) }, { referred_at: day(0) }, { referred_at: day(2) }, { referred_at: day(10) }, { referred_at: "garbage" }];
  it("counts per day with a running total, ignoring unreadable dates", () => {
    const s = rosterSeries(refs, 7, NOW);
    expect(s).toHaveLength(7);
    expect(s[6].value).toBe(2);
    expect(s[4].value).toBe(1);
    expect(s[6].cumulative).toBe(3);
  });
  it("reads the period before from the same rows", () => {
    expect(previousRosterSeries(refs, 7, NOW)[6 - 3].value).toBe(1);
    expect(countJoined(refs, 7, 0, NOW)).toBe(3);
    expect(countJoined(refs, 7, 7, NOW)).toBe(1);
  });
});

describe("commissions", () => {
  it("never adds amounts from another currency", () => {
    const rows = [com({ commission_amount: 10, status: "paid" }), com({ commission_amount: 5 }), com({ commission_amount: 99, currency: "EUR", status: "paid" }), com({ commission_amount: 1, status: "paid" })];
    expect(primaryCurrency(rows)).toBe("USD");
    expect(commissionTotals(rows)).toEqual({ currency: "USD", paid: 11, pending: 5, otherCurrency: 1, count: 4 });
    expect(commissionSeries(rows, "USD", 7, NOW)[6].value).toBe(16);
  });
  it("defaults to USD with no rows", () => {
    expect(commissionTotals([])).toMatchObject({ currency: "USD", paid: 0, pending: 0 });
  });
  it("ranks earnings per talent and skips rows with no talent", () => {
    const rows = [com({ talent_user_id: "a", commission_amount: 5 }), com({ talent_user_id: "b", commission_amount: 20 }), com({ talent_user_id: "a", commission_amount: 20 }), com({})];
    expect(earningsByTalent(rows, "USD")).toEqual([{ talentId: "a", amount: 25, bookings: 2 }, { talentId: "b", amount: 20, bookings: 1 }]);
  });
});

describe("breakdowns", () => {
  it("groups by status and by source with shares", () => {
    const rows = byStatus([{ status: "active" }, { status: "active" }, { status: "invited_pending" }]);
    expect(rows[0]).toMatchObject({ label: "Active", count: 2 });
    expect(rows[1].label).toBe("Invited pending");
    expect(rows[0].share).toBeCloseTo(2 / 3);
    expect(bySourceType([{ source_type: "gig" }, { source_type: "milestone" }, { source_type: "gig" }])[0]).toMatchObject({ label: "Gig", count: 2 });
    expect(activeTalents([{ status: "active" }, { status: "x" }])).toBe(1);
  });
});
