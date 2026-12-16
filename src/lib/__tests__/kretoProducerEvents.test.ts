import { beforeEach, describe, expect, it, vi } from "vitest";

const rpc = vi.hoisted(() => ({ result: { error: null as unknown }, calls: [] as unknown[][] }));
vi.mock("@/integrations/supabase/client", () => ({ supabase: { rpc: async (...a: unknown[]) => { rpc.calls.push(a); return rpc.result; } } }));

import { logProducerEvent, resetProducerEvents } from "@/lib/kretoProducerEvents";

beforeEach(() => { resetProducerEvents(); rpc.result = { error: null }; rpc.calls = []; });

describe("logProducerEvent", () => {
  it("sends enumerated values only, no text", async () => {
    expect(await logProducerEvent("enquiry_to_answer", "opened")).toBe("sent");
    expect(rpc.calls[0]).toEqual(["log_kreto_event", { p_kind: "enquiry_to_answer", p_surface: "kreto_page", p_event: "opened" }]);
  });
  it("sends 'shown' once per kind per visit", async () => {
    await logProducerEvent("passport_gap", "shown");
    expect(await logProducerEvent("passport_gap", "shown")).toBe("skipped");
    expect(await logProducerEvent("intent_step", "shown")).toBe("sent");
    expect(rpc.calls.length).toBe(2);
  });
  it("does nothing, and stops asking, while the database function is missing", async () => {
    rpc.result = { error: { code: "PGRST202", message: "Could not find the function" } };
    expect(await logProducerEvent("passport_gap", "opened")).toBe("unavailable");
    expect(await logProducerEvent("passport_gap", "dismissed")).toBe("unavailable");
    expect(rpc.calls.length).toBe(1);
  });
  it("any other failure is an error and does not switch it off", async () => {
    rpc.result = { error: { code: "42501", message: "permission denied" } };
    expect(await logProducerEvent("passport_gap", "opened")).toBe("error");
    expect(await logProducerEvent("passport_gap", "dismissed")).toBe("error");
    expect(rpc.calls.length).toBe(2);
  });
});
