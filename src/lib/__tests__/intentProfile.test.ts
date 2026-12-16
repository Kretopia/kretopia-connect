import { beforeEach, describe, expect, it, vi } from "vitest";

const db = vi.hoisted(() => ({ result: { data: null as unknown, error: null as unknown }, payload: null as unknown }));
vi.mock("@/integrations/supabase/client", () => ({
  supabase: {
    from: () => ({
      update: (p: unknown) => { db.payload = p; return { eq: () => ({ select: () => ({ single: async () => db.result }) }) }; },
    }),
  },
}));

import { saveIntents } from "@/lib/intentProfile";

beforeEach(() => { db.result = { data: null, error: null }; db.payload = null; });

describe("saveIntents", () => {
  it("returns what the database kept", async () => {
    db.result = { data: { user_id: "u1", primary_intents: ["gigs", "hire"] }, error: null };
    await expect(saveIntents("u1", ["gigs", "hire"])).resolves.toEqual(["gigs", "hire"]);
    expect(db.payload).toMatchObject({ primary_intents: ["gigs", "hire"], primary_intent: "gigs" });
  });
  it("clears with an empty list and no timestamps", async () => {
    db.result = { data: { user_id: "u1", primary_intents: [] }, error: null };
    await expect(saveIntents("u1", [])).resolves.toEqual([]);
    expect(db.payload).toMatchObject({ primary_intents: [], primary_intent: null, intent_set_at: null, intent_week_start: null });
  });
  it("is not a success when no row came back, the row is someone else's, or it holds something else", async () => {
    db.result = { data: null, error: null };
    await expect(saveIntents("u1", ["gigs"])).rejects.toThrow(/could not be saved/);
    db.result = { data: { user_id: "other", primary_intents: ["gigs"] }, error: null };
    await expect(saveIntents("u1", ["gigs"])).rejects.toThrow(/could not be saved/);
    db.result = { data: { user_id: "u1", primary_intents: ["fund"] }, error: null };
    await expect(saveIntents("u1", ["gigs"])).rejects.toThrow(/could not be saved/);
  });
  it("passes a database error through", async () => {
    db.result = { data: null, error: new Error("denied") };
    await expect(saveIntents("u1", ["gigs"])).rejects.toThrow("denied");
  });
});
