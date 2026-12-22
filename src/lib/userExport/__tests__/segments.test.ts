import { describe, expect, it } from "vitest";
import { classify, NO_THRESHOLDS, type ActivityFacts, type Thresholds } from "../segments";

const NOW = new Date("2026-12-22T12:00:00Z");
const ago = (days: number) => new Date(NOW.getTime() - days * 86_400_000).toISOString();
const T: Thresholds = { dormantDays: 90, lowPassportPct: 40, activePassportPct: 70 }; // test values only
const none: ActivityFacts = { lastSignInAt: ago(1), passportCompletionPct: 0, projectsOwned: 0, projectsMemberAccepted: 0, cosignsSent: 0, cosignsReceivedAccepted: 0 };
const seg = (o: Partial<ActivityFacts>, t: Thresholds = T) => classify({ ...none, ...o }, t, NOW);

describe("segments", () => {
  it("not_set until all three numbers are given, even for someone clearly dormant", () => {
    expect(seg({}, NO_THRESHOLDS)).toBe("not_set");
    for (const k of ["dormantDays", "lowPassportPct", "activePassportPct"] as const) expect(seg({ lastSignInAt: ago(900) }, { ...T, [k]: null }), k).toBe("not_set");
  });
  it("unknown is never guessed: no profile, no sign-in or an unreadable date, whatever else they did", () => {
    expect(seg({ passportCompletionPct: null, projectsOwned: 3 })).toBe("unknown");
    expect(seg({ lastSignInAt: null, passportCompletionPct: 100, projectsOwned: 3 })).toBe("unknown");
    expect(seg({ lastSignInAt: "not a date" })).toBe("unknown");
    expect(seg({ passportCompletionPct: null, lastSignInAt: ago(900) })).toBe("unknown");
  });
  it("dormant is MORE than the number of days, and wins over active", () => {
    expect(seg({ lastSignInAt: ago(90) })).toBe("low_activity");
    expect(seg({ lastSignInAt: ago(90.01) })).toBe("dormant");
    expect(seg({ lastSignInAt: ago(400), passportCompletionPct: 100, projectsOwned: 4 })).toBe("dormant");
  });
  it("active needs the Passport AND one project or Co-Sign", () => {
    for (const did of [{ projectsOwned: 1 }, { projectsMemberAccepted: 1 }, { cosignsSent: 1 }, { cosignsReceivedAccepted: 1 }]) {
      expect(seg({ passportCompletionPct: 70, ...did })).toBe("active");
      expect(seg({ passportCompletionPct: 69, ...did })).not.toBe("active");
    }
    expect(seg({ passportCompletionPct: 100 })).toBe("in_between");
  });
  it("low activity needs a Passport UNDER the number AND no project", () => {
    expect(seg({ passportCompletionPct: 39 })).toBe("low_activity");
    expect(seg({ passportCompletionPct: 40 })).toBe("in_between");
    expect(seg({ passportCompletionPct: 14, projectsOwned: 1 })).toBe("in_between");
    expect(seg({ passportCompletionPct: 14, projectsMemberAccepted: 1 })).toBe("in_between");
  });
});
