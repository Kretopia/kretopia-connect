import { render, screen, waitFor } from "@testing-library/react";
import { MemoryRouter, Route, Routes } from "react-router-dom";
import { beforeEach, describe, expect, it, vi } from "vitest";

/** "Connect" pressed while signed out: signing in sends a request. It used to announce "You are now connected". */
const m = vi.hoisted(() => ({
  toast: vi.fn(), direct: vi.fn(), notify: vi.fn(), rpc: vi.fn(), inserted: vi.fn(),
  rows: [] as Record<string, unknown>[],
  user: { id: "me" },
}));
vi.mock("@/integrations/supabase/client", () => ({
  supabase: {
    rpc: (name: string, args: unknown) => (name === "create_bidirectional_connection" ? m.rpc(args) : Promise.resolve({ data: null, error: null })),
    from: (table: string) => {
      const q: Record<string, unknown> = {};
      for (const k of ["select", "eq", "limit", "order"]) q[k] = () => q;
      q.or = async () => ({ data: m.rows, error: null });
      q.single = q.maybeSingle = async () => ({ data: { full_name: "Dee Marshall" }, error: null });
      q.insert = async (rows: unknown) => { m.inserted(table, rows); return { error: null }; };
      return q;
    },
    auth: { getSession: async () => ({ data: { session: null } }), onAuthStateChange: () => ({ data: { subscription: { unsubscribe: () => undefined } } }) },
    functions: { invoke: async () => ({ data: null, error: null }) },
  },
}));
vi.mock("@/hooks/useAuth", () => ({ useAuth: () => ({ user: m.user }) }));
vi.mock("@/hooks/use-toast", () => ({ useToast: () => ({ toast: m.toast }) }));
vi.mock("@/lib/analytics", () => ({ analytics: new Proxy({}, { get: () => () => undefined }), trackEvent: () => undefined, EventCategory: { AUTH: "auth" } }));
vi.mock("@/lib/createDirectMatch", () => ({ createDirectMatch: m.direct }));
vi.mock("@/lib/notifyUser", () => ({ notifyUser: m.notify }));
vi.mock("@/components/auth/AuthBrandingPanel", () => ({ AuthBrandingPanel: () => null }));
vi.mock("@/components/search/PublicPresenceSearch", () => ({ PublicPresenceSearch: () => null }));
vi.mock("@/components/landing/WaitlistForm", () => ({ WaitlistForm: () => null }));
vi.mock("@/components/landing/OAuthQuickButtons", () => ({ OAuthQuickButtons: () => null }));
vi.mock("@/components/auth/ForgotPasswordDialog", () => ({ ForgotPasswordDialog: () => null }));
vi.mock("@/components/onboarding/FunnelStepper", () => ({ FunnelStepper: () => null }));

import Auth from "../Auth";

const arrive = () => {
  window.history.replaceState({}, "", "/auth?connect=dee");
  render(
    <MemoryRouter initialEntries={["/auth?connect=dee"]}>
      <Routes><Route path="/auth" element={<Auth />} /><Route path="/profile/:id" element={<p>Passport</p>} /></Routes>
    </MemoryRouter>,
  );
};
const titles = () => m.toast.mock.calls.map(([t]) => t.title);
const saves = (row: Record<string, unknown>) => m.rpc.mockImplementation(async () => { m.rows = [...m.rows, row]; return { error: null }; });

beforeEach(() => { vi.clearAllMocks(); m.rows = []; });

describe("arriving from Connect, once signed in", () => {
  it("a new request is called a request: no 'connected', no match, and the other person is told where to answer", async () => {
    saves({ user_id: "me", connected_user_id: "dee", status: "pending" });
    arrive();
    expect(await screen.findByText("Passport")).toBeInTheDocument();
    expect(titles()).toEqual(["Connection request sent to Dee Marshall"]);
    expect(m.direct).not.toHaveBeenCalled();
    expect(m.inserted).not.toHaveBeenCalled();
    expect(m.notify).toHaveBeenCalledWith(expect.objectContaining({ userId: "dee", link: "/profile/me" }));
  });

  it("they had already asked: connecting is the acceptance", async () => {
    m.rows = [{ user_id: "dee", connected_user_id: "me", status: "pending" }];
    saves({ user_id: "me", connected_user_id: "dee", status: "accepted" });
    arrive();
    await waitFor(() => expect(titles()).toEqual(["Connected!"]));
    expect(m.direct).toHaveBeenCalledWith("dee");
  });

  it("asked before and still waiting: not 'Already Connected'", async () => {
    m.rows = [{ user_id: "me", connected_user_id: "dee", status: "pending" }];
    arrive();
    await waitFor(() => expect(titles()).toEqual(["Connection request already sent"]));
    expect(m.rpc).not.toHaveBeenCalled();
  });
});
