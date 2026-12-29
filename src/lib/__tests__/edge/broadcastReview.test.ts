// The checked broadcast, run for real against an in-memory database and a fake provider: count, test to oneself, send to a confirmed number.
import { afterAll, beforeAll, beforeEach, describe, expect, it, vi } from "vitest";
import { BATCH_SIZE, inSegment, reviewedBroadcast, type BroadcastMail } from "../../../../supabase/functions/_shared/broadcastReview.tsx";
import { MemoryDb } from "./memoryDb";

const NOW = Date.parse("2027-01-15T12:00:00Z");
const ago = (days: number) => new Date(NOW - days * 86_400_000).toISOString();
type User = { id: string; email?: string; last_sign_in_at?: string | null };
let db: MemoryDb;
let users: User[];
let sent: BroadcastMail[];
let env: Record<string, string>;
let gateDown: boolean;
let listed: string[];
let provider: (mail: BroadcastMail) => { error: { message?: string } | null };
let clock: () => number;

const client = () => ({
  from: (t: string) => db.from(t),
  auth: { admin: {
    listUsers: async ({ page, perPage }: { page: number; perPage: number }) => ({ data: { users: users.slice((page - 1) * perPage, page * perPage) }, error: null }),
    getUserById: async (id: string) => ({ data: { user: users.find((u) => u.id === id) ?? null } }),
  } },
  // What bulk_email_gate() answers for these cases; the real one is tested in SQL.
  rpc: async (fn: string, args: { p_email: string }) => {
    if (fn === "bulk_email_policy") return { data: { bulk_templates: listed }, error: null };
    if (gateDown) return { data: null, error: { message: "down" } };
    if (db.rows("suppressed_emails").some((r) => r.email === args.p_email)) return { data: "suppressed", error: null };
    const recent = db.rows("email_send_log").some((r) => r.recipient_email === args.p_email && ["sent", "pending"].includes(r.status));
    return { data: recent ? "recently_emailed" : null, error: null };
  },
});
const run = (body: Record<string, unknown>, adminId: string | null = "admin") =>
  reviewedBroadcast(client(), body, { adminId, env: (k) => env[k], now: () => clock(), send: async (mail) => { const answer = provider(mail); sent.push(mail); return answer; } });
const content = { subject: "January news", body: "First line\n\nSecond line", ctaText: "Open", ctaUrl: "https://www.kretopia.com/x" };
const send = (over: Record<string, unknown> = {}) => run({ action: "send", segment: "all", ...content, ...over });
const to = () => sent.map((m) => m.to[0]).sort();

beforeAll(() => { vi.stubGlobal("setTimeout", (fn: () => void) => { queueMicrotask(fn); return 0; }); });
afterAll(() => vi.unstubAllGlobals());
beforeEach(() => {
  sent = [];
  gateDown = false;
  listed = ["broadcast"];
  provider = () => ({ error: null });
  clock = () => NOW;
  env = { BULK_EMAIL_GATE: "on", BULK_SENDER_NAME: "Sample Founder", BULK_SENDER_ADDRESS: "founder@kretopia.com", BULK_REPLY_TO: "inbox@kretopia.com", BULK_POSTAL_ADDRESS: "1 Sample Street" };
  users = [
    { id: "a", email: "a@example.invalid", last_sign_in_at: ago(3) },
    { id: "admin", email: "admin@example.invalid", last_sign_in_at: ago(0) },
    { id: "b", email: "b@example.invalid", last_sign_in_at: ago(200) },
    { id: "c", email: "c@example.invalid", last_sign_in_at: null },
    { id: "no-email", last_sign_in_at: ago(1) },
    { id: "no-profile", email: "n@example.invalid", last_sign_in_at: ago(1) },
  ];
  db = new MemoryDb().seed("profiles", ["a", "admin", "b", "c", "no-email"].map((user_id) => ({ user_id, full_name: user_id.toUpperCase() })))
    .seed("suppressed_emails", []).seed("email_send_log", []).seed("email_unsubscribe_tokens", []);
});

describe("counting", () => {
  it("says how many would get it and why the others would not, and changes nothing", async () => {
    db.seed("suppressed_emails", [{ email: "b@example.invalid" }]);
    expect(await run({ action: "preview", segment: "all" })).toEqual({ status: 200, json: {
      matched: 4, willReceive: 3, skipped: { suppressed: 1 }, from: "Sample Founder <founder@kretopia.com>", postalAddress: true,
    } });
    expect([sent, db.log]).toEqual([[], []]);
  });

  it.each([
    [{ segment: "signed_in_within", days: 30 }, 2], [{ segment: "not_signed_in_for", days: 30 }, 1], [{ segment: "never_signed_in" }, 1],
  ])("%o", async (audience, matched) => { expect((await run({ action: "preview", ...audience })).json.matched).toBe(matched); });

  it("reads past the first page of accounts and profiles", async () => {
    users = Array.from({ length: 2300 }, (_, i) => ({ id: `u${String(i).padStart(5, "0")}`, email: `u${i}@example.invalid` }));
    db = new MemoryDb().seed("profiles", users.map((u) => ({ user_id: u.id, full_name: null }))).seed("suppressed_emails", []).seed("email_send_log", []);
    expect((await run({ action: "preview", segment: "all" })).json).toMatchObject({ matched: 2300, willReceive: 2300 });
  });

  it("has no default group and no default number of days", async () => {
    for (const bad of [{}, { segment: "everyone" }, { segment: "signed_in_within" }, { segment: "not_signed_in_for", days: 0 }, { segment: "not_signed_in_for", days: "90" }, { segment: "signed_in_within", days: 1.5 }]) {
      expect((await run({ action: "preview", ...bad })).status).toBe(400);
    }
  });

  it("each account is on one side of a number of days, never both; never signed in is its own group", () => {
    const at = (segment: "signed_in_within" | "not_signed_in_for" | "never_signed_in", last: string | null) => inSegment(last, { segment, days: 30 }, NOW);
    for (const last of [ago(0), ago(29.9), ago(30), ago(30.1), ago(400)]) expect(at("signed_in_within", last)).toBe(!at("not_signed_in_for", last));
    expect([at("signed_in_within", null), at("not_signed_in_for", null), at("never_signed_in", null), at("never_signed_in", ago(1))]).toEqual([false, false, true, false]);
  });
});

describe("the test message", () => {
  it("goes to the admin's own address only, is the real message, and does not use up their turn", async () => {
    expect(await run({ action: "test", ...content, to: "other@example.invalid", email: "other@example.invalid" })).toEqual({ status: 200, json: { sentTo: "admin@example.invalid" } });
    expect(to()).toEqual(["admin@example.invalid"]);
    expect(sent[0]).toMatchObject({ subject: "[Test] January news", from: "Sample Founder <founder@kretopia.com>", replyTo: "inbox@kretopia.com" });
    expect(db.rows("email_send_log")).toEqual([]);
    expect((await run({ action: "preview", segment: "all" })).json.willReceive).toBe(4);
  });

  it("can be sent before the postal address exists, and shows that it is missing", async () => {
    delete env.BULK_POSTAL_ADDRESS;
    expect((await run({ action: "test", ...content })).status).toBe(200);
    expect(sent[0].html).toContain("[COMPANY_POSTAL_ADDRESS]");
  });
});

describe("sending", () => {
  it("emails the confirmed people once: greeting, text, button, address and their own unsubscribe link", async () => {
    db.seed("suppressed_emails", [{ email: "b@example.invalid" }]);
    expect((await send({ confirmed: 3 })).json).toEqual({ sent: 3, failed: 0, skipped: 1, stopped: null, next: null, failures: [] });
    expect(to()).toEqual(["a@example.invalid", "admin@example.invalid", "c@example.invalid"]);
    const mail = sent.find((m) => m.to[0] === "a@example.invalid")!;
    const url = `https://www.kretopia.com/unsubscribe?token=${db.rows("email_unsubscribe_tokens").find((t) => t.email === "a@example.invalid")!.token}`;
    for (const part of ["Hi A,", "First line", "Second line", 'href="https://www.kretopia.com/x"', "1 Sample Street", `href="${url}"`, "— Sample Founder"]) expect(mail.html).toContain(part);
    expect(mail.text).toContain("First line");
    expect(mail.headers).toEqual({ "List-Unsubscribe": `<${url}>` });
    expect(db.rows("email_send_log").filter((r) => r.status === "sent")).toHaveLength(3);
  });

  it.each([undefined, 0, 3, 5, "4"])("sends nothing when the confirmed number is %s and four people would get it", async (confirmed) => {
    expect((await send({ confirmed })).json).toMatchObject({ changed: true, willReceive: 4 });
    expect(sent).toEqual([]);
  });

  it("works through a long list in groups, everyone once, wherever it was interrupted", async () => {
    const n = BATCH_SIZE * 2 + 5;
    users = Array.from({ length: n }, (_, i) => ({ id: `u${String(i).padStart(3, "0")}`, email: `u${i}@example.invalid` }));
    db = new MemoryDb().seed("profiles", users.map((u) => ({ user_id: u.id, full_name: null })).reverse()).seed("suppressed_emails", []).seed("email_send_log", []).seed("email_unsubscribe_tokens", []);
    const sizes: unknown[] = [];
    let after: unknown;
    do { const { json } = await send({ confirmed: n, ...(after ? { after } : {}) }); sizes.push(json.sent); after = json.next; } while (after);
    expect(sizes).toEqual([BATCH_SIZE, BATCH_SIZE, 5]);
    expect(new Set(to()).size).toBe(n);
    expect(sent).toHaveLength(n);
    // Started again from the top: nobody is left to email.
    expect((await send({ confirmed: n })).json).toMatchObject({ changed: true, willReceive: 0 });
  });

  it("ends a group early when it takes too long, after at least one person", async () => {
    let t = NOW;
    clock = () => (t += 40_000);
    const { json } = await send({ confirmed: 4 });
    expect(json.next).toBeTruthy();
    expect(sent).toHaveLength(json.sent as number);
    expect(json.sent).toBeGreaterThan(0);
  });

  it("text typed by an admin or a member never becomes markup", async () => {
    db.rows("profiles")[0].full_name = "<img src=x>";
    await send({ confirmed: 4, body: "<script>alert(1)</script>", subject: "Hello\r\nBcc: x@example.invalid" });
    const mail = sent.find((m) => m.to[0] === "a@example.invalid")!;
    expect(mail.html).not.toMatch(/<script|<img src=x|<img src="x"/);
    expect(mail.subject).toBe("Hello Bcc: x@example.invalid");
  });

  it("reports the provider's reason without any address", async () => {
    provider = () => ({ error: { message: "domain not verified" } });
    const { json } = await send({ confirmed: 4 });
    expect(json).toMatchObject({ sent: 0, failed: 4, failures: ["domain not verified"] });
    expect(JSON.stringify(json)).not.toContain("@");
  });
});

describe("refuses, and sends nothing", () => {
  const nothing = async (answer: Promise<{ status: number; json: Record<string, unknown> }>, status: number) => {
    expect((await answer).status).toBe(status);
    expect([sent, db.rows("email_send_log")]).toEqual([[], []]);
  };
  it("without a signed-in admin", () => nothing(run({ action: "send", segment: "all", ...content, confirmed: 4 }, null), 403));
  it("an unknown action", () => nothing(run({ action: "go" }), 400));
  it.each(["BULK_SENDER_NAME", "BULK_SENDER_ADDRESS", "BULK_REPLY_TO", "BULK_POSTAL_ADDRESS", "BULK_EMAIL_GATE"])("a real send while %s is not set", async (key) => {
    delete env[key];
    await nothing(send({ confirmed: 4 }), 503);
  });
  it("while the database does not know this kind of email, or the check is down", async () => {
    listed = [];
    await nothing(send({ confirmed: 4 }), 503);
    listed = ["broadcast"];
    gateDown = true;
    await nothing(send({ confirmed: 4 }), 503);
    await nothing(run({ action: "preview", segment: "all" }), 503);
  });
  it.each([{ subject: " " }, { body: "" }, { ctaUrl: "http://www.kretopia.com" }, { ctaUrl: "javascript:alert(1)" }, { ctaUrl: "" }, { ctaText: "" }])("a message with %o", (over) => nothing(send({ confirmed: 4, ...over }), 400));
});
