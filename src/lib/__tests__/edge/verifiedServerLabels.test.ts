// Runs the real epk-og-image and discover-creators handlers on an in-memory database. "Verified" on a person needs an
// admin's approval (or an industry / elite standing), and a "verified credit" needs a confirmation: a tier earned by
// listing one credit, or an AI check, is neither.
import { afterAll, beforeEach, describe, expect, it, vi } from "vitest";
import { MemoryDb } from "./memoryDb";

const world = vi.hoisted(() => ({ handler: null as null | ((r: Request) => Promise<Response>), client: null as unknown, svg: "" }));
vi.mock("https://esm.sh/@supabase/supabase-js@2", () => ({ createClient: () => world.client }));
vi.mock("https://esm.sh/@supabase/supabase-js@2.57.2", () => ({ createClient: () => world.client }));
vi.mock("npm:@supabase/supabase-js@2", () => ({ createClient: () => world.client }));
vi.mock("https://deno.land/std@0.168.0/http/server.ts", () => ({ serve: (h: (r: Request) => Promise<Response>) => { world.handler = h; } }));
vi.mock("https://esm.sh/@resvg/resvg-wasm@2.6.2", () => ({
  initWasm: async () => {},
  Resvg: class { constructor(svg: string) { world.svg = svg; } render() { return { asPng: () => new Uint8Array([1]) }; } },
}));

const id = (n: number) => `00000000-0000-4000-8000-00000000000${n}`;
const person = (n: number, over: Record<string, unknown> = {}) => ({
  user_id: id(n), full_name: `Person ${n}`, role: "Colorist", location: "Lyon", avatar_url: null, bio: "", average_rating: null,
  verification_tier: "verified", id_verified: false, is_hidden_backer: false, ...over,
});
const credit = (n: number, over: Record<string, unknown> = {}) => ({
  id: `${n}-${Math.random()}`, user_id: id(n), project_name: "Nord", role: "Colorist", year: 2025, verification_status: "unverified", source: null, ai_confidence: null, ...over,
});

const LISTED = 1, APPROVED = 2, INDUSTRY = 3, HIDDEN = 4, CALLER = 9;
let modelSaw: Array<Record<string, unknown>>;
let modelAnswer: unknown;

beforeEach(() => {
  const db = new MemoryDb();
  const people = [person(LISTED), person(APPROVED, { id_verified: true }), person(INDUSTRY, { verification_tier: "industry" })];
  db.seed("public_profiles_safe", people).seed("profiles", [...people, person(HIDDEN, { is_hidden_backer: true })]);
  db.seed("credits", [
    credit(LISTED), credit(LISTED, { ai_confidence: 0.95 }),
    credit(APPROVED, { verification_status: "verified" }), credit(APPROVED, { verification_status: "verified", source: "imdb" }),
    credit(APPROVED, { verification_status: "verified", source: "portfolio" }), credit(APPROVED),
    credit(INDUSTRY), credit(HIDDEN),
  ]);
  world.client = {
    from: (t: string) => db.from(t),
    rpc: async () => ({ data: [{ allowed: true, used: 1 }], error: null }),
    auth: { getUser: async () => ({ data: { user: { id: id(CALLER) } }, error: null }) },
  };
  world.svg = "";
  modelSaw = [];
  modelAnswer = { matches: [LISTED, APPROVED, INDUSTRY].map((n) => ({ id: id(n), score: 80, reason: "x" })) };
  vi.stubGlobal("Deno", { env: { get: (k: string) => (k.startsWith("LEGACY") ? undefined : k.endsWith("URL") ? "https://legacy.test" : "key") }, serve: (h: (r: Request) => Promise<Response>) => { world.handler = h; } });
  vi.stubGlobal("fetch", vi.fn(async (url: string | URL, init?: RequestInit) => {
    if (!String(url).includes("ai.gateway")) return new Response(new Uint8Array([0]));
    const prompt = JSON.parse(String(init?.body)).messages[1].content as string;
    modelSaw = JSON.parse(prompt.slice(prompt.indexOf("Creators:\n") + 10));
    return new Response(JSON.stringify({ choices: [{ message: { content: JSON.stringify(modelAnswer) } }] }));
  }));
  vi.resetModules();
});
afterAll(() => vi.unstubAllGlobals());

describe("epk-og-image", () => {
  const TICK = /M384 445/;
  const draw = async (n: number) => {
    await import("../../../../supabase/functions/epk-og-image/index.ts");
    const res = await world.handler!(new Request(`https://edge.test/epk-og-image?user_id=${id(n)}`));
    expect(res.status).toBe(200);
    expect(res.headers.get("Content-Type")).toBe("image/png");
    return world.svg;
  };

  it("says nothing is verified for someone who only listed credits", async () => {
    const svg = await draw(LISTED);
    expect(svg).toContain(">Creative EPK<");
    expect(svg).toContain("Person 1");
    expect(svg).not.toMatch(TICK);
    expect(svg).not.toMatch(/Verified Creative|verified credit/);
  });

  it("marks an approved identity and counts only confirmed credits, portfolio pieces aside", async () => {
    const svg = await draw(APPROVED);
    expect(svg).toContain("Verified Creative EPK");
    expect(svg).toMatch(TICK);
    expect(svg).toContain(">2 verified credits<");
  });

  it("keeps the mark of an industry standing", async () => {
    expect(await draw(INDUSTRY)).toMatch(TICK);
  });
});

describe("discover-creators", () => {
  const search = async (query: string) => {
    await import("../../../../supabase/functions/discover-creators/index.ts");
    const res = await world.handler!(new Request("https://edge.test/discover-creators", { method: "POST", headers: { Authorization: "Bearer t" }, body: JSON.stringify({ query }) }));
    expect(res.status).toBe(200);
    return ((await res.json()) as { results: Array<Record<string, unknown>> }).results;
  };
  const approvals = (rows: Array<Record<string, unknown>>) => Object.fromEntries(rows.map((r) => [r.user_id, r.id_verified]));

  it("passes the approval on, so the card can show it", async () => {
    expect(approvals(await search("colorist"))).toEqual({ [id(LISTED)]: false, [id(APPROVED)]: true, [id(INDUSTRY)]: false });
  });

  it("does the same when the model gives nothing and the text match answers", async () => {
    modelAnswer = { matches: [] };
    expect(approvals(await search("colorist"))).toEqual({ [id(LISTED)]: false, [id(APPROVED)]: true, [id(INDUSTRY)]: false });
  });

  it("does not count an AI check as a verified credit", async () => {
    await search("colorist");
    expect(modelSaw.find((c) => c.id === id(LISTED))).toMatchObject({ verified_credits: 0, total_credits: 2 });
  });

  it("leaves hidden profiles out of the model's list and of the results", async () => {
    await search("colorist");
    expect(modelSaw.map((c) => c.id)).not.toContain(id(HIDDEN));
    modelAnswer = { matches: [] };
    expect((await search("colorist")).map((r) => r.user_id)).not.toContain(id(HIDDEN));
  });
});
