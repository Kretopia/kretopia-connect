// The segment emails' dry run, without any I/O: turns the database's own masked preview (fc_email_plan, the query the sender claims from) into one CSV and
// counts. It never sees a full address, and refuses to write anything that is not masked. Used by scripts/segment-emails-dry-run.ts.
import { isAbsolute, relative, resolve } from "node:path";

export const SEGMENT_TEMPLATES = ["segment-dormant-thrivein", "segment-dormant-kretopia", "segment-low-activity", "segment-active"] as const;
export type SegmentTemplate = (typeof SEGMENT_TEMPLATES)[number];

export interface PlanRow { email_masked: string | null; first_name: string | null; decision: string; reason: string | null }
export interface Plan {
  template: string;
  truncated: boolean;
  totals: { audience: number; would_send: number; over_daily_cap: number; daily_cap_left: number; excluded: Record<string, number> };
  rows: PlanRow[];
}

const MASKED = /^[^@]\*\*\*@[^@.]?\*\*\*(\.[^@.\s]+)?$/;
const cell = (v: string | number) => { const s = /^[=+\-@\t\r]/.test(String(v)) ? `'${v}` : String(v); return /[",\r\n]/.test(s) ? `"${s.replace(/"/g, '""')}"` : s; };

/** One line per person: no name, no id, no address. Throws on an address that is not masked, before a single line is returned. */
export function maskedCsv(plans: Plan[]): string {
  const lines = [["template", "row", "email_masked", "has_first_name", "decision", "reason"].join(",")];
  for (const p of plans) {
    p.rows.forEach((r, i) => {
      if (r.email_masked !== null && !MASKED.test(r.email_masked)) throw new Error(`${p.template}: the preview returned an address that is not masked; nothing was written`);
      lines.push([p.template, i + 1, r.email_masked ?? "", r.first_name ? "yes" : "no", r.decision, r.reason ?? ""].map(cell).join(","));
    });
  }
  return "\uFEFF" + lines.join("\r\n") + "\r\n";
}

/** Counts only. `would_send_today` is the exact number a real run would have to be approved with; it goes stale as soon as anything changes. */
export function summarize(plans: Plan[]) {
  return plans.map((p) => ({
    template: p.template, audience: p.totals.audience, would_send_today: p.totals.would_send, held_by_daily_cap: p.totals.over_daily_cap, excluded: p.totals.excluded, csv_truncated: p.truncated,
  }));
}

export function insideRepo(path: string, repoRoot: string): boolean {
  const rel = relative(resolve(repoRoot), resolve(path));
  return rel === "" || (rel !== ".." && !rel.startsWith("../") && !isAbsolute(rel));
}

/** The banner exists only in the sample files: it is not part of the email. */
export function samplePage(template: string, subject: string, html: string): string {
  return `<!doctype html><meta charset="utf-8"><meta name="viewport" content="width=device-width"><title>DRAFT ${template}</title>`
    + `<div style="font:13px/1.5 sans-serif;background:#F2C14E;color:#111;padding:10px 14px"><b>DRAFT for CEO and legal review. Not sent.</b> Template: ${template}. Subject: ${subject}. `
    + `Fictional name and link. Layout is approximate: a real mail client has not been checked.</div>${html}`;
}

const row = (email_masked: string | null, first_name: string | null, decision: string, reason: string | null = null): PlanRow => ({ email_masked, first_name, decision, reason });
/** Fictional previews for --demo and tests. */
export const demoPlans = (): Plan[] => [
  { template: "segment-dormant-thrivein", truncated: false, totals: { audience: 1, would_send: 0, over_daily_cap: 0, daily_cap_left: 30, excluded: { old_signup_not_confirmed: 1 } }, rows: [row("e***@d***.invalid", "Eve", "excluded", "old_signup_not_confirmed")] },
  { template: "segment-dormant-kretopia", truncated: false, totals: { audience: 1, would_send: 1, over_daily_cap: 0, daily_cap_left: 30, excluded: {} }, rows: [row("d***@d***.invalid", "Dov", "would_send")] },
  { template: "segment-low-activity", truncated: false, totals: { audience: 3, would_send: 1, over_daily_cap: 0, daily_cap_left: 30, excluded: { recently_emailed: 1, no_email: 1 } }, rows: [row("i***@d***.invalid", null, "would_send"), row("o***@d***.invalid", "Oli", "excluded", "recently_emailed"), row(null, "Cat", "excluded", "no_email")] },
  { template: "segment-active", truncated: false, totals: { audience: 2, would_send: 1, over_daily_cap: 0, daily_cap_left: 30, excluded: { suppressed: 1 } }, rows: [row("n***@d***.invalid", "Ned", "would_send"), row("a***@d***.invalid", "Ada", "excluded", "suppressed")] },
];
