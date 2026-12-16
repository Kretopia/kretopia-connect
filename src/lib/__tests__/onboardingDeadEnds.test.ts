import { describe, expect, it } from "vitest";
import { COMPANY_ONBOARDING_PATH, CREATOR_ONBOARDING_PATH, onboardingPathFor } from "@/lib/onboardingRoute";
import { completePassportPath } from "@/lib/passportCompletePath";
import { getDiscoveryMissingFields } from "@/lib/profileCompletion";
import { headlineStatItems } from "@/lib/publicStats";

describe("onboardingPathFor", () => {
  it("keeps companies in their own onboarding and everyone else in the creator flow", () => {
    expect(onboardingPathFor("company")).toBe(COMPANY_ONBOARDING_PATH);
    expect(onboardingPathFor("individual")).toBe(CREATOR_ONBOARDING_PATH);
    expect(onboardingPathFor(null)).toBe(CREATOR_ONBOARDING_PATH);
    expect(onboardingPathFor(undefined)).toBe(CREATOR_ONBOARDING_PATH);
  });
});

describe("completePassportPath", () => {
  it("opens the owner's own Passport at the first thing that is missing", () => {
    expect(completePassportPath([])).toBe("/profile");
    expect(completePassportPath(["Profile Picture"])).toBe("/profile?edit=true");
    expect(completePassportPath(["Bio (20+ characters)", "At least 1 Work Item (Portfolio or Credit)"])).toBe("/profile?edit=true");
    expect(completePassportPath(["At least 1 Work Item (Portfolio or Credit)"])).toBe("/profile?add=credit");
    expect(completePassportPath(["Full Name", "Role/Title", "Location", "Skills (3+)"])).toBe("/profile?edit=true");
    expect(completePassportPath(["Work Item (Portfolio or Credit)"])).toBe("/profile?add=credit");
    expect(completePassportPath(["Something new"])).toBe("/profile");
  });
  it("agrees with what getDiscoveryMissingFields reports", () => {
    const only = (p: Partial<Parameters<typeof getDiscoveryMissingFields>[0]>, work = 0) =>
      completePassportPath(getDiscoveryMissingFields({ avatar_url: "x", bio: "y".repeat(30), ...p } as Parameters<typeof getDiscoveryMissingFields>[0], work));
    expect(only({ avatar_url: null })).toBe("/profile?edit=true");
    expect(only({ bio: "short" })).toBe("/profile?edit=true");
    expect(only({}, 0)).toBe("/profile?add=credit");
    expect(only({}, 2)).toBe("/profile");
  });
});

describe("headlineStatItems", () => {
  it("never shows an unknown count as 0 or as a made-up number", () => {
    expect(headlineStatItems(null)).toEqual([]);
    expect(headlineStatItems({})).toEqual([]);
    const items = headlineStatItems({ creators: 120, connections: undefined, credits: "n/a", countries: 0 });
    expect(items.map((i) => i.key)).toEqual(["creators", "countries"]);
    expect(items.find((i) => i.key === "countries")?.value).toBe(0); // a real zero is a known value
  });
  it("labels say what is counted, never verified", () => {
    const labels = headlineStatItems({ creators: 1, connections: 1, credits: 1, countries: 1 }).map((i) => i.label);
    expect(labels).toEqual(["Creators", "Connections", "Credits logged", "Countries"]);
    expect(labels.join(" ")).not.toMatch(/verified/i);
  });
});
