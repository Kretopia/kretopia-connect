import { describe, expect, it } from "vitest";
import { MODE_ENTRY } from "../modeEntry";

describe("mode entry", () => {
  it("a creator finds work: Scout", () => {
    expect(MODE_ENTRY.creative).toMatchObject({ modeLabel: "Creator mode", primary: { label: "Find work", to: "/scout" }, secondary: { label: "Match with creatives", to: "/match" } });
  });
  it("a company hires: the talent finder, or a posted gig", () => {
    expect(MODE_ENTRY.business).toMatchObject({ modeLabel: "Company mode", primary: { label: "Hire talent", to: "/talent-finder" }, secondary: { label: "Post a gig", to: "/post-opportunity" } });
  });
  it("each mode points to the other door without offering a second dashboard", () => {
    expect(MODE_ENTRY.creative.switchHint).toMatch(/Company/);
    expect(MODE_ENTRY.business.switchHint).toMatch(/Personal Creator/);
  });
});
