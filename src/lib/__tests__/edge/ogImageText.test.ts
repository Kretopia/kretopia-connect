// The preview images are drawn by a renderer with no system fonts: without buffers it skips every text and says nothing.
// These run the three real handlers and check that each hands over fonts, and what is written on the event image.
import { afterAll, beforeEach, describe, expect, it, vi } from "vitest";
import { MemoryDb } from "./memoryDb";

type Font = { fontBuffers: Uint8Array[]; defaultFontFamily: string; sansSerifFamily: string };
const world = vi.hoisted(() => ({ handler: null as null | ((r: Request) => Promise<Response>), client: null as unknown, svg: "", font: undefined as unknown }));
vi.mock("https://esm.sh/@supabase/supabase-js@2.57.2", () => ({ createClient: () => world.client }));
vi.mock("npm:@supabase/supabase-js@2", () => ({ createClient: () => world.client }));
vi.mock("https://esm.sh/@resvg/resvg-wasm@2.6.2", () => ({
  initWasm: async () => {},
  Resvg: class {
    constructor(svg: string, options: { font?: unknown }) { world.svg = svg; world.font = options.font; }
    render() { return { asPng: () => new Uint8Array([1]) }; }
  },
}));

const id = (n: number) => `00000000-0000-4000-8000-00000000000${n}`;
let db: MemoryDb;
let asked: string[];
let down: (url: string) => boolean;

beforeEach(() => {
  db = new MemoryDb();
  db.seed("public_profiles_safe", [{ user_id: id(1), full_name: "Zoë Example", role: "Colorist", location: "Lyon", avatar_url: null, verification_tier: null }]);
  db.seed("creative_jams", [
    { id: id(2), title: "Example Jam", start_time: "2027-01-17T00:30:00Z", timezone: "America/Port_of_Spain", venue_name: "Hall", is_ticketed: false, created_by: id(1), is_public: true },
    { id: id(3), title: "Old Jam", start_time: "2027-01-17T00:30:00Z", timezone: null, venue_name: null, is_ticketed: false, created_by: null, is_public: true },
    { id: id(4), title: "Odd Jam", start_time: "2027-01-17T00:30:00Z", timezone: "Not/AZone", venue_name: null, is_ticketed: false, created_by: null, is_public: true },
  ]);
  world.client = {
    from: (t: string) => db.from(t),
    rpc: async () => ({ data: [{ allowed: true, used: 1 }], error: null }),
    auth: { getUser: async () => ({ data: { user: null }, error: null }) },
  };
  world.svg = ""; world.font = undefined; asked = []; down = () => false;
  vi.stubGlobal("Deno", { env: { get: (k: string) => (k.endsWith("URL") ? "https://legacy.test" : "key") }, serve: (h: (r: Request) => Promise<Response>) => { world.handler = h; } });
  vi.stubGlobal("fetch", vi.fn(async (url: string | URL) => {
    asked.push(String(url));
    return down(String(url)) ? new Response("", { status: 503 }) : new Response(new Uint8Array([7]));
  }));
  vi.resetModules();
});
afterAll(() => vi.unstubAllGlobals());

const draw = async (name: "epk" | "event" | "project", n: number) => {
  if (name === "epk") await import("../../../../supabase/functions/epk-og-image/index.ts");
  if (name === "event") await import("../../../../supabase/functions/event-og-image/index.ts");
  if (name === "project") await import("../../../../supabase/functions/project-og-image/index.ts");
  const param = { epk: "user_id", event: "event_id", project: "project_id" }[name];
  return world.handler!(new Request(`https://legacy.test/functions/v1/x?${param}=${id(n)}`));
};
const fonts = () => asked.filter((url) => /\.(ttf|otf)$/.test(url));

describe("every preview image is drawn with fonts", () => {
  it.each([["epk", 1], ["event", 2], ["project", 5]] as const)("%s", async (name, n) => {
    expect((await draw(name, n)).status).toBe(200);
    const font = world.font as Font;
    expect(font.fontBuffers.length).toBeGreaterThanOrEqual(3);
    expect(font.defaultFontFamily).toBe("Satoshi");
    expect(font.sansSerifFamily).toBe("Satoshi");
  });

  it("uses Inter when Satoshi's host does not answer", async () => {
    down = (url) => url.includes("fontshare");
    expect((await draw("epk", 1)).status).toBe(200);
    expect((world.font as Font).defaultFontFamily).toBe("Inter");
    expect((world.font as Font).fontBuffers).toHaveLength(2);
  });

  it("answers with an error, not an image without text, when no font loads, and tries again next time", async () => {
    down = (url) => /\.(ttf|otf)$/.test(url);
    const refused = await draw("epk", 1);
    expect(refused.status).toBe(500);
    expect(refused.headers.get("Cache-Control") ?? "").not.toContain("max-age");
    down = () => false;
    expect((await world.handler!(new Request(`https://legacy.test/functions/v1/x?user_id=${id(1)}`))).status).toBe(200);
  });
});

describe("the event image tells the event's own time", () => {
  it("the evening before in Port of Spain, not the server's day", async () => {
    await draw("event", 2);
    expect(world.svg).toContain("Sat, Jan 16 · 8:30 PM GMT-4");
  });

  it.each([3, 4])("says GMT when the zone is missing or unusable (%i)", async (n) => {
    await draw("event", n);
    expect(world.svg).toContain("Sun, Jan 17 · 12:30 AM GMT");
  });
});

describe("ogFonts", () => {
  const helper = () => import("../../../../supabase/functions/_shared/ogFonts.ts");

  it("sets a line in Inter when Satoshi lacks one of its letters", async () => {
    const { face } = await helper();
    expect(["Zoë Łukasz ©", "Lan Nguyễn", "Иван", "Ελένη", "1º"].map(face)).toEqual(["sans-serif", "Inter", "Inter", "Inter", "Inter"]);
  });

  it("puts the font on the whole line, its fixed words included, and downloads it once", async () => {
    db.seed("public_profiles_safe", [{ user_id: id(6), full_name: "Иван Example" }]);
    db.seed("creative_jams", [{ id: id(7), title: "Example Jam", start_time: "2027-01-17T00:30:00Z", created_by: id(6), is_public: true }]);
    await draw("event", 7);
    expect(world.svg).toMatch(/<text [^>]*font-family="Inter"[^>]*>\s*Hosted by Иван Example\s*<\/text>/);
    expect(world.svg).not.toContain("<tspan");
    expect(fonts()).toHaveLength(4);
    await draw("event", 7);
    expect(fonts()).toHaveLength(4);
  });

  it("drops only what no font covers, and control characters", async () => {
    const { drawable } = await helper();
    expect(drawable("Zoë Łukasz Иван Ελένη Nguyễn “Jam” – 🎬 €5")).toBe("Zoë Łukasz Иван Ελένη Nguyễn “Jam” – €5");
    expect(drawable("Mei 李 Example\u0000\u202F!")).toBe("Mei Example !");
    expect(drawable("李")).toBe("");
    expect(drawable(null)).toBe("");
  });

  it("shrinks long text only", async () => {
    const { fitSize } = await helper();
    expect(fitSize("Zoë Example", 64, 660)).toBe(64);
    expect(fitSize("WWWWWWWWWWWWWWWWWWWWWWWW", 64, 660)).toBeLessThan(40);
    expect(fitSize("", 64, 660)).toBe(64);
  });
});
