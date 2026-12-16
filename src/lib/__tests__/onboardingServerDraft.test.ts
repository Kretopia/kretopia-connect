import { readFileSync } from "node:fs";
import { beforeEach, describe, expect, it, vi } from "vitest";

const db = vi.hoisted(() => ({
  select: { data: null as unknown, error: null as unknown },
  upsert: { data: null as unknown, error: null as unknown },
  del: { error: null as unknown },
  calls: [] as string[],
  upserted: null as unknown,
}));
vi.mock("@/integrations/supabase/client", () => ({
  supabase: {
    from: (t: string) => {
      db.calls.push(t);
      return {
        select: () => ({ eq: () => ({ maybeSingle: async () => db.select }) }),
        upsert: (row: unknown) => { db.upserted = row; return { select: () => ({ single: async () => db.upsert }) }; },
        delete: () => ({ eq: async () => db.del }),
      };
    },
  },
}));

import {
  hasDraftContent, isMissingDraftTable, loadServerDraft, pickDraft, resetServerDraftAvailability, saveServerDraft, deleteServerDraft,
  LOCAL_DRAFT_TTL_MS, SERVER_DRAFT_TTL_MS,
} from "@/lib/onboardingServerDraft";

beforeEach(() => {
  resetServerDraftAvailability();
  db.select = { data: null, error: null }; db.upsert = { data: null, error: null }; db.del = { error: null }; db.calls = []; db.upserted = null;
});

const NOW = 1_800_000_000_000;

describe("pickDraft", () => {
  it("prefers the more recent of the two, and the browser draft on a tie", () => {
    expect(pickDraft({ ts: NOW - 1000 }, { draft: { ts: NOW - 5 }, savedAt: NOW - 5 }, NOW)?.from).toBe("server");
    expect(pickDraft({ ts: NOW - 5 }, { draft: { ts: NOW - 1000 }, savedAt: NOW - 1000 }, NOW)?.from).toBe("browser");
    expect(pickDraft({ ts: NOW - 5 }, { draft: {}, savedAt: NOW - 5 }, NOW)?.from).toBe("browser");
  });
  it("ignores a browser draft older than a day but keeps a server draft for its own lifetime", () => {
    expect(pickDraft({ ts: NOW - LOCAL_DRAFT_TTL_MS - 1 }, null, NOW)).toBeNull();
    expect(pickDraft({ ts: NOW - LOCAL_DRAFT_TTL_MS - 1 }, { draft: { a: 1 }, savedAt: NOW - 3 * 24 * 3600 * 1000 }, NOW)?.from).toBe("server");
    expect(pickDraft(null, { draft: {}, savedAt: NOW - SERVER_DRAFT_TTL_MS - 1 }, NOW)).toBeNull();
  });
  it("ignores a browser draft with no timestamp", () => {
    expect(pickDraft({ fullName: "x" }, null, NOW)).toBeNull();
  });
});

describe("hasDraftContent", () => {
  it("an untouched form is not worth a row", () => {
    expect(hasDraftContent({ fullName: " ", profileUrl: "", skills: [], discoveredCredits: [], primaryIntents: [] })).toBe(false);
    expect(hasDraftContent({ bio: "hello" })).toBe(true);
    expect(hasDraftContent({ discoveredCredits: [{}] })).toBe(true);
  });
});

describe("isMissingDraftTable", () => {
  it("recognises a missing table only", () => {
    expect(isMissingDraftTable({ code: "42P01" })).toBe(true);
    expect(isMissingDraftTable({ code: "PGRST205" })).toBe(true);
    expect(isMissingDraftTable({ message: 'relation "public.onboarding_drafts" does not exist' })).toBe(true);
    expect(isMissingDraftTable({ code: "42501", message: "permission denied for table onboarding_drafts" })).toBe(false);
    expect(isMissingDraftTable(null)).toBe(false);
  });
});

describe("server draft calls", () => {
  it("loads a stored draft with its save time", async () => {
    db.select = { data: { payload: { fullName: "Jane" }, updated_at: "2026-12-16T10:00:00Z", expires_at: new Date(Date.now() + 1e9).toISOString() }, error: null };
    expect(await loadServerDraft("u1")).toEqual({ state: "found", draft: { fullName: "Jane" }, savedAt: Date.parse("2026-12-16T10:00:00Z") });
  });
  it("answers none for no row or an expired one", async () => {
    expect((await loadServerDraft("u1")).state).toBe("none");
    db.select = { data: { payload: { a: 1 }, updated_at: "2026-01-01T00:00:00Z", expires_at: "2026-01-31T00:00:00Z" }, error: null };
    expect((await loadServerDraft("u1")).state).toBe("none");
  });
  it("says unavailable when the table is missing, and then stops asking", async () => {
    db.select = { data: null, error: { code: "42P01", message: "relation does not exist" } };
    expect((await loadServerDraft("u1")).state).toBe("unavailable");
    const n = db.calls.length;
    expect(await saveServerDraft("u1", { a: 1 })).toBe("unavailable");
    expect((await loadServerDraft("u1")).state).toBe("unavailable");
    await deleteServerDraft("u1");
    expect(db.calls.length).toBe(n);
  });
  it("a refusal is an error, not unavailable and not a success", async () => {
    db.select = { data: null, error: { code: "42501", message: "permission denied" } };
    expect((await loadServerDraft("u1")).state).toBe("error");
    db.upsert = { data: null, error: { code: "42501", message: "permission denied" } };
    expect(await saveServerDraft("u1", { a: 1 })).toBe("error");
  });
  it("saves only when the database returns the owner's row, and sets a 30-day expiry", async () => {
    db.upsert = { data: { user_id: "u1" }, error: null };
    expect(await saveServerDraft("u1", { a: 1 })).toBe("saved");
    const row = db.upserted as { user_id: string; expires_at: string; updated_at: string };
    expect(row.user_id).toBe("u1");
    expect(Date.parse(row.expires_at) - Date.parse(row.updated_at)).toBe(SERVER_DRAFT_TTL_MS);
    db.upsert = { data: { user_id: "someone-else" }, error: null };
    expect(await saveServerDraft("u1", { a: 1 })).toBe("error");
    db.upsert = { data: null, error: null };
    expect(await saveServerDraft("u1", { a: 1 })).toBe("error");
  });
  it("does not send a payload the database would refuse", async () => {
    expect(await saveServerDraft("u1", { bio: "x".repeat(61_000) })).toBe("too_large");
    expect(db.calls.length).toBe(0);
  });
});

describe("ONBOARDING_DRAFTS_PASTE.sql", () => {
  const sql = readFileSync("docs/security/ONBOARDING_DRAFTS_PASTE.sql", "utf8");
  it("carries precheck, postcheck and rollback, and is additive", () => {
    expect(sql).toMatch(/PRECHECK/); expect(sql).toMatch(/POSTCHECK/); expect(sql).toMatch(/ROLLBACK/);
    const code = sql.split("\n").filter((l) => !l.trim().startsWith("--")).join("\n");
    expect(code).not.toMatch(/\bdrop\s+table\b|\balter\s+table\s+public\.(?!onboarding_drafts)|\btruncate\b|\bdelete\s+from\s+public\.(?!onboarding_drafts)/i);
  });
  it("is owner-only with RLS, nothing for anon, and the purge is service-role only", () => {
    expect(sql).toMatch(/enable row level security/);
    expect(sql).toMatch(/revoke all on public\.onboarding_drafts from public, anon/);
    expect((sql.match(/auth\.uid\(\) = user_id/g) ?? []).length).toBeGreaterThanOrEqual(5);
    expect(sql).toMatch(/grant execute on function public\.purge_expired_onboarding_drafts\(\) to service_role/);
    expect(sql).not.toMatch(/grant [^;]*onboarding_drafts[^;]* to anon/i);
  });
});
