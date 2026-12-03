/* eslint-disable @typescript-eslint/no-explicit-any -- test doubles for a query builder and untyped provider payloads */
import { describe, expect, it } from "vitest";
import { buildPaddleSignatureHeader } from "../../../../supabase/functions/_shared/paddleSignature";
import { handlePaddleWebhook } from "../../../../supabase/functions/_shared/paddleWebhook";

// The REAL Paddle webhook handler with the KrePay ledger in shadow mode: the ledger mirrors a completed plan payment and must never change
// the answer, the event ledger or the profile, whether it works, fails, or is switched off.
const SECRET = "pdl_ntfset_fixture_primary_00000000";
const NOW = 1_800_000_000;
const ENV = (mode?: string): Record<string, string | undefined> => ({ BILLING_PROVIDER: "paddle", PADDLE_ENV: "sandbox", PADDLE_API_KEY: "pdl_sdbx_apikey_fixture", PADDLE_WEBHOOK_SECRET: SECRET, PADDLE_CLIENT_TOKEN: "test_fixture_client_token", KREPAY_LEDGER_MODE: mode });

const completed = (id = "evt_t1") => ({
  event_id: id, event_type: "transaction.completed", occurred_at: new Date(NOW * 1000).toISOString(),
  data: { id: "txn_1", status: "completed", currency_code: "USD", subscription_id: "sub_unknown", details: { totals: { currency_code: "USD", subtotal: "2900", discount: "0", tax: "232", total: "3132", fee: "172", earnings: "2728" } } },
});

function world(opts: { ledgerFails?: boolean } = {}) {
  const events = new Map<string, unknown>();
  const rpcCalls: { fn: string; args: Record<string, unknown> }[] = [];
  const db = {
    from(table: string) {
      if (table === "paddle_webhook_events") {
        return {
          insert: async (row: { event_id: string }) => { if (events.has(row.event_id)) return { error: { code: "23505" } }; events.set(row.event_id, row); return { error: null }; },
          delete: () => ({ eq: async (_c: string, id: string) => { events.delete(id); return { error: null }; } }),
        };
      }
      const b: any = { select: () => b, eq: () => b, or: () => b, maybeSingle: async () => ({ data: null, error: null }), update: () => b };
      return b;
    },
    rpc: async (fn: string, args: Record<string, unknown>) => {
      rpcCalls.push({ fn, args });
      if (opts.ledgerFails) return { data: null, error: { message: "function public.krepay_ensure_account does not exist" } };
      return { data: fn === "krepay_ensure_account" ? `acc-${String(args.p_kind)}` : "entry-1", error: null };
    },
  };
  return { db, events, rpcCalls };
}
const deliver = async (event: unknown, w: ReturnType<typeof world>, mode?: string, secret = SECRET) => {
  const raw = JSON.stringify(event);
  const req = new Request("https://fn.example/paddle-webhook", { method: "POST", headers: { "paddle-signature": await buildPaddleSignatureHeader(raw, secret, NOW) }, body: raw });
  const res = await handlePaddleWebhook(req, { db: w.db as any, env: ENV(mode), nowSeconds: NOW, log: () => {} });
  return { status: res.status, text: await res.text() };
};

describe("paddle-webhook with the KrePay ledger in shadow mode", () => {
  it("same answer and same event ledger: off, shadow working, shadow broken; the ledger gets revenue, fee and clearing (even with no matching member)", async () => {
    const off = world(); const resOff = await deliver(completed(), off);
    expect(resOff).toEqual({ status: 200, text: "ok" });
    expect(off.rpcCalls).toHaveLength(0);
    const on = world(); const resOn = await deliver(completed(), on, "shadow");
    expect(resOn).toEqual(resOff);
    expect([...on.events.keys()]).toEqual([...off.events.keys()]);
    const post = on.rpcCalls.find((c) => c.fn === "krepay_post_entry");
    expect(post?.args).toMatchObject({ p_kind: "subscription_payment", p_currency: "USD", p_idempotency_key: "paddle:txn:txn_1:completed", p_provider_ref: "txn_1" });
    expect((post!.args.p_lines as { direction: string; amount_minor: number }[]).map((l) => [l.direction, l.amount_minor])).toEqual([["debit", 2728], ["debit", 172], ["credit", 2900]]);
    const broken = world({ ledgerFails: true }); const resBroken = await deliver(completed(), broken, "shadow");
    expect(resBroken).toEqual(resOff);
    expect([...broken.events.keys()]).toEqual([...off.events.keys()]);
  });

  it("a subscription event posts nothing, and an unsigned or badly signed delivery never reaches the ledger", async () => {
    const w = world();
    const sub = { event_id: "evt_s", event_type: "subscription.created", occurred_at: new Date(NOW * 1000).toISOString(), data: { id: "sub_1", status: "active", items: [] } };
    expect((await deliver(sub, w, "shadow")).status).toBe(200);
    expect(w.rpcCalls.filter((c) => c.fn === "krepay_post_entry")).toHaveLength(0);
    const forged = world();
    expect((await deliver(completed("evt_f"), forged, "shadow", "wrong")).status).toBe(400);
    expect(forged.rpcCalls).toHaveLength(0);
    expect(forged.events.size).toBe(0);
  });

  it("a redelivery of the same event is answered 200 and posts nothing again", async () => {
    const w = world();
    await deliver(completed(), w, "shadow");
    const calls = w.rpcCalls.length;
    expect((await deliver(completed(), w, "shadow")).status).toBe(200);
    expect(w.rpcCalls).toHaveLength(calls);
  });
});
