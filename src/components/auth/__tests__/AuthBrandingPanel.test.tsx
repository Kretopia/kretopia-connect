import { describe, expect, it } from "vitest";
import { render, screen, within } from "@testing-library/react";
import { MemoryRouter } from "react-router-dom";

import { AuthBrandingPanel, type AuthAudience, type AuthPanelMode } from "@/components/auth/AuthBrandingPanel";

const renderPanel = (audience?: AuthAudience, mode?: AuthPanelMode) =>
  render(
    <MemoryRouter>
      <AuthBrandingPanel audience={audience} mode={mode} />
    </MemoryRouter>,
  );

const stepTitles = () =>
  within(screen.getByRole("list"))
    .getAllByRole("listitem")
    .map((li) => li.querySelector("p")?.textContent);

describe("the Auth page's left panel", () => {
  it("is one landmark, named for what it is", () => {
    renderPanel();
    expect(screen.getByRole("complementary", { name: "Welcome to Kretopia" })).toBeInTheDocument();
  });

  it("says what is waiting for a creative who signs in, with the gradient on the last words", () => {
    renderPanel();
    expect(screen.getByText("For creatives")).toBeInTheDocument();
    expect(screen.getByRole("heading", { level: 2 })).toHaveTextContent("Your work, on the record.");
    expect(screen.getByText("on the record.")).toHaveClass("k-gradient-text");
    expect(screen.getByText("Waiting for you")).toBeInTheDocument();
    expect(stepTitles()).toEqual(["Your Passport", "Your next move", "Opportunities"]);
  });

  it("says how it works to a creative who signs up", () => {
    renderPanel("creative", "signup");
    expect(screen.getByRole("heading", { level: 2 })).toHaveTextContent("Where creativity lives.");
    expect(screen.getByText("lives.")).toHaveClass("k-gradient-text");
    expect(screen.getByText("One Passport for every credit you earn.")).toBeInTheDocument();
    expect(screen.getByText("How it works")).toBeInTheDocument();
    expect(stepTitles()).toEqual(["Sign up", "First Stamp", "Launch your Passport"]);
  });

  it("speaks to a company in its own words, signing in and signing up", () => {
    const { unmount } = renderPanel("company", "signin");
    expect(screen.getByText("For companies")).toBeInTheDocument();
    expect(screen.getByRole("heading", { level: 2 })).toHaveTextContent("Talent, proven by work.");
    expect(stepTitles()).toEqual(["Your briefs", "Your shortlist", "Your conversations"]);
    unmount();

    renderPanel("company", "signup");
    expect(screen.getByRole("heading", { level: 2 })).toHaveTextContent("Hire people who did the work.");
    expect(stepTitles()).toEqual(["Sign up", "Your company", "Launch"]);
  });

  it("makes no promise about price", () => {
    renderPanel("creative", "signup");
    expect(screen.queryByText(/free|credit card/i)).not.toBeInTheDocument();
    expect(screen.getByText("About a minute to set up")).toBeInTheDocument();
    expect(screen.getByText("Kretopia · by Thrive Collective")).toBeInTheDocument();
  });

  it("is exactly one screen tall and never a scroll container", () => {
    renderPanel();
    const panel = screen.getByRole("complementary");
    expect(panel.className).toContain("lg:h-screen");
    expect(panel.className).toContain("lg:sticky");
    expect(panel.className).toContain("overflow-clip");
    expect(panel.className).not.toMatch(/overflow-(y-)?(auto|scroll|hidden)/);
  });

  it("gives up what does not fit by height, in this order: descriptions, lead, steps", () => {
    renderPanel("creative", "signup");
    const description = screen.getByText("Name, email and a password.");
    const lead = screen.getByText("One Passport for every credit you earn.");
    const steps = screen.getByRole("list").parentElement as HTMLElement;
    expect(description.className).toContain("[@media(max-height:719px)]:hidden");
    expect(lead.className).toContain("[@media(max-height:679px)]:hidden");
    expect(steps.className).toContain("[@media(max-height:599px)]:hidden");
  });

  it("never gives up the headline or the footer at any height", () => {
    renderPanel();
    for (const el of [screen.getByRole("heading", { level: 2 }), screen.getByText("About a minute to set up")]) {
      expect(el.className).not.toMatch(/max-height/);
    }
  });
});
