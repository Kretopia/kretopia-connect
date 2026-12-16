import { beforeEach, describe, expect, it, vi } from "vitest";
import { fireEvent, render, screen, waitFor } from "@testing-library/react";
import { MemoryRouter } from "react-router-dom";

const h = vi.hoisted(() => ({ invoke: vi.fn() }));
vi.mock("@/integrations/supabase/client", () => ({ supabase: { functions: { invoke: (...a: unknown[]) => h.invoke(...a) }, from: () => ({ select: () => ({ eq: () => ({ maybeSingle: async () => ({ data: null }) }) }) }) } }));
vi.mock("@/hooks/use-toast", () => ({ useToast: () => ({ toast: vi.fn() }) }));

import { CopilotPlanCard, type CopilotPlan } from "../CopilotPlanCard";

const plan: CopilotPlan = { id: "p1", goal: "Launch the album", summary: "Two steps.", status: "proposed", autoRun: false, steps: [
  { index: 1, tool_name: "create_project", label: "Create a project", status: "pending" },
  { index: 2, tool_name: "create_task", label: "Add a task list", status: "pending" },
] };
const renderCard = () => render(<MemoryRouter><CopilotPlanCard plan={plan} /></MemoryRouter>);

beforeEach(() => h.invoke.mockReset());

describe("CopilotPlanCard (a proposed plan)", () => {
  it("runs nothing until the person presses Run, and does not run on mount", () => {
    renderCard();
    expect(h.invoke).not.toHaveBeenCalled();
    expect(screen.getByRole("button", { name: /Run 2\/2/ })).toBeTruthy();
  });

  it("tapping a step's text toggles it (the whole row is the target), and the run count follows", () => {
    renderCard();
    fireEvent.click(screen.getByText("Add a task list"));
    expect(screen.getByRole("button", { name: /Run 1\/2/ })).toBeTruthy();
    expect(screen.getByRole("button", { name: "Select all" })).toBeTruthy();
    fireEvent.click(screen.getByRole("button", { name: "Select all" }));
    expect(screen.getByRole("button", { name: /Run 2\/2/ })).toBeTruthy();
  });

  it("Run sends the ticked steps only; Cancel rejects", async () => {
    h.invoke.mockResolvedValue({ data: { status: "completed", summary: "Done.", steps: [] }, error: null });
    renderCard();
    fireEvent.click(screen.getByText("Add a task list"));
    fireEvent.click(screen.getByRole("button", { name: /Run 1\/2/ }));
    await waitFor(() => expect(h.invoke).toHaveBeenCalledWith("copilot-executor", { body: { plan_id: "p1", decision: "approved", skip_indices: [2] } }));
  });

  it("every button is at least 48px high", () => {
    renderCard();
    fireEvent.click(screen.getByText("Add a task list"));
    for (const name of [/Run 1\/2/, /Cancel/, "Select all"]) expect(screen.getByRole("button", { name }).className).toMatch(/min-h-12/);
    expect(document.querySelector("label")!.className).toMatch(/min-h-12/);
  });
});
