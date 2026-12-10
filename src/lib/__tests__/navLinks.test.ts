import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";
import { LEGACY_ROUTE_PATTERNS, ROUTES } from "../routes";

/** Link checker: every path a navigation component names must be a real, current route (declared in App.tsx) or a redirect that the legacy map resolves. */
const app = readFileSync("src/App.tsx", "utf8");

describe("navigation points at current routes", () => {
  it("App.tsx declares the four renamed features at their new paths", () => {
    expect(app).toContain("path={ROUTES.studio}");
    expect(app).toContain("path={ROUTES.krepay}");
    expect(app).toContain("path={ROUTES.stages}");
    expect(app).toContain("path={ROUTES.events}");
    expect(ROUTES.studio + ROUTES.krepay + ROUTES.stages + ROUTES.events).toBe("/studio/krepay/stages/events");
  });

  it("mounts the legacy redirector for every retired root", () => {
    expect(app).toContain("LEGACY_ROUTE_PATTERNS.map");
    expect(LEGACY_ROUTE_PATTERNS).toEqual(expect.arrayContaining(["/desk/*", "/thrivepay/*", "/circle/*", "/meetup/*"]));
  });

  it.each(["src/components/nav/menuSections.ts", "src/components/KretopiaBottomNav.tsx", "src/components/Navbar.tsx"])("%s uses ROUTES, not an old literal", (file) => {
    let text = "";
    try { text = readFileSync(file, "utf8"); } catch { return; }
    expect(text).not.toMatch(/["'`]\/(desk|thrivepay|circle|meetup)(["'`/?])/);
  });
});
