import { beforeEach, describe, expect, it, vi } from "vitest";

const h = vi.hoisted(() => ({
  answer: { data: [{ id: "c1" }] as unknown, error: null as null | { message: string } },
  updates: [] as { values: Record<string, unknown>; where: Record<string, unknown> }[],
  rpc: vi.fn(async () => ({ error: null as null | { message: string } })),
  notify: vi.fn(async () => {}),
}));
vi.mock("@/lib/notifyUser", () => ({ notifyUser: h.notify }));
vi.mock("@/integrations/supabase/client", () => ({
  supabase: {
    rpc: h.rpc,
    from: () => ({
      select: () => ({ or: async () => h.answer }),
      update: (values: Record<string, unknown>) => {
        const where: Record<string, unknown> = {};
        h.updates.push({ values, where });
        const q = { eq: (k: string, v: unknown) => { where[k] = v; return q; }, select: async () => h.answer };
        return q;
      },
    }),
  },
}));

import { answerConnectionRequest, connectionStateFrom, readConnectionState } from "../connectionRequests";

const row = (from: string, to: string, status: string | null) => ({ user_id: from, connected_user_id: to, status });

beforeEach(() => {
  h.answer = { data: [{ id: "c1" }], error: null };
  h.updates = [];
  h.rpc.mockReset().mockResolvedValue({ error: null });
  h.notify.mockReset().mockResolvedValue(undefined);
});

describe("where two people stand, from the viewer's side", () => {
  it.each([
    ["nothing between them", [], "none"],
    ["the viewer asked", [row("me", "them", "pending")], "pending"],
    ["the other person asked", [row("them", "me", "pending")], "received"],
    ["an old request without a status counts as waiting", [row("them", "me", null)], "received"],
    ["each asked the other: the viewer can accept", [row("me", "them", "pending"), row("them", "me", "pending")], "received"],
    ["accepted, whichever row comes first", [row("me", "them", "pending"), row("them", "me", "accepted")], "connected"],
    ["the viewer said no: they can still ask themselves", [row("them", "me", "rejected")], "none"],
    ["the other person said no: it is not revealed", [row("me", "them", "rejected")], "pending"],
  ])("%s", (_name, rows, expected) => {
    expect(connectionStateFrom(rows, "me")).toBe(expected);
  });

  it("a failed read is an error, not 'no connection'", async () => {
    h.answer = { data: null, error: { message: "down" } };
    await expect(readConnectionState("me", "them")).rejects.toMatchObject({ message: "down" });
  });
});

describe("answering a request", () => {
  const where = { user_id: "them", connected_user_id: "me", status: "pending" };

  it("accepting changes only the request sent to the viewer, adds the other direction and tells the requester", async () => {
    expect(await answerConnectionRequest("me", "them", true)).toBe(true);
    expect(h.updates).toEqual([{ values: { status: "accepted" }, where }]);
    expect(h.rpc).toHaveBeenCalledWith("create_bidirectional_connection", { user1_uuid: "me", user2_uuid: "them", connection_status: "accepted" });
    expect(h.notify).toHaveBeenCalledWith(expect.objectContaining({ userId: "them", title: "Connection accepted", link: "/profile/me" }));
  });

  it("declining uses the status the database accepts, and tells nobody", async () => {
    expect(await answerConnectionRequest("me", "them", false)).toBe(true);
    expect(h.updates[0]).toMatchObject({ values: { status: "rejected" }, where });
    expect(h.rpc).not.toHaveBeenCalled();
    expect(h.notify).not.toHaveBeenCalled();
  });

  it.each([
    ["the request is no longer there", { data: [], error: null }],
    ["the write is refused", { data: null, error: { message: "denied" } }],
  ])("is not announced when %s", async (_name, answer) => {
    vi.spyOn(console, "error").mockImplementation(() => {});
    h.answer = answer;
    expect(await answerConnectionRequest("me", "them", true)).toBe(false);
    expect(h.rpc).not.toHaveBeenCalled();
    expect(h.notify).not.toHaveBeenCalled();
  });

  it("stays accepted when only the second direction could not be added", async () => {
    vi.spyOn(console, "warn").mockImplementation(() => {});
    h.rpc.mockResolvedValue({ error: { message: "x" } });
    expect(await answerConnectionRequest("me", "them", true)).toBe(true);
  });
});
