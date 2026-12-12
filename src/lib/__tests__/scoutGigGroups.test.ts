import { describe, expect, it } from "vitest";
import { groupGigsByCraft } from "../scoutGigGroups";

const gig = (title: string, fit_score: number) => ({ title, fit_score, description: null, location: null });

describe("groupGigsByCraft", () => {
  it("makes one group per craft: creative crafts first by best fit, other families after, everything else last", () => {
    const groups = groupGigsByCraft([
      gig("Senior Backend Engineer", 99),
      gig("Fashion model for lookbook shoot", 90),
      gig("Guest tattoo artist", 70),
      gig("Female model wanted", 85),
    ]);
    expect(groups.map((g) => g.id)).toEqual(["modeling-talent", "beauty-body", "engineering"]);
    expect(groups[0].items.map((i) => i.title)).toEqual(["Fashion model for lookbook shoot", "Female model wanted"]);
  });

  it("keeps every gig exactly once", () => {
    const input = Array.from({ length: 60 }, (_, i) => gig(i % 3 ? "Motion Designer" : "Dancer wanted", 50 + (i % 40)));
    const groups = groupGigsByCraft(input);
    expect(groups.reduce((n, g) => n + g.items.length, 0)).toBe(60);
  });

  it("puts a gig that matches no craft in Everything else, last", () => {
    const groups = groupGigsByCraft([gig("Quarterly newsletter", 95), gig("Dancer wanted", 40)]);
    expect(groups[groups.length - 1].id).toBe("other");
  });
});
