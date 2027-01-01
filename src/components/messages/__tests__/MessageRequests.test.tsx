import { fireEvent, render, screen, waitFor, within } from "@testing-library/react";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { beforeEach, describe, expect, it, vi } from "vitest";

/** The viewer's message requests, read and answered against small tables. */
type Row = Record<string, unknown>;
const world = vi.hoisted(() => ({
  tables: {} as Record<string, Record<string, unknown>[]>,
  failRead: [] as string[],
  failWrite: false,
  rpc: null as null | ((args: Record<string, string>) => { error: null | { message: string } }),
  rpcCalls: 0,
  deletes: 0,
  toast: vi.fn(),
  notify: vi.fn(async () => {}),
}));
vi.mock("@/hooks/use-toast", () => ({ useToast: () => ({ toast: world.toast }) }));
vi.mock("@/hooks/useAuth", () => ({ useAuth: () => ({ user: { id: "me" } }) }));
vi.mock("@/lib/notifyUser", () => ({ notifyUser: world.notify }));
vi.mock("@/integrations/supabase/client", () => ({
  supabase: {
    rpc: async (_name: string, args: Record<string, string>) => { world.rpcCalls += 1; return world.rpc!(args); },
    from: (table: string) => {
      const tests: ((r: Record<string, unknown>) => boolean)[] = [];
      let change: Record<string, unknown> | null = null;
      let added: Record<string, unknown> | null = null;
      const clause = (text: string) => {
        const parts = text.replace(/^and\(|\)$/g, "").split(",").map((p) => p.split(".eq."));
        return (r: Record<string, unknown>) => parts.every(([k, v]) => r[k] === v);
      };
      const run = async () => {
        const rows = (world.tables[table] ??= []);
        if (added || change) {
          if (world.failWrite) return { data: null, error: { message: "refused" } };
        } else if (world.failRead.includes(table)) return { data: null, error: { message: "down" } };
        if (added) {
          const old = rows.find((r) => r.user_id === added!.user_id && r.sender_id === added!.sender_id);
          if (old) Object.assign(old, added); else rows.push({ ...added });
          return { data: [added], error: null };
        }
        const found = rows.filter((r) => tests.every((t) => t(r)));
        if (change) for (const r of found) Object.assign(r, change);
        return { data: found.map((r) => ({ ...r })), error: null };
      };
      const q: Record<string, unknown> = {
        select: () => q,
        update: (v: Record<string, unknown>) => { change = v; return q; },
        upsert: (v: Record<string, unknown>) => { added = v; return q; },
        delete: () => { world.deletes += 1; return q; },
        eq: (k: string, v: unknown) => { tests.push((r) => r[k] === v); return q; },
        in: (k: string, v: unknown[]) => { tests.push((r) => v.includes(r[k])); return q; },
        or: (text: string) => { const any = text.split(/,(?=and\()|(?<!\([^)]*),/).map(clause); tests.push((r) => any.some((t) => t(r))); return q; },
        order: (k: string) => run().then((res) => ({ ...res, data: res.data && [...res.data].sort((a, b) => String(b[k]).localeCompare(String(a[k]))) })),
        then: (ok: (v: unknown) => unknown, no: (e: unknown) => unknown) => run().then(ok, no),
      };
      return q;
    },
  },
}));

import { MessageRequests } from "../MessageRequests";

const onAccept = vi.fn();
const onSelect = vi.fn();
const draw = () => render(
  <QueryClientProvider client={new QueryClient({ defaultOptions: { queries: { retry: false } } })}>
    <MessageRequests onAccept={onAccept} onSelectConversation={onSelect} />
  </QueryClientProvider>,
);
const message = (from: string, created_at: string, content = `Hello from ${from}`): Row => ({ sender_id: from, receiver_id: "me", content, created_at });
const link = (a: string, b: string, status: string): Row => ({ user_id: a, connected_user_id: b, status });
const card = (name: string) => screen.findByRole("group", { name: `Answer ${name}'s message request` });
const press = async (name: string, button: "Accept" | "Decline") => fireEvent.click(within(await card(name)).getByRole("button", { name: button }));

beforeEach(() => {
  world.tables = {
    messages: [message("ada", "2027-01-01T10:00:00.123456+00:00"), message("bo", "2027-01-01T09:00:00+00:00")],
    connections: [], matches: [], user_blocks: [], message_request_declines: [],
    profiles: [
      { user_id: "ada", full_name: "Ada Example", avatar_url: null, role: "Director" },
      { user_id: "bo", full_name: "Bo Example", avatar_url: null, role: null },
    ],
  };
  world.failRead = [];
  world.failWrite = false;
  world.rpcCalls = 0;
  world.deletes = 0;
  // What the database does: both directions, and a row that exists is left alone.
  world.rpc = ({ user1_uuid: a, user2_uuid: b, connection_status }) => {
    for (const [from, to] of [[a, b], [b, a]]) {
      if (!world.tables.connections.some((c) => c.user_id === from && c.connected_user_id === to)) world.tables.connections.push(link(from, to, connection_status));
    }
    return { error: null };
  };
  for (const f of [world.toast, world.notify, onAccept, onSelect]) f.mockClear();
});

describe("who is waiting", () => {
  it("one request per sender with their latest message, latest first", async () => {
    world.tables.messages.push(message("bo", "2027-01-01T11:00:00+00:00", "Second note"));
    draw();
    await card("Ada Example");
    expect(screen.getAllByRole("listitem").map((li) => li.textContent)).toEqual([expect.stringContaining("Second note"), expect.stringContaining("Hello from ada")]);
  });

  it.each([
    ["connected, whoever asked", () => world.tables.connections.push(link("ada", "me", "accepted"))],
    ["matched: the conversation is already in the inbox", () => world.tables.matches.push({ user1_id: "ada", user2_id: "me", status: "active" })],
    ["blocked", () => world.tables.user_blocks.push({ blocker_id: "me", blocked_user_id: "ada" })],
  ])("leaves out someone %s", async (_why, arrange) => {
    arrange();
    draw();
    await card("Bo Example");
    expect(screen.queryByText("Ada Example")).toBeNull();
  });

  it.each(["messages", "connections", "matches", "user_blocks", "profiles"])("a failed read of %s is said, never shown as an empty list or as requests, and can be tried again", async (table) => {
    world.failRead = [table];
    draw();
    expect(await screen.findByRole("alert")).toHaveTextContent("Your message requests could not be loaded.");
    expect(screen.queryByText("No message requests")).toBeNull();
    world.failRead = [];
    fireEvent.click(screen.getByRole("button", { name: "Try again" }));
    await card("Ada Example");
  });

  it("nobody waiting", async () => {
    world.tables.messages = [];
    draw();
    expect(await screen.findByText("No message requests")).toBeInTheDocument();
  });
});

describe("accepting", () => {
  it("connects once, then opens the conversation", async () => {
    draw();
    await press("Ada Example", "Accept");
    await waitFor(() => expect(onSelect).toHaveBeenCalledWith("ada"));
    expect(world.rpcCalls).toBe(1);
    expect(onAccept).toHaveBeenCalledTimes(1);
    expect(world.toast).toHaveBeenCalledWith(expect.objectContaining({ title: "Message accepted" }));
    await waitFor(() => expect(screen.queryByText("Ada Example")).toBeNull());
  });

  it("answers the sender's own connection request, so it does not stay waiting elsewhere", async () => {
    world.tables.connections = [link("ada", "me", "pending"), link("me", "ada", "pending")];
    draw();
    await press("Ada Example", "Accept");
    await waitFor(() => expect(onSelect).toHaveBeenCalledWith("ada"));
    expect(world.tables.connections[0].status).toBe("accepted");
    expect(world.notify).toHaveBeenCalledTimes(1);
  });

  it.each([
    ["the server refuses", () => { world.rpc = () => ({ error: { message: "refused" } }); }],
    ["the server only files a request", () => { world.rpc = ({ user1_uuid, user2_uuid }) => { world.tables.connections.push(link(user1_uuid, user2_uuid, "pending")); return { error: null }; }; }],
  ])("says it failed and keeps the request when %s", async (_why, arrange) => {
    arrange();
    draw();
    await press("Ada Example", "Accept");
    await waitFor(() => expect(world.toast).toHaveBeenCalledWith(expect.objectContaining({ description: "Failed to accept message", variant: "destructive" })));
    expect(onAccept).not.toHaveBeenCalled();
    expect(onSelect).not.toHaveBeenCalled();
    expect(await card("Ada Example")).toBeInTheDocument();
  });
});

describe("declining", () => {
  it("hides the request for good without deleting the sender's message", async () => {
    const first = draw();
    await press("Ada Example", "Decline");
    await waitFor(() => expect(world.toast).toHaveBeenCalledWith(expect.objectContaining({ title: "Request declined" })));
    expect(world.tables.message_request_declines).toEqual([{ user_id: "me", sender_id: "ada", declined_up_to: "2027-01-01T10:00:00.123456+00:00" }]);
    expect(world.tables.messages).toHaveLength(2);
    expect(world.deletes).toBe(0);
    first.unmount();
    draw();
    await card("Bo Example");
    expect(screen.queryByText("Ada Example")).toBeNull();
  });

  it("a later message is a new request, and can be declined again", async () => {
    world.tables.message_request_declines = [{ user_id: "me", sender_id: "ada", declined_up_to: "2027-01-01T10:00:00.123456+00:00" }];
    world.tables.messages.push(message("ada", "2027-01-02T10:00:00+00:00", "Following up"));
    draw();
    expect(await screen.findByText("Following up")).toBeInTheDocument();
    await press("Ada Example", "Decline");
    await waitFor(() => expect(screen.queryByText("Following up")).toBeNull());
    expect(world.tables.message_request_declines).toHaveLength(1);
  });

  it("says it failed and keeps the request when nothing was recorded", async () => {
    world.failWrite = true;
    draw();
    await press("Ada Example", "Decline");
    await waitFor(() => expect(world.toast).toHaveBeenCalledWith(expect.objectContaining({ description: "Failed to decline request", variant: "destructive" })));
    expect(await card("Ada Example")).toBeInTheDocument();
  });

  it("requests still show when the declined ones cannot be read", async () => {
    world.failRead = ["message_request_declines"];
    draw();
    expect(await card("Ada Example")).toBeInTheDocument();
  });
});
