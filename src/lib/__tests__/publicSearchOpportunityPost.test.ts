import { beforeEach, describe, expect, it, vi } from "vitest";

/**
 * A listing posted from Scout must be findable by the search at once: newest first (so a short answer keeps it), every typed word
 * matched in any order, and no stale remembered answer after the post.
 */

interface Row { id: string; title: string; type: string; compensation: string | null; location: string | null; created_at: string; status: string; claim_status?: string | null; scouted_by?: string | null }
const db = { rows: [] as Row[], calls: [] as string[], lacksScoutedColumns: false };

vi.mock("@/lib/scoutPeopleSearch", () => ({ searchScoutPeople: () => Promise.resolve({ users: [], hasMore: false }) }));
vi.mock("@/integrations/supabase/client", () => {
  const opportunities = () => {
    const filters: Array<(r: Row) => boolean> = [];
    let order: "desc" | null = null;
    let max = 1000;
    let columns = "";
    const q: Record<string, unknown> = {};
    q.select = (cols: string) => { columns = cols; db.calls.push(`select:${cols.includes("scouted_by") ? "scouted" : "plain"}`); return q; };
    q.eq = (col: string, v: string) => { db.calls.push(`eq:${col}=${v}`); filters.push((r) => (r as unknown as Record<string, string>)[col] === v); return q; };
    q.ilike = (col: string, pattern: string) => {
      db.calls.push(`ilike:${col}:${pattern}`);
      const body = pattern.slice(1, -1).replace(/\\([\\%_])/g, "$1").toLowerCase();
      filters.push((r) => String((r as unknown as Record<string, string>)[col]).toLowerCase().includes(body));
      return q;
    };
    q.order = (col: string, o: { ascending: boolean }) => { db.calls.push(`order:${col}:${o.ascending ? "asc" : "desc"}`); order = o.ascending ? null : "desc"; return q; };
    q.limit = (n: number) => { max = n; return q; };
    q.then = (ok: (v: unknown) => unknown, bad: (e: unknown) => unknown) => {
      if (db.lacksScoutedColumns && columns.includes("scouted_by")) return Promise.resolve({ data: null, error: { message: "column opportunities.scouted_by does not exist" } }).then(ok, bad);
      let data = db.rows.filter((r) => filters.every((f) => f(r)));
      if (order === "desc") data = [...data].sort((a, b) => b.created_at.localeCompare(a.created_at));
      return Promise.resolve({ data: data.slice(0, max), error: null }).then(ok, bad);
    };
    return q;
  };
  return { supabase: { from: (t: string) => (t === "opportunities" ? opportunities() : { select: () => ({ eq: () => ({ ilike: () => ({ limit: () => Promise.resolve({ data: [], error: null }) }) }) }) }) } };
});

import { QueryClient } from "@tanstack/react-query";
import { fetchPublicSearch } from "@/lib/publicSearch";
import { refreshAfterOpportunityPost } from "@/lib/opportunityPosted";

const SCOUT = { people: false, opportunities: true, events: false, work: false };
const LIMITS = { people: 3, opportunities: 3, events: 3, work: 3 };
const row = (id: string, title: string, at: string, over: Partial<Row> = {}): Row => ({ id, title, type: "collab", compensation: null, location: "Bali", created_at: at, status: "active", ...over });
const titles = async (q: string) => (await fetchPublicSearch(q, SCOUT, LIMITS)).opportunities.map((o) => o.title);

beforeEach(() => {
  db.calls = [];
  db.lacksScoutedColumns = false;
  db.rows = [
    row("a", "Photographer wanted, Ubud", "2026-11-01T10:00:00Z"),
    row("b", "Photographer for villa shoot", "2026-11-02T10:00:00Z"),
    row("c", "Photographer assistant", "2026-11-03T10:00:00Z"),
    row("d", "Photographer retoucher", "2026-11-04T10:00:00Z"),
  ];
  refreshAfterOpportunityPost(new QueryClient());
});

describe("search finds a listing posted from Scout", () => {
  it("asks for active listings only, newest first", async () => {
    await titles("photographer");
    expect(db.calls).toEqual(expect.arrayContaining(["eq:status=active", "order:created_at:desc"]));
  });

  it("keeps the newest listing within the few rows a short answer shows", async () => {
    db.rows.push(row("new", "MODEL CALL — SANUR, BALI", "2026-12-01T10:00:00Z"));
    expect((await titles("photographer")).length).toBe(3);
    expect(await titles("model")).toEqual(["MODEL CALL — SANUR, BALI"]);
    db.rows.push(row("newer", "Photographer: barter shoot", "2026-12-02T10:00:00Z"));
    refreshAfterOpportunityPost(new QueryClient());
    expect((await titles("photographer"))[0]).toBe("Photographer: barter shoot");
  });

  it("matches every typed word, in any order, and nothing when one is missing", async () => {
    db.rows.push(row("new", "MODEL CALL — SANUR, BALI", "2026-12-01T10:00:00Z"));
    expect(await titles("bali model")).toEqual(["MODEL CALL — SANUR, BALI"]);
    expect(await titles("model sanur bali")).toEqual(["MODEL CALL — SANUR, BALI"]);
    expect(await titles("model jakarta")).toEqual([]);
  });

  it("treats % and _ as plain characters, not wildcards", async () => {
    expect(await titles("100%")).toEqual([]);
    expect(db.calls.some((c) => c.includes("ilike:title:%100\\%%"))).toBe(true);
  });

  it("shows the new post right after the post refresh, not the remembered empty answer", async () => {
    expect(await titles("model")).toEqual([]);
    db.rows.push(row("new", "MODEL CALL — SANUR, BALI", "2026-12-01T10:00:00Z"));
    expect(await titles("model")).toEqual([]);
    refreshAfterOpportunityPost(new QueryClient());
    expect(await titles("model")).toEqual(["MODEL CALL — SANUR, BALI"]);
  });

  it("says a scouted listing is not claimed yet, and says nothing of the kind for a member's own post", async () => {
    db.rows.push(row("s", "MODEL CALL — SANUR, BALI", "2026-12-01T10:00:00Z", { claim_status: "unclaimed", scouted_by: "admin-1" }));
    db.rows.push(row("m", "Model wanted, own post", "2026-12-02T10:00:00Z", { claim_status: "unclaimed", scouted_by: null }));
    db.rows.push(row("c", "Model claimed listing", "2026-12-03T10:00:00Z", { claim_status: "claimed", scouted_by: "admin-1" }));
    const found = (await fetchPublicSearch("model", SCOUT, LIMITS)).opportunities;
    const detail = (id: string) => found.find((o) => o.id === id)?.detail ?? null;
    expect(detail("s")).toBe("Scouted by Kretopia · not claimed yet");
    expect(detail("m")).toBeNull();
    expect(detail("c")).toBeNull();
  });

  it("still answers when the deployment lacks the scouted columns", async () => {
    db.lacksScoutedColumns = true;
    db.rows.push(row("new", "MODEL CALL — SANUR, BALI", "2026-12-01T10:00:00Z"));
    expect(await titles("model")).toEqual(["MODEL CALL — SANUR, BALI"]);
    expect(db.calls.filter((c) => c.startsWith("select:"))).toEqual(["select:scouted", "select:plain"]);
  });
});
