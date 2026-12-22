// READ-ONLY user export for a restricted audience (two people). Run by hand, locally, with the service-role key of the backend to read.
//
//   SUPABASE_URL=...  SUPABASE_SERVICE_ROLE_KEY=...  npx tsx scripts/export-users.ts --out ~/kretopia-exports/users.csv
//   npx tsx scripts/export-users.ts --demo --out ~/kretopia-exports/demo.csv        (synthetic accounts, no network, no key needed)
//
// Options: --preset minimum|full (default minimum)  --include-opted-out  --completion-input credits|portfolio  --era-cutover YYYY-MM-DD
//          --dormant-days N  --active-min-signals N  --passport-signal-pct N  --force (overwrite an existing file)
//
// It only READS: select queries and the auth user listing. It writes ONE file (and a small .meta.json of counts) OUTSIDE the repository, mode 0600, and
// refuses to overwrite. It prints COUNTS ONLY: no name, no address, no row. The service-role key is read from the environment and never printed.
import { chmodSync, existsSync, writeFileSync } from "node:fs";
import { createClient } from "@supabase/supabase-js";
import { buildExport, DEFAULT_OPTIONS, type DataSource, type ExportOptions } from "../src/lib/userExport/build";
import { demoSource, DEMO_NOW } from "../src/lib/userExport/demoSource";
import { checkOutputPath } from "../src/lib/userExport/output";

function arg(name: string): string | undefined { const i = process.argv.indexOf(`--${name}`); return i >= 0 ? process.argv[i + 1] : undefined; }
const flag = (name: string) => process.argv.includes(`--${name}`);
const num = (name: string, fallback: number) => { const v = arg(name); if (v === undefined) return fallback; const n = Number(v); if (!Number.isFinite(n) || n < 0) throw new Error(`--${name} must be a non-negative number`); return n; };
const fail = (msg: string): never => { console.error(`export-users: ${msg}`); process.exit(1); };

function liveSource(): DataSource {
  const url = process.env.SUPABASE_URL, key = process.env.SUPABASE_SERVICE_ROLE_KEY;
  if (!url || !key) return fail("set SUPABASE_URL and SUPABASE_SERVICE_ROLE_KEY (read from the environment, never printed), or use --demo.");
  if (!/^https:\/\//.test(url)) return fail("SUPABASE_URL must start with https://");
  const db = createClient(url, key, { auth: { persistSession: false, autoRefreshToken: false } });
  // The only way this script talks to the backend: a paged SELECT. Any error stops the whole run (no partial export).
  async function all<T>(table: string, columns: string): Promise<T[]> {
    const out: T[] = [];
    for (let from = 0; ; from += 1000) {
      const { data, error } = await db.from(table).select(columns).range(from, from + 999);
      if (error) throw new Error(`reading ${table} failed: ${error.message}`);
      out.push(...((data ?? []) as unknown as T[]));
      if (!data || data.length < 1000) return out;
    }
  }
  return {
    authUsers: async () => {
      const out: Array<{ id: string; email: string | null; created_at: string | null; last_sign_in_at: string | null }> = [];
      for (let page = 1; ; page++) {
        const { data, error } = await db.auth.admin.listUsers({ page, perPage: 1000 });
        if (error) throw new Error(`reading auth users failed: ${error.message}`);
        out.push(...data.users.map((u) => ({ id: u.id, email: u.email ?? null, created_at: u.created_at ?? null, last_sign_in_at: u.last_sign_in_at ?? null })));
        if (data.users.length < 1000) return out;
      }
    },
    profiles: () => all("profiles", "user_id, full_name, role, bio, avatar_url, location, professional_skills, passion_skills, account_type, onboarding_completed"),
    credits: () => all("credits", "id, user_id, source"),
    endorsements: () => all("credit_endorsements", "credit_id, requested_by, status"),
    projectOwners: () => all("projects", "created_by"),
    collaborators: () => all("project_collaborators", "user_id, accepted_at"),
    matches: () => all("matches", "user1_id, user2_id"),
    suppressedEmails: async () => (await all<{ email: string }>("suppressed_emails", "email")).map((r) => r.email),
    usedUnsubscribeEmails: async () => (await all<{ email: string; used_at: string | null }>("email_unsubscribe_tokens", "email, used_at")).filter((r) => r.used_at).map((r) => r.email),
    newsletterUnsubscribedEmails: async () => (await all<{ email: string; unsubscribed_at: string | null; is_active: boolean | null }>("newsletter_subscribers", "email, unsubscribed_at, is_active")).filter((r) => r.unsubscribed_at || r.is_active === false).map((r) => r.email),
    emailPreferencesOffUserIds: async () => (await all<{ user_id: string; email_matches: boolean | null; email_messages: boolean | null; email_projects: boolean | null; email_opportunities: boolean | null }>(
      "notification_preferences", "user_id, email_matches, email_messages, email_projects, email_opportunities"))
      .filter((r) => r.email_matches === false || r.email_messages === false || r.email_projects === false || r.email_opportunities === false).map((r) => r.user_id),
  };
}

async function main() {
  const demo = flag("demo");
  const target = checkOutputPath(arg("out"), process.cwd());
  if (!target.ok) return fail(target.reason);
  if (existsSync(target.path) && !flag("force")) return fail("the output file already exists; refusing to overwrite (use --force, or choose another name).");
  const preset = arg("preset") ?? "minimum";
  if (preset !== "minimum" && preset !== "full") return fail("--preset must be minimum or full");
  const completionInput = arg("completion-input") ?? "credits";
  if (completionInput !== "credits" && completionInput !== "portfolio") return fail("--completion-input must be credits or portfolio");
  const era = arg("era-cutover");
  if (era !== undefined && !/^\d{4}-\d{2}-\d{2}$/.test(era)) return fail("--era-cutover must be YYYY-MM-DD");

  const base = DEFAULT_OPTIONS(demo ? DEMO_NOW : new Date());
  const opts: ExportOptions = {
    ...base, preset, completionInput, eraCutover: era, includeOptedOut: flag("include-opted-out"),
    thresholds: { dormantDays: num("dormant-days", base.thresholds.dormantDays), activeMinSignals: num("active-min-signals", base.thresholds.activeMinSignals), passportSignalPct: num("passport-signal-pct", base.thresholds.passportSignalPct) },
  };

  const { csv, summary } = await buildExport(demo ? demoSource() : liveSource(), opts);
  writeFileSync(target.path, csv, { flag: flag("force") ? "w" : "wx", mode: 0o600 });
  chmodSync(target.path, 0o600);
  writeFileSync(target.path.replace(/\.csv$/i, ".meta.json"), JSON.stringify({ ...summary, demo }, null, 2) + "\n", { flag: "w", mode: 0o600 });

  console.log(`export-users${demo ? " (DEMO: synthetic accounts)" : ""}: wrote ${summary.writtenRows} rows to the file you named (mode 600). Counts only below; no row is printed.`);
  console.log(JSON.stringify({ totalAccounts: summary.totalAccounts, writtenRows: summary.writtenRows, excludedOptedOut: summary.excludedOptedOut, bySegment: summary.bySegment, noProfile: summary.noProfile, noLastSignIn: summary.noLastSignIn, thresholds: summary.thresholds }, null, 2));
}

main().catch((e) => fail(e instanceof Error ? e.message : "unexpected failure"));
