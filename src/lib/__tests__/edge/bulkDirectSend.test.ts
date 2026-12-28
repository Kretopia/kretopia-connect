// The two admin senders that write straight to the email provider, run for real against an in-memory database and a fake provider (nothing leaves).
// Off: exactly what they did before. On: nobody who opted out or was emailed recently, an unsubscribe link for everyone, and nothing at all when the check is down.
import { readFileSync } from "node:fs";
import { afterAll, beforeAll, beforeEach, describe, expect, it, vi } from "vitest";
import { DIRECT_BULK_NOT_READY, DIRECT_BULK_TEMPLATES } from "../../../../supabase/functions/_shared/bulkDirectSend";
import { MemoryDb } from "./memoryDb";

type Mail = { from: string; to: string[]; subject: string; html: string; headers?: Record<string, string> };
type Handler = (r: Request) => Promise<Response>;
type Row = Record<string, unknown>;
const world = vi.hoisted(() => ({
  handlers: [] as unknown[],
  db: null as unknown,
  env: {} as Record<string, string>,
  emails: {} as Record<string, string>,
  sent: [] as unknown[],
  provider: (_mail: unknown): unknown => ({ error: null }),
  rpcCalls: [] as string[],
  policy: null as unknown,
  gateDown: false,
}));
const db = () => world.db as MemoryDb;
const mails = () => world.sent as Mail[];

vi.mock("https://deno.land/std@0.190.0/http/server.ts", () => ({ serve: (h: unknown) => { world.handlers.push(h); } }));
vi.mock("https://esm.sh/resend@4.0.0", () => ({ Resend: class { emails = { send: async (mail: unknown) => { const answer = world.provider(mail); world.sent.push(mail); return answer; } }; } }));
vi.mock("../../../../supabase/functions/_shared/admin-guard.ts", () => ({ requireAdminOrCron: async () => ({ ok: true }), adminGuardCorsHeaders: () => ({}) }));
vi.mock("https://esm.sh/@supabase/supabase-js@2.49.4", () => ({
  createClient: () => ({
    from: (t: string) => (world.db as MemoryDb).from(t),
    auth: { admin: { getUserById: async (id: string) => ({ data: { user: world.emails[id] ? { email: world.emails[id] } : null } }) } },
    // What bulk_email_gate() decides for these cases; the real one is tested in supabase/tests/bulk_direct_senders.sql.
    rpc: async (fn: string, args: { p_email: string; p_template: string; p_message_id: string }) => {
      world.rpcCalls.push(fn);
      if (fn === "bulk_email_policy") return { data: world.policy, error: null };
      if (world.gateDown) return { data: null, error: { message: "down" } };
      const rows = (t: string) => (world.db as MemoryDb).rows(t);
      if (rows("suppressed_emails").some((r) => r.email === args.p_email)) return { data: "suppressed", error: null };
      const recent = rows("email_send_log").some((r) => r.recipient_email === args.p_email && ["sent", "pending"].includes(r.status) && r.message_id !== args.p_message_id);
      return { data: recent ? "recently_emailed" : null, error: null };
    },
  }),
}));

const LISTED = { bulk_templates: ["re-engagement", ...DIRECT_BULK_TEMPLATES] };
const post = async (h: Handler, body: unknown) => { const r = await h(new Request("https://fn.example/x", { method: "POST", body: JSON.stringify(body) })); return { status: r.status, json: await r.json() as Row }; };
const broadcast = () => post(world.handlers[0] as Handler, { subject: "Hello", body: "First line\nSecond line", ctaText: "Go", ctaUrl: "https://www.kretopia.com/x" });
const batch = () => post(world.handlers[1] as Handler, { action: "process_batch" });
const log = () => db().rows("email_send_log").map((r) => [r.template_name, r.recipient_email, r.status]);
const to = () => mails().map((m) => m.to[0]);

beforeAll(async () => {
  (globalThis as unknown as { Deno: unknown }).Deno = { env: { get: (k: string) => world.env[k] } };
  for (const m of ["log", "error"] as const) vi.spyOn(console, m).mockImplementation(() => {});
  vi.stubGlobal("setTimeout", (fn: () => void) => { queueMicrotask(fn); return 0; }); // the 100 ms pause between messages
  await import("../../../../supabase/functions/send-broadcast-email/index.ts");
  await import("../../../../supabase/functions/process-drip-campaign/index.ts");
});
afterAll(() => vi.unstubAllGlobals());

beforeEach(() => {
  Object.assign(world, { sent: [], rpcCalls: [], policy: LISTED, gateDown: false, provider: () => ({ error: null }), env: { SUPABASE_URL: "x", SUPABASE_SERVICE_ROLE_KEY: "x", RESEND_API_KEY: "x", BULK_EMAIL_GATE: "on" } });
  world.emails = { u1: "a@example.invalid", u2: "b@example.invalid", u3: "c@example.invalid" };
  world.db = new MemoryDb()
    .seed("profiles", ["u1", "u2", "u3"].map((user_id, i) => ({ user_id, full_name: `P${i + 1}`, created_at: `2026-01-0${3 - i}` })))
    .seed("suppressed_emails", [{ id: "s", email: "b@example.invalid" }])
    .seed("email_send_log", []).seed("email_unsubscribe_tokens", [])
    .seed("drip_campaigns", [{ id: "k1", status: "active", subject: "News", body: "Body", cta_text: "Go", cta_url: "https://www.kretopia.com", daily_limit: 10 }])
    .seed("email_contacts", ["a", "b", "c"].map((n) => ({ id: `c-${n}`, email: `${n}@example.invalid`, name: n })))
    .seed("drip_campaign_sends", ["a", "b", "c"].map((n) => ({ id: `d-${n}`, campaign_id: "k1", contact_id: `c-${n}`, status: "pending" })));
});
const sends = () => Object.fromEntries(db().rows("drip_campaign_sends").map((r) => [r.contact_id, r.status]));

describe("switch off (as today)", () => {
  it.each([undefined, "", "off", "true", "ON"])("BULK_EMAIL_GATE=%s: the broadcast goes out as before, the check is never asked, nothing is logged", async (value) => {
    if (value === undefined) delete world.env.BULK_EMAIL_GATE; else world.env.BULK_EMAIL_GATE = value;
    const { status, json } = await broadcast();
    expect([status, json]).toEqual([200, { success: true, sent: 3, failed: 0, total: 3, errors: [] }]);
    expect(to().sort()).toEqual(["a@example.invalid", "b@example.invalid", "c@example.invalid"]);
    expect(Object.keys(mails()[0]).sort()).toEqual(["from", "html", "subject", "to"]);
    expect(mails()[0].html).not.toMatch(/unsubscribe/i);
    expect(world.rpcCalls).toEqual([]);
    expect(log()).toEqual([]);
  });
  it("the campaign batch goes out as before", async () => {
    delete world.env.BULK_EMAIL_GATE;
    expect((await batch()).json).toEqual({ sent: 3, failed: 0 });
    expect(mails().every((m) => !m.headers && !/unsubscribe/i.test(m.html))).toBe(true);
    expect(world.rpcCalls).toEqual([]);
    expect(sends()).toEqual({ "c-a": "sent", "c-b": "sent", "c-c": "sent" });
  });
});

describe.each([["broadcast", broadcast], ["drip-campaign", batch]] as const)("switch on: %s", (template, run) => {
  it("skips the person who opted out, sends to the others, and logs both", async () => {
    const { json } = await run();
    expect(json).toMatchObject({ sent: 2, failed: 0, skipped: 1, stopped: null });
    expect(to().sort()).toEqual(["a@example.invalid", "c@example.invalid"]);
    expect(log().sort()).toEqual([[template, "a@example.invalid", "sent"], [template, "b@example.invalid", "suppressed"], [template, "c@example.invalid", "sent"]]);
    expect(db().rows("email_send_log").find((r) => r.status === "suppressed")?.error_message).toBe("bulk_gate:suppressed");
  });

  it("gives each person their own working unsubscribe link, in the message and in its header", async () => {
    await run();
    for (const mail of mails()) {
      const token = db().rows("email_unsubscribe_tokens").find((r) => r.email === mail.to[0])?.token;
      const url = `https://www.kretopia.com/unsubscribe?token=${token}`;
      expect(token).toMatch(/^[0-9a-f]{64}$/);
      expect(mail.html).toContain(`<a href="${url}"`);
      expect(mail.headers).toEqual({ "List-Unsubscribe": `<${url}>` });
    }
    expect(new Set(mails().map((m) => m.headers?.["List-Unsubscribe"])).size).toBe(2);
  });

  it("does not email the same person again when the run is repeated", async () => {
    await run();
    db().rows("drip_campaign_sends").forEach((r) => { r.status = "pending"; });
    expect((await run()).json).toMatchObject({ sent: 0, skipped: 3 });
    expect(mails()).toHaveLength(2);
  });

  it("sends nothing when the database has not been told about this kind of email", async () => {
    for (const policy of [{ bulk_templates: ["re-engagement"] }, { bulk_templates: "broadcast drip-campaign" }, {}, null]) {
      world.policy = policy;
      expect(await run()).toEqual({ status: 503, json: { error: DIRECT_BULK_NOT_READY } });
    }
    expect([mails(), log()]).toEqual([[], []]);
  });

  it("stops the whole run when the check goes down, and leaves everyone for later", async () => {
    world.gateDown = true;
    expect((await run()).json).toMatchObject({ sent: 0, failed: 0, skipped: 0, stopped: "gate_unavailable" });
    expect(world.rpcCalls).toEqual(["bulk_email_policy", "bulk_email_gate"]); // asked for the first person only, then stopped
    expect(mails()).toEqual([]);
    expect(sends()).toEqual({ "c-a": "pending", "c-b": "pending", "c-c": "pending" });
  });

  it("stops when the send cannot be written down first, because the limit would not count it", async () => {
    db().hooks = { failOn: (table: string, op: string) => (table === "email_send_log" && op === "insert" ? { message: "down" } : null) } as MemoryDb["hooks"];
    expect((await run()).json).toMatchObject({ sent: 0, stopped: "log_unavailable" });
    expect(mails()).toEqual([]);
  });

  it("skips a person for whom no unsubscribe link can be made", async () => {
    db().seed("email_unsubscribe_tokens", [{ id: "t", email: "a@example.invalid", token: "old", used_at: "2026-01-01" }]);
    expect((await run()).json).toMatchObject({ sent: 1, skipped: 2 });
    expect(to()).toEqual(["c@example.invalid"]);
  });

  it("a message the provider refuses is logged as failed and may be tried again; one that may have left is not", async () => {
    world.provider = (mail) => { if ((mail as Mail).to[0].startsWith("a@")) return { error: { message: "refused" } }; world.sent.push(mail); throw new Error("connection lost"); };
    expect((await run()).json).toMatchObject({ sent: 0, failed: 2 });
    expect(log().sort()).toEqual([[template, "a@example.invalid", "failed"], [template, "b@example.invalid", "suppressed"], [template, "c@example.invalid", "pending"]]);
    world.provider = () => ({ error: null });
    world.sent = [];
    db().rows("drip_campaign_sends").forEach((r) => { r.status = "pending"; });
    await run();
    expect(to()).toEqual(["a@example.invalid"]);
  });
});

describe("campaign contacts that are skipped", () => {
  it("are marked with the reason, so the campaign can finish", async () => {
    await batch();
    expect(sends()).toEqual({ "c-a": "sent", "c-b": "skipped", "c-c": "sent" });
    expect(db().rows("drip_campaign_sends").find((r) => r.contact_id === "c-b")?.error_message).toBe("suppressed");
    await batch();
    expect(db().rows("drip_campaigns")[0].status).toBe("completed");
  });
});

it("a broadcast request with an action never reaches the older send-to-everyone path", async () => {
  for (const action of ["preview", "test", "send", "anything", null]) {
    expect((await post(world.handlers[0] as Handler, { action, subject: "Hello", body: "Text" })).status).toBeGreaterThanOrEqual(400); // no signed-in admin here
  }
  expect(mails()).toEqual([]);
});

it("the only calls to the provider go through one function per sender, so none can skip the check", () => {
  const calls = (f: string) => readFileSync(`supabase/functions/${f}/index.ts`, "utf8").match(/emails\.send\(/g);
  expect(calls("process-drip-campaign")).toHaveLength(1);
  expect(calls("send-broadcast-email")).toHaveLength(2); // the older path, and the one handed to reviewedBroadcast (broadcastReview.test.ts)
});
