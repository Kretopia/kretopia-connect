import { beforeEach, describe, expect, it, vi } from "vitest";
import { makeFakeClient, type RecordedWrite } from "./fakeSupabase";

// Runs the real send-credit-invite handler. The invited person must land on the page that records their answer, and the caller
// must be told the truth about the email.
const world = vi.hoisted(() => ({ handler: null as null | ((r: Request) => Promise<Response>), client: null as unknown }));
vi.mock("https://deno.land/std@0.168.0/http/server.ts", () => ({ serve: (h: (r: Request) => Promise<Response>) => { world.handler = h; } }));
vi.mock("https://esm.sh/@supabase/supabase-js@2", () => ({ createClient: () => world.client }));

let owner: string;
let onCredit: boolean;
const mail = vi.fn();
const writes: RecordedWrite[] = [];

async function invite() {
  vi.resetModules();
  await import("../../../../supabase/functions/send-credit-invite/index.ts");
  const res = await world.handler!(new Request("https://fn.example/x", {
    method: "POST", headers: { Authorization: "Bearer t" },
    body: JSON.stringify({ credit_id: "credit-1", external_collaborators: [{ name: "Ben", email: "Ben@x.invalid" }] }),
  }));
  return { status: res.status, body: await res.json() };
}

beforeEach(() => {
  owner = "owner-1"; onCredit = true; writes.length = 0;
  mail.mockReset().mockResolvedValue({ data: { success: true, queued: true }, error: null });
  const client = makeFakeClient(({ table }) => {
    if (table === "credits") return { data: { id: "credit-1", user_id: owner, project_name: "Harbour Film", role: "Editor" } };
    if (table === "profiles") return { data: { full_name: "Olive Owner" } };
    if (table === "credit_endorsements") return { data: onCredit ? { token: "saved-token" } : null };
    return { data: [] };
  }, writes) as unknown as Record<string, unknown>;
  const from = client.from as (t: string) => unknown;
  // The send budget counts earlier sends (none yet), then records this one.
  const log: Record<string, unknown> = { insert: async () => ({ error: null }), then: (ok: (v: unknown) => unknown) => Promise.resolve({ count: 0, error: null }).then(ok) };
  for (const step of ["select", "eq", "in", "gte"]) log[step] = () => log;
  client.from = (t: string) => (t === "email_send_log" ? log : from(t));
  client.auth = { getUser: async () => ({ data: { user: { id: "owner-1" } }, error: null }) };
  client.functions = { invoke: mail };
  world.client = client;
  (globalThis as unknown as { Deno: unknown }).Deno = { env: { get: (k: string) => (k === "SITE_URL" ? "https://www.kretopia.com" : "value") } };
  vi.spyOn(console, "log").mockImplementation(() => {});
});

describe("send-credit-invite", () => {
  it("mails the page that records the answer, with the request's own token, and says it was sent", async () => {
    const { status, body } = await invite();
    expect(status).toBe(200);
    expect(mail.mock.calls[0][1].body.templateData.confirmUrl).toBe("https://www.kretopia.com/credit-verify?token=saved-token");
    expect(body.invites[0]).toMatchObject({ email: "ben@x.invalid", email_sent: true });
    expect(writes.filter((w) => w.table === "credit_endorsements")).toEqual([]);
  });

  it("does not claim an email went to an address that unsubscribed, or when the mail service failed", async () => {
    mail.mockResolvedValue({ data: { success: false, reason: "email_suppressed" }, error: null });
    expect((await invite()).body.invites[0].email_sent).toBe(false);
    mail.mockResolvedValue({ data: null, error: { message: "500" } });
    expect((await invite()).body.invites[0].email_sent).toBe(false);
  });

  it("mails nobody for someone else's credit, or an address nobody was asked on", async () => {
    owner = "someone-else";
    expect((await invite()).status).toBe(403);
    owner = "owner-1"; onCredit = false;
    expect((await invite()).body.invites[0].error).toBe("not_on_credit");
    expect(mail).not.toHaveBeenCalled();
  });
});
