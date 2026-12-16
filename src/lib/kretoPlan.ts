import { supabase } from "@/integrations/supabase/client";
import type { CopilotPlan } from "@/components/agent/CopilotPlanCard";

/**
 * Turns a plan Kreto sketched in a reply into the plan card the person reviews (the same card the floating Kreto shows: steps to tick,
 * Run / Reject). Asking the planner only prepares the plan; it runs nothing. The plan is never auto-run from here, and a planner that
 * answers without steps or fails is reported as "nothing was started", never as a plan.
 */
export type PlanRequestResult =
  | { ok: true; plan: CopilotPlan }
  | { ok: false; reason: "no_steps" | "failed"; summary?: string };

export async function requestPlan(goal: string, surface: string): Promise<PlanRequestResult> {
  try {
    const { data, error } = await supabase.functions.invoke("copilot-planner", { body: { goal, surface, project_id: null } });
    if (error) return { ok: false, reason: "failed" };
    const steps = Array.isArray(data?.steps) ? data.steps : [];
    if (typeof data?.plan_id !== "string" || steps.length === 0) {
      return { ok: false, reason: "no_steps", summary: typeof data?.summary === "string" && data.summary.trim() ? data.summary.trim() : undefined };
    }
    return { ok: true, plan: { id: data.plan_id, goal, summary: data.summary ?? null, status: data.status ?? "proposed", steps, autoRun: false } };
  } catch {
    return { ok: false, reason: "failed" };
  }
}
