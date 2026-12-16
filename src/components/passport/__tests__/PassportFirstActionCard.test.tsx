import { describe, expect, it, vi } from "vitest";
import { fireEvent, render, screen } from "@testing-library/react";
import { MemoryRouter } from "react-router-dom";
import { PassportFirstActionCard } from "../PassportFirstActionCard";
import { firstAction } from "@/lib/firstAction";

const action = firstAction({ profile: { full_name: "Jane", role: "Sound designer", bio: "x" }, creditCount: 0, intents: ["gigs"] });
const renderCard = (over: Partial<Parameters<typeof PassportFirstActionCard>[0]> = {}) => {
  const props = { firstName: "Jane", action, hasIntent: true, onTour: vi.fn(), onDismiss: vi.fn(), ...over };
  render(<MemoryRouter><PassportFirstActionCard {...props} /></MemoryRouter>);
  return props;
};

describe("PassportFirstActionCard", () => {
  it("says the Passport is saved, never live or verified, and offers one action", () => {
    renderCard();
    expect(screen.getByRole("heading", { name: "Jane, your Passport is saved." })).toBeTruthy();
    expect(document.body.textContent).not.toMatch(/\blive\b|verified|congratulations/i);
    const cta = screen.getByRole("link", { name: "Browse opportunities" });
    expect(cta.getAttribute("href")).toBe("/scout");
  });
  it("opening the action or choosing Not now dismisses the card", () => {
    const p = renderCard();
    fireEvent.click(screen.getByRole("link", { name: "Browse opportunities" }));
    fireEvent.click(screen.getByRole("button", { name: "Not now" }));
    expect(p.onDismiss).toHaveBeenCalledTimes(2);
    fireEvent.click(screen.getByRole("button", { name: "How Passport works" }));
    expect(p.onTour).toHaveBeenCalledTimes(1);
  });
  it("points to where a goal can be set only when none is set", () => {
    renderCard({ hasIntent: false });
    expect(screen.getByRole("link", { name: "say what brings you here" }).getAttribute("href")).toBe("/settings?section=preferences");
  });
  it("shows no pointer when a goal is already set", () => {
    renderCard({ hasIntent: true });
    expect(screen.queryByRole("link", { name: "say what brings you here" })).toBeNull();
  });
});
