import { fireEvent, render, screen, waitFor } from "@testing-library/react";
import { beforeEach, describe, expect, it, vi } from "vitest";

const rpc = vi.fn();
const toast = vi.fn();
const order: string[] = [];
const updates: Record<string, unknown>[] = [];
const rows: Record<string, unknown[]> = {};

vi.mock("@/integrations/supabase/client", () => ({
  supabase: {
    from: (table: string) => {
      const chain: Record<string, unknown> = {};
      for (const m of ["select", "order", "in", "eq"]) chain[m] = () => chain;
      chain.update = (payload: Record<string, unknown>) => { order.push("request"); updates.push(payload); return chain; };
      chain.then = (ok: (v: unknown) => unknown) => Promise.resolve({ data: rows[table] ?? [], error: null }).then(ok);
      return chain;
    },
    rpc: (...args: unknown[]) => { order.push("profile"); return rpc(...args); },
    auth: { getUser: async () => ({ data: { user: { id: "admin-1" } } }) },
  },
}));
vi.mock("@/hooks/use-toast", () => ({ useToast: () => ({ toast }) }));

import { VerificationTab } from "../VerificationTab";

const request = (over: Record<string, unknown> = {}) => ({
  id: "r1", user_id: "u1", source: "member", profile_data: {}, ai_score: null, ai_decision: null, ai_reasoning: null, status: "pending", created_at: "2027-01-04T10:00:00Z", ...over,
});

beforeEach(() => {
  rpc.mockReset().mockResolvedValue({ data: null, error: null });
  toast.mockReset();
  order.length = 0;
  updates.length = 0;
  rows.verification_requests = [request()];
  rows.profiles = [{ user_id: "u1", full_name: "Ana Example", avatar_url: "", role: "Colorist" }];
});

describe("Admin > Verification", () => {
  it("opens on the waiting requests and says which ones the member asked for, with no score", async () => {
    rows.verification_requests = [request(), request({ id: "r2", user_id: "u2", source: null, ai_score: 0, ai_reasoning: "Older note", created_at: "2026-12-26T10:00:00Z" })];
    rows.profiles.push({ user_id: "u2", full_name: "Ben Example", avatar_url: "", role: "Editor" });
    render(<VerificationTab />);
    expect(await screen.findByText("Ana Example")).toBeInTheDocument();
    expect(screen.getAllByText("Requested by the member")).toHaveLength(1);
    expect(screen.getByText("Low: 0")).toBeInTheDocument();
    expect(screen.getAllByText("AI Analysis")).toHaveLength(1);
    expect(document.body.textContent).not.toMatch(/null|undefined/);
    expect(screen.getAllByRole("link", { name: /Open Passport/ })[0]).toHaveAttribute("href", "/profile/u1");
  });

  it("writes the decision on the profile before it closes the request", async () => {
    render(<VerificationTab />);
    fireEvent.click(await screen.findByRole("button", { name: "Approve" }));
    await waitFor(() => expect(toast).toHaveBeenCalledWith(expect.objectContaining({ title: "Approved" })));
    expect(rpc).toHaveBeenCalledWith("admin_verify_profile_identity", { p_user_id: "u1", p_approved: true });
    expect(order).toEqual(["profile", "request"]);
    expect(updates[0]).toMatchObject({ status: "approved", reviewed_by: "admin-1" });
  });

  it("keeps the request open when the profile could not be updated", async () => {
    rpc.mockResolvedValue({ data: null, error: { message: "boom" } });
    vi.spyOn(console, "error").mockImplementation(() => {});
    render(<VerificationTab />);
    fireEvent.click(await screen.findByRole("button", { name: "Approve" }));
    await waitFor(() => expect(toast).toHaveBeenCalledWith(expect.objectContaining({ variant: "destructive" })));
    expect(updates).toEqual([]);
  });

  it("saves the reason the member will read when a request is declined", async () => {
    render(<VerificationTab />);
    fireEvent.click(await screen.findByRole("button", { name: "Reject" }));
    fireEvent.change(await screen.findByRole("textbox"), { target: { value: "Name does not match" } });
    fireEvent.click(screen.getByRole("button", { name: "Reject Profile" }));
    await waitFor(() => expect(updates).toHaveLength(1));
    expect(order).toEqual(["profile", "request"]);
    expect(updates[0]).toMatchObject({ status: "rejected", rejection_reason: "Name does not match", reviewed_by: "admin-1" });
  });
});
