import { describe, expect, it } from "vitest";
import { claimOutcome, formatActivationCode, isActivationGrantExpired, isPlausibleActivationCode, normalizeActivationCode } from "../activationCode";

describe("activation code tidying", () => {
  it("ignores case, spaces and dashes, and formats as XXXX-XXXX-XXXX", () => {
    expect(normalizeActivationCode(" ab12-cd34 ef56 ")).toBe("AB12CD34EF56");
    expect(formatActivationCode("ab12cd34ef56zz")).toBe("AB12-CD34-EF56");
    expect(formatActivationCode("ab1")).toBe("AB1");
    expect(isPlausibleActivationCode("AB12-CD34-EF56")).toBe(true);
    expect(isPlausibleActivationCode("AB12-CD34")).toBe(false);
    expect(normalizeActivationCode(null)).toBe("");
  });
});

describe("isActivationGrantExpired", () => {
  const NOW = Date.parse("2026-12-10T00:00:00Z");
  it("ends only plans given by a card, on their date", () => {
    expect(isActivationGrantExpired("activation:winner", "2026-12-09T00:00:00Z", NOW)).toBe(true);
    expect(isActivationGrantExpired("activation:winner", "2027-12-09T00:00:00Z", NOW)).toBe(false);
  });
  it("never judges a billing plan, whose end date is a renewal date", () => {
    expect(isActivationGrantExpired("prod_stripe", "2026-12-09T00:00:00Z", NOW)).toBe(false);
    expect(isActivationGrantExpired(null, "2026-12-09T00:00:00Z", NOW)).toBe(false);
    expect(isActivationGrantExpired("activation:winner", null, NOW)).toBe(false);
  });
});

describe("claimOutcome", () => {
  it("reads a grant, a repeat and each refusal", () => {
    expect(claimOutcome({ data: { ok: true, already: false, tier: "pro", ends_at: "2027-12-02T00:00:00Z", category_label: "Best Venue" }, error: null }))
      .toEqual({ kind: "granted", tier: "pro", endsAt: "2027-12-02T00:00:00Z", already: false, categoryLabel: "Best Venue" });
    expect(claimOutcome({ data: { ok: true, already: true, tier: "pro", ends_at: "2027-12-02T00:00:00Z" }, error: null })).toMatchObject({ kind: "granted", already: true });
    expect(claimOutcome({ data: { ok: false, error: "invalid_code" }, error: null })).toEqual({ kind: "invalid" });
    expect(claimOutcome({ data: { ok: false, error: "rate_limited" }, error: null })).toEqual({ kind: "rate_limited" });
    expect(claimOutcome({ data: { ok: false, error: "already_subscribed" }, error: null })).toEqual({ kind: "already_subscribed" });
  });
  it("never reads an unknown or failed answer as a success", () => {
    expect(claimOutcome({ data: null, error: { message: "x" } })).toEqual({ kind: "error" });
    expect(claimOutcome({ data: null, error: null })).toEqual({ kind: "error" });
    expect(claimOutcome({ data: { ok: true }, error: null })).toEqual({ kind: "error" });
    expect(claimOutcome({ data: { ok: false, error: "profile_missing" }, error: null })).toEqual({ kind: "error" });
  });
});
