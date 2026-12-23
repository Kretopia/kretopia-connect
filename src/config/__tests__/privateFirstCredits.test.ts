import { describe, expect, it } from "vitest";
import { PRIVATE_FIRST_CREDITS_PUBLISHED, privateFirstCreditsEnabled } from "../privateFirstCredits";

describe("private-first credits switch", () => {
  it("is published OFF, so the routes and screens stay dormant", () => {
    expect(PRIVATE_FIRST_CREDITS_PUBLISHED.enabled).toBe(false);
  });
  it("is off unless a build variable turns it on", () => {
    expect(privateFirstCreditsEnabled()).toBe(false);
  });
});
