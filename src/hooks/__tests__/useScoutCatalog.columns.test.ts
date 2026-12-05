import { describe, expect, it, vi } from "vitest";

/** The catalog reads claim_status and scouted_by to tell a scouted listing from a member's own; without those columns it must still list every gig. */

const calls: string[] = [];
let lacksScouted = false;
vi.mock("@/integrations/supabase/client", () => {
  const chain = (table: string) => {
    let columns = "";
    const q: Record<string, unknown> = {};
    for (const m of ["eq", "in", "order", "limit"]) q[m] = () => q;
    q.select = (c: string) => { columns = c; if (table === "opportunities") calls.push(columns.includes("scouted_by") ? "scouted" : "base"); return q; };
    q.then = (ok: (v: unknown) => unknown, bad: (e: unknown) => unknown) => {
      if (table === "opportunities") {
        if (lacksScouted && columns.includes("scouted_by")) return Promise.resolve({ data: null, error: { message: "column does not exist" } }).then(ok, bad);
        return Promise.resolve({ data: [{ id: "k1", title: "Model call, Sanur", type: "collab", description: "Two days.", compensation: null, location: "Bali", created_at: "2026-12-01T10:00:00Z" }], error: null }).then(ok, bad);
      }
      return Promise.resolve({ data: [], error: null }).then(ok, bad);
    };
    return q;
  };
  return { supabase: { from: (t: string) => chain(t) } };
});

import { scoutCatalogQuery } from "../useScoutCatalog";

const run = () => (scoutCatalogQuery.queryFn as unknown as () => Promise<{ items: { id: string }[]; partial: boolean }>)();

describe("the Scout catalog read", () => {
  it("lists the gigs with the scouted columns when the deployment has them", async () => {
    calls.length = 0; lacksScouted = false;
    const out = await run();
    expect(calls).toEqual(["scouted"]);
    expect(out.items.map((i) => i.id)).toEqual(["kre:k1"]);
    expect(out.partial).toBe(false);
  });

  it("falls back to the base columns instead of losing every Kretopia gig", async () => {
    calls.length = 0; lacksScouted = true;
    const out = await run();
    expect(calls).toEqual(["scouted", "base"]);
    expect(out.items.map((i) => i.id)).toEqual(["kre:k1"]);
    expect(out.partial).toBe(false);
  });
});
