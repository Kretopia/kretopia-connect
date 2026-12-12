import { describe, expect, it } from "vitest";
import { MV2_MAX_BPS, bpsToPercent, describeManagerError, formatMinor, hasTestRows, minorPerMajor, parseMajorToMinor, parsePercentToBps, roundBps, splitExample, totalsByCurrency, type LedgerRow } from "@/lib/managerV2";

const row = (o: Partial<LedgerRow>): LedgerRow => ({ id: "x", kind: "accrual", currency: "EUR", base_minor: 0, commission_minor: 0, livemode: true, related_id: null, recorded_at: "2026-12-01", ...o });

describe("roundBps (mirrors the database: half-even on integers)", () => {
  it.each([[5, 1000, 0], [15, 1000, 2], [25, 1000, 2], [100000, 1000, 10000], [-15, 1000, -2], [0, 1000, 0]])("%i at %i bps = %i", (base, bps, want) => {
    expect(roundBps(base, bps)).toBe(want);
  });
});

describe("parsePercentToBps", () => {
  it("accepts plain, comma and percent forms", () => {
    expect(parsePercentToBps("10")).toBe(1000);
    expect(parsePercentToBps("12,5")).toBe(1250);
    expect(parsePercentToBps(" 7.25% ")).toBe(725);
    expect(parsePercentToBps("0")).toBe(0);
  });
  it("refuses what the database would refuse, so a form never promises more", () => {
    expect(parsePercentToBps("20.01")).toBeNull();
    expect(parsePercentToBps("21")).toBeNull();
    expect(parsePercentToBps("-1")).toBeNull();
    expect(parsePercentToBps("abc")).toBeNull();
    expect(parsePercentToBps("")).toBeNull();
    expect(parsePercentToBps("5.123")).toBeNull();
    expect(MV2_MAX_BPS).toBe(2000);
  });
  it("shows rates back without noise", () => {
    expect(bpsToPercent(1000)).toBe("10%");
    expect(bpsToPercent(1250)).toBe("12.5%");
  });
});

describe("splitExample", () => {
  it("talent bears it: the client's price does not move (decision D1, option B)", () => {
    expect(splitExample(100000, { commissionBps: 1000, bearer: "talent" })).toEqual({ clientExtraMinor: 0, talentMinor: 90000, managerMinor: 10000 });
  });
  it("client bears it: the talent keeps the whole rate", () => {
    expect(splitExample(100000, { commissionBps: 1000, bearer: "client" })).toEqual({ clientExtraMinor: 10000, talentMinor: 100000, managerMinor: 10000 });
  });
  it("always adds up for the talent-bears case", () => {
    for (const a of [1, 5, 15, 999, 100001]) {
      const s = splitExample(a, { commissionBps: 1250, bearer: "talent" });
      expect(s.talentMinor + s.managerMinor).toBe(a);
    }
  });
});

describe("formatMinor", () => {
  it("uses the currency's own precision", () => {
    expect(formatMinor(100000, "EUR")).toBe("€1,000.00");
    expect(formatMinor(1000, "JPY")).toBe("¥1,000");
    expect(minorPerMajor("EUR")).toBe(100);
    expect(minorPerMajor("JPY")).toBe(1);
  });
  it("returns null for an unknown currency instead of guessing a symbol", () => {
    expect(formatMinor(100, null)).toBeNull();
    expect(formatMinor(100, "euro")).toBeNull();
    expect(formatMinor(Number.NaN, "EUR")).toBeNull();
  });
});

describe("totalsByCurrency", () => {
  const rows = [
    row({ id: "1", currency: "EUR", commission_minor: 10000 }),
    row({ id: "2", kind: "reversal", currency: "EUR", commission_minor: -3000, related_id: "1" }),
    row({ id: "3", currency: "USD", commission_minor: 500 }),
    row({ id: "4", kind: "paid_external", currency: "EUR", commission_minor: 7000, related_id: "1" }),
    row({ id: "5", currency: "EUR", commission_minor: 99999, livemode: false }),
  ];
  it("never adds currencies together and sorts them", () => {
    expect(totalsByCurrency(rows).map((t) => t.currency)).toEqual(["EUR", "USD"]);
  });
  it("owed = accruals minus reversals; open = owed minus settled outside Kretopia", () => {
    const eur = totalsByCurrency(rows).find((t) => t.currency === "EUR")!;
    expect(eur).toEqual({ currency: "EUR", owedMinor: 7000, paidExternalMinor: 7000, openMinor: 0 });
  });
  it("test-mode rows are never earnings unless asked for", () => {
    expect(totalsByCurrency(rows).find((t) => t.currency === "EUR")!.owedMinor).toBe(7000);
    expect(totalsByCurrency(rows, { includeTest: true }).find((t) => t.currency === "EUR")!.owedMinor).toBe(7000 + 99999);
    expect(hasTestRows(rows)).toBe(true);
  });
  it("no rows -> no totals (the screen shows an empty state, not zero)", () => {
    expect(totalsByCurrency([])).toEqual([]);
  });
});

describe("describeManagerError", () => {
  it("translates known database codes", () => {
    expect(describeManagerError({ message: "already_represented" })).toMatch(/already have a manager/);
    expect(describeManagerError({ message: "invitation_expired" })).toMatch(/expired/);
  });
  it("never leaks unknown raw text", () => {
    expect(describeManagerError({ message: "relation \"x\" does not exist" })).toBe("Something went wrong. Nothing was changed, try again.");
    expect(describeManagerError(null)).toMatch(/Nothing was changed/);
  });
});

describe("parseMajorToMinor", () => {
  it("reads plain, decimal and grouped amounts in the currency's own precision", () => {
    expect(parseMajorToMinor("1000", "EUR")).toBe(100000);
    expect(parseMajorToMinor("1000.5", "EUR")).toBe(100050);
    expect(parseMajorToMinor("1 000,50", "EUR")).toBe(100050);
    expect(parseMajorToMinor("1,000.50", "USD")).toBe(100050);
    expect(parseMajorToMinor("1.000,50", "EUR")).toBe(100050);
    expect(parseMajorToMinor("1,000,000", "EUR")).toBe(100000000);
    expect(parseMajorToMinor("1,5", "EUR")).toBe(150);
    expect(parseMajorToMinor("1500", "JPY")).toBe(1500);
  });
  it("refuses zero, negatives, extra decimals, junk and absurd sizes instead of rounding", () => {
    for (const bad of ["", "0", "0.00", "-5", "12.345", "1,000", "1.000", "abc", "1e3", "12 EUR", "99999999999999"]) expect(parseMajorToMinor(bad, "EUR")).toBeNull();
    expect(parseMajorToMinor("10.5", "JPY")).toBeNull();
  });
});
