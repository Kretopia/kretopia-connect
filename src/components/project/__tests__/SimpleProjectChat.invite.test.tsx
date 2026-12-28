import { fireEvent, render, screen, waitFor } from "@testing-library/react";
import { beforeEach, describe, expect, it, vi } from "vitest";

/** Typing @email in a project's chat invites that person. The message follows what really happened to the email. */
const h = vi.hoisted(() => ({ invoke: vi.fn(), toast: vi.fn(), inserted: vi.fn(), insertError: null as null | { message: string } }));
vi.mock("@/hooks/use-toast", () => ({ useToast: () => ({ toast: h.toast }) }));
vi.mock("@/hooks/useTypingIndicator", () => ({ useTypingIndicator: () => ({ typingUsers: [], notifyTyping: () => undefined }) }));
vi.mock("@/integrations/supabase/client", () => {
  const from = (table: string) => {
    const q: Record<string, unknown> = {};
    for (const k of ["select", "eq", "order", "limit", "in", "ilike", "neq", "not", "is", "or", "gte"]) q[k] = () => q;
    q.maybeSingle = q.single = async () => ({ data: null, error: null });
    q.insert = async (row: unknown) => { h.inserted(table, row); return { data: null, error: h.insertError }; };
    q.then = (ok: (v: unknown) => unknown) => Promise.resolve({ data: [], error: null }).then(ok);
    return q;
  };
  const channel = { on: () => channel, subscribe: () => channel, track: async () => undefined, send: async () => undefined, unsubscribe: () => undefined };
  return { supabase: { from, rpc: async () => ({ data: [], error: null }), functions: { invoke: h.invoke }, channel: () => channel, removeChannel: () => undefined } };
});

import { SimpleProjectChat } from "../SimpleProjectChat";

const nobody: never[] = [];
const inviteFromChat = async () => {
  Element.prototype.scrollIntoView = vi.fn();
  render(<SimpleProjectChat projectId="p1" messages={[]} currentUserId="u1" onMessageSent={vi.fn()} collaborators={nobody} />);
  const box = screen.getByRole("textbox");
  fireEvent.change(box, { target: { value: "Welcome @ben@x.invalid" } });
  fireEvent.click(await screen.findByText("+ Email invite"));
  await waitFor(() => expect(h.toast).toHaveBeenCalled());
  return h.toast.mock.calls[0][0];
};

beforeEach(() => { vi.clearAllMocks(); h.insertError = null; });

describe("inviting by email from the project chat", () => {
  it("sent", async () => {
    h.invoke.mockResolvedValue({ data: { emailSent: true }, error: null });
    expect((await inviteFromChat()).title).toBe("Invitation sent");
    await waitFor(() => expect(screen.getByRole("textbox")).toHaveValue("Welcome @ben "));
    expect(h.inserted).toHaveBeenCalledWith("project_collaborators", expect.objectContaining({ email: "ben@x.invalid", role: "member", status: "pending" }));
  });
  it("saved, but the email did not leave", async () => {
    h.invoke.mockResolvedValue({ data: { success: true, emailSent: false }, error: null });
    expect(await inviteFromChat()).toMatchObject({ title: "Invitation saved, email not sent", variant: "destructive" });
  });
  it("not saved: nothing is mailed", async () => {
    h.insertError = { message: "not allowed" };
    expect(await inviteFromChat()).toMatchObject({ title: "Couldn't send the invitation", description: "not allowed" });
    expect(h.invoke).not.toHaveBeenCalled();
  });
});
