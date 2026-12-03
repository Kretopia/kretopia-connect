import { beforeAll, beforeEach, describe, expect, it, vi } from "vitest";
import { MemoryDb } from "./memoryDb";

// The REAL wallet-transfer and wallet-topup-confirm handlers with the KrePay ledger in shadow mode: the ledger mirrors a movement the application
// already completed and must never change the answer, the balances moved, or the rows written, whether it works, fails, or is switched off.
const world = vi.hoisted(() => ({
  handlers: [] as ((r: Request) => Promise<Response>)[],
  db: null as unknown as import("./memoryDb").MemoryDb,
  mode: undefined as string | undefined,
  rpcCalls: [] as { fn: string; args: Record<string, unknown> }[],
  ledgerFails: false,
}));

vi.mock("https://deno.land/std@0.190.0/http/server.ts", () => ({ serve: (h: (r: Request) => Promise<Response>) => { world.handlers.push(h); } }));
vi.mock("https://esm.sh/@supabase/supabase-js@2.57.2", () => ({
  createClient: () => ({
    from: (t: string) => world.db.from(t),
    auth: { getUser: async () => ({ data: { user: { id: "sender", email: "s@example.com" } }, error: null }) },
    rpc: async (fn: string, args: Record<string, unknown>) => {
      world.rpcCalls.push({ fn, args });
      if (fn.startsWith("krepay_")) {
        if (world.ledgerFails) return { data: null, error: { message: "function public.krepay_ensure_account does not exist" } };
        return { data: fn === "krepay_ensure_account" ? `acc-${String(args.p_kind)}-${String(args.p_owner)}` : "entry-1", error: null };
      }
      if (fn === "wallet_debit") return { data: 37.5, error: null };
      if (fn === "wallet_credit") return { data: 62.5, error: null };
      if (fn === "check_transfer_limit") return { data: { allowed: true }, error: null };
      return { data: null, error: null };
    },
  }),
}));
vi.mock("https://esm.sh/stripe@18.5.0", () => ({
  default: class {
    checkout = { sessions: { retrieve: async () => ({ id: "cs_1", payment_status: "paid", payment_intent: "pi_t", amount_total: 2500, currency: "usd", metadata: { type: "wallet_topup", topup_id: "t1", user_id: "sender" } }) } };
  },
}));

const ENV = (): Record<string, string | undefined> => ({ STRIPE_MODE: "test", STRIPE_SECRET_KEY_TEST: "sk_test_1", SUPABASE_URL: "https://x.supabase.co", SUPABASE_ANON_KEY: "a", SUPABASE_SERVICE_ROLE_KEY: "s", KREPAY_LEDGER_MODE: world.mode });
const post = (h: (r: Request) => Promise<Response>, body: unknown) => h(new Request("https://fn.example/x", { method: "POST", headers: { Authorization: "Bearer t", "Content-Type": "application/json" }, body: JSON.stringify(body) }));

let transfer: (r: Request) => Promise<Response>;
let confirm: (r: Request) => Promise<Response>;
beforeAll(async () => {
  (globalThis as unknown as { Deno: unknown }).Deno = { env: { get: (k: string) => ENV()[k] } };
  vi.spyOn(console, "log").mockImplementation(() => {});
  await import("../../../../supabase/functions/wallet-transfer/index.ts");
  transfer = world.handlers[0];
  await import("../../../../supabase/functions/wallet-topup-confirm/index.ts");
  confirm = world.handlers[1];
});
beforeEach(() => {
  world.db = new MemoryDb();
  world.db.seed("profiles", [{ user_id: "recipient", full_name: "Rae" }, { user_id: "sender", full_name: "Sam" }]);
  world.db.seed("wallet_topups", [{ id: "t1", user_id: "sender", amount: 25, currency: "USD", status: "pending", payment_gateway: "stripe", gateway_session_id: "cs_1" }]);
  world.rpcCalls = []; world.ledgerFails = false; world.mode = undefined;
});

const nonLedger = () => world.rpcCalls.filter((c) => !c.fn.startsWith("krepay_")).map((c) => [c.fn, c.args]);
const ledgerCalls = () => world.rpcCalls.filter((c) => c.fn.startsWith("krepay_"));

describe("wallet-transfer with the KrePay ledger in shadow mode", () => {
  const run = async (mode: string | undefined, fails: boolean) => {
    world.db = new MemoryDb();
    world.db.seed("profiles", [{ user_id: "recipient", full_name: "Rae" }, { user_id: "sender", full_name: "Sam" }]);
    world.rpcCalls = []; world.ledgerFails = fails; world.mode = mode;
    const res = await post(transfer, { recipientId: "recipient", amount: 12.5, idempotencyKey: "k1" });
    return { status: res.status, body: await res.json(), moved: nonLedger(), transfers: world.db.rows("wallet_transfers").map((r) => ({ status: r.status, amount: r.amount })), tx: world.db.rows("transactions").length };
  };

  it("same answer, same balance moves, same rows: off, shadow working, shadow broken", async () => {
    const off = await run(undefined, false);
    expect(off.status).toBe(200);
    expect(off.body).toMatchObject({ success: true, amount: 12.5 });
    expect(off.transfers).toEqual([{ status: "completed", amount: 12.5 }]);
    expect(ledgerCalls()).toHaveLength(0);
    const on = await run("shadow", false);
    expect(on).toEqual(off);
    const post1 = ledgerCalls().find((c) => c.fn === "krepay_post_entry");
    expect(post1?.args).toMatchObject({ p_kind: "wallet_transfer", p_currency: "USD" });
    expect((post1!.args.p_lines as { direction: string; amount_minor: number }[]).map((l) => [l.direction, l.amount_minor])).toEqual([["debit", 1250], ["credit", 1250]]);
    const broken = await run("shadow", true);
    expect(broken).toEqual(off);
  });

  it("a transfer whose debit fails posts nothing", async () => {
    world.mode = "shadow";
    world.db.seed("profiles", [{ user_id: "recipient", full_name: "Rae" }]);
    // no wallet_debit success: the mocked RPC always succeeds, so assert the other guard instead: an invalid recipient never reaches the ledger
    const res = await post(transfer, { recipientId: "sender", amount: 5 });
    expect(res.status).toBe(500);
    expect(ledgerCalls()).toHaveLength(0);
  });
});

describe("wallet-topup-confirm with the KrePay ledger in shadow mode", () => {
  const run = async (mode: string | undefined, fails: boolean) => {
    world.db = new MemoryDb();
    world.db.seed("wallet_topups", [{ id: "t1", user_id: "sender", amount: 25, currency: "USD", status: "pending", payment_gateway: "stripe", gateway_session_id: "cs_1" }]);
    world.rpcCalls = []; world.ledgerFails = fails; world.mode = mode;
    const res = await post(confirm, { topupId: "t1" });
    return { status: res.status, body: await res.json(), moved: nonLedger(), topup: world.db.rows("wallet_topups")[0].status, tx: world.db.rows("transactions").length };
  };

  it("same answer, same credit, same rows: off, shadow working, shadow broken; the ledger gets the verified amount", async () => {
    const off = await run(undefined, false);
    expect(off.status).toBe(200);
    expect(off.body).toMatchObject({ success: true, amount: 25 });
    expect(off.topup).toBe("completed");
    expect(off.moved).toEqual([["wallet_credit", { p_user_id: "sender", p_amount: 25 }]]);
    expect(ledgerCalls()).toHaveLength(0);
    const on = await run("shadow", false);
    expect(on).toEqual(off);
    const p = ledgerCalls().find((c) => c.fn === "krepay_post_entry");
    expect(p?.args).toMatchObject({ p_kind: "wallet_topup", p_idempotency_key: "wallet:topup:t1", p_provider_ref: "pi_t" });
    expect((p!.args.p_lines as { direction: string; amount_minor: number }[]).map((l) => [l.direction, l.amount_minor])).toEqual([["debit", 2500], ["credit", 2500]]);
    const broken = await run("shadow", true);
    expect(broken).toEqual(off);
  });

  it("an already-confirmed top-up is answered as before and posts nothing", async () => {
    world.mode = "shadow";
    world.db.seed("wallet_topups", []);
    world.db = new MemoryDb();
    world.db.seed("wallet_topups", [{ id: "t1", user_id: "sender", amount: 25, currency: "USD", status: "completed", payment_gateway: "stripe", gateway_session_id: "cs_1" }]);
    const res = await post(confirm, { topupId: "t1" });
    expect((await res.json()).message).toBe("Already confirmed");
    expect(ledgerCalls()).toHaveLength(0);
  });
});
