// Dry run: prints the headers each bulk template would be sent with. No network, no database, nothing sent.
//   npx tsx scripts/preview-bulk-headers.ts            (reads BULK_SENDER_NAME, BULK_SENDER_ADDRESS, BULK_REPLY_TO, BULK_EMAIL_GATE, EMAIL_FROM_DOMAIN, EMAIL_SENDER_DOMAIN from the environment)
// Use .invalid or throwaway values when trying it; never paste a real person's address into a shell history you do not control.
import { readdirSync, readFileSync } from "node:fs";
import { join } from "node:path";
import { previewBulkHeaders, renderPreview } from "../supabase/functions/_shared/bulkHeaderPreview";
import { readBulkSenderEnv } from "../supabase/functions/_shared/bulkSenderIdentity";

const dir = join(process.cwd(), "supabase/functions/_shared/transactional-email-templates");
const templates = readdirSync(dir).filter((f) => f.endsWith(".tsx")).map((f) => {
  const src = readFileSync(join(dir, f), "utf8");
  return { name: f.replace(/\.tsx$/, ""), bulk: /\n\s*bulk: true,/.test(src), sender: /\n\s*sender: 'founder',/.test(src) ? ("founder" as const) : undefined };
});
const env = readBulkSenderEnv((k) => process.env[k]);
const base = {
  siteName: "Kretopia",
  fromDomain: process.env.EMAIL_FROM_DOMAIN || "kretopia.com",
  senderDomain: process.env.EMAIL_SENDER_DOMAIN || "notify.kretopia.com",
  siteUrl: "https://www.kretopia.com",
};
console.log(renderPreview(previewBulkHeaders(templates, env, base, { gateOn: process.env.BULK_EMAIL_GATE === "on", simulateFounder: true })));
