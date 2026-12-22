// The dry-run header preview: same sender fields as the real sender, .invalid recipients, no network, and no claim about what only the provider knows.
import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";
import { previewBulkHeaders, renderPreview, visibleUnsubscribeUrl } from "../../../../supabase/functions/_shared/bulkHeaderPreview";
import type { BulkSenderEnv } from "../../../../supabase/functions/_shared/bulkSenderIdentity";

const BASE = { siteName: "Kretopia", fromDomain: "mail.example.invalid", senderDomain: "notify.mail.example.invalid", siteUrl: "https://site.example.invalid" };
const GOOD: BulkSenderEnv = { name: "Sample Founder", address: "founder@mail.example.invalid", replyTo: "inbox@mail.example.invalid" };
const TEMPLATES = [
  { name: "lifecycle-a", bulk: true }, { name: "lifecycle-b", bulk: true }, { name: "receipt", bulk: false }, { name: "founder-note", bulk: true, sender: "founder" as const },
];

describe("previewBulkHeaders", () => {
  const rows = previewBulkHeaders(TEMPLATES, GOOD, BASE, { gateOn: true });
  it("lists bulk templates only, to .invalid recipients that cannot exist", () => {
    expect(rows.map((r) => r.template)).toEqual(["lifecycle-a", "lifecycle-b", "founder-note"]);
    for (const r of rows) expect(r.to).toMatch(/^preview-\d+@recipient\.invalid$/);
  });
  it("shows the historical sender for a lifecycle template and the configured identity for a founder template", () => {
    expect(rows[0]).toMatchObject({ from: "Kretopia <noreply@mail.example.invalid>", senderDomain: "notify.mail.example.invalid" });
    expect(rows[0].replyTo).toBeUndefined();
    expect(rows[2]).toMatchObject({ from: "Sample Founder <founder@mail.example.invalid>", replyTo: "inbox@mail.example.invalid" });
  });
  it("shows a founder template as REFUSED when the identity is missing or invalid, or the gate is off, never with a made-up sender", () => {
    expect(previewBulkHeaders(TEMPLATES, {}, BASE, { gateOn: true })[2]).toMatchObject({ refused: "bulk_sender_not_configured" });
    expect(previewBulkHeaders(TEMPLATES, { ...GOOD, address: "a@gmail.com" }, BASE, { gateOn: true })[2]).toMatchObject({ refused: "bulk_sender_address_free_mail" });
    const off = previewBulkHeaders(TEMPLATES, GOOD, BASE, { gateOn: false })[2];
    expect(off).toMatchObject({ refused: "bulk_gate_required" });
    expect(off.from).toBeUndefined();
    // lifecycle templates are unaffected by the gate being off
    expect(previewBulkHeaders(TEMPLATES, {}, BASE, { gateOn: false })[0].from).toBe("Kretopia <noreply@mail.example.invalid>");
  });
  it("can add one simulated founder row so the identity can be checked before any template uses it", () => {
    const sim = previewBulkHeaders([{ name: "lifecycle-a", bulk: true }], GOOD, BASE, { gateOn: true, simulateFounder: true });
    expect(sim).toHaveLength(2);
    expect(sim[1]).toMatchObject({ simulated: true, from: "Sample Founder <founder@mail.example.invalid>", replyTo: "inbox@mail.example.invalid" });
  });
  it("never claims the provider's headers work: they are labelled expected and unverified", () => {
    for (const r of rows) {
      expect(r.listUnsubscribe).toMatch(/^EXPECTED, UNVERIFIED/);
      expect(r.listUnsubscribePost).toMatch(/^EXPECTED, UNVERIFIED.*List-Unsubscribe=One-Click/);
    }
    expect(renderPreview(rows)).not.toMatch(/\bverified:|✔|\bpassed\b|\bworks\b/i);
  });
  it("the visible link is built exactly as the sender builds it", () => {
    expect(visibleUnsubscribeUrl("https://www.kretopia.com", "abc")).toBe("https://www.kretopia.com/unsubscribe?token=abc");
    expect(readFileSync("supabase/functions/send-transactional-email/index.ts", "utf8")).toContain("unsubscribeUrl: `https://www.kretopia.com/unsubscribe?token=${unsubscribeToken}`");
    expect(rows[0].visibleUnsubscribe).toBe("https://site.example.invalid/unsubscribe?token=<TOKEN>");
  });
  it("renders a plain-text report that says it is a dry run", () => {
    const text = renderPreview(rows);
    expect(text.split("\n")[0]).toMatch(/^DRY RUN: nothing is sent, no network, no database/);
    expect(text).toContain("From: Sample Founder <founder@mail.example.invalid>");
    expect(text).toContain("Reply-To: inbox@mail.example.invalid");
    expect(renderPreview(previewBulkHeaders(TEMPLATES, {}, BASE, { gateOn: true }))).toContain("REFUSED (fails closed): bulk_sender_not_configured");
  });
});

describe("the preview cannot reach anything", () => {
  it("neither the module nor the script imports a network, database or runtime client", () => {
    for (const p of ["supabase/functions/_shared/bulkHeaderPreview.ts", "scripts/preview-bulk-headers.ts"]) {
      const src = readFileSync(p, "utf8").replace(/\/\/.*$/gm, ""); // comments may name what the code avoids
      expect(src, p).not.toMatch(/\bfetch\(|createClient|XMLHttpRequest|node:https?|node:net|WebSocket|Deno\.|sendLovableEmail|@supabase|supabase\.(from|rpc|functions)/);
    }
  });
});
