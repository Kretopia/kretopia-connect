import { describe, expect, it } from "vitest";
import { isModeScopedQuery, routeAfterAccountSwitch } from "../accountSwitch";

describe("switching between the personal and the company account", () => {
  it("keeps the person where they are when both modes have that place", () => {
    for (const path of ["/", "/studio", "/opportunities", "/match", "/inbox", "/settings", "/messages"]) {
      expect(routeAfterAccountSwitch(path), path).toBe(path);
    }
  });
  it("falls back to Studio from a place only one mode has, or from one specific record", () => {
    expect(routeAfterAccountSwitch("/profile")).toBe("/studio");
    expect(routeAfterAccountSwitch("/talent-finder")).toBe("/studio");
    expect(routeAfterAccountSwitch("/studio/1b4e28ba-2fa1-11d2-883f-0016d3cca427")).toBe("/studio");
    expect(routeAfterAccountSwitch("/studiox")).toBe("/studio");
  });
  it("drops every cached list except the account mode the switch has just published", () => {
    expect(isModeScopedQuery(["account-tone", "u1"])).toBe(false);
    expect(isModeScopedQuery(["projects", "u1"])).toBe(true);
    expect(isModeScopedQuery(["acting-company-name", "u1"])).toBe(true);
  });
});
