import { describe, expect, it } from "vitest";

import { standingLabel, standingOf, VERIFIED_ONLY_FILTER } from "../profileStanding";

describe("profileStanding", () => {
  it("only says Verified when an admin approved the identity", () => {
    expect(standingLabel({ verification_tier: "verified", id_verified: true })).toBe("Verified");
    expect(standingLabel({ verification_tier: null, id_verified: true })).toBe("Verified");
    // the tier alone: anyone with one listed credit has it
    for (const id_verified of [false, null, undefined]) {
      expect(standingLabel({ verification_tier: "verified", id_verified })).toBeNull();
      expect(standingLabel({ verification_tier: "VERIFIED", id_verified })).toBeNull();
    }
  });

  it("keeps Industry and Elite as they are, whatever the case", () => {
    expect(standingLabel({ verification_tier: "industry" })).toBe("Industry Verified");
    expect(standingLabel({ verification_tier: "ELITE", id_verified: true })).toBe("Elite Verified");
  });

  it("only names a standing the data has", () => {
    for (const tier of ["gold", "none", "unverified", "", null, undefined]) expect(standingOf({ verification_tier: tier })).toBeNull();
    expect(standingOf(null)).toBeNull();
    expect(standingOf(undefined)).toBeNull();
  });

  it("filters searches by the same rule", () => {
    expect(VERIFIED_ONLY_FILTER).toBe("id_verified.is.true,verification_tier.in.(industry,elite)");
  });
});
