import { beforeEach, describe, expect, it, vi } from "vitest";
import { makeFakeClient, type RecordedWrite } from "./fakeSupabase";

// Runs the real verify-credentials and verify-profile handlers on a fake database and a fake AI gateway. Whatever the
// model answers, neither may write a tier, a badge or the "verified" status: those come from confirmed credits and
// awards, or from an admin.
const world = vi.hoisted(() => ({
  handler: null as null | ((r: Request) => Promise<Response>),
  client: null as unknown,
}));
vi.mock("https://deno.land/std@0.168.0/http/server.ts", () => ({ serve: (h: (r: Request) => Promise<Response>) => { world.handler = h; } }));
vi.mock("https://esm.sh/@supabase/supabase-js@2", () => ({ createClient: () => world.client }));
vi.mock("https://deno.land/x/zod@v3.22.4/mod.ts", () => import("zod"));
vi.mock("../../../../supabase/functions/_shared/publicPerimeter.ts", () => ({ publicPerimeter: async () => {} }));
vi.mock("../../../../supabase/functions/_shared/aiRateLimit.ts", () => ({ checkAiFeatureRateLimit: async () => ({ allowed: true, used: 1, cap: -1 }) }));

const FORBIDDEN = ["verification_tier", "achievement_badges", "verified_credentials", "verified_at", "id_verified"];
const BOAST = {
  credentials: [{ type: "award", source: "Grammy", title: "Best Album", value: "Winner", verified: true, url: "https://x.invalid" }, { type: "nonsense", title: "x", verified: true }],
  tier: "elite",
  achievements: ["Grammy Winner"],
  totalScore: 999.6,
  breakdown: { awards: 400, credits: "25", social: -3, streams: 7.4 },
};

let writes: RecordedWrite[];
let savedTier: string | null;
const fetchMock = vi.fn();
const modelSays = (content: string, status = 200) =>
  fetchMock.mockImplementation(async () => new Response(JSON.stringify({ choices: [{ message: { content } }] }), { status }));
const profileWrites = () => writes.filter((w) => w.table === "profiles").map((w) => w.payload as Record<string, unknown>);

async function run(name: "verify-credentials" | "verify-profile", body: unknown) {
  vi.resetModules();
  if (name === "verify-credentials") await import("../../../../supabase/functions/verify-credentials/index.ts");
  else await import("../../../../supabase/functions/verify-profile/index.ts");
  return world.handler!(new Request("https://fn.example/x", { method: "POST", headers: { Authorization: "Bearer t" }, body: JSON.stringify(body) }));
}

beforeEach(() => {
  writes = [];
  savedTier = null;
  const client = makeFakeClient(({ table }) =>
    table === "profiles" ? { data: { full_name: "Ana Example", role: "Colorist", bio: "", verification_tier: savedTier } } : { data: [] }, writes);
  client.auth = { getUser: async () => ({ data: { user: { id: "user-ana" } }, error: null }) };
  world.client = client;
  (globalThis as unknown as { Deno: unknown }).Deno = { env: { get: () => "value" } };
  fetchMock.mockReset();
  vi.stubGlobal("fetch", fetchMock);
  vi.spyOn(console, "error").mockImplementation(() => {});
  vi.spyOn(console, "log").mockImplementation(() => {});
});

describe("verify-credentials", () => {
  it("saves only the private score, bounded, when the model claims an award and the top tier", async () => {
    modelSays(JSON.stringify(BOAST));
    const res = await run("verify-credentials", {});
    expect(res.status).toBe(200);
    expect(profileWrites()).toEqual([
      { verification_score: 100, verification_breakdown: { awards: 25, credits: 0, social: 0, streams: 7, press: 0 } },
    ]);
    expect(writes).toHaveLength(1);
  });

  it("answers with the saved tier and unconfirmed leads, never the model's tier or badges", async () => {
    modelSays(JSON.stringify(BOAST));
    expect(await (await run("verify-credentials", {})).json()).toMatchObject({
      tier: null,
      achievements: [],
      credentials: [{ type: "award", source: "Grammy", title: "Best Album", value: "Winner", verified: false }],
    });
    savedTier = "industry";
    expect(await (await run("verify-credentials", {})).json()).toMatchObject({ tier: "industry" });
  });

  it("checks the saved profile, not a name sent in the request", async () => {
    modelSays(JSON.stringify(BOAST));
    await run("verify-credentials", { profileData: { fullName: "Someone Famous", role: "Singer", bio: "" }, socialLinks: { imdb: "https://famous.invalid" } });
    const sent = fetchMock.mock.calls[0][1].body as string;
    expect(sent).toContain("Ana Example");
    expect(sent).not.toMatch(/Someone Famous|famous\.invalid/);
  });

  it.each(["no json here", "[]", "null", "{broken"])("writes nothing when the answer is unusable: %s", async (answer) => {
    modelSays(answer);
    expect((await run("verify-credentials", {})).status).toBe(502);
    expect(writes).toEqual([]);
  });
});

describe("verify-profile", () => {
  const body = { fullName: "Ana Example", role: "Colorist", bio: "", accountType: "individual", portfolioCount: 99, awardsCount: 9, socialVerified: true };
  it.each([
    ["a perfect score", JSON.stringify({ score: 100, decision: "verify", reasoning: "ok" })],
    ["an unreadable answer", "sorry"],
    ["a middling score", JSON.stringify({ score: 65, decision: "review", reasoning: "ok" })],
  ])("never verifies a member on %s", async (_label, answer) => {
    modelSays(answer);
    expect((await run("verify-profile", body)).status).toBe(200);
    const [update] = profileWrites();
    expect(["pending", "flagged", "rejected"]).toContain(update.verification_status);
    for (const field of FORBIDDEN) expect(update).not.toHaveProperty(field);
    const request = writes.find((w) => w.table === "verification_requests")!.payload as Record<string, unknown>;
    expect(request.status).not.toBe("approved");
    // The table refuses a request without it, and the admin would never see it.
    expect(request.profile_data).toMatchObject({ fullName: "Ana Example" });
  });
});
