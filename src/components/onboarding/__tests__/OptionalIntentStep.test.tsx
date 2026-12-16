import { describe, expect, it, vi } from "vitest";
import { fireEvent, render, screen } from "@testing-library/react";
import { OptionalIntentStep } from "../OptionalIntentStep";
import { INTENTS } from "@/lib/intents";

const base = { onChange: () => {}, onSkip: () => {}, onReopen: () => {} };

describe("OptionalIntentStep", () => {
  it("is marked optional, requires nothing, and says what the answer is used for", () => {
    render(<OptionalIntentStep {...base} value={[]} skipped={false} />);
    expect(screen.getByRole("heading", { name: /What brings you here\?.*optional/i })).toBeTruthy();
    expect(screen.getByText(/pick your first steps and to match you with people looking for the same thing/)).toBeTruthy();
    expect(screen.getAllByRole("button", { pressed: false }).length).toBeGreaterThanOrEqual(INTENTS.length);
    expect(document.querySelector("[required]")).toBeNull();
  });

  it("skips without a choice, and a choice can be cleared and skipped", () => {
    const onSkip = vi.fn();
    const { rerender } = render(<OptionalIntentStep {...base} onSkip={onSkip} value={[]} skipped={false} />);
    fireEvent.click(screen.getByRole("button", { name: "Skip for now" }));
    expect(onSkip).toHaveBeenCalledTimes(1);
    rerender(<OptionalIntentStep {...base} onSkip={onSkip} value={["gigs"]} skipped={false} />);
    expect(screen.getByRole("button", { name: "Clear and skip" })).toBeTruthy();
  });

  it("remembers a skip on resume and lets the person choose after all", () => {
    const onReopen = vi.fn();
    render(<OptionalIntentStep {...base} onReopen={onReopen} value={[]} skipped />);
    expect(screen.getByTestId("intent-skipped").textContent).toMatch(/Skipped\. Nothing is set for you\./);
    expect(screen.queryByTestId("intent-step")).toBeNull();
    fireEvent.click(screen.getByRole("button", { name: "Choose now" }));
    expect(onReopen).toHaveBeenCalledTimes(1);
  });

  it("a skip flag with a chosen intent shows the picker, not the skipped line", () => {
    render(<OptionalIntentStep {...base} value={["collaborate"]} skipped />);
    expect(screen.getByTestId("intent-step")).toBeTruthy();
  });

  it("promises nothing about changing the answer later: no screen outside onboarding edits it", () => {
    render(<OptionalIntentStep {...base} value={["gigs"]} skipped={false} />);
    expect(document.body.textContent).not.toMatch(/any time|later|switch/i);
  });

  it("never calls the open creator list verified", () => {
    expect(INTENTS.map((i) => i.blurb).join(" ")).not.toMatch(/verified/i);
  });
});
