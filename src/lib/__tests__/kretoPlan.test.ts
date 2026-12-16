import { beforeEach, describe, expect, it, vi } from "vitest";

const fn = vi.hoisted(() => ({ result: { data: null as unknown, error: null as unknown }, throws: false, calls: [] as unknown[][] }));
vi.mock("@/integrations/supabase/client", () => ({
  supabase: { functions: { invoke: async (...a: unknown[]) => { fn.calls.push(a); if (fn.throws) throw new Error("net"); return fn.result; } } },
}));
vi.mock("@/components/agent/CopilotPlanCard", () => ({}));

import { requestPlan } from "@/lib/kretoPlan";

beforeEach(() => { fn.result = { data: null, error: null }; fn.throws = false; fn.calls = []; });

describe("requestPlan", () => {
  it("asks the planner for the goal on the given surface, with no project", async () => {
    fn.result = { data: { plan_id: "p1", summary: "Two steps", status: "proposed", steps: [{ index: 1, tool_name: "create_task", label: "Make tasks", status: "pending" }] }, error: null };
    const r = await requestPlan("launch the album", "home");
    expect(fn.calls[0]).toEqual(["copilot-planner", { body: { goal: "launch the album", surface: "home", project_id: null } }]);
    expect(r).toMatchObject({ ok: true, plan: { id: "p1", goal: "launch the album", status: "proposed", autoRun: false } });
  });
  it("never marks a plan to run on its own, whatever the planner says", async () => {
    fn.result = { data: { plan_id: "p1", status: "approved", autoRun: true, steps: [{ index: 1 }] }, error: null };
    const r = await requestPlan("x", "home");
    expect(r.ok && r.plan.autoRun).toBe(false);
  });
  it("no plan id or no steps is not a plan, and keeps the planner's own words", async () => {
    fn.result = { data: { summary: "  Just one question.  ", steps: [] }, error: null };
    expect(await requestPlan("x", "home")).toEqual({ ok: false, reason: "no_steps", summary: "Just one question." });
    fn.result = { data: { plan_id: "p1", steps: [] }, error: null };
    expect(await requestPlan("x", "home")).toEqual({ ok: false, reason: "no_steps", summary: undefined });
  });
  it("an error or a thrown failure is a failure, never a plan", async () => {
    fn.result = { data: null, error: { message: "non-2xx" } };
    expect(await requestPlan("x", "home")).toEqual({ ok: false, reason: "failed" });
    fn.throws = true;
    expect(await requestPlan("x", "home")).toEqual({ ok: false, reason: "failed" });
  });
});
