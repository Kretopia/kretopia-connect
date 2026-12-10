import { describe, it, expect, vi } from "vitest";
import { fireEvent, render, screen } from "@testing-library/react";
import { ScoutTicker, tickerCells } from "../ScoutTicker";
import { ScoutInsights } from "../ScoutInsights";
import { ScoutFoundChart } from "../ScoutFoundChart";
import { foundSeries, previousFoundSeries } from "@/lib/scoutAnalytics";

const cells = tickerCells({ listed: 10, fresh: 2, saved: 3, active: 1, closing: 4, weekChange: 0.5, perDay: [1, 2, 3], freshPerDay: [0, 1, 1] });

describe("ScoutTicker", () => {
  it("shows four quotes and sends each to the tab it counts", () => {
    const onSelect = vi.fn();
    render(<ScoutTicker cells={cells} loading={false} onSelect={onSelect} />);
    expect(screen.getAllByRole("listitem")).toHaveLength(4);
    expect(screen.getByText("+50%")).toBeInTheDocument();
    fireEvent.click(screen.getByRole("button", { name: /Saved to review/ }));
    expect(onSelect).toHaveBeenCalledWith("shortlist");
    expect(screen.getByText("4 closing within 7 days")).toBeInTheDocument();
  });

  it("shows no number while the list is loading, never a zero that is not real", () => {
    render(<ScoutTicker cells={cells} loading onSelect={() => {}} />);
    expect(screen.queryByText("10")).not.toBeInTheDocument();
  });
});

describe("ScoutInsights", () => {
  const steps = [
    { key: "listed" as const, label: "On your list", count: 10 },
    { key: "saved" as const, label: "Saved", count: 3 },
    { key: "started" as const, label: "Started", count: 2 },
    { key: "applied" as const, label: "Applied", count: 1 },
    { key: "won" as const, label: "Won", count: 0 },
  ];
  it("switches between pipeline, fields and sources", () => {
    render(<ScoutInsights steps={steps} fields={[{ id: "a", label: "Design & brand", count: 4, share: 1 }]} sources={[{ id: "s", label: "Remote OK", count: 4, share: 1 }]} />);
    expect(screen.getByText("Saved")).toBeInTheDocument();
    fireEvent.click(screen.getByRole("tab", { name: "Fields" }));
    expect(screen.getByText("Design & brand")).toBeInTheDocument();
    fireEvent.click(screen.getByRole("tab", { name: "Sources" }));
    expect(screen.getByText("Remote OK")).toBeInTheDocument();
  });
});

describe("ScoutFoundChart", () => {
  it("has a range switch, a table view and an honest empty state", () => {
    const now = new Date();
    const onRange = vi.fn();
    const empty = foundSeries([], 30, now);
    const { rerender } = render(<ScoutFoundChart range="30d" onRangeChange={onRange} series={empty} previous={previousFoundSeries([], 30, now)} />);
    expect(screen.getByText(/Nothing found in this range yet/)).toBeInTheDocument();
    fireEvent.click(screen.getByRole("button", { name: "7d" }));
    expect(onRange).toHaveBeenCalledWith("7d");
    const some = foundSeries([{ scouted_at: now.toISOString() }], 7, now);
    rerender(<ScoutFoundChart range="7d" onRangeChange={onRange} series={some} previous={previousFoundSeries([], 7, now)} />);
    expect(screen.getByText("View as table")).toBeInTheDocument();
    expect(screen.queryByText(/Nothing found in this range yet/)).not.toBeInTheDocument();
  });
});
