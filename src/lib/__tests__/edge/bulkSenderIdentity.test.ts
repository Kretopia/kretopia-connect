// Who a bulk email comes from. No default exists anywhere: unset or invalid means the message is not sent. Only templates that declare
// `sender: 'founder'` are affected; every other template keeps its historical sender line character for character. Fictional .invalid addresses only.
import { readdirSync, readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";
import { FREE_MAIL_DOMAINS, readBulkSenderEnv, senderFieldsFor, type BulkSenderEnv } from "../../../../supabase/functions/_shared/bulkSenderIdentity";

const read = (p: string) => readFileSync(p, "utf8");
const BASE = { siteName: "Kretopia", fromDomain: "mail.example.invalid" };
const GOOD: BulkSenderEnv = { name: "Sample Founder", address: "founder@mail.example.invalid", replyTo: "inbox@mail.example.invalid" };
const founder = (env: BulkSenderEnv, base = BASE) => senderFieldsFor("founder", env, base);
const reason = (env: BulkSenderEnv, base = BASE) => { const r = founder(env, base); return r.ok ? "ok" : r.reason; };

describe("a template that does not declare the founder sender", () => {
  it("gets the historical line, exactly, whatever the configuration holds", () => {
    const historical = { ok: true, fields: { from: "Kretopia <noreply@mail.example.invalid>" } };
    expect(senderFieldsFor(undefined, {}, BASE)).toEqual(historical);
    expect(senderFieldsFor(undefined, GOOD, BASE)).toEqual(historical);
    expect(senderFieldsFor(undefined, { name: "<script>", address: "garbage", replyTo: "x" }, BASE)).toEqual(historical);
    expect("reply_to" in (senderFieldsFor(undefined, GOOD, BASE) as { fields: object }).fields).toBe(false);
  });
});

describe("the founder sender fails closed", () => {
  it("is refused when anything is unset, empty or blank, and no default fills the gap", () => {
    expect(reason({})).toBe("bulk_sender_not_configured");
    for (const k of ["name", "address", "replyTo"] as const) {
      for (const v of [undefined, null, "", "   "]) expect(reason({ ...GOOD, [k]: v })).toBe("bulk_sender_not_configured");
    }
  });
  it("is accepted when all three are valid, with the address lower-cased and the Reply-To set", () => {
    expect(founder(GOOD)).toEqual({ ok: true, fields: { from: "Sample Founder <founder@mail.example.invalid>", reply_to: "inbox@mail.example.invalid" } });
    expect(founder({ ...GOOD, address: "  Founder@MAIL.Example.Invalid ", replyTo: "Inbox@Mail.Example.Invalid" })).toEqual({ ok: true, fields: { from: "Sample Founder <founder@mail.example.invalid>", reply_to: "inbox@mail.example.invalid" } });
  });
});

describe("the display name", () => {
  it("rejects anything that could close the name, start an address or add a header", () => {
    for (const name of ["A<B", "A>B", "Evil<i>", "A <b@c.invalid>", 'Say "hi"', "A, B", "A; B", "A\r\nBcc: x@y.invalid", "A\nB", "A\\B", "A:B", "A@B", " ", "-Leading", "x".repeat(81)]) {
      expect(reason({ ...GOOD, name }), JSON.stringify(name)).toBe(name.trim() === "" ? "bulk_sender_not_configured" : "bulk_sender_name_invalid");
    }
  });
  it("accepts ordinary names, including accents and an apostrophe", () => {
    for (const name of ["Ethan from Kretopia", "Zoë O'Neil", "A", "Élodie & Co", "x".repeat(80)]) expect(reason({ ...GOOD, name }), name).toBe("ok");
  });
});

describe("the From address", () => {
  it("must be one plain address", () => {
    for (const address of ["no-at-sign", "a@@mail.example.invalid", "a b@mail.example.invalid", "Name <a@mail.example.invalid>", "a@mail.example.invalid, b@mail.example.invalid", "a@mail.example.invalid\r\nBcc: x@y.invalid", "@mail.example.invalid", "a@", "a@mail", ".a@mail.example.invalid"]) {
      expect(reason({ ...GOOD, address }), JSON.stringify(address)).toBe("bulk_sender_address_invalid");
    }
  });
  it("must be on the sending domain this backend is configured for: not another domain, not a subdomain, not a look-alike", () => {
    for (const address of ["a@other.example.invalid", "a@notify.mail.example.invalid", "a@mail.example.invalid.evil.invalid", "a@xmail.example.invalid", "a@example.invalid"]) {
      expect(reason({ ...GOOD, address }), address).toBe("bulk_sender_address_domain_mismatch");
    }
    expect(reason({ ...GOOD, address: "a@MAIL.EXAMPLE.INVALID" })).toBe("ok");
    expect(reason(GOOD, { ...BASE, fromDomain: "other.example.invalid" })).toBe("bulk_sender_address_domain_mismatch");
  });
  it("is refused on a free-mail domain even if that were the configured domain", () => {
    expect(reason({ name: "Sample Founder", address: "a@gmail.com", replyTo: "b@gmail.com" }, { ...BASE, fromDomain: "gmail.com" })).toBe("bulk_sender_address_free_mail");
    for (const d of FREE_MAIL_DOMAINS) expect(reason({ ...GOOD, address: `a@${d}` }, { ...BASE, fromDomain: d }), d).toBe("bulk_sender_address_free_mail");
    expect(FREE_MAIL_DOMAINS).toEqual(expect.arrayContaining(["gmail.com", "outlook.com", "hotmail.com", "yahoo.com", "icloud.com", "proton.me"]));
  });
  it("cannot be a no-reply or system mailbox, because the point is that replies are read", () => {
    for (const local of ["noreply", "no-reply", "no_reply", "donotreply", "do-not-reply", "postmaster", "mailer-daemon", "bounces"]) {
      expect(reason({ ...GOOD, address: `${local}@mail.example.invalid` }), local).toBe("bulk_sender_address_no_reply");
    }
  });
});

describe("the Reply-To", () => {
  it("is held to the same rules, with its own reasons, so a typo cannot send replies elsewhere", () => {
    expect(reason({ ...GOOD, replyTo: "nope" })).toBe("bulk_reply_to_invalid");
    expect(reason({ ...GOOD, replyTo: "a@other.example.invalid" })).toBe("bulk_reply_to_domain_mismatch");
    expect(reason({ ...GOOD, replyTo: "noreply@mail.example.invalid" })).toBe("bulk_reply_to_no_reply");
    expect(reason({ ...GOOD, replyTo: "a@gmail.com" })).toBe("bulk_reply_to_free_mail");
  });
  it("is always present in the result for a founder message (replies must land somewhere)", () => {
    const r = founder(GOOD);
    expect(r.ok && r.fields.reply_to).toBe("inbox@mail.example.invalid");
  });
});

describe("reading the secrets", () => {
  it("maps the three secret names, and nothing else", () => {
    const seen: string[] = [];
    const env = readBulkSenderEnv((k) => { seen.push(k); return `v-${k}`; });
    expect(seen.sort()).toEqual(["BULK_REPLY_TO", "BULK_SENDER_ADDRESS", "BULK_SENDER_NAME"]);
    expect(env).toEqual({ name: "v-BULK_SENDER_NAME", address: "v-BULK_SENDER_ADDRESS", replyTo: "v-BULK_REPLY_TO" });
  });
});

describe("wired into the sender and the dispatcher", () => {
  const sender = read("supabase/functions/send-transactional-email/index.ts");
  const dispatcher = read("supabase/functions/process-email-queue/index.ts");
  const TPL = "supabase/functions/_shared/transactional-email-templates";
  const files = readdirSync(TPL).filter((f) => f.endsWith(".tsx"));

  it("the sender builds From and Reply-To only through senderFieldsFor, and no longer hard-codes the line", () => {
    expect(sender).toContain("senderFieldsFor(template.sender, readBulkSenderEnv(");
    expect(sender).toContain("from: senderResult.fields.from,");
    expect(sender).toContain("...(senderResult.fields.reply_to ? { reply_to: senderResult.fields.reply_to } : {})");
    expect(sender).not.toContain("from: `${SITE_NAME} <noreply@${FROM_DOMAIN}>`");
  });
  it("a founder template is refused unless it is bulk AND the gate is on, and a bad identity is refused before anything is queued", () => {
    expect(sender).toContain("template.sender === 'founder' && !(template.bulk === true && bulkGateOn)");
    const at = (s: string) => sender.indexOf(s);
    expect(at("senderFieldsFor(template.sender")).toBeGreaterThan(at("checkBulkGate("));
    expect(at("if (!senderResult.ok) return await refuseSender")).toBeGreaterThan(-1);
    expect(at("if (!senderResult.ok) return await refuseSender")).toBeLessThan(at("rpc('enqueue_email'"));
    expect(at("if (!senderResult.ok) return await refuseSender")).toBeLessThan(at("await renderAsync("));
  });
  it("the dispatcher forwards a Reply-To only when the message carries one", () => {
    expect(dispatcher).toContain("...(typeof payload.reply_to === 'string' && payload.reply_to ? { reply_to: payload.reply_to } : {}),");
  });
  it("only a bulk template may declare the founder sender; transactional templates never do", () => {
    for (const f of files) {
      const src = read(`${TPL}/${f}`);
      if (/\n\s*sender: 'founder',/.test(src)) expect(/\n\s*bulk: true,/.test(src), `${f} declares sender founder but is not bulk`).toBe(true);
    }
  });
  it("the lifecycle bulk templates listed in bulk_email_policy() keep their sender (none declares the founder)", () => {
    const sql = read("supabase/migrations/20261222100000_bulk_email_safeguards.sql");
    const list = [...(sql.match(/'bulk_templates',\s*jsonb_build_array\(([^)]*)\)/)?.[1] ?? "").matchAll(/'([^']+)'/g)].map((m) => m[1]);
    expect(list).toHaveLength(5);
    for (const n of list) expect(read(`${TPL}/${n}.tsx`), n).not.toMatch(/sender:/);
  });
  it("no real address is written in the sender code (the identity is configuration, not source)", () => {
    for (const p of ["supabase/functions/_shared/bulkSenderIdentity.ts", "supabase/functions/_shared/bulkHeaderPreview.ts", "scripts/preview-bulk-headers.ts"]) {
      expect(read(p).replace(/noreply@\$\{[^}]+\}/g, ""), p).not.toMatch(/[A-Za-z0-9._-]+@(?!\$\{)[A-Za-z0-9-]+\.[a-z]{2,}/);
    }
  });
});
