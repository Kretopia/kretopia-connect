import { readdirSync, readFileSync } from "node:fs";
import { join } from "node:path";
import { describe, expect, it } from "vitest";

const files = (dir: string): string[] => readdirSync(dir, { withFileTypes: true }).flatMap((e) => e.isDirectory() ? (e.name === "__tests__" ? [] : files(join(dir, e.name))) : /\.tsx?$/.test(e.name) ? [join(dir, e.name).replace(/\\/g, "/")] : []);
const src = files("src").map((path) => ({ path, text: readFileSync(path, "utf8") }));

describe("PostHog stays behind one door", () => {
  it("no PostHog SDK is installed or loaded", () => {
    expect(readFileSync("package.json", "utf8")).not.toMatch(/posthog/i);
    expect(readFileSync("index.html", "utf8")).not.toMatch(/posthog/i);
    expect(src.filter((f) => /posthog-js|posthog\.(init|capture|identify)/.test(f.text)).map((f) => f.path)).toEqual([]);
  });
  it("one file sends, one file names the host, and it is the EU one", () => {
    expect(src.filter((f) => f.text.includes("POSTHOG_HOST")).map((f) => f.path).sort()).toEqual(["src/lib/posthogConfig.ts", "src/lib/productAnalytics.ts"]);
    expect(src.filter((f) => /[\w.]*posthog\.com/.test(f.text)).map((f) => f.path)).toEqual(["src/lib/posthogConfig.ts"]);
    expect(src.find((f) => f.path === "src/lib/posthogConfig.ts")!.text.match(/https?:\/\/[\w.]+/g)).toEqual(["https://eu.i.posthog.com"]);
  });
  it("the raw builder is used by nobody else", () => {
    expect(src.filter((f) => /\bbuildEvent\b/.test(f.text) && /productAnalytics/.test(f.text)).map((f) => f.path)).toEqual([]);
  });
  it("every screen that creates a project or asks for a Co-Sign reports it", () => {
    const inserts = (table: string) => src.filter((f) => new RegExp(`from\\(\\s*["']${table}["']\\s*\\)\\s*\\.insert\\(`).test(f.text));
    const projects = inserts("projects"), cosigns = inserts("credit_endorsements");
    expect(projects.length).toBe(7); expect(cosigns.length).toBe(2);
    for (const f of projects) expect(f.text, f.path).toMatch(/void trackProjectCreated\(/);
    for (const f of cosigns) expect(f.text.match(/void trackCosignRequested\(/g)!.length, f.path).toBe(f.text.match(/from\(\s*["']credit_endorsements["']\s*\)\s*\.insert\(/g)!.length);
  });
  it("signup and Passport start are reported where they succeed", () => {
    const text = (p: string) => src.find((f) => f.path === p)!.text;
    const auth = text("src/pages/Auth.tsx");
    expect(auth.indexOf("void trackSignup(")).toBeGreaterThan(auth.indexOf("identities.length === 0"));
    expect(text("src/pages/Onboarding.tsx")).toMatch(/if \(!profileData\?\.onboarding_started_at\) \{[\s\S]{0,260}void trackPassportStarted\(user\.id\);/);
  });
});
