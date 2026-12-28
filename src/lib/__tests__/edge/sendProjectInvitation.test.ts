import { createHash } from "node:crypto";
import { beforeAll, beforeEach, describe, expect, it, vi } from "vitest";
import { MemoryDb } from "./memoryDb";

// Runs the real send-project-invitation handler against an in-memory database, a fake auth admin and a stand-in for send-transactional-email.
const world = vi.hoisted(() => ({
  handler: null as null | ((r: Request) => Promise<Response>),
  db: null as any,
  generateLink: null as null | ((args: any) => Promise<any>),
  sent: [] as Array<{ templateName: string; recipientEmail: string; idempotencyKey: string; templateData: Record<string, any> }>,
  /** What send-transactional-email answers. */
  mail: { data: { success: true, queued: true }, error: null } as { data: any; error: any },
}));

vi.mock("https://deno.land/std@0.190.0/http/server.ts", () => ({ serve: (h: any) => { world.handler = h; } }));
vi.mock("https://esm.sh/@supabase/supabase-js@2", () => ({
  createClient: (_url: string, _key: string, opts?: any) =>
    opts?.global?.headers
      ? { auth: { getUser: async () => ({ data: { user: { id: "owner-1" } } }) } }
      : {
          from: (t: string) => world.db.from(t),
          auth: { admin: { generateLink: (args: any) => world.generateLink!(args) } },
          functions: { invoke: async (name: string, opts: any) => { if (name === "send-transactional-email") world.sent.push(opts.body); return world.mail; } },
        },
}));
vi.mock("../../../../supabase/functions/_shared/projectAccess.ts", () => ({
  requireProjectAccess: async () => undefined,
  ProjectAccessError: class extends Error { status = 403; },
}));
vi.mock("../../../../supabase/functions/_shared/outboundBudget.ts", async (importOriginal) => ({
  ...(await importOriginal<any>()),
  countActorSends: async () => 0,
  countRecipientSends: async () => 0,
  recordActorSend: async (db: MemoryDb, row: { messageId?: string; status: string }) => !(await db.from("email_send_log").insert({ message_id: row.messageId, status: row.status, error_message: null })).error,
}));

const ENV: Record<string, string> = { SUPABASE_URL: "https://x.supabase.co", SUPABASE_ANON_KEY: "anon", SUPABASE_SERVICE_ROLE_KEY: "service-key" };
const PROJECT = "11111111-1111-4111-8111-111111111111";
const EMAIL = "Invitee@Example.com";
const sha256 = (s: string) => createHash("sha256").update(s).digest("hex");

beforeAll(async () => {
  (globalThis as any).Deno = { env: { get: (k: string) => ENV[k] } };
  vi.spyOn(console, "log").mockImplementation(() => {});
  vi.spyOn(console, "warn").mockImplementation(() => {});
  vi.spyOn(console, "error").mockImplementation(() => {});
  await import("../../../../supabase/functions/send-project-invitation/index.ts");
});

beforeEach(() => {
  world.sent = [];
  world.mail = { data: { success: true, queued: true }, error: null };
  world.db = new MemoryDb()
    .seed("projects", [{ id: PROJECT, created_by: "owner-1", title: "Q&A shoot" }])
    .seed("profiles", [{ user_id: "owner-1", full_name: "Owner" }])
    .seed("project_collaborators", [{ id: "pc-1", project_id: PROJECT, email: EMAIL.toLowerCase(), status: "pending", invite_secret_hash: null }]);
  world.generateLink = async () => ({ data: { properties: { action_link: "https://auth.example/magic?token=abc" } }, error: null });
});

const invite = (body: Record<string, unknown> = { email: EMAIL, projectId: PROJECT }) =>
  world.handler!(new Request("https://fn.example/invite", { method: "POST", headers: { Authorization: "Bearer t" }, body: JSON.stringify(body) }));
const redirectOf = (call: any) => new URL(call.options.redirectTo);

describe("send-project-invitation: invite secret", () => {
  it("puts a secret in the link and stores only its hash on the pending invitation", async () => {
    const seen: any[] = [];
    world.generateLink = async (args) => { seen.push(args); return { data: { properties: { action_link: "https://auth.example/magic" } }, error: null }; };
    const res = await invite();
    expect(res.status).toBe(200);
    expect((await res.json()).emailSent).toBe(true);

    const redirect = redirectOf(seen[0]);
    const secret = redirect.searchParams.get("t")!;
    expect(secret).toMatch(/^[A-Za-z0-9_-]{32}$/); // 24 bytes, base64url
    expect(redirect.searchParams.get("email")).toBe(EMAIL.toLowerCase()); // the handler normalises the address
    const stored = world.db.rows("project_collaborators")[0].invite_secret_hash;
    expect(stored).toBe(sha256(secret));
    expect(JSON.stringify(world.db.rows("project_collaborators"))).not.toContain(secret);
  });

  it("a resend replaces the secret, so an older emailed link no longer opens the preview", async () => {
    const seen: any[] = [];
    world.generateLink = async (args) => { seen.push(args); return { data: { properties: { action_link: "https://auth.example/magic" } }, error: null }; };
    await invite();
    await invite();
    const [first, second] = seen.map((a) => redirectOf(a).searchParams.get("t")!);
    expect(first).not.toBe(second);
    expect(world.db.rows("project_collaborators")[0].invite_secret_hash).toBe(sha256(second));
  });

  it("sends the invitation without a secret when none can be stored, and the invitation stays on the address-only check", async () => {
    world.db.hooks.failOn = (table, op) => (table === "project_collaborators" && op === "update" ? { message: "db down" } : null);
    const seen: any[] = [];
    world.generateLink = async (args) => { seen.push(args); return { data: { properties: { action_link: "https://auth.example/magic" } }, error: null }; };
    const res = await invite();
    expect((await res.json()).emailSent).toBe(true);
    expect(redirectOf(seen[0]).searchParams.has("t")).toBe(false);
    expect(world.db.rows("project_collaborators")[0].invite_secret_hash).toBeNull();
  });

  it("refuses an address that is not a pending invitation on the project", async () => {
    world.db.rows("project_collaborators")[0].status = "accepted";
    const seen: any[] = [];
    world.generateLink = async (args) => { seen.push(args); return { data: { properties: { action_link: "https://auth.example/magic" } }, error: null }; };
    const res = await invite();
    expect(res.status).toBe(403);
    expect(seen).toHaveLength(0);
    expect(world.db.writes("project_collaborators", "update")).toHaveLength(0);
  });

  it("the fallback link keeps the secret when no sign-in link can be issued", async () => {
    world.generateLink = async () => { throw new Error("auth down"); };
    world.db.hooks.failOn = (table, op) => (table === "guest_studio_tokens" && op === "insert" ? { message: "no tokens" } : null);
    await invite();
    const url = new URL(world.sent[0].templateData.studioUrl);
    expect(url.pathname).toBe(`/accept-invite/${PROJECT}`);
    expect(sha256(url.searchParams.get("t")!)).toBe(world.db.rows("project_collaborators")[0].invite_secret_hash);
  });
});

describe("send-project-invitation: preview token fallback", () => {
  const noMagicLink = () => { world.generateLink = async () => { throw new Error("auth down"); }; };

  it("a preview token minted here expires in 14 days", async () => {
    noMagicLink();
    await invite();
    const tokens = world.db.rows("guest_studio_tokens");
    expect(tokens).toHaveLength(1);
    const days = (new Date(tokens[0].expires_at).getTime() - Date.now()) / 86_400_000;
    expect(days).toBeGreaterThan(13.9);
    expect(days).toBeLessThanOrEqual(14);
  });

  it("an expired token for the address is not reused", async () => {
    noMagicLink();
    world.db.seed("guest_studio_tokens", [{ id: "g-old", token: "old-token", project_id: PROJECT, guest_email: EMAIL.toLowerCase(), revoked_at: null, expires_at: new Date(Date.now() - 1000).toISOString() }]);
    await invite();
    const tokens = world.db.rows("guest_studio_tokens");
    expect(tokens).toHaveLength(2);
    expect(world.sent[0].templateData.studioUrl).not.toContain("old-token");
  });

  it("a live token for the address is reused, and none is minted", async () => {
    noMagicLink();
    world.db.seed("guest_studio_tokens", [{ id: "g-live", token: "live-token", project_id: PROJECT, guest_email: EMAIL.toLowerCase(), revoked_at: null, expires_at: null }]);
    await invite();
    expect(world.db.rows("guest_studio_tokens")).toHaveLength(1);
    expect(world.sent[0].templateData.studioUrl).toContain("/guest/live-token");
  });
});

describe("send-project-invitation: the shared email route", () => {
  it("hands over the invitation template, to the invited address, with the sign-in link", async () => {
    await invite();
    expect(world.sent).toHaveLength(1);
    expect(world.sent[0]).toMatchObject({
      templateName: "project-invitation",
      recipientEmail: EMAIL.toLowerCase(),
      templateData: { inviterName: "Owner", projectTitle: "Q&A shoot", studioUrl: "https://auth.example/magic?token=abc", signsIn: true },
    });
  });

  it("a resend is a new send: the queue must not drop it as a duplicate", async () => {
    await invite();
    await invite();
    expect(world.sent[0].idempotencyKey).toBeTruthy();
    expect(world.sent[0].idempotencyKey).not.toBe(world.sent[1].idempotencyKey);
  });

  it("an address that unsubscribed is not reported as emailed", async () => {
    world.mail = { data: { success: false, reason: "email_suppressed" }, error: null };
    expect(await (await invite()).json()).toMatchObject({ emailSent: false, emailError: "email_suppressed" });
  });

  it("an invitation without an address emails nobody", async () => {
    expect((await (await invite({ projectId: PROJECT, inviteeUserId: "dee" })).json()).emailSent).toBe(false);
    expect(world.sent).toEqual([]);
  });
});

describe("send-project-invitation: what the email says", () => {
  const said = async (body?: Record<string, unknown>) => { await invite(body); return world.sent[0].templateData; };
  const project = () => world.db.rows("projects")[0];

  it("uses the project's own facts: type, deadline ahead, role, and each person inside once, guests left out", async () => {
    Object.assign(project(), { description: "A live music film shot after dark in Bali.", workspace_type: "video_shoot", deadline: "2999-03-29T00:00:00Z" });
    world.db.rows("project_collaborators")[0].agent_role = "creative";
    world.db.seed("project_collaborators", [
      ...world.db.rows("project_collaborators"),
      { id: "o", project_id: PROJECT, user_id: "owner-1", role: "member", status: "accepted" },
      { id: "b", project_id: PROJECT, user_id: "ben", role: "client", status: "accepted" },
      { id: "g", project_id: PROJECT, user_id: "gia", role: "guest", status: "accepted" },
    ]);
    expect(await said()).toMatchObject({
      role: "creative", brief: "A live music film shot after dark in Bali.", reason: null, projectType: "Video / film shoot", deadline: "29 Mar 2999", teamCount: 2,
    });
  });

  it("a request written from a Passport carries its own brief and reason, not the project's description", async () => {
    project().description = "An internal description the request replaces.";
    const brief = { summary: "A short documentary about the last boat builders of the harbour.", reason: "Your films about craft are exactly the tone we are after here." };
    expect(await said({ email: EMAIL, projectId: PROJECT, kind: "collaboration_request", brief })).toMatchObject({ brief: brief.summary, reason: brief.reason });
  });

  it("loads the inviter's picture from Kretopia only", async () => {
    world.db.rows("profiles")[0].avatar_url = "https://tracker.example/me.png";
    expect((await said()).inviterAvatar).toBeNull();
    world.sent = [];
    world.db.rows("profiles")[0].avatar_url = "https://x.supabase.co/storage/v1/object/public/avatars/me.png";
    expect((await said()).inviterAvatar).toBe("https://x.supabase.co/storage/v1/object/public/avatars/me.png");
  });

  it("carries a second link, to the permanent invitation page", async () => {
    const url = new URL((await said()).fallbackUrl);
    expect(url.pathname).toBe(`/accept-invite/${PROJECT}`);
    expect(sha256(url.searchParams.get("t")!)).toBe(world.db.rows("project_collaborators")[0].invite_secret_hash);
  });
});

describe("send-project-invitation: a refused send", () => {
  it("answers 200 with emailSent false and a readable reason, not [object Object]", async () => {
    world.mail = { data: null, error: new Error("The mail service is down") };
    const res = await invite();
    expect(res.status).toBe(200);
    const body = await res.json();
    expect(body.emailSent).toBe(false);
    expect(body.emailError).toBe("The mail service is down");
  });
});

describe("send-project-invitation: what became of the email is recorded", () => {
  const log = () => world.db.rows("email_send_log");
  beforeEach(() => { world.db.seed("email_send_log", []); });

  it("sent", async () => {
    await invite();
    expect(log()).toEqual([expect.objectContaining({ status: "sent", error_message: null })]);
  });

  it("refused: the reason is kept, and the attempt still counts towards the hourly limit", async () => {
    world.mail = { data: null, error: new Error("The mail service is down") };
    await invite();
    expect(log()).toEqual([expect.objectContaining({ status: "pending", error_message: "The mail service is down" })]);
  });

  it("a log that cannot be written does not change the answer", async () => {
    world.db.hooks.failOn = (table, op) => (table === "email_send_log" && op === "update" ? { message: "db down" } : null);
    const res = await invite();
    expect((await res.json()).emailSent).toBe(true);
  });
});
