import { describe, expect, it } from "vitest";
import { CREDIT_REWARD_POINTS, countsAsVerified, creditTrust, toCreditReward } from "../creditRewards";

describe("credit trust", () => {
  it("reads verified and co-signed credits as Verified", () => {
    expect(creditTrust("verified")).toBe("verified");
    expect(creditTrust("peer")).toBe("verified");
  });
  it("never reads a self-declared, imported or unconfirmed credit as verified", () => {
    for (const s of ["unverified", "pending", "auto_discovered", null, undefined, ""]) expect(creditTrust(s)).toBe("pending");
  });
  it("reads a rejected credit as needing correction", () => {
    expect(creditTrust("rejected")).toBe("needs_correction");
  });
  it("only verified credits count towards the verified portfolio", () => {
    expect(countsAsVerified("verified")).toBe(true);
    expect(countsAsVerified("peer")).toBe(true);
    for (const s of ["pending", "unverified", "rejected", "auto_discovered", null]) expect(countsAsVerified(s)).toBe(false);
  });
});

describe("credit rewards", () => {
  it("pays only for verified (50) and co-signed (25) credits", () => {
    expect(CREDIT_REWARD_POINTS).toEqual({ verified: 50, peer: 25 });
    expect(CREDIT_REWARD_POINTS.pending).toBeUndefined();
    expect(CREDIT_REWARD_POINTS.rejected).toBeUndefined();
  });
  it("shows a reward row with its credit's name", () => {
    expect(toCreditReward({ credit_id: "c1", status: "verified", points: 50, credits: { project_name: " Static Bloom " } })).toEqual({ creditId: "c1", creditName: "Static Bloom", status: "verified", points: 50 });
  });
  it("falls back to a neutral name, and refuses a row without points", () => {
    expect(toCreditReward({ credit_id: "c1", status: "peer", points: 25, credits: null })?.creditName).toBe("your credit");
    expect(toCreditReward({ credit_id: "c1", status: "verified", points: 0 })).toBeNull();
    expect(toCreditReward(null)).toBeNull();
  });
});
