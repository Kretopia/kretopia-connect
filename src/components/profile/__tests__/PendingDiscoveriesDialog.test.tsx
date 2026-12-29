import { fireEvent, render, screen, waitFor } from "@testing-library/react";
import { beforeEach, describe, expect, it, vi } from "vitest";

/** Accepting a found credit or award: it is called added, and leaves the list, only when the row was really written. */
const world = vi.hoisted(() => ({
  kind: "credit",
  refuse: false,
  inserts: [] as { table: string; row: Record<string, unknown> }[],
  marked: [] as unknown[],
  toast: { success: vi.fn(), error: vi.fn(), info: vi.fn() },
  user: { id: "owner-1" },
}));
vi.mock("sonner", () => ({ toast: world.toast }));
vi.mock("@/hooks/useAuth", () => ({ useAuth: () => ({ user: world.user }) }));
vi.mock("@/integrations/supabase/client", () => {
  const found = () => [{ id: "d1", kind: world.kind, title: "Harbour Film", description: null, source_url: "https://example.invalid/f", source_domain: "example.invalid", thumbnail_url: null, payload: {}, status: "pending" }];
  const chain = (rows: () => unknown) => {
    const c: Record<string, unknown> = {};
    for (const m of ["select", "eq", "order", "limit", "in"]) c[m] = () => c;
    c.maybeSingle = async () => ({ data: null, error: null });
    c.then = (ok: (v: unknown) => unknown) => Promise.resolve({ data: rows(), error: null }).then(ok);
    return c;
  };
  return { supabase: { from: (table: string) => ({
    ...chain(table === "pending_discoveries" ? found : () => []),
    insert: (row: Record<string, unknown>) => ({ select: () => ({ maybeSingle: async () => {
      if (world.refuse) return { data: null, error: { message: "row refused" } };
      world.inserts.push({ table, row });
      return { data: { id: "new-1" }, error: null };
    } }) }),
    update: (row: unknown) => ({ eq: async () => { world.marked.push(row); return { error: null }; } }),
  }) } };
});

import { PendingDiscoveriesDialog } from "../PendingDiscoveriesDialog";

const onChanged = vi.fn();
async function accept(kind: string) {
  world.kind = kind;
  render(<PendingDiscoveriesDialog open onOpenChange={vi.fn()} onChanged={onChanged} />);
  await screen.findByText("Harbour Film");
  fireEvent.click(screen.getByRole("button", { name: "That's me" }));
}

beforeEach(() => {
  vi.clearAllMocks();
  world.refuse = false;
  world.inserts = [];
  world.marked = [];
});

describe.each([["credit", "credits"], ["upload", "credits"], ["award", "awards"]])("a found %s", (kind, table) => {
  it("is written, then announced", async () => {
    await accept(kind);
    await waitFor(() => expect(world.toast.success).toHaveBeenCalled());
    expect(world.inserts).toEqual([{ table, row: expect.objectContaining({ user_id: "owner-1" }) }]);
    expect(world.marked).toEqual([expect.objectContaining({ status: "accepted" })]);
    expect(onChanged).toHaveBeenCalled();
  });

  it("stays in the list when the write is refused, and nothing is announced as added", async () => {
    world.refuse = true;
    await accept(kind);
    await waitFor(() => expect(world.toast.error).toHaveBeenCalled());
    expect(world.toast.success).not.toHaveBeenCalled();
    expect(world.marked).toEqual([]);
    expect(screen.getByText("Harbour Film")).toBeInTheDocument();
  });
});
