import { fireEvent, render, screen, waitFor } from "@testing-library/react";
import { MemoryRouter } from "react-router-dom";
import { beforeEach, describe, expect, it, vi } from "vitest";

/** The function answers 200 even when the email did not leave: the client page follows `emailSent`. */
const h = vi.hoisted(() => ({ invoke: vi.fn(), toast: vi.fn() }));
vi.mock("@/hooks/use-toast", () => ({ useToast: () => ({ toast: h.toast }) }));
vi.mock("@/components/SEO", () => ({ SEO: () => null }));
vi.mock("@/components/project/GuestStudioShareDialog", () => ({ GuestStudioShareDialog: () => null }));
vi.mock("@/hooks/useClients", async (original) => ({
  ...(await original<object>()),
  useClient: () => ({ data: { id: "c1", name: "Harbour", contact_email: "Client@x.invalid" }, isLoading: false }),
  useClientProjects: () => ({ data: [{ id: "p1", title: "Harbour Film" }] }),
  useClientContacts: () => ({ data: [] }),
}));
vi.mock("@/integrations/supabase/client", () => {
  const q: Record<string, unknown> = {};
  for (const k of ["insert", "select", "eq"]) q[k] = () => q;
  q.maybeSingle = async () => ({ data: null, error: null });
  return { supabase: { from: () => q, auth: { getUser: async () => ({ data: { user: { id: "u1" } } }) }, functions: { invoke: h.invoke } } };
});

import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import ClientDetail from "../ClientDetail";

const send = async () => {
  render(<QueryClientProvider client={new QueryClient()}><MemoryRouter><ClientDetail /></MemoryRouter></QueryClientProvider>);
  fireEvent.click(screen.getByTitle("Email client a one-tap Studio link"));
  await waitFor(() => expect(h.toast).toHaveBeenCalled());
  return h.toast.mock.calls[0][0];
};

beforeEach(() => { vi.clearAllMocks(); });

describe("emailing a client their Studio link", () => {
  it("says it was emailed when it left", async () => {
    h.invoke.mockResolvedValue({ data: { success: true, emailSent: true }, error: null });
    expect((await send()).title).toBe("Studio link sent");
    expect(h.invoke).toHaveBeenCalledWith("send-project-invitation", { body: { email: "client@x.invalid", projectId: "p1" } });
  });
  it.each([
    ["refused", { data: { success: true, emailSent: false }, error: null }],
    ["failed", { data: null, error: { message: "boom" } }],
  ])("says it was not sent when the email was %s", async (_n, answer) => {
    h.invoke.mockResolvedValue(answer);
    expect(await send()).toMatchObject({ title: "Email not sent", variant: "destructive" });
  });
});
