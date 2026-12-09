import { describe, expect, it } from "vitest";
import { buildFlowSeries, changeFraction, expectedInflow, invoicePipeline, rangeComparison, spendingByCategory } from "@/lib/krePayAnalytics";
import type { OverviewExpense, OverviewInvoice } from "@/lib/krePayOverview";

const now = new Date("2026-12-09T12:00:00Z");
const inv = (over: Partial<OverviewInvoice> = {}): OverviewInvoice => ({
  id: "i", invoice_number: "INV", recipient_name: "Acme", document_type: "invoice", total_amount: 100, amount: null, currency: "EUR", status: "sent",
  paid_at: null, due_date: null, created_at: "2026-12-01T10:00:00Z", ...over,
});
const exp = (over: Partial<OverviewExpense> = {}): OverviewExpense => ({ id: "e", title: "x", vendor: null, category: "software", amount: 40, currency: "EUR", date: "2026-12-05", ...over });

describe("buildFlowSeries", () => {
  it("adds net and a running total to each bucket", () => {
    const series = buildFlowSeries([inv({ status: "paid", paid_at: "2026-12-08T09:00:00Z", total_amount: 300 })], [exp({ date: "2026-12-09", amount: 100 })], "EUR", "7d", now);
    expect(series).toHaveLength(7);
    expect(series.reduce((s, p) => s + p.income, 0)).toBe(300);
    expect(series[series.length - 1].cumulative).toBe(200);
    expect(series[series.length - 1].net).toBe(-100);
  });

  it("buckets a year by month", () => {
    const series = buildFlowSeries([inv({ status: "paid", paid_at: "2026-06-15T09:00:00Z", total_amount: 500 })], [], "EUR", "12m", now);
    expect(series).toHaveLength(12);
    expect(series.find((p) => p.label === "Jun")?.income).toBe(500);
    expect(series[series.length - 1].cumulative).toBe(500);
  });

  it("ignores another currency and records without one", () => {
    const series = buildFlowSeries([inv({ status: "paid", paid_at: "2026-12-08T09:00:00Z", currency: "USD" }), inv({ status: "paid", paid_at: "2026-12-08T09:00:00Z", currency: null })], [], "EUR", "7d", now);
    expect(series.every((p) => p.income === 0)).toBe(true);
  });
});

describe("rangeComparison", () => {
  it("compares with the period just before, and says nothing when there was nothing before", () => {
    const paidNow = inv({ status: "paid", paid_at: "2026-12-05T09:00:00Z", total_amount: 150 });
    const paidBefore = inv({ id: "b", status: "paid", paid_at: "2026-10-20T09:00:00Z", total_amount: 100 });
    const c = rangeComparison([paidNow, paidBefore], [], "EUR", "30d", now);
    expect(c.current.income).toBe(150);
    expect(c.previous.income).toBe(100);
    expect(c.income).toBeCloseTo(0.5);
    expect(rangeComparison([paidNow], [], "EUR", "30d", now).income).toBeNull();
    expect(changeFraction(5, 0)).toBeNull();
  });
});

describe("invoicePipeline", () => {
  it("places each invoice once, leaves out quotes, cancelled and other currencies", () => {
    const slices = invoicePipeline(
      [
        inv({ status: "draft", total_amount: 10 }),
        inv({ status: "sent", total_amount: 20, due_date: "2027-01-01" }),
        inv({ status: "sent", total_amount: 30, due_date: "2026-11-01" }),
        inv({ status: "paid", total_amount: 40 }),
        inv({ document_type: "quote", total_amount: 999 }),
        inv({ status: "cancelled", total_amount: 999 }),
        inv({ currency: "USD", total_amount: 999 }),
      ],
      "EUR",
      now,
    );
    expect(Object.fromEntries(slices.map((s) => [s.key, s.amount]))).toEqual({ draft: 10, sent: 20, overdue: 30, paid: 40 });
    expect(slices.map((s) => s.count)).toEqual([1, 1, 1, 1]);
  });
});

describe("expectedInflow", () => {
  it("groups what is due by week from the due dates, keeps overdue and undated apart", () => {
    const r = expectedInflow(
      [
        inv({ total_amount: 100, due_date: "2026-12-10" }),
        inv({ total_amount: 50, due_date: "2026-12-21" }),
        inv({ total_amount: 70, due_date: "2026-11-30" }),
        inv({ total_amount: 5 }),
        inv({ status: "paid", total_amount: 999, due_date: "2026-12-10" }),
        inv({ status: "draft", total_amount: 999, due_date: "2026-12-10" }),
      ],
      "EUR",
      8,
      now,
    );
    expect(r.buckets[0]).toMatchObject({ label: "Overdue", amount: 70, count: 1 });
    expect(r.buckets[1].amount).toBe(100);
    expect(r.buckets[3].amount).toBe(50);
    expect(r.undated).toEqual({ amount: 5, count: 1 });
    expect(r.total).toBe(225);
  });
});

describe("spendingByCategory", () => {
  it("ranks categories and gives each its share, treating a missing one as other", () => {
    const r = spendingByCategory([exp({ category: "software", amount: 60 }), exp({ category: "travel", amount: 30 }), exp({ category: null, amount: 10 }), exp({ date: "2026-01-01", amount: 999 })], "EUR", 30, now);
    expect(r.map((s) => s.category)).toEqual(["software", "travel", "other"]);
    expect(r[0].share).toBeCloseTo(0.6);
  });
});
