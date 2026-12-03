import { describe, expect, it, vi } from "vitest";
import { render, screen } from "@testing-library/react";
import { MemoryRouter } from "react-router-dom";

const state = vi.hoisted(() => ({ tone: "creative" as "creative" | "business" }));
vi.mock("@/hooks/useAccountTone", () => ({ useAccountTone: () => ({ tone: state.tone }) }));

import { ModeEntryStrip } from "../ModeEntryStrip";

const mount = () => render(<MemoryRouter><ModeEntryStrip /></MemoryRouter>);

describe("ModeEntryStrip", () => {
  it("Creator mode: says so and opens Find work", () => {
    state.tone = "creative";
    mount();
    expect(screen.getByRole("region", { name: "Creator mode" })).toBeInTheDocument();
    expect(screen.getByRole("link", { name: /Find work/ })).toHaveAttribute("href", "/scout");
    expect(screen.getByRole("link", { name: /Match with creatives/ })).toHaveAttribute("href", "/match");
    expect(screen.queryByRole("link", { name: /Hire talent/ })).toBeNull();
  });
  it("Company mode: says so and opens Hire talent, with Post a gig beside it", () => {
    state.tone = "business";
    mount();
    expect(screen.getByRole("region", { name: "Company mode" })).toBeInTheDocument();
    expect(screen.getByRole("link", { name: /Hire talent/ })).toHaveAttribute("href", "/talent-finder");
    expect(screen.getByRole("link", { name: "Post a gig" })).toHaveAttribute("href", "/post-opportunity");
    expect(screen.queryByRole("link", { name: /Find work/ })).toBeNull();
  });
});
