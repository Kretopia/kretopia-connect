// A dry run of the message headers a bulk template would be sent with. Pure: no network, no database, no Deno. It builds the SAME sender fields the sender
// uses (senderFieldsFor) so the preview cannot drift from what is sent, and it labels honestly what only the email provider can know.
import { senderFieldsFor, type BulkSenderEnv, type SenderRefusal } from "./bulkSenderIdentity";

export interface PreviewTemplate { name: string; bulk: boolean; sender?: "founder" }
export interface PreviewBase { siteName: string; fromDomain: string; senderDomain: string; siteUrl: string }

export interface HeaderPreview {
  template: string;
  simulated: boolean;
  to: string;
  refused?: SenderRefusal | "bulk_gate_required";
  from?: string;
  replyTo?: string;
  senderDomain: string;
  /** The link the email body shows, built exactly as the sender builds it. */
  visibleUnsubscribe: string;
  /** Only the email provider writes these, from the unsubscribe token we hand it. Never claimed as working until a real message's headers are read. */
  listUnsubscribe: string;
  listUnsubscribePost: string;
}

const PROVIDER_LIST_UNSUBSCRIBE = "EXPECTED, UNVERIFIED: written by the email provider from our unsubscribe token (exact URL not knowable offline)";
const PROVIDER_LIST_UNSUBSCRIBE_POST = "EXPECTED, UNVERIFIED: List-Unsubscribe=One-Click (RFC 8058), written by the email provider";

/** What the sender puts in the body for a token. Kept next to the preview and checked against the sender's source by a test. */
export const visibleUnsubscribeUrl = (siteUrl: string, token: string) => `${siteUrl}/unsubscribe?token=${token}`;

/**
 * One row per bulk template (recipients are `.invalid` addresses that cannot exist), plus, when `simulateFounder` is set, one extra row showing what a
 * template that declares `sender: 'founder'` would be sent with under the given configuration. `gateOn` mirrors BULK_EMAIL_GATE: a founder template is
 * refused while it is off.
 */
export function previewBulkHeaders(
  templates: PreviewTemplate[],
  env: BulkSenderEnv,
  base: PreviewBase,
  opts: { gateOn: boolean; simulateFounder?: boolean },
): HeaderPreview[] {
  const rows: Array<PreviewTemplate & { simulated: boolean }> = templates.filter((t) => t.bulk).map((t) => ({ ...t, simulated: false }));
  if (opts.simulateFounder) rows.push({ name: "(simulated) a template with sender: 'founder'", bulk: true, sender: "founder", simulated: true });
  return rows.map((t, i): HeaderPreview => {
    const common = {
      template: t.name, simulated: t.simulated, to: `preview-${i + 1}@recipient.invalid`, senderDomain: base.senderDomain,
      visibleUnsubscribe: visibleUnsubscribeUrl(base.siteUrl, "<TOKEN>"), listUnsubscribe: PROVIDER_LIST_UNSUBSCRIBE, listUnsubscribePost: PROVIDER_LIST_UNSUBSCRIBE_POST,
    };
    if (t.sender === "founder" && !opts.gateOn) return { ...common, refused: "bulk_gate_required" };
    const r = senderFieldsFor(t.sender, env, base);
    if (!r.ok) return { ...common, refused: r.reason };
    return { ...common, from: r.fields.from, ...(r.fields.reply_to ? { replyTo: r.fields.reply_to } : {}) };
  });
}

/** Plain-text rendering for the terminal. */
export function renderPreview(rows: HeaderPreview[]): string {
  const out = ["DRY RUN: nothing is sent, no network, no database. Recipients are .invalid addresses.", ""];
  for (const r of rows) {
    out.push(`# ${r.template}${r.simulated ? "" : " (bulk)"}`);
    out.push(`To: ${r.to}`);
    if (r.refused) out.push(`REFUSED (fails closed): ${r.refused}`);
    else { out.push(`From: ${r.from}`); out.push(`Reply-To: ${r.replyTo ?? "(none: replies go to From)"}`); }
    out.push(`Sender domain: ${r.senderDomain}`);
    out.push(`List-Unsubscribe: ${r.listUnsubscribe}`);
    out.push(`List-Unsubscribe-Post: ${r.listUnsubscribePost}`);
    out.push(`Visible link in the body: ${r.visibleUnsubscribe}`);
    out.push("");
  }
  return out.join("\n");
}
