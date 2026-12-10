import { render, screen, waitFor } from "@testing-library/react";
import { beforeEach, describe, expect, it, vi } from "vitest";

const h = vi.hoisted(() => ({ rpc: vi.fn(), stages: [] as unknown[], recs: [] as unknown[], recErr: null as unknown }));
vi.mock("@/hooks/useAuth", () => ({ useAuth: () => ({ user: { id: "host-1" } }) }));
vi.mock("@/integrations/supabase/client", () => {
  const chain = (table: string) => {
    const q: Record<string, unknown> = {};
    for (const m of ["select", "eq", "not", "order", "in"]) q[m] = () => q;
    q.limit = () => Promise.resolve({ data: h.stages, error: null });
    q.then = (res: (v: unknown) => unknown) => Promise.resolve({ data: h.recs, error: h.recErr }).then(res);
    return q;
  };
  return { supabase: { from: (t: string) => chain(t), rpc: (...a: unknown[]) => h.rpc(...a) } };
});

import { StageReports } from "../StageReports";

const stage = { id: "s1", title: "SEE Awards", created_at: "2026-12-01T10:00:00Z", ended_at: "2026-12-01T18:00:00Z" };

describe("StageReports", () => {
  beforeEach(() => { h.rpc.mockReset(); h.stages = [stage]; h.recs = []; h.recErr = null; });

  it("says a stage with no recording and no tracking is unknown, never zero", async () => {
    h.rpc.mockResolvedValue({ data: null, error: { code: "PGRST202", message: "Could not find the function" } });
    render(<StageReports />);
    expect(await screen.findByText("SEE Awards")).toBeInTheDocument();
    expect(await screen.findByText(/attendance was not being recorded when it ran/i)).toBeInTheDocument();
    expect(screen.getByText("No recording found")).toBeInTheDocument();
    expect(screen.queryByText("Joins")).not.toBeInTheDocument();
  });

  it("shows real numbers and the signed-in caveat when tracked", async () => {
    h.recs = [{ call_id: "s1" }];
    h.rpc.mockResolvedValue({ data: { tracking: "available", total_joins: 120, unique_viewers: 90, peak_concurrent: 64, avg_watch_seconds: 1800, timeline: [] }, error: null });
    render(<StageReports />);
    expect(await screen.findByText("Recording ready")).toBeInTheDocument();
    await waitFor(() => expect(screen.getByText("120")).toBeInTheDocument());
    expect(screen.getByText("30 min")).toBeInTheDocument();
    expect(screen.getByText(/Signed-in people only/)).toBeInTheDocument();
  });

  it("a recordings lookup failure is 'Unknown', not 'No recording'", async () => {
    h.recErr = { message: "boom" };
    h.rpc.mockResolvedValue({ data: { tracking: "not_available" }, error: null });
    render(<StageReports />);
    expect(await screen.findByText("Unknown")).toBeInTheDocument();
    expect(screen.queryByText("No recording found")).not.toBeInTheDocument();
  });

  it("renders nothing when the host has no ended stages", async () => {
    h.stages = [];
    const { container } = render(<StageReports />);
    await waitFor(() => expect(container).toBeEmptyDOMElement());
  });
});
