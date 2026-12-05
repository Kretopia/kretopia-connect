import { beforeAll, beforeEach, describe, expect, it, vi } from "vitest";

/**
 * Runs the REAL extract-gig-details handler with the admin guard, the database, the rate limiter and the AI gateway replaced by fakes:
 * only a signed-in admin can scout a listing from pasted text or a screenshot, and what is stored is owned by that admin and carries a
 * claim token. Nothing here talks to a real backend or model.
 */
const world = vi.hoisted(() => ({
  handler: null as null | ((r: Request) => Promise<Response>),
  guard: null as null | { ok: true; userId: string | null; viaCron: boolean } | { ok: false; status: number },
  inserts: [] as Array<Record<string, unknown>>,
  aiCalls: 0,
}));

vi.mock("https://deno.land/std@0.168.0/http/server.ts", () => ({ serve: (h: (r: Request) => Promise<Response>) => { world.handler = h; } }));
vi.mock("https://esm.sh/@supabase/supabase-js@2.49.4", () => ({
  createClient: () => ({
    from: () => {
      let row: Record<string, unknown> | null = null;
      const q: Record<string, unknown> = {};
      q.insert = (r: Record<string, unknown>) => { world.inserts.push(r); row = r; return q; };
      q.select = () => q;
      q.single = () => Promise.resolve({ data: row ? { id: "opp-1", claim_token: row.claim_token } : null, error: null });
      return q;
    },
    storage: { from: () => ({ upload: () => Promise.resolve({ error: null }), getPublicUrl: () => ({ data: { publicUrl: "" } }) }) },
  }),
}));
vi.mock("../../../../supabase/functions/_shared/admin-guard.ts", () => ({
  requireAdminOrCron: async () =>
    world.guard && world.guard.ok
      ? world.guard
      : { ok: false, response: new Response(JSON.stringify({ error: "denied" }), { status: world.guard && !world.guard.ok ? world.guard.status : 401 }) },
}));
vi.mock("../../../../supabase/functions/_shared/aiRateLimit.ts", () => ({ checkAiFeatureRateLimit: async () => ({ allowed: true, used: 1, cap: 40 }) }));
vi.mock("../../../../supabase/functions/_shared/guard.ts", () => ({ corsFor: () => ({ "Access-Control-Allow-Origin": "*" }) }));

const ENV: Record<string, string> = { LOVABLE_API_KEY: "test-key", SUPABASE_URL: "https://x.supabase.co", SUPABASE_SERVICE_ROLE_KEY: "service-key" };
const EXTRACTED = { title: "Model call — Sanur, Bali", type: "barter", description: "Two models for a swimwear shoot.", compensation: "Edited photos", location: "Sanur, Bali", skills: ["Modelling"], tags: ["photoshoot"], cover_image_prompt: "sunrise beach" };
const call = (body: unknown) => world.handler!(new Request("https://fn.example", { method: "POST", headers: { authorization: "Bearer t" }, body: JSON.stringify(body) }));

beforeAll(async () => {
  (globalThis as unknown as { Deno: unknown }).Deno = { env: { get: (k: string) => ENV[k] } };
  vi.spyOn(console, "error").mockImplementation(() => {});
  vi.spyOn(console, "log").mockImplementation(() => {});
  await import("../../../../supabase/functions/extract-gig-details/index.ts");
});

beforeEach(() => {
  world.guard = null;
  world.inserts = [];
  world.aiCalls = 0;
  vi.stubGlobal("fetch", vi.fn(async () => {
    world.aiCalls += 1;
    // The first call is the extraction; the cover-image call that follows is allowed to fail without costing the listing.
    return world.aiCalls === 1
      ? new Response(JSON.stringify({ choices: [{ message: { content: JSON.stringify(EXTRACTED) } }] }), { status: 200 })
      : new Response("no image", { status: 500 });
  }));
});

describe("extract-gig-details is admin only, on the server", () => {
  it("refuses a caller with no valid session before any model call or write", async () => {
    world.guard = { ok: false, status: 401 };
    expect((await call({ text: "Model call in Bali" })).status).toBe(401);
    expect(world.aiCalls).toBe(0);
    expect(world.inserts).toEqual([]);
  });

  it("refuses a signed-in member who is not an admin", async () => {
    world.guard = { ok: false, status: 403 };
    expect((await call({ text: "Model call in Bali" })).status).toBe(403);
    expect(world.aiCalls).toBe(0);
    expect(world.inserts).toEqual([]);
  });

  it("does not accept the cron secret: a scouted listing needs an admin who owns it", async () => {
    world.guard = { ok: true, userId: null, viaCron: true };
    expect((await call({ text: "Model call in Bali" })).status).toBe(403);
    expect(world.aiCalls).toBe(0);
    expect(world.inserts).toEqual([]);
  });

  it("an admin must still provide text or a screenshot", async () => {
    world.guard = { ok: true, userId: "admin-1", viaCron: false };
    expect((await call({})).status).toBe(400);
    expect(world.inserts).toEqual([]);
  });

  it("an admin's pasted text becomes an active, unclaimed listing owned by that admin, with a claim token", async () => {
    world.guard = { ok: true, userId: "admin-1", viaCron: false };
    const res = await call({ text: "MODEL CALL — SANUR, BALI. Barter shoot, two models, 3 hours.", source_platform: "whatsapp" });
    expect(res.status).toBe(200);
    const body = await res.json();
    expect(world.inserts).toHaveLength(1);
    expect(world.inserts[0]).toMatchObject({
      title: "Model call — Sanur, Bali",
      type: "barter",
      status: "active",
      created_by: "admin-1",
      scouted_by: "admin-1",
      claim_status: "unclaimed",
      source_platform: "whatsapp",
      original_source_text: "MODEL CALL — SANUR, BALI. Barter shoot, two models, 3 hours.",
    });
    expect(String(world.inserts[0].claim_token)).toMatch(/^[0-9a-f]{16}$/);
    expect(body.opportunity.claim_token).toBe(world.inserts[0].claim_token);
    // The model's cover prompt is not stored as a column.
    expect(world.inserts[0]).not.toHaveProperty("cover_image_prompt");
  });
});
