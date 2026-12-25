// The shared bulk-email gate: off by default, fail-closed when on, in step with the SQL that decides, and wired before anything is sent.
import { readdirSync, readFileSync } from "node:fs";
import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it, vi } from "vitest";
import { BULK_GATE_FLAG, bulkGateEnabled, checkBulkGate, type GateRpc } from "../../../../supabase/functions/_shared/bulkEmailPolicy";
import { DIRECT_BULK_TEMPLATES } from "../../../../supabase/functions/_shared/bulkDirectSend";
import { isOneClickBody, tokenFromForm } from "../../../../supabase/functions/_shared/unsubscribeRequest";

const read = (p: string) => readFileSync(p, "utf8");
const SQL = read("supabase/migrations/20261222100000_bulk_email_safeguards.sql");
const FC_SQL = read("supabase/migrations/20261209160000_founding_circle_email_prep.sql");
const TEMPLATE_DIR = "supabase/functions/_shared/transactional-email-templates";
// The bulk kinds are declared on the templates themselves (`bulk: true`), so this is the list the senders act on.
const BULK_TEMPLATES = readdirSync(TEMPLATE_DIR).filter((f) => f.endsWith(".tsx") && /\n\s*bulk: true,/.test(read(`${TEMPLATE_DIR}/${f}`))).map((f) => f.replace(/\.tsx$/, "")).sort();
const listIn = (sql: string, key: string) => {
  const m = sql.match(new RegExp(`'${key}',\\s*jsonb_build_array\\(([^)]*)\\)`));
  return m ? [...m[1].matchAll(/'([^']+)'/g)].map((x) => x[1]).sort() : [];
};

// A later migration may redefine a policy (create or replace), and the last one is what the database runs: 20261222140000 added the four segment drafts.
const latest = (fn: string) => readdirSync("supabase/migrations").filter((f) => f.endsWith(".sql")).sort().map((f) => read(`supabase/migrations/${f}`))
  .filter((sql) => sql.includes(`create or replace function public.${fn}()`)).at(-1) ?? "";
const definition = (fn: string) => { const sql = latest(fn); return sql.slice(sql.indexOf(`create or replace function public.${fn}()`)); };
// 20261225120000 does not rewrite the lists: it appends the senders that have no template file to whatever list the database already has.
const DIRECT_SQL = read("supabase/migrations/20261225120000_bulk_direct_senders.sql");
const APPENDED = [...(DIRECT_SQL.match(/v_names constant text\[\] := array\[([^\]]*)\]/)?.[1] ?? "").matchAll(/'([^']+)'/g)].map((x) => x[1]);
const LIFECYCLE = listIn(SQL, "bulk_templates"); // the first five, as 20261222100000 listed them

const db = (data: unknown, error: { message?: string } | null = null) => {
  const rpc = vi.fn(async () => ({ data, error }));
  return { rpc, db: { rpc } as unknown as GateRpc };
};
const ask = (g: GateRpc, over: Partial<Parameters<typeof checkBulkGate>[1]> = {}) =>
  checkBulkGate(g, { enabled: true, bulk: true, email: "p@example.invalid", template: "re-engagement", messageId: "m1", ...over });

describe("the switch", () => {
  it("only the exact value \"on\" turns the gate on", () => {
    expect(bulkGateEnabled("on")).toBe(true);
    for (const v of [undefined, null, "", "off", "true", "1", "ON", " on", "on ", "yes"]) expect(bulkGateEnabled(v as string)).toBe(false);
    expect(BULK_GATE_FLAG).toBe("BULK_EMAIL_GATE");
  });
  it("off means the database is never asked, whatever the template", async () => {
    const { rpc, db: g } = db("suppressed");
    expect(await ask(g, { enabled: false })).toEqual({ allow: true });
    expect(rpc).not.toHaveBeenCalled();
  });
  it("a template that is not bulk is never asked about, even when on", async () => {
    const { rpc, db: g } = db("suppressed");
    expect(await ask(g, { bulk: false, template: "welcome" })).toEqual({ allow: true });
    expect(rpc).not.toHaveBeenCalled();
  });
});

describe("checkBulkGate when on", () => {
  it("asks the database function with the address, template and message id", async () => {
    const { rpc, db: g } = db(null);
    expect(await ask(g)).toEqual({ allow: true });
    expect(rpc).toHaveBeenCalledWith("bulk_email_gate", { p_email: "p@example.invalid", p_template: "re-engagement", p_message_id: "m1" });
  });
  it("any reason text refuses, with that reason, and is not worth retrying", async () => {
    for (const reason of ["suppressed", "unsubscribed", "email_preferences_off", "recently_emailed", "no_email", "something_new"]) {
      expect(await ask(db(reason).db)).toEqual({ allow: false, reason, retryable: false });
    }
  });
  it("fails closed: an error, a throw or an unreadable answer never sends, and may be retried", async () => {
    const unavailable = { allow: false, reason: "gate_unavailable", retryable: true };
    expect(await ask(db(null, { message: "function does not exist" }).db)).toEqual(unavailable);
    expect(await ask({ rpc: async () => { throw new Error("network"); } })).toEqual(unavailable);
    for (const odd of [true, false, 0, 1, "", "  ", {}, []]) expect(await ask(db(odd).db)).toEqual(unavailable);
  });
  it("the reason is capped so a log line stays small", async () => {
    const r = await ask(db("x".repeat(500)).db);
    expect(r.allow === false && r.reason.length).toBe(60);
  });
});

describe("in step with the SQL that decides", () => {
  it("the templates marked bulk are the same as the list in bulk_email_policy(), and there are nine: the first five and the four segment drafts", () => {
    expect(LIFECYCLE).toHaveLength(5);
    expect(BULK_TEMPLATES).toHaveLength(9);
    expect(BULK_TEMPLATES).toEqual(listIn(definition("bulk_email_policy"), "bulk_templates"));
    expect(BULK_TEMPLATES).toEqual(expect.arrayContaining(LIFECYCLE));
    expect(definition("bulk_email_policy")).toMatch(/'cap_days', 30,/);
  });
  it("and it is the same set the Founding Circle cap already uses, so there is one definition of a capped email", () => {
    expect(listIn(FC_SQL, "capped_templates")).toEqual(LIFECYCLE);
    expect(BULK_TEMPLATES).toEqual(listIn(definition("fc__email_policy"), "capped_templates"));
  });
  it("the senders without a template file are named in the SQL that appends them, to both lists, and never clash with a template", () => {
    expect(APPENDED).toEqual([...DIRECT_BULK_TEMPLATES]);
    expect(DIRECT_SQL).toContain("('bulk_email_policy', 'bulk_templates'), ('fc__email_policy', 'capped_templates')");
    for (const name of DIRECT_BULK_TEMPLATES) expect(BULK_TEMPLATES).not.toContain(name);
  });
  it("the policy stays PROPOSED until a person approves it", () => {
    expect(SQL).toMatch(/'status', 'PROPOSED'/);
    expect(definition("bulk_email_policy").slice(0, 200)).toMatch(/'status', 'PROPOSED'/);
  });
  it("every bulk template is registered and, rendered, shows the person a visible unsubscribe link to the URL it was given", async () => {
    const registry = read("supabase/functions/_shared/transactional-email-templates/registry.ts");
    const url = "https://example.invalid/unsubscribe?token=abc123";
    for (const name of BULK_TEMPLATES) {
      expect(registry, `${name} registered`).toContain(`'${name}'`);
      const { template: t } = await import(`../../../../supabase/functions/_shared/transactional-email-templates/${name}.tsx`);
      const html = renderToStaticMarkup(<t.component name="Dee" unsubscribeUrl={url} />);
      expect(html, `${name} links to the unsubscribe URL`).toMatch(new RegExp(`<a[^>]*href="${url.replace(/[.?]/g, "\\$&")}"[^>]*>\\s*Unsubscribe`, "i"));
      expect(renderToStaticMarkup(<t.component name="Dee" />), `${name} shows no dead link without a URL`).not.toMatch(/>\s*Unsubscribe/i);
    }
  });
});

describe("wired before anything is sent", () => {
  const sender = read("supabase/functions/send-transactional-email/index.ts");
  const dispatcher = read("supabase/functions/process-email-queue/index.ts");
  it("the sender asks the gate after the suppression check and before it renders or enqueues", () => {
    const at = (s: string) => sender.indexOf(s);
    expect(at("checkBulkGate(")).toBeGreaterThan(at("Check suppression list"));
    expect(at("checkBulkGate(")).toBeLessThan(at("await renderAsync("));
    expect(at("checkBulkGate(")).toBeLessThan(at("rpc('enqueue_email'"));
    expect(sender).toContain("bulkGateEnabled(Deno.env.get(BULK_GATE_FLAG))");
    expect(sender).toContain("bulk: template.bulk === true");
    expect(sender).toContain("...(template.bulk === true ? { bulk: true } : {})");
  });
  it("the dispatcher asks again immediately before sending, on the transactional queue only, and leaves the message in the queue when the gate is down", () => {
    const at = (s: string) => dispatcher.indexOf(s);
    expect(at("checkBulkGate(")).toBeGreaterThan(-1);
    expect(at("checkBulkGate(")).toBeLessThan(at("await sendLovableEmail("));
    expect(dispatcher).toContain("queue === 'transactional_emails'");
    expect(dispatcher).toContain("bulk: payload.bulk === true");
    expect(dispatcher).toMatch(/if \(gate\.retryable\) \{[\s\S]{0,200}?continue/);
    expect(dispatcher).toContain("bulkGateEnabled(Deno.env.get(BULK_GATE_FLAG))");
  });
  it("the unsubscribe endpoint takes its token through the tested helper", () => {
    expect(read("supabase/functions/handle-email-unsubscribe/index.ts")).toContain("tokenFromForm(token, formText)");
  });
});

describe("one-click unsubscribe (RFC 8058) token reading", () => {
  it("a one-click post takes the token from the link the mail client called", () => {
    expect(tokenFromForm("abc", "List-Unsubscribe=One-Click")).toBe("abc");
    expect(isOneClickBody("List-Unsubscribe=One-Click")).toBe(true);
  });
  it("a one-click post can never be redirected to another token by a form field", () => {
    expect(tokenFromForm("abc", "List-Unsubscribe=One-Click&token=other")).toBe("abc");
  });
  it("an ordinary form post may carry the token as a field; with none, the link's token stays", () => {
    expect(tokenFromForm(null, "token=xyz")).toBe("xyz");
    expect(tokenFromForm("abc", "token=xyz")).toBe("xyz");
    expect(tokenFromForm("abc", "")).toBe("abc");
    expect(tokenFromForm(null, "")).toBeNull();
  });
  it("only the exact one-click value counts as one-click", () => {
    for (const body of ["", "List-Unsubscribe=", "List-Unsubscribe=Yes", "list-unsubscribe=One-Click"]) expect(isOneClickBody(body)).toBe(false);
  });
});
