// DRY RUN of the segment emails: a masked CSV, counts, and one rendered sample per draft. SENDS NOTHING. Read docs/product/SEGMENT_EMAILS.md.
//
//   npx tsx scripts/segment-emails-dry-run.ts --demo --out-dir ~/kretopia-exports/segments-demo      (fictional people, no network, no key)
//   SUPABASE_URL=...  SUPABASE_SERVICE_ROLE_KEY=...  npx tsx scripts/segment-emails-dry-run.ts --out-dir ~/kretopia-exports/segments
//
// It calls two read-only functions (fc_email_plan, the query the sender itself uses, and segment_email_counts). The output folder must be new and outside the
// repository; files are private (0600). It prints counts only. While a decision is still empty in the database it stops and says which.
import { existsSync, mkdirSync, writeFileSync } from "node:fs";
import { createRequire } from "node:module";
import { resolve } from "node:path";
import { createClient } from "@supabase/supabase-js";
import { createElement, type ComponentType } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { build } from "esbuild"; // comes with Vite
import { SEGMENT_TEMPLATES, demoPlans, insideRepo, maskedCsv, samplePage, summarize, type Plan } from "../src/lib/segmentEmails/dryRun";

const fail = (msg: string): never => { console.error(`segment-emails-dry-run: ${msg}`); process.exit(1); };
const arg = (name: string) => { const i = process.argv.indexOf(`--${name}`); return i >= 0 ? process.argv[i + 1] : undefined; };

async function livePlans(): Promise<{ plans: Plan[]; counts: unknown }> {
  const url = process.env.SUPABASE_URL, key = process.env.SUPABASE_SERVICE_ROLE_KEY;
  if (!url || !key) return fail("set SUPABASE_URL and SUPABASE_SERVICE_ROLE_KEY in the environment, or use --demo.");
  const db = createClient(url, key, { auth: { persistSession: false, autoRefreshToken: false } });
  const read = async (fn: "fc_email_plan" | "segment_email_counts", args: Record<string, unknown>) => {
    const { data, error } = await db.rpc(fn, args);
    if (error) throw new Error(`${fn} answered: ${error.message}`);
    return data;
  };
  const counts = await read("segment_email_counts", {});
  const plans: Plan[] = [];
  for (const t of SEGMENT_TEMPLATES) plans.push((await read("fc_email_plan", { p_template: t, p_limit: 2000 })) as Plan);
  return { plans, counts };
}

type TemplateModule = { template: { component: ComponentType<Record<string, unknown>>; subject: string; previewData: Record<string, unknown> } };

/** The real template files, bundled in memory: Deno's `npm:` names are pointed at the installed React and at the stand-in email components. */
async function samples(): Promise<Array<{ template: string; page: string }>> {
  const root = process.cwd(), require = createRequire(resolve(root, "package.json")), out = [];
  for (const t of SEGMENT_TEMPLATES) {
    const built = await build({
      entryPoints: [resolve(root, `supabase/functions/_shared/transactional-email-templates/${t}.tsx`)], bundle: true, write: false, platform: "node", format: "cjs", jsx: "transform", logLevel: "silent",
      plugins: [{ name: "deno-names", setup: (b) => {
        b.onResolve({ filter: /^npm:react@18/ }, () => ({ path: "react", external: true }));
        b.onResolve({ filter: /^react$/ }, () => ({ path: "react", external: true }));
        b.onResolve({ filter: /^npm:@react-email\/components@/ }, () => ({ path: resolve(root, "scripts/emailPreviewComponents.tsx") }));
      } }],
    });
    const mod = { exports: {} as TemplateModule };
    new Function("require", "module", "exports", built.outputFiles[0].text)(require, mod, mod.exports);
    const { template } = mod.exports;
    const html = renderToStaticMarkup(createElement(template.component, { ...template.previewData, unsubscribeUrl: "https://example.invalid/unsubscribe?token=sample" }));
    out.push({ template: t, page: samplePage(t, template.subject, html) });
  }
  return out;
}

async function main() {
  const demo = process.argv.includes("--demo");
  const out = arg("out-dir");
  if (!out || out.startsWith("--")) return fail("give --out-dir <new folder outside the repository>.");
  const dir = resolve(out);
  if (insideRepo(dir, process.cwd())) return fail("refusing to write inside the repository.");
  if (existsSync(dir)) return fail("that folder already exists; choose a new one, so no earlier dry run is mixed with this one.");

  // Everything is read and rendered first: a failure leaves no half-written folder.
  const { plans, counts } = demo ? { plans: demoPlans(), counts: null } : await livePlans();
  const csv = maskedCsv(plans), pages = await samples(), summary = summarize(plans);

  mkdirSync(dir, { recursive: true, mode: 0o700 });
  const save = (name: string, text: string) => writeFileSync(resolve(dir, name), text, { flag: "wx", mode: 0o600 });
  save("segments-masked.csv", csv);
  save("summary.json", JSON.stringify({ demo, sends_nothing: true, copy: "DRAFT, not approved", segment_counts: counts, templates: summary }, null, 2) + "\n");
  for (const p of pages) save(`sample-${p.template}.html`, p.page);

  console.log(`segment-emails-dry-run${demo ? " (DEMO: fictional people)" : ""}: nothing was sent. Wrote a masked CSV, summary.json and ${pages.length} samples to the folder you named.`);
  console.log(JSON.stringify(summary, null, 2));
}
main().catch((e) => fail(e instanceof Error ? e.message : "unexpected failure"));
