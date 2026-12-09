import { readFileSync, readdirSync } from "node:fs";
import { join } from "node:path";
import { describe, expect, it } from "vitest";
import * as content from "./foundingCircle";

// The copy lint for the Founding Circle. It fails the build when public copy says something the Bible v1.1 retired, promises something the founders
// cannot deliver to member #500, or counts places. Add a phrase here when the decision log retires one.

/** The Bible's AVOID column and the retired v1.0 claims, plus scarcity and launch language. */
const BANNED: { name: string; re: RegExp }[] = [
  { name: "exclusive", re: /\bexclusive(ly)?\b/i },
  { name: "elite", re: /\belite\b/i },
  { name: "select circle", re: /\bselect circle\b/i },
  { name: "the first 500", re: /\bfirst 500\b/i },
  { name: "500 creators", re: /\b500 creators\b/i },
  { name: "direct access / direct line", re: /\bdirect (access|line)\b/i },
  { name: "priority opportunities", re: /\bpriority (opportunit|access|treatment)/i },
  { name: "early access", re: /\bearly access\b/i },
  { name: "guaranteed place / instant membership", re: /\b(guaranteed (place|spot|membership)|instant(ly)? member)/i },
  { name: "verified / certified / badge of quality", re: /\b(verified|certified|badge of quality|quality badge)\b/i },
  { name: "retired benefit tiers", re: /\b(active club|as available)\b/i },
  { name: "scarcity or urgency", re: /\b(hurry|last chance|don'?t miss|limited time|running out|filling up|selling fast|act now|only a few)\b/i },
  { name: "places left / remaining", re: /\b(\d+|few|only|last)\s+(places?|spots?|seats?|numbers?)\s+(left|remaining|available)\b/i },
  { name: "remaining counter", re: /\b(places?|spots?|seats?|numbers?)\s+(left|remaining)\b/i },
  { name: "live-programme or launch claims", re: /\b(now live|we'?re live|just launched|launching|officially open)\b/i },
  { name: "named partner or perk", re: /\b(thrivexchange|sponsor|discount code|free tickets?)\b/i },
  { name: "jobs promised", re: /\b(get hired|land (a )?(job|work)|guaranteed (job|work|income))\b/i },
];
/** Sentences that must say "guaranteed work" only to deny it. */
const ALLOWED = ["Not included: a free paid plan, guaranteed work, investor introductions or unlimited founder time.", "It does not establish professional competence or guarantee work."];

function strings(v: unknown, out: string[] = []): string[] {
  if (typeof v === "string") out.push(v);
  else if (Array.isArray(v)) v.forEach((x) => strings(x, out));
  else if (v && typeof v === "object") Object.values(v).forEach((x) => strings(x, out));
  return out;
}
const publicCopy = strings(Object.entries(content).filter(([k]) => !["RULES_VERSION", "RULES_STATUS"].includes(k)).map(([, v]) => v));
const strip = (s: string) => ALLOWED.reduce((acc, a) => acc.replace(a, ""), s);

describe("Founding Circle copy lint", () => {
  it("has copy to check", () => { expect(publicCopy.length).toBeGreaterThan(60); });

  it.each(BANNED)("never says: $name", ({ re }) => {
    const hits = publicCopy.map(strip).filter((s) => re.test(s));
    expect(hits).toEqual([]);
  });

  it("denies guaranteed work only in the two sentences that deny it", () => {
    const hits = publicCopy.filter((s) => /guarantee/i.test(strip(s)));
    expect(hits).toEqual([]);
    expect(ALLOWED.every((a) => publicCopy.some((s) => s.includes(a)))).toBe(true);
  });

  it("says Apply now in exactly one place, the gated button label", () => {
    expect(publicCopy.filter((s) => /apply now/i.test(s))).toEqual(["Apply now"]);
    expect(content.CTA.explore).toBe("Explore the programme");
  });

  it("carries the four facts and the mandatory lines word for word", () => {
    expect(content.FOUR_FACTS.map((f) => f.title)).toEqual(["Free", "Optional", "Earned by contribution", "Reviewed"]);
    expect(content.MANDATORY_LINES).toEqual(["Free, optional programme.", "Joining Kretopia does not require joining the Circle.", "500 lifetime membership numbers."]);
  });

  it("uses the three benefit tier names and no others", () => {
    expect(content.BENEFITS.tiers.map((t) => t.label)).toEqual(["Confirmed at award", "Planned programme", "When available"]);
  });

  it("labels the privacy notice a draft", () => {
    expect(content.PRIVACY_NOTICE.draftLabel).toMatch(/^DRAFT/);
  });

  it("offers only the impact missions the rules leave open", () => {
    expect(content.MISSIONS.impact.map((m) => m.title)).toEqual(["Collaborator", "Pioneer", "Community Builder", "Opportunity Maker", "Professional"]);
    const all = publicCopy.join(" ");
    expect(all).not.toMatch(/Opportunity Seeker|Connector|Ambassador/);
  });

  it("states no number outside the proposed numbers", () => {
    // Every figure in the copy is one of the proposed numbers, a 7-day block, 29 to 30 (the grace window), 3 work records, 3 connections, 1 of something, 2 weeks, 4/6 missions.
    const allowed = new Set(["500", "72", "30", "10", "7", "29", "3", "1", "2", "4", "6", "01", "02", "03", "04", "05", "06"]);
    const found = publicCopy.flatMap((s) => s.match(/\d+/g) ?? []);
    expect(found.filter((n) => !allowed.has(n))).toEqual([]);
  });
});

describe("Founding Circle numbers match the rules", () => {
  const sql = readFileSync(join(process.cwd(), "supabase/migrations/20261209100000_founding_circle_core.sql"), "utf8");
  const num = (key: string) => Number(new RegExp(`'${key}',\\s*(\\d+)`).exec(sql)?.[1]);
  it("mirrors the PROPOSED rules row, so a changed rule fails here until the copy is updated", () => {
    expect(content.NUMBERS.lifetimeNumbers).toBe(num("lifetime_cap"));
    expect(content.NUMBERS.acceptWindowHours).toBe(num("accept_window_hours"));
    expect(content.NUMBERS.challengeDays).toBe(num("challenge_days"));
    expect(content.NUMBERS.reviewWorkingDays).toBe(num("review_working_days"));
    expect(content.NUMBERS.impactMissionsRequired).toBe(num("impact_required"));
    const days = /'reminder_days',\s*jsonb_build_array\(([\d,\s]+)\)/.exec(sql)?.[1].split(",").map((d) => Number(d.trim()));
    expect(days).toEqual([...content.NUMBERS.reminderDays]);
    expect(sql).toContain(content.RULES_VERSION);
  });
});

describe("Founding Circle components carry no copy of their own", () => {
  // Components and pages render strings from the content file; this keeps a banned phrase from slipping in as a literal.
  const dirs = [join(process.cwd(), "src/components/founding-circle"), join(process.cwd(), "src/pages")];
  const files = dirs.flatMap((d) => readdirSync(d, { recursive: true, encoding: "utf8" }).filter((f) => /FoundingCircle.*\.tsx$|ProgrammeSections\.tsx$|InvitationClock\.tsx$/.test(f) && !/\.test\.tsx$/.test(f) && !/Admin/.test(f) && !/\/admin\//.test(f.replace(/\\/g, "/")) && !/^admin/.test(f)).map((f) => join(d, f)));
  it("finds the public files", () => { expect(files.length).toBeGreaterThanOrEqual(6); });
  it.each(files.map((f) => [f.replace(process.cwd() + "/", ""), f]))("%s has no banned phrase", (_n, f) => {
    const src = readFileSync(f, "utf8");
    for (const { name, re } of BANNED) expect({ name, hit: re.exec(src)?.[0] }).toEqual({ name, hit: undefined });
  });
  it("never renders an image on the programme page, so no illustrative label is needed", () => {
    expect(readFileSync(join(process.cwd(), "src/pages/FoundingCircle.tsx"), "utf8")).not.toMatch(/<img\b|<picture\b|background-image/);
    expect(readFileSync(join(process.cwd(), "src/components/founding-circle/ProgrammeSections.tsx"), "utf8")).not.toMatch(/<img\b|<picture\b/);
  });
});
