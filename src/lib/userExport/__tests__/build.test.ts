import { execFileSync, spawnSync } from "node:child_process";
import { existsSync, mkdtempSync, readFileSync, statSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { describe, expect, it } from "vitest";
import { buildExport, DEFAULT_OPTIONS, FULL_EXTRA_COLUMNS, MINIMUM_COLUMNS, type DataSource } from "../build";
import { demoSource, DEMO_NOW } from "../demoSource";

const rowsOf = (csv: string) => csv.replace(/^\uFEFF/, "").trim().split("\r\n");
// The synthetic formula-looking name holds a comma, so a plain split shifts its columns; column checks skip that one row.
const plainRows = (csv: string) => rowsOf(csv).slice(1).filter((l) => !l.includes("HYPERLINK"));
const TEST_NUMBERS = { dormantDays: 90, lowPassportPct: 40, activePassportPct: 70 }; // test values only: the script has none of its own
const opts = (o: object = {}) => ({ ...DEFAULT_OPTIONS(DEMO_NOW), thresholds: TEST_NUMBERS, ...o });

describe("export builder (synthetic accounts only)", () => {
  it("minimum preset writes exactly the agreed columns and nothing else", async () => {
    const { csv, summary } = await buildExport(demoSource(), opts());
    expect(rowsOf(csv)[0].split(",")).toEqual([...MINIMUM_COLUMNS]);
    expect(summary.columns).toEqual([...MINIMUM_COLUMNS]);
    expect(MINIMUM_COLUMNS).toEqual(["name", "email", "signup_date", "source", "last_login", "opted_out", "segment"]);
  });
  it("full preset adds the activity columns and there is no visit count anywhere", async () => {
    const { csv } = await buildExport(demoSource(), opts({ preset: "full" }));
    expect(rowsOf(csv)[0].split(",")).toEqual([...MINIMUM_COLUMNS, ...FULL_EXTRA_COLUMNS]);
    expect([...MINIMUM_COLUMNS, ...FULL_EXTRA_COLUMNS].join(",")).not.toMatch(/visit|session|pageview|login_count/i);
  });
  it("leaves out suppressed and unsubscribed people by default, case-insensitively, and counts them", async () => {
    const { csv, summary } = await buildExport(demoSource(), opts());
    expect(csv).not.toContain("suppressed.six@");
    expect(csv).not.toContain("unsub.seven@");
    expect(summary.excludedOptedOut).toBe(2);
    expect(summary.writtenRows).toBe(summary.totalAccounts - 2);
  });
  it("keeps them, flagged opted_out=true, only when asked", async () => {
    const { csv, summary } = await buildExport(demoSource(), opts({ includeOptedOut: true }));
    const lines = rowsOf(csv);
    expect(lines.filter((l) => l.includes("suppressed.six@") || l.includes("unsub.seven@")).every((l) => l.includes(",true,"))).toBe(true);
    expect(lines).toHaveLength(summary.totalAccounts + 1);
    expect(summary.excludedOptedOut).toBe(0);
  });
  it("also leaves out a newsletter unsubscribe", async () => {
    const src = { ...demoSource(), newsletterUnsubscribedEmails: async () => ["ACTIVE.one@demo.invalid"] };
    const { csv } = await buildExport(src, opts());
    expect(csv).not.toContain("active.one@");
  });
  it("unknown stays unknown: empty cells, never 0, never today", async () => {
    const { csv } = await buildExport(demoSource(), opts({ preset: "full" }));
    const never = rowsOf(csv).find((l) => l.includes("never.four@"))!.split(",");
    expect(never[4]).toBe(""); // last_login
    expect(never[6]).toBe("unknown");
    const noProfile = rowsOf(csv).find((l) => l.includes("noprofile.five@"))!.split(",");
    expect(noProfile[0]).toBe(""); // name
    expect(noProfile[6]).toBe("unknown");
    expect(noProfile[8]).toBe(""); // account_type
    expect(noProfile[9]).toBe(""); // passport_completion_pct is unknown, not 0
  });
  it("the placeholder name 'New User' is written as unknown, not as a name", async () => {
    const { csv } = await buildExport(demoSource(), opts());
    expect(csv).not.toMatch(/new user/i);
  });
  it("source never names a brand: unknown without a cutover date, a date comparison with one", async () => {
    const plain = await buildExport(demoSource(), opts());
    expect(plainRows(plain.csv).every((l) => l.split(",")[3] === "unknown")).toBe(true);
    const dated = await buildExport(demoSource(), opts({ eraCutover: "2026-06-01" }));
    const sources = new Set(plainRows(dated.csv).map((l) => l.split(",")[3]));
    expect([...sources].sort()).toEqual(["before_cutover", "on_or_after_cutover"]);
    expect(dated.csv).not.toMatch(/thrivein|kretopia/i);
  });
  it("spreadsheet formulas in a name are neutralised in the file", async () => {
    const { csv } = await buildExport(demoSource(), opts());
    expect(csv).toContain(`"'=HYPERLINK(`);
    expect(csv).not.toMatch(/(^|,)"?=HYPERLINK/m);
  });
  it("segments follow the rules on the synthetic accounts", async () => {
    const { summary } = await buildExport(demoSource(), opts());
    expect(summary.bySegment).toEqual({ unknown: 2, dormant: 1, active: 1, low_activity: 2, in_between: 0, not_set: 0 });
    expect(summary.noProfile).toBe(1);
    expect(summary.noLastSignIn).toBe(1);
  });
  it("without the three numbers every segment is not_set: no number is built in", async () => {
    expect(DEFAULT_OPTIONS(DEMO_NOW).thresholds).toEqual({ dormantDays: null, lowPassportPct: null, activePassportPct: null });
    const { csv, summary } = await buildExport(demoSource(), { ...DEFAULT_OPTIONS(DEMO_NOW) });
    expect(summary.bySegment.not_set).toBe(summary.writtenRows);
    expect(plainRows(csv).every((l) => l.endsWith(",not_set"))).toBe(true);
  });
  it("is deterministic: same data, same file, whatever order the backend returns", async () => {
    const a = await buildExport(demoSource(), opts());
    const reversed: DataSource = { ...demoSource(), authUsers: async () => [...(await demoSource().authUsers())].reverse() };
    expect((await buildExport(reversed, opts())).csv).toBe(a.csv);
  });
  it("the thresholds in the summary are marked as unapproved placeholders", async () => {
    const { summary } = await buildExport(demoSource(), opts());
    expect(summary.thresholds.status).toMatch(/PLACEHOLDER/);
  });
  it("the summary carries counts only: no name, no address, no id", async () => {
    const { summary } = await buildExport(demoSource(), opts({ preset: "full" }));
    const text = JSON.stringify(summary);
    expect(text).not.toMatch(/@|demo\.invalid|Ada|Quinn|Gus|00000000-/);
  });
  it("a failed read rejects: no partial file can be produced", async () => {
    const broken: DataSource = { ...demoSource(), credits: async () => { throw new Error("reading credits failed"); } };
    await expect(buildExport(broken, opts())).rejects.toThrow(/credits/);
  });
  it("only accepted co-signs and accepted invites count: pending ones are not activity", async () => {
    const { csv } = await buildExport(demoSource(), opts({ preset: "full" }));
    const col = (name: string) => rowsOf(csv)[0].split(",").indexOf(name);
    const gus = rowsOf(csv).find((l) => l.includes("gone.three@"))!.split(",");   // has one PENDING co-sign request for his credit
    const quinn = rowsOf(csv).find((l) => l.includes("quiet.two@"))!.split(",");  // has one PENDING project invite
    const ada = rowsOf(csv).find((l) => l.includes("active.one@"))!.split(",");
    expect(gus[col("cosigns_received_accepted")]).toBe("0");
    expect(gus[col("cosigns_sent")]).toBe("1");
    expect(quinn[col("projects_member")]).toBe("0");
    expect(ada[col("cosigns_received_accepted")]).toBe("1");
    expect(ada[col("projects_member")]).toBe("1");
  });
  it("the completion input choice changes the Passport figure it is meant to", async () => {
    const fewPortfolio: DataSource = { ...demoSource(), credits: async () => [{ id: "c1", user_id: "00000000-0000-4000-8000-000000000001", source: "import" }] };
    const a = await buildExport(fewPortfolio, opts({ preset: "full", completionInput: "credits" }));
    const b = await buildExport(fewPortfolio, opts({ preset: "full", completionInput: "portfolio" }));
    const pct = (csv: string) => rowsOf(csv).find((l) => l.includes("active.one@"))!.split(",")[9];
    expect(Number(pct(a.csv))).toBeGreaterThan(Number(pct(b.csv)));
  });
});

describe("the data source and the script can only read", () => {
  const script = readFileSync("scripts/export-users.ts", "utf8");
  const builder = readFileSync("src/lib/userExport/build.ts", "utf8");
  const strip = (s: string) => s.replace(/\/\/.*$/gm, "");
  it("the DataSource interface has read methods only", () => {
    const body = builder.slice(builder.indexOf("export interface DataSource"), builder.indexOf("export type Preset"));
    const names = [...body.matchAll(/^\s+(\w+)\(\)/gm)].map((m) => m[1]);
    expect(names.length).toBe(11);
    for (const n of names) expect(n, n).not.toMatch(/^(insert|update|delete|upsert|write|send|set|create|remove|invoke|rpc)/i);
  });
  it("the script never writes to the backend, calls a function, sends mail or reads a secret other than the two it names", () => {
    const code = strip(script);
    expect(code).not.toMatch(/\.(insert|update|delete|upsert|rpc)\(/);
    expect(code).not.toMatch(/functions\.invoke|\.storage|sendLovableEmail|resend|fetch\(|auth\.admin\.(create|delete|update|invite|generate)/i);
    expect([...code.matchAll(/process\.env\.(\w+)/g)].map((m) => m[1]).sort()).toEqual(["SUPABASE_SERVICE_ROLE_KEY", "SUPABASE_URL"]);
    expect(code).toMatch(/\.select\(columns\)/);
  });
  it("the script prints counts only: it never logs the csv, a row, a key or an address", () => {
    const code = strip(script);
    const logs = [...code.matchAll(/console\.(log|error|info|warn)\(([^;]*)\);/g)].map((m) => m[2]).join("\n");
    expect(logs).not.toMatch(/\bcsv\b|\brows\b|SERVICE_ROLE|\bkey\b|\burl\b|\.email|\bname\b/);
  });
  it("RUNNING the script: refuses a path inside the repository and writes nothing there", () => {
    const r = spawnSync("npx", ["tsx", "scripts/export-users.ts", "--demo", "--out", "zz-should-not-exist.csv"], { encoding: "utf8" });
    expect(r.status).toBe(1);
    expect(r.stderr).toMatch(/inside the repository/);
    expect(existsSync("zz-should-not-exist.csv")).toBe(false);
    expect(existsSync("zz-should-not-exist.meta.json")).toBe(false);
  });
  it("RUNNING the script: writes a private file outside the repository, prints counts only, refuses a second write", () => {
    const dir = mkdtempSync(join(tmpdir(), "kretopia-export-test-"));
    const out = join(dir, "u.csv");
    const stdout = execFileSync("npx", ["tsx", "scripts/export-users.ts", "--demo", "--out", out], { encoding: "utf8" });
    expect(statSync(out).mode & 0o777).toBe(0o600);
    expect(statSync(out.replace(/\.csv$/, ".meta.json")).mode & 0o777).toBe(0o600);
    expect(stdout).not.toMatch(/@|Ada|Quinn|demo\.invalid|00000000-/);
    const again = spawnSync("npx", ["tsx", "scripts/export-users.ts", "--demo", "--out", out], { encoding: "utf8" });
    expect(again.status).toBe(1);
    expect(again.stderr).toMatch(/refusing to overwrite/);
  });
  it("RUNNING the script without --demo and without keys stops before reading anything", () => {
    const dir = mkdtempSync(join(tmpdir(), "kretopia-export-test-"));
    const r = spawnSync("npx", ["tsx", "scripts/export-users.ts", "--out", join(dir, "x.csv")], { encoding: "utf8", env: { ...process.env, SUPABASE_URL: "", SUPABASE_SERVICE_ROLE_KEY: "" } });
    expect(r.status).toBe(1);
    expect(r.stderr).toMatch(/SUPABASE_SERVICE_ROLE_KEY/);
    expect(existsSync(join(dir, "x.csv"))).toBe(false);
  });
  it("the script refuses to overwrite and writes the files private (0600) with an exclusive flag", () => {
    expect(script).toMatch(/refusing to overwrite/);
    expect(script).toMatch(/flag: flag\("force"\) \? "w" : "wx"/);
    expect((script.match(/0o600/g) ?? []).length).toBeGreaterThanOrEqual(3);
  });
  it("the output path is checked before anything is read", () => {
    expect(script.indexOf("checkOutputPath(")).toBeGreaterThan(-1);
    expect(script.indexOf("checkOutputPath(")).toBeLessThan(script.indexOf("buildExport("));
  });
  it("no real person or address in the export sources", () => {
    for (const f of ["scripts/export-users.ts", "src/lib/userExport/demoSource.ts", "src/lib/userExport/build.ts", "src/lib/userExport/segments.ts"]) {
      const emails = readFileSync(f, "utf8").match(/[\w.+-]+@[\w-]+\.[\w.]+/g) ?? [];
      for (const e of emails) expect(e, `${f}: ${e}`).toMatch(/\.invalid$/);
    }
  });
});
