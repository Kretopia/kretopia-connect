import { render, screen } from "@testing-library/react";
import { MemoryRouter } from "react-router-dom";
import { describe, expect, it, vi } from "vitest";

vi.mock("../KretoCore", () => ({ KretoCore: () => <div data-testid="core" /> }));
import { TodayMissionControl } from "../TodayMissionControl";

describe("TodayMissionControl", () => {
  it("shows the awards with its venue, status and both links, and no placeholder event", () => {
    render(<MemoryRouter><TodayMissionControl /></MemoryRouter>);
    expect(screen.getByTestId("core")).toBeInTheDocument();
    const events = screen.getByRole("list", { name: "Events" });
    expect(events.querySelectorAll("li")).toHaveLength(1);
    expect(screen.getByText("SEE Events Bali Awards 2026")).toBeVisible();
    expect(screen.getByText("Double Six Rooftop, Seminyak, Bali")).toBeVisible();
    expect(screen.getByText(/^(UPCOMING|LIVE|PAST|ARCHIVE)$/)).toBeVisible();
    expect(screen.getByRole("link", { name: /Open the awards/ })).toHaveAttribute("href", "/see-awards");
    const site = screen.getByRole("link", { name: /Event site/ });
    expect(site).toHaveAttribute("href", "https://seeeventsbaliawards.com/");
    expect(site).toHaveAttribute("rel", expect.stringContaining("noopener"));
    expect(document.body.textContent).not.toMatch(/TODO|Buildathon|Canggu/);
  });

  it("marks the awards LIVE while its Stage is live", () => {
    render(<MemoryRouter><TodayMissionControl liveStages={[{ id: "s", title: "SEE Events Bali Awards 2026" }]} /></MemoryRouter>);
    expect(screen.getByText("LIVE")).toBeVisible();
  });
});
