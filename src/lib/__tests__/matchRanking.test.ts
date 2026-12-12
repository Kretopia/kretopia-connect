import { describe, expect, it } from "vitest";
import {
  diversifyByRole,
  diversifyForVariety,
  diversifyWorldwide,
  interestTokens,
  isPositivelyRealMember,
  orderCandidates,
  recencyBoost,
  stableUnit,
} from "../matchRanking";

const NOW = Date.parse("2026-10-16T12:00:00Z");
const daysAgo = (d: number) => new Date(NOW - d * 86_400_000).toISOString();
const c = (user_id: string, score: number, extra: Record<string, unknown> = {}) => ({ user_id, score, role: "Photographer", ...extra });

describe("worldwide discovery", () => {
  it("brings a creator from a different place into every third discovery without dropping local users", () => {
    const input = [c("bali-1", 90, { location: "Bali" }), c("bali-2", 80, { location: "Bali" }), c("bali-3", 70, { location: "Bali" }), c("paris", 2, { location: "Paris" }), c("tokyo", 1, { location: "Tokyo" })];
    const result = diversifyWorldwide(input);
    expect(result.slice(0, 3).map(p => p.user_id)).toEqual(["bali-1", "bali-2", "paris"]);
    expect(result.map(p => p.user_id).sort()).toEqual(input.map(p => p.user_id).sort());
    expect(input[2].user_id).toBe("bali-3");
  });
  it("explores a different craft when public locations are unavailable", () => {
    expect(diversifyWorldwide([c("photo-1", 90), c("photo-2", 80), c("photo-3", 70), c("music", 1, { role: "Musician" })])[2].user_id).toBe("music");
  });
});

describe("stableUnit", () => {
  it("is deterministic, in [0, 1) and seed-sensitive", () => {
    expect(stableUnit("me:you")).toBe(stableUnit("me:you"));
    for (const seed of ["", "a", "me:you", "😀"]) {
      const v = stableUnit(seed);
      expect(v).toBeGreaterThanOrEqual(0);
      expect(v).toBeLessThan(1);
    }
    expect(stableUnit("viewer-1:x")).not.toBe(stableUnit("viewer-2:x"));
  });
});

describe("interestTokens", () => {
  it("stems loosely so photographer ~ photography, and drops stop words", () => {
    const a = interestTokens("Photographer");
    const b = interestTokens([{ skill: "Photography" }]);
    expect([...a].some((t) => b.has(t))).toBe(true);
    expect(interestTokens("the and for").size).toBe(0);
  });
});

describe("recencyBoost", () => {
  it("rewards recent profile activity in tiers and ignores missing or bad dates", () => {
    expect(recencyBoost(daysAgo(3), NOW)).toBe(6);
    expect(recencyBoost(daysAgo(30), NOW)).toBe(3);
    expect(recencyBoost(daysAgo(400), NOW)).toBe(0);
    expect(recencyBoost(null, NOW)).toBe(0);
    expect(recencyBoost("not a date", NOW)).toBe(0);
    expect(recencyBoost(daysAgo(-5), NOW)).toBe(0);
  });
});

describe("isPositivelyRealMember", () => {
  it("lets in real activity, keeps out imports that only finished 'onboarding'", () => {
    expect(isPositivelyRealMember({ onboarding_completed: true, xp: 120 })).toBe(true);
    expect(isPositivelyRealMember({ onboarding_completed: true, xp: 0, id_verified: true })).toBe(true);
    // what create_unclaimed_profile produces: onboarding true, no XP, no ID check
    expect(isPositivelyRealMember({ onboarding_completed: true, xp: 0, id_verified: false })).toBe(false);
    expect(isPositivelyRealMember({ onboarding_completed: true })).toBe(false);
    expect(isPositivelyRealMember({ onboarding_completed: false, xp: 500 })).toBe(true);
  });
});

describe("orderCandidates", () => {
  it("ranks by score and never drops anyone (weak matches are backfill, not exclusions)", () => {
    const out = orderCandidates([c("weak", 1), c("strong", 90), c("mid", 40)], { now: NOW });
    expect(out.map((x) => x.user_id)).toEqual(["strong", "mid", "weak"]);
    expect(out).toHaveLength(3);
  });

  it("is deterministic: equal scores order by freshest profile then id, whatever the input order", () => {
    const a = c("a", 10, { updated_at: daysAgo(100) });
    const b = c("b", 10, { updated_at: daysAgo(100) });
    const fresh = c("z", 10, { updated_at: daysAgo(100.5) });
    const forward = orderCandidates([a, b, fresh], { now: NOW }).map((x) => x.user_id);
    const reversed = orderCandidates([fresh, b, a], { now: NOW }).map((x) => x.user_id);
    expect(forward).toEqual(reversed);
    expect(forward).toEqual(["a", "b", "z"]);
  });

  it("shows anyone who already swiped right on you first, even against a much better score", () => {
    const out = orderCandidates([c("best", 120), c("likes-you", 3), c("also-likes", 9)], {
      likedYouIds: new Set(["likes-you", "also-likes"]),
      now: NOW,
    });
    expect(out.map((x) => x.user_id)).toEqual(["also-likes", "likes-you", "best"]);
  });

  it("prefers a recently updated profile when interest scores are close", () => {
    const out = orderCandidates([c("stale", 20, { updated_at: daysAgo(300) }), c("active", 18, { updated_at: daysAgo(2) })], { now: NOW });
    expect(out[0].user_id).toBe("active");
  });

  it("does not mutate its input", () => {
    const input = [c("a", 1), c("b", 2)];
    const snapshot = JSON.stringify(input);
    orderCandidates(input, { now: NOW });
    expect(JSON.stringify(input)).toBe(snapshot);
  });
});

describe("diversifyByRole", () => {
  const r = (id: string, role: string) => ({ id, role });
  it("breaks a run of three identical roles when a different one is nearby", () => {
    const out = diversifyByRole([r("1", "Dancer"), r("2", "Dancer"), r("3", "Dancer"), r("4", "Singer")]);
    expect(out.map((x) => x.id)).toEqual(["1", "2", "4", "3"]);
  });

  it("keeps strong ordering when nothing different is within reach, and loses nobody", () => {
    const same = [r("1", "Dancer"), r("2", "Dancer"), r("3", "Dancer"), r("4", "Dancer")];
    expect(diversifyByRole(same).map((x) => x.id)).toEqual(["1", "2", "3", "4"]);
    const far = [...same, r("9", "Singer")];
    expect(diversifyByRole(far, 3).map((x) => x.id).sort()).toEqual(["1", "2", "3", "4", "9"]);
  });
});

describe("diversifyForVariety", () => {
  const p = (id: string, score: number, role: string, location = "Lagos, Nigeria") => ({ user_id: id, score, role, location });

  it("never opens with a long run of one craft when other crafts are within reach, and loses nobody", () => {
    const sorted = [p("p1", 90, "Photographer"), p("p2", 88, "Photographer"), p("p3", 86, "Photographer"), p("p4", 84, "Photographer"),
      p("m1", 80, "Model", "Paris, France"), p("t1", 79, "Tattoo artist", "Berlin, Germany"), p("d1", 78, "DJ", "Lisbon, Portugal")];
    const out = diversifyForVariety(sorted);
    expect(out).toHaveLength(7);
    expect(new Set(out.map((x) => x.user_id)).size).toBe(7);
    expect(new Set(out.slice(0, 4).map((x) => x.role)).size).toBeGreaterThanOrEqual(3);
    expect(out[0].user_id).toBe("p1"); // the strongest match still opens the deck
  });

  it("a penalty is points, not a ban: a far stronger candidate of the same craft still comes early", () => {
    const out = diversifyForVariety([p("a", 200, "Chef"), p("b", 190, "Chef"), p("c", 20, "Dancer", "Rome, Italy")]);
    expect(out.map((x) => x.user_id)).toEqual(["a", "b", "c"]);
  });

  it("is deterministic without a seed and reshuffles close scores per seed (viewer + day)", () => {
    const pool = Array.from({ length: 12 }, (_, i) => p(`u${i}`, 50, i % 3 === 0 ? "Model" : i % 3 === 1 ? "Painter" : "Chef", `City${i}, X`));
    expect(diversifyForVariety(pool).map((x) => x.user_id)).toEqual(diversifyForVariety([...pool]).map((x) => x.user_id));
    const a = diversifyForVariety(pool, { seed: "me:2026-12-12" }).map((x) => x.user_id);
    expect(a).toEqual(diversifyForVariety(pool, { seed: "me:2026-12-12" }).map((x) => x.user_id));
    expect(a).not.toEqual(diversifyForVariety(pool, { seed: "me:2026-12-13" }).map((x) => x.user_id));
  });

  it("does not mutate its input", () => {
    const input = [p("a", 2, "X"), p("b", 1, "Y")];
    const snap = JSON.stringify(input);
    diversifyForVariety(input);
    expect(JSON.stringify(input)).toBe(snap);
  });
});
