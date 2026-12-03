import { describe, expect, it } from "vitest";
import { planChange, planFamilyOf, resolveEntitlement } from "../../../../supabase/functions/_shared/krepay/entitlements";

const now = new Date("2026-12-03T12:00:00Z");
const day = (n: number) => new Date(now.getTime() + n * 86_400_000).toISOString();

describe("KrePay entitlements", () => {
  it("groups existing tiers into plan families", () => {
    expect(planFamilyOf("pro")).toBe("creator_premium");
    expect(planFamilyOf("brand_enterprise")).toBe("company_studio");
    expect(planFamilyOf(null)).toBe("free");
    expect(planFamilyOf("something_new")).toBe("free");
  });
  it("grants access only for provider-confirmed active/trialing, grace, or a canceled period still running", () => {
    expect(resolveEntitlement({ tier: "pro", status: "active", now }).hasPaidAccess).toBe(true);
    expect(resolveEntitlement({ tier: "pro", status: "trialing", now }).hasPaidAccess).toBe(true);
    expect(resolveEntitlement({ tier: "pro", status: "past_due", graceEndsAt: day(3), now })).toMatchObject({ hasPaidAccess: true, reason: "grace_period" });
    expect(resolveEntitlement({ tier: "pro", status: "past_due", graceEndsAt: day(-1), now })).toMatchObject({ hasPaidAccess: false, reason: "past_due_no_grace" });
    expect(resolveEntitlement({ tier: "pro", status: "past_due", now }).hasPaidAccess).toBe(false);
    expect(resolveEntitlement({ tier: "pro", status: "canceled", currentPeriodEnd: day(5), now })).toMatchObject({ hasPaidAccess: true, reason: "period_remaining" });
    expect(resolveEntitlement({ tier: "pro", status: "canceled", currentPeriodEnd: day(-5), now }).hasPaidAccess).toBe(false);
    expect(resolveEntitlement({ tier: "pro", status: "paused", now }).hasPaidAccess).toBe(false);
  });
  it("a paid tier with an unknown or missing status gets no access", () => {
    expect(resolveEntitlement({ tier: "brand_pro", status: null, now }).hasPaidAccess).toBe(false);
    expect(resolveEntitlement({ tier: "brand_pro", status: "incomplete", now }).hasPaidAccess).toBe(false);
  });
  it("lifetime and internal accounts keep access; free never has paid access", () => {
    expect(resolveEntitlement({ tier: "founder", status: null, now })).toMatchObject({ hasPaidAccess: true, reason: "lifetime" });
    expect(resolveEntitlement({ tier: "free", status: "active", isInternalAccount: true, now }).reason).toBe("internal");
    expect(resolveEntitlement({ tier: "free", status: "active", now }).hasPaidAccess).toBe(false);
  });
  it("classifies plan changes", () => {
    expect(planChange("free", "creator_premium")).toBe("upgrade");
    expect(planChange("company_studio", "creator_premium")).toBe("downgrade");
    expect(planChange("creator_premium", "creator_premium")).toBe("same");
  });
});
