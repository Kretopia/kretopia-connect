import { beforeEach, describe, expect, it, vi } from "vitest";

const world = vi.hoisted(() => ({ rpc: { data: null, error: null } as { data: unknown; error: { code: string } | null }, table: { data: null, error: null } as { data: unknown; error: unknown }, calls: [] as string[] }));
vi.mock("@/integrations/supabase/client", () => ({
  supabase: {
    rpc: async (name: string, args: { p_user_id: string }) => { world.calls.push(`${name}:${args.p_user_id}`); return world.rpc; },
    from: (table: string) => {
      const chain = { select: (columns: string) => { world.calls.push(`${table}:${columns}`); return chain; }, eq: () => chain, order: () => chain, then: (done: (v: unknown) => void) => done(world.table) };
      return chain;
    },
  },
}));

import { creditTotals, fetchPublicCredits, latestPortfolio, topCredits, type PublicCredit } from "../passport/publicCredits";

const credit = (over: Partial<PublicCredit>): PublicCredit => ({
  id: "c", project_name: "P", role: "DP", year: 2024, platform: null, project_type: null, credit_category: null, description: null, source: null, verification_status: null,
  endorsement_count: 0, ai_confidence: null, is_featured: false, media_type: null, primary_media_url: null, thumbnail_url: null, created_at: "2026-01-01T00:00:00Z", ...over,
});

describe("fetchPublicCredits", () => {
  beforeEach(() => { world.calls = []; world.rpc = { data: [], error: null }; world.table = { data: [], error: null }; });

  it("asks for one member and never touches the table once the function exists", async () => {
    world.rpc = { data: [credit({ id: "a" })], error: null };
    expect((await fetchPublicCredits("u1"))?.map((c) => c.id)).toEqual(["a"]);
    expect(world.calls).toEqual(["get_public_passport_credits:u1"]);
  });

  it("reads the table only while the function is missing, and without the tagged people", async () => {
    world.rpc = { data: null, error: { code: "PGRST202" } };
    world.table = { data: [credit({ id: "b" })], error: null };
    expect((await fetchPublicCredits("u1"))?.map((c) => c.id)).toEqual(["b"]);
    expect(world.calls[1]).toMatch(/^credits:id, /);
    expect(world.calls[1]).not.toMatch(/collaborator|verified_by|location|client_brand|metadata/);
  });

  it("says it failed instead of showing an empty record", async () => {
    world.rpc = { data: null, error: { code: "57014" } };
    expect(await fetchPublicCredits("u1")).toBeNull();
    expect(world.calls).toHaveLength(1);
    expect(creditTotals(null)).toEqual({ total: null, earliestYear: null });
  });
});

describe("what a public page draws from them", () => {
  const rows = [
    credit({ id: "undated", year: null, created_at: "2026-03-01T00:00:00Z" }),
    credit({ id: "old", year: 2011, created_at: "2026-01-01T00:00:00Z" }),
    credit({ id: "star", year: 2020, is_featured: true, created_at: "2025-01-01T00:00:00Z" }),
    credit({ id: "piece", year: 2001, source: "portfolio", created_at: "2026-02-01T00:00:00Z" }),
    credit({ id: "piece2", year: null, source: "portfolio", created_at: "2026-04-01T00:00:00Z" }),
  ];
  it("counts credits, not portfolio pieces, and dates the record from the first dated credit", () => {
    expect(creditTotals(rows)).toEqual({ total: 3, earliestYear: 2011 });
    expect(creditTotals([])).toEqual({ total: 0, earliestYear: null });
  });
  it("lists the newest pieces first, and featured credits before recent ones", () => {
    expect(latestPortfolio(rows, 9).map((c) => c.id)).toEqual(["piece2", "piece"]);
    expect(topCredits(rows, 3).map((c) => c.id)).toEqual(["star", "piece2", "undated"]);
  });
});
