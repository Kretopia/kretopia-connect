import { beforeEach, describe, expect, it, vi } from "vitest";
import { fireEvent, render, screen, waitFor } from "@testing-library/react";

const state = vi.hoisted(() => ({ user: { id: "u1" }, row: { primary_intents: ["gigs"], primary_intent: "gigs" } as Record<string, unknown>, save: vi.fn() }));
vi.mock("@/contexts/AuthContext", () => ({ useAuth: () => ({ user: state.user }) }));
vi.mock("@/integrations/supabase/client", () => ({
  supabase: { from: () => ({ select: () => ({ eq: () => ({ maybeSingle: async () => ({ data: state.row, error: null }) }) }) }) },
}));
vi.mock("@/lib/intentProfile", () => ({ saveIntents: state.save }));

import { IntentSettingsCard } from "../IntentSettingsCard";

beforeEach(() => { state.row = { primary_intents: ["gigs"], primary_intent: "gigs" }; state.save.mockReset(); });

describe("IntentSettingsCard", () => {
  it("loads the current choice, saves a change and reports success only after the save returns", async () => {
    state.save.mockResolvedValue(["gigs", "hire"]);
    render(<IntentSettingsCard />);
    const hire = await screen.findByRole("button", { name: /Hire creatives/ });
    expect((screen.getByRole("button", { name: "Save" }) as HTMLButtonElement).disabled).toBe(true); // nothing changed yet
    fireEvent.click(hire);
    fireEvent.click(screen.getByRole("button", { name: "Save" }));
    await waitFor(() => expect(screen.getByText("Saved.")).toBeTruthy());
    expect(state.save).toHaveBeenCalledWith("u1", ["gigs", "hire"]);
  });

  it("a failed save says so, never says Saved, and keeps the choice on screen", async () => {
    state.save.mockRejectedValue(new Error("denied"));
    render(<IntentSettingsCard />);
    fireEvent.click(await screen.findByRole("button", { name: /Collaborate/ }));
    fireEvent.click(screen.getByRole("button", { name: "Save" }));
    await waitFor(() => expect(screen.getByRole("alert").textContent).toMatch(/not saved/));
    expect(screen.queryByText("Saved.")).toBeNull();
    expect(screen.getByRole("button", { name: /Collaborate/ }).getAttribute("aria-pressed")).toBe("true");
  });

  it("clears the choice with an empty save, and offers Clear only when something is saved", async () => {
    state.save.mockResolvedValue([]);
    render(<IntentSettingsCard />);
    fireEvent.click(await screen.findByRole("button", { name: "Clear" }));
    await waitFor(() => expect(state.save).toHaveBeenCalledWith("u1", []));
    await waitFor(() => expect(screen.queryByRole("button", { name: "Clear" })).toBeNull());
  });

  it("is optional: with nothing chosen it shows the picker and no obligation", async () => {
    state.row = { primary_intents: [], primary_intent: null };
    render(<IntentSettingsCard />);
    await screen.findByRole("button", { name: /Find paid work/ });
    expect(screen.getByText(/Optional\./)).toBeTruthy();
    expect(screen.queryByRole("button", { name: "Clear" })).toBeNull();
  });
});
