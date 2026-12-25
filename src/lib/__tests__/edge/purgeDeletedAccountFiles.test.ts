import { beforeAll, beforeEach, describe, expect, it, vi } from "vitest";
import { MemoryDb } from "./memoryDb";

// Runs the real purge-deleted-account-files handler against an in-memory list of files to erase.
const world = vi.hoisted(() => ({
  handler: null as null | ((r: Request) => Promise<Response>),
  db: null as unknown as MemoryDb,
  removed: [] as { bucket: string; names: string[] }[],
  failing: new Set<string>(),
  limited: false,
}));

vi.mock("https://deno.land/std@0.190.0/http/server.ts", () => ({ serve: (h: (r: Request) => Promise<Response>) => { world.handler = h; } }));
vi.mock("https://esm.sh/@supabase/supabase-js@2.57.2", () => ({
  createClient: () => ({
    from: (t: string) => world.db.from(t),
    storage: {
      from: (bucket: string) => ({
        remove: async (names: string[]) => {
          if (world.failing.has(bucket)) return { data: null, error: { message: "storage is down" } };
          world.removed.push({ bucket, names });
          return { data: [], error: null };
        },
      }),
    },
  }),
}));
vi.mock("../../../../supabase/functions/_shared/publicPerimeter.ts", async () => {
  const { GuardError } = await import("../../../../supabase/functions/_shared/guard.ts");
  return { publicPerimeter: async () => { if (world.limited) throw new GuardError(429, { error: "Too many requests" }); } };
});

const file = (bucket: string, name: string, attempts = 0) => ({ bucket, name, attempts, queued_at: "2026-12-25T00:00:00Z", last_error: null });
const waiting = async () => ((await world.db.from("deleted_account_files").select("bucket, name, attempts, last_error")).data ?? []) as Record<string, unknown>[];
const run = (init: RequestInit = { method: "POST", body: JSON.stringify({ bucket: "avatars", name: "someone-else.png" }) }) => world.handler!(new Request("https://fn.example/purge", init));

beforeAll(async () => {
  (globalThis as unknown as { Deno: unknown }).Deno = { env: { get: () => "x" } };
  vi.spyOn(console, "error").mockImplementation(() => {});
  vi.spyOn(console, "log").mockImplementation(() => {});
  await import("../../../../supabase/functions/purge-deleted-account-files/index.ts");
});
beforeEach(() => {
  world.removed = [];
  world.failing = new Set();
  world.limited = false;
  vi.mocked(console.log).mockClear();
  world.db = new MemoryDb().seed("deleted_account_files", [file("avatars", "u1-1.png"), file("media", "spark/u1/1.png"), file("avatars", "u1-2.png")]);
});

describe("purge-deleted-account-files", () => {
  it("erases exactly the listed files, then clears the list; what the caller sends is ignored", async () => {
    const res = await run();
    expect(res.status).toBe(200);
    expect(await res.json()).toEqual({ ok: true });
    expect(world.removed).toEqual([{ bucket: "avatars", names: ["u1-1.png", "u1-2.png"] }, { bucket: "media", names: ["spark/u1/1.png"] }]);
    expect(await waiting()).toEqual([]);
  });

  it("keeps a file it could not erase for the next run, and still erases the others", async () => {
    world.failing.add("avatars");
    expect((await run()).status).toBe(200);
    expect(await waiting()).toEqual([
      expect.objectContaining({ bucket: "avatars", name: "u1-1.png", attempts: 1, last_error: "storage is down" }),
      expect.objectContaining({ bucket: "avatars", name: "u1-2.png", attempts: 1 }),
    ]);
    world.failing.clear();
    await run();
    expect(await waiting()).toEqual([]);
  });

  it("stops insisting after 20 tries, and keeps the line for a person to look at", async () => {
    world.db = new MemoryDb().seed("deleted_account_files", [file("avatars", "stuck.png", 20)]);
    await run();
    expect(world.removed).toEqual([]);
    expect(await waiting()).toHaveLength(1);
  });

  it("sends storage at most 40 names at a time", async () => {
    world.db = new MemoryDb().seed("deleted_account_files", Array.from({ length: 100 }, (_, i) => file("media", `u1-${i}.png`)));
    await run();
    expect(world.removed.map((r) => r.names.length)).toEqual([40, 40, 20]);
    expect(await waiting()).toEqual([]);
  });

  it("erases nothing for a caller over the limit, or for a plain page visit", async () => {
    expect((await run({ method: "GET" })).status).toBe(405);
    world.limited = true;
    expect((await run()).status).toBe(429);
    expect(world.removed).toEqual([]);
    expect(await waiting()).toHaveLength(3);
  });

  it("never writes a file name to the log", async () => {
    await run();
    expect(JSON.stringify(vi.mocked(console.log).mock.calls)).not.toContain("u1");
  });
});
