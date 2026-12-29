import { fireEvent, render, screen, waitFor, within } from "@testing-library/react";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { MemoryRouter } from "react-router-dom";
import { beforeEach, describe, expect, it, vi } from "vitest";

/** The requests waiting for the viewer, read and answered against a small table of connections. */
type Row = { user_id: string; connected_user_id: string; status: string; created_at?: string };
const world = vi.hoisted(() => ({
  user: { id: "me" } as { id: string } | null,
  rows: [] as { user_id: string; connected_user_id: string; status: string; created_at?: string }[],
  people: [] as Record<string, unknown>[],
  failRead: null as string | null,
  failWrite: false,
  hold: null as Promise<void> | null,
  toast: Object.assign(vi.fn(), { success: vi.fn(), error: vi.fn() }),
  notify: vi.fn(async () => {}),
}));
vi.mock("sonner", () => ({ toast: world.toast }));
vi.mock("@/hooks/useAuth", () => ({ useAuth: () => ({ user: world.user }) }));
vi.mock("@/lib/notifyUser", () => ({ notifyUser: world.notify }));
vi.mock("@/integrations/supabase/client", () => ({
  supabase: {
    rpc: async () => ({ error: null }),
    from: (table: string) => {
      const tests: ((r: Record<string, unknown>) => boolean)[] = [];
      let change: Record<string, unknown> | null = null;
      const run = async () => {
        if (change) {
          await world.hold;
          if (world.failWrite) return { data: null, error: { message: "refused" } };
        } else if (world.failRead === table) return { data: null, error: { message: "down" } };
        const all = (table === "connections" ? world.rows : world.people) as Record<string, unknown>[];
        const found = all.filter((r) => tests.every((t) => t(r)));
        if (change) for (const r of found) Object.assign(r, change);
        return { data: found.map((r) => ({ ...r })), error: null };
      };
      const q: Record<string, unknown> = {
        select: () => q,
        update: (v: Record<string, unknown>) => { change = v; return q; },
        eq: (k: string, v: unknown) => { tests.push((r) => r[k] === v); return q; },
        in: (k: string, v: unknown[]) => { tests.push((r) => v.includes(r[k])); return q; },
        order: (k: string) => run().then((res) => ({ ...res, data: res.data && [...res.data].sort((a, b) => String(b[k]).localeCompare(String(a[k]))) })),
        then: (ok: (v: unknown) => unknown, no: (e: unknown) => unknown) => run().then(ok, no),
      };
      return q;
    },
  },
}));

import { ReceivedRequests } from "../ReceivedRequests";

const onAccepted = vi.fn();
const draw = () => render(
  <QueryClientProvider client={new QueryClient({ defaultOptions: { queries: { retry: false } } })}>
    <MemoryRouter><ReceivedRequests onAccepted={onAccepted} /></MemoryRouter>
  </QueryClientProvider>,
);
const asked = (from: string, created_at: string, status = "pending"): Row => ({ user_id: from, connected_user_id: "me", status, created_at });
const card = (name: string) => screen.getByRole("group", { name: `Answer ${name}'s connection request` });

beforeEach(() => {
  vi.clearAllMocks();
  world.user = { id: "me" };
  world.failRead = null;
  world.failWrite = false;
  world.hold = null;
  world.people = ["ana", "ben", "cleo", "dan"].map((id) => ({ user_id: id, full_name: id[0].toUpperCase() + id.slice(1), role: "Editor", location: id === "ana" ? "Port of Spain" : null, avatar_url: null }));
  world.rows = [asked("ana", "2026-12-01T00:00:00Z"), asked("ben", "2026-12-20T00:00:00Z")];
});

describe("who is shown", () => {
  it("everyone waiting for the viewer's answer, latest first, each leading to their Passport", async () => {
    draw();
    expect(await screen.findByRole("heading", { name: "Connection requests (2)" })).toBeInTheDocument();
    expect(screen.getAllByRole("link").map((l) => l.getAttribute("href"))).toEqual(["/profile/ben", "/profile/ana"]);
    expect(screen.getByText("Editor · Port of Spain")).toBeInTheDocument();
  });

  it("not the ones the viewer sent, answered, or is already connected with the other way round", async () => {
    world.rows.push(
      { user_id: "me", connected_user_id: "cleo", status: "pending", created_at: "2026-12-21T00:00:00Z" },
      asked("cleo", "2026-12-21T00:00:00Z", "rejected"),
      asked("dan", "2026-12-22T00:00:00Z"),
      { user_id: "me", connected_user_id: "dan", status: "accepted" },
    );
    draw();
    expect(await screen.findByRole("heading", { name: "Connection requests (2)" })).toBeInTheDocument();
    expect(screen.queryByText("Cleo")).not.toBeInTheDocument();
    expect(screen.queryByText("Dan")).not.toBeInTheDocument();
  });

  it("nothing at all when nobody waits, or for a guest", async () => {
    world.rows = [];
    const { container, unmount } = draw();
    await new Promise((r) => setTimeout(r, 30));
    expect(container).toBeEmptyDOMElement();
    unmount();
    world.user = null;
    expect(draw().container).toBeEmptyDOMElement();
  });

  it.each(["connections", "profiles"])("a failed read of %s says so and can be tried again", async (table) => {
    world.failRead = table;
    draw();
    expect(await screen.findByRole("alert")).toHaveTextContent("Your connection requests could not be loaded.");
    world.failRead = null;
    fireEvent.click(screen.getByRole("button", { name: "Try again" }));
    expect(await screen.findByText("Ana")).toBeInTheDocument();
  });
});

describe("answering", () => {
  it("accepting records it, tells the requester, takes only that person off the list and refreshes the connections", async () => {
    draw();
    await screen.findByText("Ana");
    fireEvent.click(within(card("Ana")).getByRole("button", { name: "Accept" }));
    await waitFor(() => expect(onAccepted).toHaveBeenCalledTimes(1));
    expect(world.rows.map((r) => [r.user_id, r.status])).toEqual([["ana", "accepted"], ["ben", "pending"]]);
    expect(world.notify).toHaveBeenCalledWith(expect.objectContaining({ userId: "ana" }));
    expect(world.toast.success).toHaveBeenCalledWith("Connection accepted", expect.anything());
    await waitFor(() => expect(screen.queryByText("Ana")).not.toBeInTheDocument());
    expect(screen.getByRole("heading", { name: "Connection requests (1)" })).toBeInTheDocument();
  });

  it("declining records it and tells nobody", async () => {
    draw();
    await screen.findByText("Ben");
    fireEvent.click(within(card("Ben")).getByRole("button", { name: "Decline" }));
    await waitFor(() => expect(screen.queryByText("Ben")).not.toBeInTheDocument());
    expect(world.rows[1]).toMatchObject({ status: "rejected", declined_at: expect.any(String) });
    expect(world.notify).not.toHaveBeenCalled();
    expect(onAccepted).not.toHaveBeenCalled();
  });

  it.each(["Accept", "Decline"])("%s that was not recorded is not announced as done, and the person stays", async (button) => {
    world.failWrite = true;
    vi.spyOn(console, "error").mockImplementation(() => {});
    draw();
    await screen.findByText("Ana");
    fireEvent.click(within(card("Ana")).getByRole("button", { name: button }));
    await waitFor(() => expect(world.toast.error).toHaveBeenCalledTimes(1));
    expect(world.toast.success).not.toHaveBeenCalled();
    expect(world.toast).not.toHaveBeenCalled();
    expect(onAccepted).not.toHaveBeenCalled();
    expect(screen.getByText("Ana")).toBeInTheDocument();
    expect(within(card("Ana")).getByRole("button", { name: button })).toBeEnabled();
  });

  it("while one answer is on its way, that person's buttons are off and the others still work", async () => {
    let release!: () => void;
    world.hold = new Promise((r) => { release = r; });
    draw();
    await screen.findByText("Ana");
    fireEvent.click(within(card("Ana")).getByRole("button", { name: "Accept" }));
    for (const b of within(card("Ana")).getAllByRole("button")) expect(b).toBeDisabled();
    for (const b of within(card("Ben")).getAllByRole("button")) expect(b).toBeEnabled();
    release();
    await waitFor(() => expect(onAccepted).toHaveBeenCalledTimes(1));
  });
});
