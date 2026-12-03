import { beforeAll, beforeEach, describe, expect, it, vi } from "vitest";
import { MemoryDb } from "./memoryDb";

// The REAL stripe-wallet-webhook handler with the KrePay ledger in shadow mode: the ledger mirrors a payout Stripe reports as paid and must never
// change the answer or the creator_payouts row, whether it works, fails, or is switched off.
const world = vi.hoisted(() => ({
  handler: null as null | ((r: Request) => Promise<Response>),
  db: null as unknown as import("./memoryDb").MemoryDb,
  mode: undefined as string | undefined,
  rpcCalls: [] as { fn: string; args: Record<string, unknown> }[],
  ledgerFails: false,
}));

vi.mock("https://deno.land/std@0.190.0/http/server.ts", () => ({ serve: (h: (r: Request) => Promise<Response>) => { world.handler = h; } }));
vi.mock("https://esm.sh/@supabase/supabase-js@2.57.2", () => ({
  createClient: () => ({
    from: (t: string) => world.db.from(t),
    rpc: async (fn: string, args: Record<string, unknown>) => {
      world.rpcCalls.push({ fn, args });
      if (world.ledgerFails) return { data: null, error: { message: "function public.krepay_ensure_account does not exist" } };
      return { data: fn === "krepay_ensure_account" ? `acc-${String(args.p_kind)}-${String(args.p_owner)}` : "entry-1", error: null };
    },
  }),
}));
vi.mock("https://esm.sh/stripe@18.5.0", () => ({
  default: class {
    webhooks = { constructEventAsync: async (body: string, sig: string) => { if (sig !== "valid") throw new Error("bad signature"); return JSON.parse(body); } };
  },
}));

const ENV = (): Record<string, string | undefined> => ({ STRIPE_MODE: "test", STRIPE_SECRET_KEY_TEST: "sk_test_1", STRIPE_WALLET_WEBHOOK_SECRET: "whsec_1", SUPABASE_URL: "https://x.supabase.co", SUPABASE_SERVICE_ROLE_KEY: "s", KREPAY_LEDGER_MODE: world.mode });
let seq = 0;
const payoutEvent = (type: string, status: string, over: Record<string, unknown> = {}) => ({
  id: `evt_${++seq}`, type, livemode: false, account: "acct_creator",
  data: { object: { id: "po_1", amount: 4000, currency: "usd", status, arrival_date: 1_800_000_000, failure_message: null, ...over } },
});
const send = (event: unknown, sig = "valid") => world.handler!(new Request("https://fn.example/x", { method: "POST", headers: { "stripe-signature": sig }, body: JSON.stringify(event) }));
const ledgerCalls = () => world.rpcCalls.filter((c) => c.fn.startsWith("krepay_"));

beforeAll(async () => {
  (globalThis as unknown as { Deno: unknown }).Deno = { env: { get: (k: string) => ENV()[k] } };
  vi.spyOn(console, "log").mockImplementation(() => {});
  vi.spyOn(console, "error").mockImplementation(() => {});
  await import("../../../../supabase/functions/stripe-wallet-webhook/index.ts");
});
beforeEach(() => {
  world.db = new MemoryDb();
  world.db.seed("creator_wallets", [{ user_id: "creator-1", stripe_account_id: "acct_creator", payouts_enabled: true }]);
  world.db.seed("creator_payouts", [{ id: "p1", user_id: "creator-1", stripe_payout_id: "po_1", amount_cents: 4000, currency: "USD", status: "pending" }]);
  world.rpcCalls = []; world.ledgerFails = false; world.mode = undefined;
});

describe("stripe-wallet-webhook with the KrePay ledger in shadow mode", () => {
  const run = async (mode: string | undefined, fails: boolean) => {
    world.db = new MemoryDb();
    world.db.seed("creator_wallets", [{ user_id: "creator-1", stripe_account_id: "acct_creator", payouts_enabled: true }]);
    world.db.seed("creator_payouts", [{ id: "p1", user_id: "creator-1", stripe_payout_id: "po_1", amount_cents: 4000, currency: "USD", status: "pending" }]);
    world.rpcCalls = []; world.ledgerFails = fails; world.mode = mode;
    const res = await send(payoutEvent("payout.paid", "paid"));
    return { status: res.status, text: await res.text(), payouts: world.db.rows("creator_payouts").map((r) => ({ status: r.status, amount: r.amount_cents })) };
  };

  it("same answer, same creator_payouts row: off, shadow working, shadow broken; the ledger gets the paid payout", async () => {
    const off = await run(undefined, false);
    expect(off).toEqual({ status: 200, text: "ok", payouts: [{ status: "paid", amount: 4000 }] });
    expect(ledgerCalls()).toHaveLength(0);
    const on = await run("shadow", false);
    expect(on).toEqual(off);
    const post = ledgerCalls().find((c) => c.fn === "krepay_post_entry");
    expect(post?.args).toMatchObject({ p_kind: "payout", p_currency: "USD", p_idempotency_key: "stripe:payout:po_1:paid", p_provider_ref: "po_1" });
    expect((post!.args.p_lines as { direction: string; amount_minor: number }[]).map((l) => [l.direction, l.amount_minor])).toEqual([["debit", 4000], ["credit", 4000]]);
    const broken = await run("shadow", true);
    expect(broken).toEqual(off);
  });

  it("a payout that is only in transit, or that belongs to no known creator, posts nothing and is answered as before", async () => {
    world.mode = "shadow";
    expect((await send(payoutEvent("payout.updated", "in_transit"))).status).toBe(200);
    expect((await send({ ...payoutEvent("payout.paid", "paid"), account: "acct_stranger" })).status).toBe(200);
    expect(ledgerCalls().filter((c) => c.fn === "krepay_post_entry")).toHaveLength(0);
  });

  it("an unsigned or badly signed event never reaches the ledger", async () => {
    world.mode = "shadow";
    expect((await send(payoutEvent("payout.paid", "paid"), "forged")).status).toBe(400);
    expect(world.rpcCalls).toHaveLength(0);
  });
});
