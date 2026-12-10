import { execSync } from "node:child_process";
import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";
import { LEGACY_REDIRECTS, LEGACY_ROOTS, LEGACY_ROUTE_PATTERNS } from "../routes";

/**
 * Guard: the retired addresses (/desk, /thrivepay, /circle, /meetup, /events/backstage) may be named ONLY in lib/routes.ts (the legacy map),
 * in tests, and in a few places that must read the old form on purpose (listed below). Every other file builds a path from ROUTES.
 */
const OLD = /(["'`(}=]|kretopia\.com)\/(desk|thrivepay|circle|meetup|soundstages)(?=[/?#"'`)\s$]|$)|%2F(desk|thrivepay|circle|meetup|soundstages)|["'`]\/events\/(backstage|\$\{)/;

const grep = (dir: string) =>
  execSync(`grep -rnE --include=*.ts --include=*.tsx -e '(/|%2F)(desk|thrivepay|circle|meetup|soundstages)' -e '/events/(backstage|\\$\\{)' ${dir} || true`, { encoding: "utf8", maxBuffer: 32 * 1024 * 1024 })
    .split("\n")
    .filter(Boolean);

const ALLOWED_FILES = [
  "src/lib/routes.ts", // the legacy map itself
  "src/components/LegacyRedirect.tsx",
];

describe("old path literals live only in the legacy map", () => {
  const hits = [...grep("src"), ...grep("supabase/functions")].filter((line) => {
    const [file, , ...rest] = line.split(":");
    const text = rest.join(":");
    if (ALLOWED_FILES.includes(file) || file.includes("__tests__") || /\.test\.tsx?$/.test(file)) return false;
    if (/^\s*(\/\/|\*|\/\*)/.test(text)) return false; // comments
    return OLD.test(text);
  });

  it("finds none outside the map, tests and comments", () => {
    expect(hits).toEqual([]);
  });
});

describe("the redirect table covers what the app mounts", () => {
  it("every legacy rule's root has a mounted pattern and is reserved as a handle", () => {
    const roots = new Set(LEGACY_REDIRECTS.map((r) => r.from.split("/")[1]));
    for (const root of roots) {
      if (root === "events") continue; // /events is the live Events feature; only its old sub-paths redirect
      expect(LEGACY_ROUTE_PATTERNS.some((p) => p === `/${root}`), root).toBe(true);
    }
    const reserved = readFileSync("src/lib/username.ts", "utf8");
    const edge = readFileSync("supabase/functions/username-auth/index.ts", "utf8");
    for (const root of LEGACY_ROOTS) {
      expect(reserved, `src reserves ${root}`).toContain(`"${root}"`);
      expect(edge, `username-auth reserves ${root}`).toContain(`"${root}"`);
    }
    for (const now of ["studio", "krepay", "stages", "events"]) {
      expect(reserved).toContain(`"${now}"`);
      expect(edge).toContain(`"${now}"`);
    }
  });
});
