// The one command that can send the Founding Circle emails (supabase/functions/fc-email-campaign). These tests hold the line on WHEN it may send:
// never by default, never without every guard, never past a failure, and never to someone whose claim it did not make.
import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";
import {
  MAX_PER_RUN, confirmPhrase, idempotencyKeyFor, parseCampaignRequest, runCampaign,
  type CampaignDeps, type SendOneInput, type SendOneResult,
} from "../../../../supabase/functions/_shared/fcEmailCampaign";

const rowsOf = (n: number) => Array.from({ length: n }, (_, i) => ({ user_id: `u${i + 1}`, email: `p${i + 1}@x.test`, first_name: i % 2 ? null : "Dee" }));

function harness(opts: { enabled?: boolean; claim?: { data?: unknown; error?: string }; send?: (i: SendOneInput, n: number) => SendOneResult; markError?: boolean; plan?: unknown; planError?: boolean } = {}) {
  const calls: Array<{ fn: string; args: Record<string, unknown> }> = [];
  const sent: SendOneInput[] = [];
  const deps: CampaignDeps = {
    sendEnabled: opts.enabled ?? true,
    rpc: async (fn, args) => {
      calls.push({ fn, args });
      if (fn === "fc_email_plan") return opts.planError ? { data: null, error: { message: "boom" } } : { data: opts.plan ?? { template: args.p_template, totals: { would_send: 2 }, rows: [] }, error: null };
      if (fn === "fc_email_claim_batch") return opts.claim?.error ? { data: null, error: { message: opts.claim.error } } : { data: opts.claim?.data ?? { rows: rowsOf(Number(args.p_expected)) }, error: null };
      if (fn === "fc_email_mark") return { data: null, error: opts.markError ? { message: "x" } : null };
      if (fn === "fc_email_release") return { data: (args.p_user_ids as string[]).length, error: null };
      return { data: null, error: { message: "unknown rpc" } };
    },
    sendOne: async (i) => { sent.push(i); return opts.send ? opts.send(i, sent.length) : { queued: true }; },
  };
  return { deps, calls, sent };
}
const send = (template: "fc-update-passport" | "fc-request-cosign" = "fc-update-passport", expected = 3, confirm?: string) =>
  ({ mode: "send", template, expected, confirm: confirm ?? confirmPhrase(template, expected) }) as const;

describe("parseCampaignRequest", () => {
  it("defaults to a dry run, and only knows the two templates", () => {
    expect(parseCampaignRequest({ template: "fc-update-passport" })).toEqual({ ok: true, req: { mode: "dry_run", template: "fc-update-passport", limit: 2000 } });
    expect(parseCampaignRequest({ template: "re-engagement" }).ok).toBe(false);
    expect(parseCampaignRequest({}).ok).toBe(false);
    expect(parseCampaignRequest(null).ok).toBe(false);
  });
  it("a send must name a whole number of people, at most the code's ceiling", () => {
    for (const expected of [undefined, 0, -1, 1.5, "3", MAX_PER_RUN + 1]) {
      expect(parseCampaignRequest({ mode: "send", template: "fc-request-cosign", expected, confirm: "x" }).ok).toBe(false);
    }
    expect(parseCampaignRequest({ mode: "send", template: "fc-request-cosign", expected: MAX_PER_RUN, confirm: "x" }).ok).toBe(true);
    expect(parseCampaignRequest({ mode: "blast", template: "fc-request-cosign" }).ok).toBe(false);
  });
});

describe("dry run", () => {
  it("only reads the masked preview: no claim, no send, no mark", async () => {
    const h = harness();
    const r = await runCampaign(h.deps, { mode: "dry_run", template: "fc-update-passport", limit: 50 });
    expect(r.status).toBe(200);
    expect(r.body.sends_nothing).toBe(true);
    expect(h.calls.map((c) => c.fn)).toEqual(["fc_email_plan"]);
    expect(h.sent).toEqual([]);
  });
  it("works while the deployment switch is off (that is the point of it)", async () => {
    const h = harness({ enabled: false });
    expect((await runCampaign(h.deps, { mode: "dry_run", template: "fc-request-cosign", limit: 5 })).status).toBe(200);
  });
  it("a failed preview says so and sends nothing", async () => {
    const h = harness({ planError: true });
    expect((await runCampaign(h.deps, { mode: "dry_run", template: "fc-update-passport", limit: 5 })).status).toBe(500);
    expect(h.sent).toEqual([]);
  });
});

describe("send: every guard fails closed, before anything is claimed", () => {
  it("is refused when the deployment switch is off, without touching the database", async () => {
    const h = harness({ enabled: false });
    const r = await runCampaign(h.deps, send());
    expect(r.status).toBe(403);
    expect(r.body.error).toBe("sending_disabled_by_deployment");
    expect(h.calls).toEqual([]);
    expect(h.sent).toEqual([]);
  });
  it("is refused unless the confirmation is the exact phrase for this template and this number", async () => {
    for (const confirm of ["", "yes", "SEND fc-update-passport TO 4 PEOPLE", "SEND fc-request-cosign TO 3 PEOPLE", "send fc-update-passport to 3 people"]) {
      const h = harness();
      const r = await runCampaign(h.deps, send("fc-update-passport", 3, confirm));
      expect(r.status).toBe(400);
      expect(h.calls).toEqual([]);
      expect(h.sent).toEqual([]);
    }
  });
  it("sends nobody when the database window is closed", async () => {
    const h = harness({ claim: { error: "fc_sending_disabled: the sending window is closed" } });
    const r = await runCampaign(h.deps, send());
    expect(r.status).toBe(409);
    expect(r.body.error).toBe("sending_window_closed");
    expect(h.sent).toEqual([]);
    expect(h.calls.map((c) => c.fn)).toEqual(["fc_email_claim_batch"]);
  });
  it("sends nobody when the approved number is not the number the database would send", async () => {
    const h = harness({ claim: { error: "fc_count_mismatch: 30 people would be sent today, not 3. Run the dry run again and approve that number." } });
    const r = await runCampaign(h.deps, send());
    expect(r.status).toBe(409);
    expect(String(r.body.detail)).toContain("30 people would be sent today");
    expect(h.sent).toEqual([]);
  });
  it("sends nobody when the database answers with a different number than approved", async () => {
    const h = harness({ claim: { data: { rows: rowsOf(5) } } });
    expect((await runCampaign(h.deps, send("fc-update-passport", 3))).status).toBe(500);
    expect(h.sent).toEqual([]);
  });
});

describe("send: the run itself", () => {
  it("sends exactly the claimed people, once each, with one idempotency key per person and template and only a first name", async () => {
    const h = harness();
    const r = await runCampaign(h.deps, send("fc-update-passport", 3));
    expect(r.status).toBe(200);
    expect(r.body).toMatchObject({ approved: 3, queued: 3, skipped: 0, failed: 0, released: 0, stopped_early: false });
    expect(h.sent.map((s) => s.userId)).toEqual(["u1", "u2", "u3"]);
    expect(h.sent.map((s) => s.idempotencyKey)).toEqual(["fc:fc-update-passport:u1", "fc:fc-update-passport:u2", "fc:fc-update-passport:u3"]);
    expect(h.sent.map((s) => s.firstName)).toEqual(["Dee", null, "Dee"]);
    expect(h.calls.filter((c) => c.fn === "fc_email_mark").map((c) => c.args.p_status)).toEqual(["enqueued", "enqueued", "enqueued"]);
    expect(idempotencyKeyFor("fc-request-cosign", "u9")).toBe("fc:fc-request-cosign:u9");
  });
  it("a suppressed address is recorded as skipped, not as a failure, and the run goes on", async () => {
    const h = harness({ send: (_i, n) => (n === 2 ? { queued: false, suppressed: true } : { queued: true }) });
    const r = await runCampaign(h.deps, send());
    expect(r.status).toBe(200);
    expect(r.body).toMatchObject({ queued: 2, skipped: 1, failed: 0 });
  });
  it("stops at the first failure, keeps that claim, and gives back only the people it never tried", async () => {
    const h = harness({ send: (_i, n) => (n === 2 ? { queued: false, error: "send-transactional-email answered 500" } : { queued: true }) });
    const r = await runCampaign(h.deps, send("fc-update-passport", 4));
    expect(r.status).toBe(502);
    expect(r.body).toMatchObject({ queued: 1, failed: 1, not_attempted: 2, released: 2, stopped_early: true });
    expect(h.sent.map((s) => s.userId)).toEqual(["u1", "u2"]);
    const release = h.calls.find((c) => c.fn === "fc_email_release")!;
    expect(release.args.p_user_ids).toEqual(["u3", "u4"]);
    expect(h.calls.filter((c) => c.fn === "fc_email_mark").map((c) => `${c.args.p_user_id}:${c.args.p_status}`)).toEqual(["u1:enqueued", "u2:failed"]);
  });
  it("stops, and never releases the one in doubt, when it cannot record what happened", async () => {
    const h = harness({ markError: true });
    const r = await runCampaign(h.deps, send("fc-update-passport", 3));
    expect(r.body).toMatchObject({ stopped_early: true, not_attempted: 2 });
    expect((h.calls.find((c) => c.fn === "fc_email_release")!.args.p_user_ids as string[]).includes("u1")).toBe(false);
    expect(h.sent.map((s) => s.userId)).toEqual(["u1"]);
  });
  it("never puts an address or a name in its answer", async () => {
    const h = harness({ send: (_i, n) => (n === 2 ? { queued: false, error: "bad" } : { queued: true }) });
    const r = await runCampaign(h.deps, send());
    expect(JSON.stringify(r.body)).not.toMatch(/@|Dee/);
  });
});

describe("the function", () => {
  const src = readFileSync("supabase/functions/fc-email-campaign/index.ts", "utf8");
  it("answers only the service role, only to POST, and reads the deployment switch from a secret", () => {
    expect(src).toContain('caller.kind !== "service"');
    expect(src).toContain('req.method !== "POST"');
    expect(src).toContain('Deno.env.get("FC_EMAIL_SEND_ENABLED") === "true"');
  });
  it("sends only through send-transactional-email (which re-checks suppression and adds the unsubscribe link) and logs no address", () => {
    expect(src).toContain("/functions/v1/send-transactional-email");
    for (const other of ["send-notification-email", "send-invoice-email", "send-user-email", "send-reengagement", "send-broadcast-email"]) expect(src).not.toContain(other);
    const logged = [...src.matchAll(/console\.\w+\(([^;]*)\);/g)].map((m) => m[1].replace(/"[^"]*"/g, ""));
    expect(logged.length).toBeGreaterThan(0);
    for (const args of logged) expect(args).not.toMatch(/email|name|row|body|first/i);
  });
  it("is not scheduled or called by anything else in the repository", async () => {
    const { readdirSync } = await import("node:fs");
    const hits: string[] = [];
    for (const root of ["supabase/functions", "src", "supabase/migrations"]) {
      for (const f of readdirSync(root, { recursive: true, encoding: "utf8" })) {
        if (!/\.(ts|tsx|sql|toml)$/.test(f)) continue;
        const path = `${root}/${f}`;
        if (/fc-email-campaign\/|fcEmailCampaign|fc_email_claim_batch|20261216100000|founding_circle\.sql|fcEmailCampaign\.test/.test(path) || /foundingCircleEmails\.test|fcEmailCampaign\.test/.test(path)) continue;
        const text = readFileSync(path, "utf8");
        if (/fc-email-campaign|fc_email_claim_batch|fc_email_switch/.test(text)) hits.push(path);
      }
    }
    expect(hits).toEqual([]);
  });
});
