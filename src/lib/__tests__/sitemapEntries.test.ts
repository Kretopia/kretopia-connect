import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";

import { STATIC_ENTRIES } from "../../../plugins/sitemap-plugin";

const app = readFileSync("src/App.tsx", "utf8");

/** The `<Route path="…" element={…}>` line for an exact path, or undefined. */
const routeLine = (path: string) => app.split("\n").find((l) => l.includes(`<Route path="${path}"`));

describe("sitemap static entries", () => {
  it("lists each path once", () => {
    const paths = STATIC_ENTRIES.map((e) => e.path);
    expect(new Set(paths).size).toBe(paths.length);
  });

  it.each(STATIC_ENTRIES.map((e) => e.path.split("?")[0]))("%s is a real public page, not a redirect or a signed-in route", (path) => {
    const line = routeLine(path);
    expect(line, `no route for ${path} in src/App.tsx`).toBeDefined();
    expect(line).not.toMatch(/<Navigate\b|<Redirect\w*\b|<ProtectedRoute\b/);
  });
});
