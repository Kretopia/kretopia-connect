// Renders the emails prepared for the Founding Circle pilot to a folder, for review. SENDS NOTHING and talks to no server.
//
//   npx vite-node --config vitest.config.ts scripts/render-founding-circle-emails.tsx <out-dir> [dry-run.json]
//
// Output: one .html and one .txt per email (with a first name, and without), the personal invitation draft as .txt, and, when a saved
// fc_email_dry_run result is given, the same dry-run CSV the console exports (masked addresses only).
//
// The HTML uses plain stand-ins for the react-email components (vitest.config.ts aliases them), so it shows the words, order and links, NOT the final
// look. For the real rendering, call the deployed preview-transactional-email function.
import { mkdirSync, readFileSync, writeFileSync } from "node:fs";
import { join, resolve } from "node:path";
import { renderToStaticMarkup } from "react-dom/server";
import { emailDryRunToCsv, type EmailDryRun } from "../src/lib/foundingCircle/console";
import { renderInvitationDraft } from "../src/lib/foundingCircle/invitationDraft";
import { NUMBERS } from "../src/content/foundingCircle";

const NAMES = ["fc-update-passport", "fc-request-cosign"] as const;
const out = resolve(process.argv[2] ?? "email-previews");
const dryRunPath = process.argv[3];
mkdirSync(out, { recursive: true });

const toText = (html: string) => html.replace(/<a [^>]*href="([^"]+)"[^>]*>([^<]*)<\/a>/g, "$2 ($1)").replace(/<br\s*\/?>/g, "\n").replace(/<\/(div|p)>/g, "\n").replace(/<[^>]+>/g, "").replace(/&amp;/g, "&").replace(/&#x27;|&#39;/g, "'").replace(/\n{3,}/g, "\n\n").trim();

const written: string[] = [];
for (const name of NAMES) {
  const { template } = await import(`../supabase/functions/_shared/transactional-email-templates/${name}.tsx`);
  for (const [label, data] of [["with-name", { name: "Jane", unsubscribeUrl: "https://example.invalid/unsubscribe?token=SAMPLE" }], ["without-name", { name: null, unsubscribeUrl: "https://example.invalid/unsubscribe?token=SAMPLE" }]] as const) {
    const html = renderToStaticMarkup(<template.component {...data} />);
    writeFileSync(join(out, `${name}.${label}.html`), `<!doctype html><meta charset="utf-8"><title>${template.subject}</title><p><b>Subject:</b> ${template.subject}</p><hr>${html}`);
    writeFileSync(join(out, `${name}.${label}.txt`), `Subject: ${template.subject}\n\n${toText(html)}\n`);
    written.push(`${name}.${label}`);
  }
}
const draft = renderInvitationDraft({ name: "Jane Doe", hours: NUMBERS.acceptWindowHours, days: NUMBERS.challengeDays, acceptBy: "2026-12-12T09:00:00Z", link: "https://www.kretopia.com/founding-circle/invitation" });
writeFileSync(join(out, "personal-invitation.draft.txt"), `Subject: ${draft.subject}\n\n${draft.body}\n`);
written.push("personal-invitation.draft");
if (dryRunPath) {
  const csv = emailDryRunToCsv(JSON.parse(readFileSync(resolve(dryRunPath), "utf8")) as EmailDryRun, new Date());
  writeFileSync(join(out, "dry-run.csv"), csv);
  written.push("dry-run.csv");
}
console.log(`Wrote ${written.length} files to ${out}:\n${written.map((w) => `  ${w}`).join("\n")}\nNothing was sent.`);
