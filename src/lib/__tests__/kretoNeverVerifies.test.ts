// Priority C rule, kept true by a test: nothing a model writes becomes a verification or a ledger entry. The tools Kreto can
// reach only ever record a claim (self_reported / pending), the tools that confirm, vouch, publish or move money always wait
// for a person, and the words in Kreto's prompt never invite it to verify anything.
import { readFileSync, readdirSync, statSync } from "node:fs";
import path from "node:path";
import { describe, expect, it, vi } from "vitest";
import { TOOL_POLICY, toolPolicy } from "../../../supabase/functions/_shared/kretoToolPolicy";

vi.mock("npm:@supabase/supabase-js@2", () => ({ createClient: vi.fn() }));
// The server module is a Deno file (an `npm:` import): load it at run time so the browser app's type check never has to resolve it.
const CONTEXT_MODULE = "../../../supabase/functions/_shared/copilotContext";
const { renderContextPreamble } = (await import(/* @vite-ignore */ CONTEXT_MODULE)) as { renderContextPreamble: (ctx: never, surface?: string) => string };

const FUNCTIONS = path.resolve(__dirname, "../../../supabase/functions");
// Every function a Kreto model call can reach: the chat, the planner and executor, the orchestrator and its tool handlers, Desk,
// the watchers that propose, and the Kreto-only helpers. Deterministic system jobs (stage outcomes, imports) are not in this set.
const MODEL_REACHABLE = readdirSync(FUNCTIONS).filter((d) =>
  /^(agent-|copilot-|kreto-|desk-|thrive-|create-agent-proposal$|inbox-triage-agent$|money-agent-watch$|surface-agent-watch$)/.test(d) && statSync(path.join(FUNCTIONS, d)).isDirectory());

const sources = (dir: string): { file: string; text: string }[] =>
  readdirSync(path.join(FUNCTIONS, dir)).filter((f) => f.endsWith(".ts")).map((f) => ({ file: `${dir}/${f}`, text: readFileSync(path.join(FUNCTIONS, dir, f), "utf8") }));

describe("what a model-reachable function may write", () => {
  it("the set is not empty (the scan is real)", () => {
    expect(MODEL_REACHABLE.length).toBeGreaterThanOrEqual(20);
    expect(MODEL_REACHABLE).toEqual(expect.arrayContaining(["agent-orchestrator", "thrive-ai-chat", "desk-agent", "copilot-executor"]));
  });

  it("a credit is only ever recorded as a claim, never as verified, co-signed, elite, enterprise or imported-as-confirmed", () => {
    const writes: string[] = [];
    for (const dir of MODEL_REACHABLE) for (const { file, text } of sources(dir)) {
      for (const m of text.matchAll(/verification_status\s*:\s*["']([a-z_]+)["']/g)) writes.push(`${file}:${m[1]}`);
    }
    expect(writes.length).toBeGreaterThan(0); // desk-agent add_credit
    for (const w of writes) expect(w).toMatch(/:(self_reported|pending)$/);
  });

  it("no model-reachable function inserts, updates or deletes a money ledger, wallet, payout, commission or transaction table", () => {
    const hits: string[] = [];
    for (const dir of MODEL_REACHABLE) for (const { file, text } of sources(dir)) {
      for (const m of text.matchAll(/\.from\(\s*["'`]([a-z_]*(?:ledger|wallet|payout|commission|transaction)[a-z_]*)["'`]\s*\)\s*\.(insert|update|upsert|delete)\b/g)) hits.push(`${file}:${m[1]}.${m[2]}`);
    }
    expect(hits).toEqual([]);
  });

  it("none writes an endorsement directly: a confirmation comes from the person's own vouch, after their approval", () => {
    const hits: string[] = [];
    for (const dir of MODEL_REACHABLE) for (const { file, text } of sources(dir)) {
      if (/\.from\(\s*["']credit_endorsements["']\s*\)\s*\.(insert|update|upsert)\b/.test(text)) hits.push(file);
    }
    expect(hits).toEqual([]);
  });
});

describe("the tools that confirm, vouch, publish or move money always wait for a person", () => {
  const MUST_WAIT = ["vouch_credit", "request_vouch", "publish_credit", "send_payment_link", "draft_invoice", "draft_milestone_invoice", "draft_quote", "refresh_epk", "apply_to_gig"];
  const MUST_BE_LOCKED = ["charge_card", "booking_confirm_payment", "booking_change_payment_details"];
  it("each has a floor above safe_auto, and a person's own words for why", () => {
    for (const t of MUST_WAIT) { expect([t, toolPolicy(t).floor]).not.toEqual([t, "safe_auto"]); expect(toolPolicy(t).reason?.length ?? 0).toBeGreaterThan(0); }
    for (const t of MUST_BE_LOCKED) expect([t, toolPolicy(t).floor]).toEqual([t, "locked"]);
  });

  it("the tools that write to the person's own records on their own are known and listed; none verifies, publishes or moves money (add_credit records a self-reported claim)", () => {
    const autoWritesToRecords = Object.entries(TOOL_POLICY).filter(([, p]) => p.risk === "own_record" && p.floor === "safe_auto").map(([t]) => t).sort();
    expect(autoWritesToRecords).toEqual(["add_credit", "create_task", "mark_lead", "mark_task_done", "remember", "scan_receipt", "schedule_reminder"]);
  });
});

describe("Kreto's words never invite it to verify", () => {
  const ctx = { user_id: "u", full_name: "Jane Doe", first_name: "Jane", username: null, role: "Editor", sub_roles: null, location: null, account_type: null, bio: "I am the best editor.", skills: [], top_credits: [], active_projects: [], upcoming_events: [], unpaid_invoices_count: 0, unpaid_invoices_total: 0, invoice_currency: null, draft_invoices_count: 0, draft_invoices_total: 0, draft_invoices_currency: null, recent_credits_count: 0, recent_activity: { credits_added: [], tasks_completed: [], tasks_due_soon: [], new_connections: 0, unread_notifications: 0, last_notification_titles: [], invoices_paid: [], invoices_sent: [] } } as never;

  it("the facts block is not titled 'verified' and marks the person's own text as theirs", () => {
    const text = renderContextPreamble(ctx, "profile");
    const header = text.split("\n").find((l) => l.startsWith("=== USER FACTS"))!;
    expect(header).not.toMatch(/verified, from database/i);
    expect(header).toMatch(/not verified/i);
    expect(text).toMatch(/Bio \(written by the user, not verified\)/);
  });

  it("no surface prompt tells Kreto to verify credits or turn entries into Verified ones", () => {
    const chat = readFileSync(path.join(FUNCTIONS, "thrive-ai-chat/index.ts"), "utf8");
    expect(chat).not.toMatch(/turning unverified entries into Verified/i);
    expect(chat).not.toMatch(/bias toward verifying credits/i);
    expect(chat).toMatch(/only the people who worked on it can confirm it/);
  });
});
