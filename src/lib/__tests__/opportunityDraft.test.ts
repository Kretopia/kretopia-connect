import { describe, expect, it } from "vitest";
import { OPPORTUNITY_DRAFT_KEY, stashOpportunityDraft } from "../opportunityDraft";

const mem = () => { const m = new Map<string, string>(); return { m, setItem: (k: string, v: string) => { m.set(k, v); } }; };

describe("stashOpportunityDraft", () => {
  it("keeps form fields and marks the type as chosen so the form opens on the content", () => {
    const s = mem();
    expect(stashOpportunityDraft({ title: "Logo (copy)", description: "d", skills: ["a", "b"] }, s)).toBe(true);
    expect(JSON.parse(s.m.get(OPPORTUNITY_DRAFT_KEY)!)).toEqual({ typeChosen: true, title: "Logo (copy)", description: "d", skills: ["a", "b"] });
  });
  it("drops ids, owners, timestamps and empty values", () => {
    const s = mem();
    stashOpportunityDraft({ title: "x", description: "", compensation: null, id: "1", created_by: "u", status: "active" } as never, s);
    expect(JSON.parse(s.m.get(OPPORTUNITY_DRAFT_KEY)!)).toEqual({ typeChosen: true, title: "x" });
  });
  it("ignores malformed skills and reports a storage failure", () => {
    const s = mem();
    stashOpportunityDraft({ skills: [1, 2] as never }, s);
    expect(JSON.parse(s.m.get(OPPORTUNITY_DRAFT_KEY)!).skills).toBeUndefined();
    expect(stashOpportunityDraft({ title: "x" }, { setItem: () => { throw new Error("full"); } })).toBe(false);
  });
});
