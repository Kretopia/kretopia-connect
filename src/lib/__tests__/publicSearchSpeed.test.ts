import { beforeEach, describe, expect, it, vi } from "vitest";

const mocks = vi.hoisted(() => ({
  people: vi.fn(),
  tables: vi.fn(),
}));
vi.mock("@/lib/scoutPeopleSearch", () => ({ searchScoutPeople: (...a: unknown[]) => mocks.people(...a) }));
vi.mock("@/integrations/supabase/client", () => {
  const chain = (table: string) => {
    const api: Record<string, unknown> = {};
    const self = new Proxy(api, {
      get(_t, prop) {
        if (prop === "then") return (ok: (v: unknown) => unknown, bad: (e: unknown) => unknown) => Promise.resolve(mocks.tables(table)).then(ok, bad);
        return () => self;
      },
    });
    return self;
  };
  return { supabase: { from: chain } };
});

import { clearPublicSearchMemory, fetchPublicSearch, hasCachedPublicSearch } from "../publicSearch";

const ALL = { people: true, opportunities: true, events: false, work: false };
const PEOPLE = { people: true, opportunities: false, events: false, work: false };
const SCOUT = { people: false, opportunities: true, events: false, work: false };
const LIMITS = { people: 3, opportunities: 3, events: 3, work: 3 };
const ada = { user_id: "p1", full_name: "Ada Lovelace", avatar_url: null, role: "Photographer", location: "Bali", bio: "Editorial photographer" };
const gig = { id: "g1", title: "Photographer wanted", type: "Paid Job", compensation: "$800", location: "Bali" };

beforeEach(() => {
  clearPublicSearchMemory();
  mocks.people.mockReset().mockResolvedValue({ users: [ada], hasMore: false });
  mocks.tables.mockReset().mockImplementation((table: string) => ({ data: table === "opportunities" ? [gig] : [], error: null }));
});

describe("public search speed", () => {
  it("asks the sources once for the same question, however many times it is asked", async () => {
    await fetchPublicSearch("photographer", ALL, LIMITS);
    await fetchPublicSearch("Photographer ", ALL, LIMITS);
    expect(mocks.people).toHaveBeenCalledTimes(1);
  });

  it("coalesces a question that is already on its way", async () => {
    const [a, b] = await Promise.all([fetchPublicSearch("photographer", ALL, LIMITS), fetchPublicSearch("photographer", ALL, LIMITS)]);
    expect(mocks.people).toHaveBeenCalledTimes(1);
    expect(a).toEqual(b);
  });

  it("answers a topic from the All answer: switching All to People or Scout asks nothing again", async () => {
    const all = await fetchPublicSearch("photographer", ALL, LIMITS);
    expect(hasCachedPublicSearch("photographer", PEOPLE, LIMITS)).toBe(true);
    const people = await fetchPublicSearch("photographer", PEOPLE, LIMITS);
    const scout = await fetchPublicSearch("photographer", SCOUT, LIMITS);
    expect(people.people).toEqual(all.people);
    expect(people.opportunities).toEqual([]);
    expect(scout.opportunities).toEqual(all.opportunities);
    expect(scout.people).toEqual([]);
    expect(mocks.people).toHaveBeenCalledTimes(1);
  });

  it("does not remember across different words, and not an answer for a topic that never asked it", async () => {
    await fetchPublicSearch("photographer", PEOPLE, LIMITS);
    expect(hasCachedPublicSearch("photographer", ALL, LIMITS)).toBe(false);
    expect(hasCachedPublicSearch("designer", PEOPLE, LIMITS)).toBe(false);
  });

  it("does not remember a failure", async () => {
    mocks.people.mockRejectedValueOnce(new Error("down"));
    let down = true;
    mocks.tables.mockImplementation((table: string) => (down ? { data: null, error: new Error("down") } : { data: table === "opportunities" ? [gig] : [], error: null }));
    await expect(fetchPublicSearch("photographer", ALL, LIMITS)).rejects.toBeTruthy();
    down = false;
    const again = await fetchPublicSearch("photographer", ALL, LIMITS);
    expect(again.people).toHaveLength(1);
  });

  it("shows the rows that are ready before the slow source answers", async () => {
    let release: (v: unknown) => void = () => {};
    mocks.tables.mockImplementation((table: string) => (table === "opportunities" ? new Promise((r) => { release = r; }) : { data: [], error: null }));
    const partials: number[] = [];
    const done = fetchPublicSearch("photographer", ALL, LIMITS, (r) => partials.push(r.people.length));
    await vi.waitFor(() => expect(partials).toContain(1));
    release({ data: [gig], error: null });
    const final = await done;
    expect(final.opportunities).toHaveLength(1);
    expect(final.people).toHaveLength(1);
  });
});
