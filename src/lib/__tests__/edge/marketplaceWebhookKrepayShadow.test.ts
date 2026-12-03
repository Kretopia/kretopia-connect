import { beforeAll, beforeEach, describe, expect, it, vi } from "vitest";
import { MemoryDb } from "./memoryDb";

// The REAL stripe-marketplace-webhook handler with the KrePay ledger in shadow mode: the ledger observes a confirmed payment and must never
// change the answer, the invoice update or the notification, whether it works, fails, or is switched off.
const world = vi.hoisted(() => ({
  handler: null as null | ((r: Request) => Promise<Response>),
  db: null as unknown as import("./memoryDb").MemoryDb,
  mode: undefined as string | undefined,
  rpcCalls: [] as { fn: string; args: Record<string, unknown> }[],
  rpcFails: false,
}));

vi.mock("https://deno.land/std@0.190.0/http/server.ts", () => ({ serve: (h: (r: Request) => Promise<Response>) => { world.handler = h; } }));
vi.mock("npm:@supabase/supabase-js@2.57.2", () => ({
  createClient: () => ({
    from: (t: string) => world.db.from(t),
    rpc: async (fn: string, args: Record<string, unknown>) => {
      world.rpcCalls.push({ fn, args });
      if (world.rpcFails) return { data: null, error: { message: 'function public.krepay_ensure_account does not exist' } };
      if (fn === "krepay_ensure_account") return { data: `acc-${String(args.p_kind)}`, error: null };
      if (fn === "krepay_post_entry") return { data: "entry-1", error: null };
      return { data: null, error: null };
    },
    auth: { admin: { getUserById: async () => ({ data: { user: { email: "x@example.com" } } }) } },
  }),
}));
vi.mock("https://esm.sh/stripe@18.5.0", () => {
  class FakeStripe {
    static createSubtleCryptoProvider() { return {}; }
    webhooks = { constructEventAsync: async (body: string, sig: string) => { if (sig !== "valid") throw new Error("bad signature"); return JSON.parse(body); } };
    paymentIntents = { retrieve: async () => ({ status: "requires_capture" }) };
    charges = { retrieve: async () => ({ payment_intent: "pi_paid" }) };
    transfers = { create: async () => ({ id: "tr_1" }) };
  }
  return { default: FakeStripe };
});

const ENV = (): Record<string, string | undefined> => ({ STRIPE_MODE: "test", STRIPE_SECRET_KEY_TEST: "sk_test_1", STRIPE_MARKETPLACE_WEBHOOK_SECRET: "whsec_1", SUPABASE_URL: "https://x.supabase.co", KREPAY_LEDGER_MODE: world.mode });
let seq = 0;
const paidInvoice = () => ({ id: `evt_k${++seq}`, type: "checkout.session.completed", livemode: false, data: { object: { id: "cs_inv", payment_status: "paid", payment_intent: "pi_inv", amount_total: 4200, currency: "eur", metadata: { kind: "invoice", invoice_id: "inv1", recipient_user_id: "creator" } } } });
const deliver = (event: unknown) => world.handler!(new Request("https://fn.example/webhook", { method: "POST", headers: { "stripe-signature": "valid" }, body: JSON.stringify(event) }));

beforeAll(async () => {
  (globalThis as unknown as { Deno: unknown }).Deno = { env: { get: (k: string) => ENV()[k] } };
  vi.spyOn(console, "log").mockImplementation(() => {});
  await import("../../../../supabase/functions/stripe-marketplace-webhook/index.ts");
});
beforeEach(() => {
  world.db = new MemoryDb();
  world.db.seed("invoices", [{ id: "inv1", status: "sent", stripe_payment_intent_id: null }]);
  world.rpcCalls = [];
  world.rpcFails = false;
  world.mode = undefined;
});

describe("stripe-marketplace-webhook with the KrePay ledger in shadow mode", () => {
  it("off by default: the ledger is never called and the invoice is marked paid as before", async () => {
    const res = await deliver(paidInvoice());
    expect(res.status).toBe(200);
    expect(world.rpcCalls).toHaveLength(0);
    expect(world.db.rows("invoices")[0].status).toBe("paid");
  });

  it("shadow: posts one balanced payment entry and still answers and updates exactly as before", async () => {
    world.mode = "shadow";
    const res = await deliver(paidInvoice());
    expect(res.status).toBe(200);
    expect(world.db.rows("invoices")[0]).toMatchObject({ status: "paid", stripe_payment_intent_id: "pi_inv" });
    const post = world.rpcCalls.find((c) => c.fn === "krepay_post_entry");
    expect(post?.args).toMatchObject({ p_kind: "payment", p_currency: "EUR", p_provider_ref: "pi_inv" });
    const lines = post!.args.p_lines as { direction: string; amount_minor: number }[];
    expect(lines.map((l) => [l.direction, l.amount_minor])).toEqual([["debit", 4200], ["credit", 4200]]);
  });

  it("shadow with a broken or missing ledger: same answer, same invoice update, nothing thrown", async () => {
    world.mode = "shadow";
    world.rpcFails = true;
    const res = await deliver(paidInvoice());
    expect(res.status).toBe(200);
    expect(world.db.rows("invoices")[0].status).toBe("paid");
  });
});
