import { describe, expect, it } from "vitest";
import { firstAction } from "@/lib/firstAction";

const usable = { full_name: "Jane Doe", role: "Sound designer", bio: "Designs sound for film." };

describe("firstAction", () => {
  it("finishes an unusable Passport first, whatever the goal", () => {
    expect(firstAction({ profile: { full_name: "Jane", role: "", bio: "" }, creditCount: 0, intents: ["gigs"] }).id).toBe("finish_passport");
    expect(firstAction({ profile: null, creditCount: 3, intents: [] }).id).toBe("finish_passport");
  });

  it("follows the person's own first goal, and only opens the destination", () => {
    const ids = (["gigs", "collaborate", "hire", "fund", "manage"] as const).map((g) => firstAction({ profile: usable, creditCount: 0, intents: [g] }));
    expect(ids.map((a) => a.id)).toEqual(["browse_scout", "find_people", "post_opportunity", "explore_fund", "open_studio"]);
    expect(ids.map((a) => a.to)).toEqual(["/scout", "/discover", "/post-opportunity", "/fund", "/studio"]);
  });

  it("uses the first intent only when two are chosen", () => {
    expect(firstAction({ profile: usable, creditCount: 0, intents: ["hire", "gigs"] }).id).toBe("post_opportunity");
  });

  it("without a goal: first credit, then asking for a confirmation", () => {
    expect(firstAction({ profile: usable, creditCount: 0, intents: [] }).to).toBe("/profile?add=credit");
    expect(firstAction({ profile: usable, creditCount: 2, intents: [] }).to).toBe("/credits?action=co_sign");
  });

  it("never claims a match, a verification or a guarantee", () => {
    const all = (["gigs", "collaborate", "hire", "fund", "manage"] as const)
      .map((g) => firstAction({ profile: usable, creditCount: 0, intents: [g] }).why)
      .concat(firstAction({ profile: usable, creditCount: 0, intents: [] }).why, firstAction({ profile: usable, creditCount: 1, intents: [] }).why)
      .join(" ");
    expect(all).not.toMatch(/verified|guarantee|matched with|you will get|best match/i);
  });
});
