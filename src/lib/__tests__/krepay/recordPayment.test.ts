import { describe, expect, it } from "vitest";
import { ledgerMode, paymentEntrySpec, paymentFactsFromEvent, shadowRecordStripeEvent } from "../../../../supabase/functions/_shared/krepay/recordPayment";
import { readFileSync } from "node:fs";

type Line = { account_id: string; direction: "debit" | "credit"; amount_minor: number };
type Entry = { id: string; key: string; kind: string; currency: string; provider_ref: string | null; lines: Line[] };

// In-memory stand-in for the two RPCs and the two reads the recorder uses; same idempotency semantics as krepay_post_entry.
function fakeDb(opts: { failPost?: boolean } = {}) {
  const accounts = new Map<string, string>();
  const entries: Entry[] = [];
  const db = {
    rpc: async (fn: string, a: Record<string, unknown>) => {
      if (fn === "krepay_ensure_account") {
        const k = `${a.p_owner ?? "null"}|${a.p_kind}|${a.p_currency}`;
        if (!accounts.has(k)) accounts.set(k, `acc-${accounts.size + 1}`);
        return { data: accounts.get(k), error: null };
      }
      if (fn === "krepay_post_entry") {
        if (opts.failPost) return { data: null, error: { message: 'relation "krepay_journal_entries" does not exist' } };
        const lines = a.p_lines as Line[];
        const d = lines.filter((l) => l.direction === "debit").reduce((s, l) => s + l.amount_minor, 0);
        const c = lines.filter((l) => l.direction === "credit").reduce((s, l) => s + l.amount_minor, 0);
        if (d !== c) return { data: null, error: { message: "unbalanced" } };
        const existing = entries.find((e) => e.key === a.p_idempotency_key);
        if (existing) return { data: existing.id, error: null };
        const e = { id: `e-${entries.length + 1}`, key: a.p_idempotency_key as string, kind: a.p_kind as string, currency: a.p_currency as string, provider_ref: (a.p_provider_ref as string) ?? null, lines };
        entries.push(e);
        return { data: e.id, error: null };
      }
      if (fn === "krepay_refunded_minor") {
        const sum = entries.filter((e) => e.kind === "refund" && e.provider_ref === a.p_provider_ref).reduce((s, e) => s + e.lines.filter((l) => l.direction === "debit").reduce((x, l) => x + l.amount_minor, 0), 0);
        return { data: sum, error: null };
      }
      return { data: null, error: { message: "unknown rpc" } };
    },
    from: (table: string) => {
      const f: Record<string, unknown> = {};
      const q = {
        select: () => q,
        eq: (col: string, val: unknown) => { f[col] = val; return q; },
        maybeSingle: async () => {
          if (table === "krepay_journal_entries") { const e = entries.find((x) => x.kind === f.kind && x.provider_ref === f.provider_ref); return { data: e ? { id: e.id, currency: e.currency } : null }; }
          return { data: null };
        },
        then: (res: (v: unknown) => void) => {
          if (table === "krepay_journal_lines") { const e = entries.find((x) => x.id === f.entry_id); res({ data: e?.lines ?? [] }); } else res({ data: [] });
        },
      };
      return q;
    },
  };
  return { db, entries };
}

const session = (over: Record<string, unknown> = {}, meta: Record<string, string> = {}) => ({
  id: "evt_1", type: "checkout.session.completed",
  data: { object: { id: "cs_1", payment_status: "paid", payment_intent: "pi_1", amount_total: 5000, currency: "eur", metadata: { kind: "invoice", recipient_user_id: "user-a", ...meta }, ...over } },
});
const refund = (cumulative: number, id = "evt_r1") => ({ id, type: "charge.refunded", data: { object: { id: "ch_1", payment_intent: "pi_1", amount_refunded: cumulative, currency: "eur" } } });

describe("KrePay shadow recording", () => {
  it("is off unless explicitly set to shadow, and then touches nothing", async () => {
    const { db, entries } = fakeDb();
    expect(ledgerMode(undefined)).toBe("off");
    expect(ledgerMode("on")).toBe("off");
    expect(await shadowRecordStripeEvent(db, session(), undefined)).toEqual({ status: "off" });
    expect(entries).toHaveLength(0);
  });

  it("records a paid invoice and payment link as one balanced pair, in the provider's amount and currency", async () => {
    for (const kind of ["invoice", "payment_link"]) {
      const { db, entries } = fakeDb();
      const r = await shadowRecordStripeEvent(db, session({}, { kind }), "shadow");
      expect(r).toMatchObject({ status: "recorded", amountMinor: 5000 });
      expect(entries).toHaveLength(1);
      expect(entries[0]).toMatchObject({ kind: "payment", currency: "EUR", provider_ref: "pi_1" });
      expect(entries[0].lines.map((l) => [l.direction, l.amount_minor])).toEqual([["debit", 5000], ["credit", 5000]]);
    }
  });

  it("a redelivered event posts once", async () => {
    const { db, entries } = fakeDb();
    await shadowRecordStripeEvent(db, session(), "shadow");
    await shadowRecordStripeEvent(db, session(), "shadow");
    expect(entries).toHaveLength(1);
  });

  it("ignores or skips what it must not guess: unpaid, other kinds, no payee, bad amount, unknown currency", async () => {
    const { db, entries } = fakeDb();
    expect(await shadowRecordStripeEvent(db, session({ payment_status: "unpaid" }), "shadow")).toMatchObject({ status: "ignored", reason: "not_paid" });
    expect(await shadowRecordStripeEvent(db, session({}, { kind: "milestone" }), "shadow")).toMatchObject({ status: "ignored", reason: "kind_not_wired" });
    expect(await shadowRecordStripeEvent(db, { ...session(), type: "payment_intent.succeeded" }, "shadow")).toMatchObject({ status: "ignored", reason: "event_type" });
    expect(await shadowRecordStripeEvent(db, session({}, { recipient_user_id: "" }), "shadow")).toMatchObject({ status: "skipped", reason: "no_payee" });
    expect(await shadowRecordStripeEvent(db, session({ amount_total: 0 }), "shadow")).toMatchObject({ status: "skipped", reason: "bad_amount" });
    expect(await shadowRecordStripeEvent(db, session({ amount_total: 10.5 }), "shadow")).toMatchObject({ status: "skipped", reason: "bad_amount" });
    expect(await shadowRecordStripeEvent(db, session({ currency: "zzz" }), "shadow")).toMatchObject({ status: "skipped", reason: "unsupported_currency" });
    expect(entries).toHaveLength(0);
  });

  it("never throws: a missing ledger table or a throwing client reports failed and the caller carries on", async () => {
    const r1 = await shadowRecordStripeEvent(fakeDb({ failPost: true }).db, session(), "shadow");
    expect(r1).toMatchObject({ status: "failed" });
    const exploding = { from: () => { throw new Error("boom"); }, rpc: () => { throw new Error("boom"); } };
    expect(await shadowRecordStripeEvent(exploding, session(), "shadow")).toMatchObject({ status: "failed", message: "boom" });
    expect(await shadowRecordStripeEvent(exploding, refund(100), "shadow")).toMatchObject({ status: "failed" });
  });

  it("records refunds as exact deltas of the provider's cumulative figure, and never beyond the payment", async () => {
    const { db, entries } = fakeDb();
    await shadowRecordStripeEvent(db, session(), "shadow");
    expect(await shadowRecordStripeEvent(db, refund(1000), "shadow")).toMatchObject({ status: "recorded", amountMinor: 1000 });
    expect(await shadowRecordStripeEvent(db, refund(1000, "evt_r1b"), "shadow")).toMatchObject({ status: "skipped", reason: "nothing_new" });
    expect(await shadowRecordStripeEvent(db, refund(2500, "evt_r2"), "shadow")).toMatchObject({ status: "recorded", amountMinor: 1500 });
    expect(await shadowRecordStripeEvent(db, refund(5001, "evt_r3"), "shadow")).toMatchObject({ status: "skipped", reason: "refund_exceeds_payment" });
    const refunds = entries.filter((e) => e.kind === "refund");
    expect(refunds.map((e) => e.lines.find((l) => l.direction === "debit")!.amount_minor)).toEqual([1000, 1500]);
    // refund reverses the direction of the payment: payee side debited, clearing credited
    const pay = entries[0];
    expect(refunds[0].lines.find((l) => l.direction === "debit")!.account_id).toBe(pay.lines.find((l) => l.direction === "credit")!.account_id);
  });

  it("does not invent an original: a refund for a payment the ledger never saw is skipped", async () => {
    const { db, entries } = fakeDb();
    expect(await shadowRecordStripeEvent(db, refund(1000), "shadow")).toMatchObject({ status: "skipped", reason: "no_original_payment" });
    expect(entries).toHaveLength(0);
  });

  it("builds the entry spec from facts only", () => {
    const f = paymentFactsFromEvent(session());
    expect(f).toMatchObject({ payeeUserId: "user-a", currency: "EUR", amountMinor: 5000 });
    if ("status" in f) throw new Error("expected facts");
    expect(paymentEntrySpec(f)).toMatchObject({ idempotencyKey: "stripe:evt_1:payment", providerRef: "pi_1", debit: "provider_clearing", credit: "payee_settlement" });
  });

  it("the webhook calls it after the duplicate check, inside try/catch, and behind the mode switch", () => {
    const src = readFileSync("supabase/functions/stripe-marketplace-webhook/index.ts", "utf8");
    const claim = src.indexOf("const ledgerClaim = await claimWebhookEvent");
    const dup = src.indexOf('ledgerClaim === "duplicate"');
    const hook = src.indexOf("shadowRecordStripeEvent(supabaseAdmin");
    const dispatch = src.indexOf('if (event.type === "checkout.session.completed")');
    expect(claim).toBeGreaterThan(0);
    expect(hook).toBeGreaterThan(dup);
    expect(hook).toBeLessThan(dispatch);
    expect(src.slice(hook - 40, hook + 200)).toContain('Deno.env.get("KREPAY_LEDGER_MODE")');
    expect(src.slice(src.lastIndexOf("try {", hook), hook)).not.toMatch(/\bcatch\b/); // the hook sits inside its own try, before its catch
  });
});
