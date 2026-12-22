// The three segment messages (four drafts): refused by both senders while they are drafts, wired to the one shared audience query, honest about why the person
// gets them, and a dry run that writes only masked rows. The audience itself is tested on a real Postgres: scripts/test-segment-email-sql.sh.
import { spawnSync } from "node:child_process";
import { existsSync, mkdtempSync, readdirSync, readFileSync, statSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it } from "vitest";
import {
  CAMPAIGN_TEMPLATES, DRAFT_TEMPLATES, FC_TEMPLATES, SEGMENT_TEMPLATES, confirmPhrase, parseCampaignRequest, runCampaign, type CampaignDeps,
} from "../../../../supabase/functions/_shared/fcEmailCampaign";
import { SEGMENT_TEMPLATES as DRY_RUN_TEMPLATES, demoPlans, insideRepo, maskedCsv, samplePage, summarize } from "@/lib/segmentEmails/dryRun";

const read = (p: string) => readFileSync(p, "utf8");
const TPL = "supabase/functions/_shared/transactional-email-templates";
const SQL = read("supabase/migrations/20261222140000_segment_email_audience.sql");
const declaredDrafts = readdirSync(TPL).filter((f) => f.endsWith(".tsx") && /\n\s*draft: true,/.test(read(`${TPL}/${f}`))).map((f) => f.replace(/\.tsx$/, "")).sort();
const URL_ = "https://example.invalid/unsubscribe?token=abc";
const load = async (name: string) => (await import(`../../../../supabase/functions/_shared/transactional-email-templates/${name}.tsx`)).template;
const text = (html: string) => html.replace(/<[^>]+>/g, " ").replace(/&#x27;/g, "'").replace(/\s+/g, " ");

function deps(planError?: string) {
  const calls: string[] = []; const sent: string[] = [];
  const d: CampaignDeps = {
    sendEnabled: true,
    rpc: async (fn, args) => { calls.push(fn); return planError ? { data: null, error: { message: planError } } : { data: fn === "fc_email_plan" ? { template: args.p_template } : { rows: [{ user_id: "u1", email: "a@x.invalid", first_name: null }] }, error: null }; },
    sendOne: async (i) => { sent.push(i.template); return { queued: true }; },
  };
  return { d, calls, sent };
}

describe("a draft is never sent", () => {
  it("the four segment texts are the drafts, on the templates and in the campaign command alike", () => {
    expect(declaredDrafts).toEqual([...SEGMENT_TEMPLATES].sort());
    expect([...DRAFT_TEMPLATES].sort()).toEqual(declaredDrafts);
    expect([...DRY_RUN_TEMPLATES]).toEqual([...SEGMENT_TEMPLATES]);
    for (const t of FC_TEMPLATES) expect(DRAFT_TEMPLATES).not.toContain(t);
  });
  it("the campaign command refuses it even with every switch on and the right phrase, and touches nothing", async () => {
    for (const template of SEGMENT_TEMPLATES) {
      const h = deps();
      const r = await runCampaign(h.d, { mode: "send", template, expected: 1, confirm: confirmPhrase(template, 1) });
      expect([r.status, r.body.error]).toEqual([403, "template_is_draft"]);
      expect(h.calls).toEqual([]);
      expect(h.sent).toEqual([]);
    }
  });
  it("the transactional sender refuses it before it reads the database, renders or queues", () => {
    const src = read("supabase/functions/send-transactional-email/index.ts");
    const at = src.indexOf("if (template.draft === true) {");
    expect(at).toBeGreaterThan(src.indexOf("const template = TEMPLATES[templateName]"));
    expect(src.slice(at, at + 260)).toMatch(/return new Response\(JSON\.stringify\(\{ error: 'template_is_draft' \}\), \{ status: 403/);
    for (const later of ["Check suppression list", "await renderAsync(", "rpc('enqueue_email'"]) expect(at).toBeLessThan(src.indexOf(later));
  });
  it("nothing else in the app or the functions names them, so nothing can ask for them", () => {
    const hits: string[] = [];
    for (const root of ["supabase/functions", "src"]) for (const f of readdirSync(root, { recursive: true, encoding: "utf8" })) {
      if (!/\.(ts|tsx)$/.test(f) || /segmentEmails|fcEmailCampaign\.ts$|transactional-email-templates\/(registry|segment-)/.test(f)) continue;
      if (/segment-(dormant|low-activity|active)/.test(read(`${root}/${f}`))) hits.push(f);
    }
    expect(hits).toEqual([]);
  });
});

describe("wired to the shared audience", () => {
  it("a dry run asks the same preview the sender claims from, and writes nothing", async () => {
    for (const template of SEGMENT_TEMPLATES) {
      expect(parseCampaignRequest({ template })).toEqual({ ok: true, req: { mode: "dry_run", template, limit: 2000 } });
      const h = deps();
      expect((await runCampaign(h.d, { mode: "dry_run", template, limit: 5 })).body.sends_nothing).toBe(true);
      expect(h.calls).toEqual(["fc_email_plan"]);
    }
  });
  it("says which decision is still empty instead of a vague failure", async () => {
    const h = deps("segment_not_configured: active_passport_pct, dormant_days still empty in segment_email_policy()");
    const r = await runCampaign(h.d, { mode: "dry_run", template: "segment-active", limit: 5 });
    expect([r.status, r.body.error]).toEqual([409, "segment_not_configured"]);
    expect(String(r.body.detail)).toContain("dormant_days");
  });
  it("the SQL policy knows exactly the campaign's templates, and ships every decision empty", () => {
    const list = SQL.match(/'templates', jsonb_build_array\(([^)]*)\)/)![1];
    expect([...list.matchAll(/'([^']+)'/g)].map((m) => m[1])).toEqual([...CAMPAIGN_TEMPLATES]);
    const policy = SQL.slice(SQL.indexOf("function public.segment_email_policy()"), SQL.indexOf("revoke all on function public.segment_email_policy()"));
    for (const k of ["dormant_days", "low_passport_pct", "active_passport_pct", "thrivein_cutover", "thrivein_signup_allows_email"]) expect(policy).toMatch(new RegExp(`'${k}', null`));
  });
  it("the older templates' rules in the shared query are the original ones, line for line", () => {
    const fn = (sql: string) => { const s = sql.slice(sql.indexOf("create or replace function public.fc__email_audience(")); return s.slice(0, s.indexOf("\nend $$;")).split("\n"); };
    const now = fn(SQL);
    const gone = fn(read("supabase/migrations/20261216100000_founding_circle_email_sender.sql")).filter((l) => !now.includes(l));
    // Only these lines were extended (a join, the onboarding exception for segments, and the case wrapped around the two older branches).
    const allowed = ["with audience as (", "nullif(split_part(", "from public.profiles p join auth.users", "where p.onboarding_completed is true", "and case p_template", "end"];
    expect(gone).toHaveLength(allowed.length);
    gone.forEach((l, i) => expect(l.trim().startsWith(allowed[i]), l).toBe(true));
  });
});

describe("the texts", () => {
  it.each([...SEGMENT_TEMPLATES])("%s says why the person gets it, shows a working unsubscribe, and is marked as a draft from the founder", async (name) => {
    const t = await load(name);
    const html = renderToStaticMarkup(<t.component name="Dee" unsubscribeUrl={URL_} />);
    expect(text(html)).toContain("Why you are getting this:");
    expect(html).toMatch(/<a[^>]*href="https:\/\/example\.invalid\/unsubscribe\?token=abc"[^>]*>\s*Unsubscribe/);
    expect([t.draft, t.bulk, t.sender]).toEqual([true, true, "founder"]);
    expect(t.displayName).toMatch(/DRAFT for CEO and legal review/);
    const plain = text(renderToStaticMarkup(<t.component unsubscribeUrl={URL_} />));
    expect(plain).not.toMatch(/undefined|null|Dee/);
    expect(plain).not.toMatch(/\d+\s*(%|people|creators|members|days)|founding circle|limited|last chance|—/i); // no figure, no pressure, no unannounced programme
  });
  it("only the ThriveIN-era text names ThriveIN; it says where the account comes from and stays the shortest of the dormant pair", async () => {
    const words = async (n: string) => text(renderToStaticMarkup(<>{[(await load(n)).component].map((C) => <C key="x" name="Dee" unsubscribeUrl={URL_} />)}</>));
    const thrivein = await words("segment-dormant-thrivein");
    expect(thrivein).toContain("You created an account on ThriveIN.");
    expect(thrivein).toContain("used to create a ThriveIN account");
    for (const n of SEGMENT_TEMPLATES.filter((x) => x !== "segment-dormant-thrivein")) expect(await words(n)).not.toMatch(/thrivein/i);
    expect(thrivein.length).toBeLessThan((await words("segment-dormant-kretopia")).length);
  });
});

describe("the dry run", () => {
  it("one masked line per person: no name, no address", () => {
    const csv = maskedCsv(demoPlans());
    expect(csv.trim().split("\r\n")).toHaveLength(1 + 7);
    expect(csv).not.toMatch(/Eve|Dov|Oli|Ned|Ada|Cat/);
    expect(csv).toContain("segment-low-activity,3,,yes,excluded,no_email");
  });
  it("refuses to write anything if one address is not masked", () => {
    for (const bad of ["ada@demo.invalid", "a***@demo.invalid", "ada***@d***.invalid"]) {
      const plans = demoPlans(); plans[3].rows[0].email_masked = bad;
      expect(() => maskedCsv(plans), bad).toThrow(/not masked/);
    }
  });
  it("neutralises a cell a spreadsheet would run", () => {
    const plans = demoPlans(); plans[1].rows[0].email_masked = "=***@d***.invalid";
    expect(maskedCsv(plans)).toContain(",'=***@d***.invalid,");
  });
  it("the counts are the database's own", () => {
    expect(summarize(demoPlans()).map((s) => [s.template, s.audience, s.would_send_today])).toEqual([["segment-dormant-thrivein", 1, 0], ["segment-dormant-kretopia", 1, 1], ["segment-low-activity", 3, 1], ["segment-active", 2, 1]]);
  });
  it("knows what is inside the repository", () => {
    for (const p of ["/w/repo", "/w/repo/x", "/w/repo/../repo/x", "/w/repo/..x"]) expect(insideRepo(p, "/w/repo"), p).toBe(true);
    for (const p of ["/w/repo-out", "/w", "/home/x"]) expect(insideRepo(p, "/w/repo"), p).toBe(false);
    expect(samplePage("t", "s", "<p>x</p>")).toMatch(/DRAFT for CEO and legal review\. Not sent\./);
  });
  it("the script only calls two read-only functions and never logs a row, a key or an address", () => {
    const code = read("scripts/segment-emails-dry-run.ts").replace(/^\s*\/\/.*$/gm, "");
    expect([...new Set([...code.matchAll(/read\("(\w+)"/g)].map((m) => m[1]))].sort()).toEqual(["fc_email_plan", "segment_email_counts"]);
    expect(code).not.toMatch(/\.(from|insert|update|delete|upsert)\(|functions\.invoke|fetch\(|mode: "send"/);
    const logs = [...code.matchAll(/console\.\w+\((.*)\);/g)].map((m) => m[1]).join("\n");
    expect(logs).not.toMatch(/\bcsv\b|\bplans\b|\bkey\b|counts\b/);
  });
  it("RUNNING it: private files outside the repository, counts on screen, and no second run into the same folder", () => {
    const run = (...a: string[]) => spawnSync("npx", ["tsx", "scripts/segment-emails-dry-run.ts", ...a], { encoding: "utf8", env: { ...process.env, SUPABASE_URL: "", SUPABASE_SERVICE_ROLE_KEY: "" } });
    const dir = join(mkdtempSync(join(tmpdir(), "seg-dry-")), "out");
    const first = run("--demo", "--out-dir", dir);
    expect(first.status, first.stderr).toBe(0);
    expect(readdirSync(dir).sort()).toEqual([...SEGMENT_TEMPLATES.map((t) => `sample-${t}.html`), "segments-masked.csv", "summary.json"].sort());
    for (const f of readdirSync(dir)) expect(statSync(join(dir, f)).mode & 0o777, f).toBe(0o600);
    expect(first.stdout).not.toMatch(/@/);
    expect(read(join(dir, "sample-segment-active.html"))).toMatch(/DRAFT for CEO and legal review/);
    expect(run("--demo", "--out-dir", dir).stderr).toMatch(/already exists/);
    expect(run("--demo", "--out-dir", "zz-seg").stderr).toMatch(/inside the repository/);
    expect(existsSync("zz-seg")).toBe(false);
    expect(run("--out-dir", `${dir}-live`).stderr).toMatch(/SUPABASE_SERVICE_ROLE_KEY/);
    expect(existsSync(`${dir}-live`)).toBe(false);
  }, 60_000);
});
