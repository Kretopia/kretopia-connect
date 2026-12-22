import { describe, expect, it } from "vitest";
import { activitySignals, classify, PLACEHOLDER_THRESHOLDS, type ActivityFacts, type Thresholds } from "../segments";

const NOW = new Date("2026-12-22T12:00:00Z");
const ago = (days: number) => new Date(NOW.getTime() - days * 86_400_000).toISOString();
const T: Thresholds = { dormantDays: 90, activeMinSignals: 2, passportSignalPct: 70 };
const none: ActivityFacts = { hasProfile: true, lastSignInAt: ago(1), onboardingCompleted: false, passportCompletionPct: 0, projectsOwned: 0, projectsMemberAccepted: 0, cosignsSent: 0, cosignsReceivedAccepted: 0 };
const facts = (o: Partial<ActivityFacts>): ActivityFacts => ({ ...none, ...o });

describe("segments: unknown is never guessed", () => {
  it("no profile row, no last sign-in, or an unreadable date is unknown", () => {
    expect(classify(facts({ hasProfile: false }), T, NOW)).toBe("unknown");
    expect(classify(facts({ lastSignInAt: null }), T, NOW)).toBe("unknown");
    expect(classify(facts({ lastSignInAt: "not a date" }), T, NOW)).toBe("unknown");
  });
  it("unknown wins even when the person clearly did things", () => {
    expect(classify(facts({ lastSignInAt: null, onboardingCompleted: true, projectsOwned: 5, cosignsSent: 3 }), T, NOW)).toBe("unknown");
  });
});

describe("segments: dormant", () => {
  it("is MORE than the threshold: exactly the threshold is not dormant", () => {
    expect(classify(facts({ lastSignInAt: ago(90) }), T, NOW)).not.toBe("dormant");
    expect(classify(facts({ lastSignInAt: ago(90.01) }), T, NOW)).toBe("dormant");
    expect(classify(facts({ lastSignInAt: ago(89) }), T, NOW)).not.toBe("dormant");
  });
  it("beats active: someone who built a lot and has not returned is dormant", () => {
    expect(classify(facts({ lastSignInAt: ago(400), onboardingCompleted: true, passportCompletionPct: 100, projectsOwned: 4, cosignsSent: 2 }), T, NOW)).toBe("dormant");
  });
  it("follows the threshold it is given", () => {
    expect(classify(facts({ lastSignInAt: ago(40) }), { ...T, dormantDays: 30 }, NOW)).toBe("dormant");
    expect(classify(facts({ lastSignInAt: ago(40) }), { ...T, dormantDays: 60 }, NOW)).not.toBe("dormant");
  });
});

describe("segments: active vs low activity", () => {
  it("needs the minimum number of signals; one is low activity", () => {
    expect(classify(facts({ onboardingCompleted: true }), T, NOW)).toBe("low_activity");
    expect(classify(facts({ onboardingCompleted: true, projectsOwned: 1 }), T, NOW)).toBe("active");
    expect(classify(facts({}), T, NOW)).toBe("low_activity");
  });
  it("each signal is a plain fact; a pending co-sign or a pending invite is not one", () => {
    expect(activitySignals(facts({ onboardingCompleted: true }), T).onboarding).toBe(true);
    expect(activitySignals(facts({ passportCompletionPct: 70 }), T).passport).toBe(true);
    expect(activitySignals(facts({ passportCompletionPct: 69 }), T).passport).toBe(false);
    expect(activitySignals(facts({ passportCompletionPct: null }), T).passport).toBe(false);
    expect(activitySignals(facts({ projectsMemberAccepted: 1 }), T).project).toBe(true);
    expect(activitySignals(facts({ cosignsReceivedAccepted: 1 }), T).cosign).toBe(true);
    expect(activitySignals(facts({}), T).count).toBe(0);
  });
  it("the activity threshold is applied as given", () => {
    const f = facts({ onboardingCompleted: true, projectsOwned: 1 });
    expect(classify(f, { ...T, activeMinSignals: 3 }, NOW)).toBe("low_activity");
    expect(classify(f, { ...T, activeMinSignals: 1 }, NOW)).toBe("active");
  });
});

describe("segments: the numbers are labelled placeholders", () => {
  it("the shipped thresholds are exported under PLACEHOLDER_ names and the source says so", async () => {
    expect(PLACEHOLDER_THRESHOLDS).toEqual({ dormantDays: 90, activeMinSignals: 2, passportSignalPct: 70 });
    const { readFileSync } = await import("node:fs");
    const src = readFileSync("src/lib/userExport/segments.ts", "utf8");
    expect(src).toMatch(/EVERY NUMBER BELOW IS A PLACEHOLDER/);
    for (const n of ["PLACEHOLDER_DORMANT_DAYS", "PLACEHOLDER_ACTIVE_MIN_SIGNALS", "PLACEHOLDER_PASSPORT_SIGNAL_PCT"]) expect(src).toContain(n);
  });
});
