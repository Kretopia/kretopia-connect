import { describe, expect, it } from "vitest";
import { buildTimeline, countWithoutCurrency, summarizeOwed, type OverviewExpense, type OverviewInvoice } from "@/lib/krePayOverview";

const NOW = new Date("2026-12-09T12:00:00Z");
const inv = (o: Partial<OverviewInvoice>): OverviewInvoice => ({
  id: "i", invoice_number: null, recipient_name: null, document_type: "invoice", total_amount: 100, amount: null, currency: "EUR",
  status: "sent", paid_at: null, created_at: "2026-12-01T00:00:00Z", due_date: null, ...o,
});
const exp = (o: Partial<OverviewExpense>): OverviewExpense => ({ id: "e", title: null, vendor: null, amount: 10, currency: "EUR", date: "2026-12-02", ...o });

describe("summarizeOwed", () => {
  it("counts only unpaid, non-cancelled invoices in the chosen currency, and flags overdue ones", () => {
    const rows = [
      inv({ id: "a", total_amount: 100 }),
      inv({ id: "b", total_amount: 50, due_date: "2026-12-01" }),
      inv({ id: "c", status: "paid", total_amount: 999 }),
      inv({ id: "d", status: "cancelled", total_amount: 999 }),
      inv({ id: "e", document_type: "quote", total_amount: 999 }),
      inv({ id: "f", currency: "USD", total_amount: 999 }),
      inv({ id: "g", currency: null, total_amount: 999 }),
    ];
    expect(summarizeOwed(rows, "EUR", NOW)).toEqual({ owed: 150, overdueCount: 1, openCount: 2 });
  });

  it("shows nothing owed when there is no currency", () => {
    expect(summarizeOwed([inv({})], null, NOW)).toEqual({ owed: 0, overdueCount: 0, openCount: 0 });
  });
});

describe("countWithoutCurrency", () => {
  it("counts invoices and expenses with no supported currency, ignoring quotes", () => {
    expect(countWithoutCurrency([inv({ currency: null }), inv({ currency: "xx" }), inv({ currency: null, document_type: "quote" }), inv({})], [exp({ currency: "" }), exp({})])).toBe(3);
  });
});

describe("buildTimeline", () => {
  it("lists real events newest first with honest status labels and no quotes or cancelled invoices", () => {
    const items = buildTimeline(
      [
        inv({ id: "paid", status: "paid", paid_at: "2026-12-08T00:00:00Z", invoice_number: "INV-1", recipient_name: "Acme" }),
        inv({ id: "late", due_date: "2026-11-30", created_at: "2026-12-03T00:00:00Z" }),
        inv({ id: "draft", status: "draft", created_at: "2026-12-04T00:00:00Z" }),
        inv({ id: "q", document_type: "quote" }),
        inv({ id: "x", status: "cancelled" }),
      ],
      [exp({ id: "1", date: "2026-12-06", title: "Tripod" })],
      10,
      NOW,
    );
    expect(items.map((i) => [i.id, i.kind])).toEqual([
      ["invoice-paid", "invoice-paid"],
      ["expense-1", "expense"],
      ["invoice-draft", "invoice-draft"],
      ["invoice-late", "invoice-overdue"],
    ]);
    expect(items[0].detail).toBe("INV-1 · Acme");
    expect(items[1].detail).toBe("Tripod");
  });

  it("keeps a record's missing currency as null, and respects the limit", () => {
    const items = buildTimeline([inv({ currency: null })], [exp({}), exp({ id: "2" })], 2, NOW);
    expect(items).toHaveLength(2);
    expect(buildTimeline([inv({ currency: null })], [], 6, NOW)[0].currency).toBeNull();
  });

  it("returns an empty list when there is no activity", () => {
    expect(buildTimeline([], [], 6, NOW)).toEqual([]);
  });
});
