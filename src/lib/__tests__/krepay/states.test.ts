import { describe, expect, it } from "vitest";
import { EARNING, ONBOARDING, PAYMENT, PAYOUT, SUBSCRIPTION, TransitionError, canTransition, isAuthoritativeSuccess, isTerminal, onboardingFromProvider, transition } from "../../../../supabase/functions/_shared/krepay/states";

describe("KrePay state machines", () => {
  it("never moves a settled payment backwards and keeps terminal states final", () => {
    expect(canTransition(PAYMENT, "succeeded", "processing")).toBe(false);
    expect(canTransition(PAYMENT, "processing", "succeeded")).toBe(true);
    expect(isTerminal(PAYMENT, "failed")).toBe(true);
    expect(isTerminal(PAYOUT, "failed")).toBe(true);
    expect(isTerminal(EARNING, "reversed")).toBe(true);
    expect(() => transition("payment", PAYMENT, "refunded", "succeeded")).toThrow(TransitionError);
  });
  it("only a confirmed payment may be shown as paid", () => {
    for (const s of ["created", "requires_action", "processing", "failed", "canceled"] as const) expect(isAuthoritativeSuccess(s)).toBe(false);
    expect(isAuthoritativeSuccess("succeeded")).toBe(true);
  });
  it("every transition target is a known state of its machine", () => {
    for (const table of [PAYMENT, EARNING, PAYOUT, SUBSCRIPTION, ONBOARDING] as Record<string, readonly string[]>[]) {
      for (const targets of Object.values(table)) for (const t of targets) expect(Object.keys(table)).toContain(t);
    }
  });
  it("a paid earning can only be disputed or reversed; a draft cannot jump to paid", () => {
    expect(EARNING.paid).toEqual(["disputed", "reversed"]);
    expect(canTransition(EARNING, "draft", "paid")).toBe(false);
  });
  it("derives onboarding only from provider flags and never invents capability", () => {
    expect(onboardingFromProvider({})).toBe("not_started");
    expect(onboardingFromProvider({ detailsSubmitted: false })).toBe("in_progress");
    expect(onboardingFromProvider({ detailsSubmitted: true })).toBe("under_review");
    expect(onboardingFromProvider({ detailsSubmitted: true, chargesEnabled: true })).toBe("payments_enabled");
    expect(onboardingFromProvider({ detailsSubmitted: true, payoutsEnabled: true })).toBe("payouts_enabled");
    expect(onboardingFromProvider({ detailsSubmitted: true, chargesEnabled: true, payoutsEnabled: true })).toBe("fully_enabled");
    expect(onboardingFromProvider({ requirementsDue: ["external_account"] })).toBe("information_required");
    expect(onboardingFromProvider({ chargesEnabled: true, payoutsEnabled: true, disabledReason: "rejected.fraud" })).toBe("rejected");
    expect(onboardingFromProvider({ disabledReason: "requirements.past_due" })).toBe("restricted");
  });
});
