import { describe, expect, it } from "vitest";
import { buildReferralCode } from "../talentManagerCode";

describe("a talent manager's referral code", () => {
  it("is generated when none is typed", () => expect(buildReferralCode("", () => "ABC123")).toEqual({ ok: true, code: "MGRABC123" }));
  it("keeps letters and numbers, upper-cased", () => expect(buildReferralCode("noe-bali 7")).toEqual({ ok: true, code: "NOEBALI7" }));
  it("refuses a code that cleans down to nothing or is too short or long", () => {
    for (const bad of ["---", "!!", "ab", "x".repeat(21)]) expect(buildReferralCode(bad)).toMatchObject({ ok: false });
  });
  it("refuses a partner organisation code", () => {
    expect(buildReferralCode("creativett")).toMatchObject({ ok: false });
    expect(buildReferralCode("Artist-Registry")).toMatchObject({ ok: false });
  });
});
