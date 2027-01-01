import { afterEach, describe, expect, it, vi } from "vitest";
import { standingLabel, standingPills } from "@/lib/profileStanding";
import { countCreditMarks, creditMark, reviewerLabel, TRUST_LABEL_LEGEND } from "@/lib/trustLabels";

afterEach(() => vi.unstubAllEnvs());
const on = () => vi.stubEnv("VITE_FEATURE_TRUST_LABELS", "true");

describe("the label of a credit", () => {
  it.each([
    ["nothing behind it", {}, "Self-declared"],
    ["a review under way", { verification_status: "pending", endorsement_count: 2 }, "Self-declared"],
    ["found in public records", { verification_status: "auto_discovered" }, "Self-declared"],
    ["an AI score alone", { verification_status: "unverified", ai_confidence: 1 }, "Self-declared"],
    ["a collaborator's Co-Sign", { verification_status: "unverified", endorsement_count: 1 }, "Co-Signed"],
    ["confirmed, with a Co-Sign", { verification_status: "verified", endorsement_count: 3 }, "Co-Signed"],
    ["read from a platform", { verification_status: "verified", source: "youtube" }, "Verified on YouTube"],
    ["recorded by Kretopia", { verification_status: "verified", source: "manual" }, "Verified by Kretopia"],
    ["a role claimed from a project record", { evidence: "publicly_sourced" as const, verification_status: "verified" }, "Self-declared"],
  ])("%s", (_case, credit, label) => expect(creditMark(credit).label).toBe(label));

  it("never leaves the bare word Verified on a credit, which reads as the person's identity", () => {
    for (const source of [null, "imdb", "spotify", "project", ""]) expect(creditMark({ verification_status: "verified", source }).label).not.toBe("Verified");
  });

  it("counts every credit once", () => {
    const counts = countCreditMarks([{}, { endorsement_count: 1 }, { verification_status: "verified" }, { verification_status: "pending" }]);
    expect(counts).toEqual({ total: 4, cosigned: 1, recorded: 1, selfDeclared: 2 });
  });
});

describe("the label of a person", () => {
  const approved = { verification_tier: "verified", id_verified: true };
  const industry = { verification_tier: "industry", id_verified: true };

  it("keeps today's words while the switch is off", () => {
    expect([standingLabel(approved), standingPills(approved), standingPills(industry), reviewerLabel()]).toEqual(["Verified", ["Verified Creator"], ["Industry Verified"], "Verified Client"]);
  });

  it("names the identity when the switch is on, and career standing never hides it", () => {
    on();
    expect(standingLabel(approved)).toBe("Identity verified");
    expect(standingPills(industry)).toEqual(["Identity verified", "Industry Verified"]);
    expect(standingPills({ verification_tier: "industry" })).toEqual(["Industry Verified"]);
    expect(reviewerLabel()).toBe("Client review");
  });

  it("gives no identity label to someone an admin has not approved, whatever their tier or credits", () => {
    on();
    for (const tier of ["verified", "pro", "unverified", null]) expect(standingPills({ verification_tier: tier, id_verified: false })).toEqual([]);
  });

  it("explains each label, the person's first", () => expect(TRUST_LABEL_LEGEND[0].meaning).toMatch(/About the person/));
});
