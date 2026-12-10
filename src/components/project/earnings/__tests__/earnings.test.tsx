import { describe, it, expect, vi } from "vitest";
import { fireEvent, render, screen } from "@testing-library/react";
import { EarningsKpiStrip } from "../EarningsKpiStrip";
import { EarningsWorkspace, type LedgerRow } from "../EarningsWorkspace";

const stats = { totalIncome: 1200, totalSpend: 200, pendingAmount: 300, pendingCount: 2, overdueAmount: 100, overdueCount: 1, totalInvoiced: 1500, totalInvoiceCount: 4, marketplaceIncome: 50, marketSalesCount: 1, circleIncome: 20, circleSubCount: 3 };
const now = new Date().toISOString();
const rows: LedgerRow[] = [
  { date: now, type: "invoice", desc: "INV-1 — Acme", status: "paid", amount: 800, currency: "EUR", isIncome: true },
  { date: now, type: "expense", desc: "Tripod", status: "approved", amount: 50, currency: "EUR", isIncome: false },
];
const fmt = (n: number, c: string) => `${c} ${n}`;

describe("EarningsKpiStrip", () => {
  it("shows exactly four figures, with what the other four cards said folded into them", () => {
    render(<EarningsKpiStrip sym="€" stats={stats} currency="EUR" />);
    expect(screen.getAllByRole("listitem")).toHaveLength(4);
    expect(screen.getByText("€1200.00")).toBeInTheDocument();
    expect(screen.getByText("€1000.00")).toBeInTheDocument();
    expect(screen.getByText(/€50 market \(1\)/)).toBeInTheDocument();
    expect(screen.getByText("1 overdue")).toBeInTheDocument();
  });
});

describe("EarningsWorkspace", () => {
  it("has no tabs, filters the ledger, and mounts the heavy sections only when opened", () => {
    const insights = vi.fn(() => <p>insights body</p>);
    const Insights = () => insights();
    render(<EarningsWorkspace rows={rows} formatAmount={fmt} expenseCount={1} expenses={<p>expense list</p>} insights={<Insights />} />);
    expect(screen.queryByRole("tab")).not.toBeInTheDocument();
    expect(screen.getByText("INV-1 — Acme")).toBeInTheDocument();
    expect(screen.getByText("Tripod")).toBeInTheDocument();
    fireEvent.click(screen.getByRole("button", { name: /Money out/ }));
    expect(screen.queryByText("INV-1 — Acme")).not.toBeInTheDocument();
    expect(screen.getByText("Tripod")).toBeInTheDocument();
    expect(insights).not.toHaveBeenCalled();
    expect(screen.queryByText("expense list")).not.toBeInTheDocument();
    fireEvent.click(screen.getByRole("button", { name: /Insights & goals/ }));
    expect(screen.getByText("insights body")).toBeInTheDocument();
    fireEvent.click(screen.getByRole("button", { name: /Manage expenses \(1\)/ }));
    expect(screen.getByText("expense list")).toBeInTheDocument();
  });
});
