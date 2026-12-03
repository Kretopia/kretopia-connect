import { describe, expect, it } from "vitest";
import { shadowRecordDispute } from "../../../../supabase/functions/_shared/krepay/recordDispute";
import { shadowRecordStripeEvent } from "../../../../supabase/functions/_shared/krepay/recordPayment";
import { fakeDb } from "./fakeLedgerDb";

const PAYEE = "creator-1";
const paidInvoice = { id: "evt_pay", type: "checkout.session.completed", data: { object: { id: "cs_1", payment_status: "paid", payment_intent: "pi_1", amount_total: 5000, currency: "usd", metadata: { kind: "invoice", recipient_user_id: PAYEE } } } };
const dispute = (type: string, o: Record<string, unknown> = {}) => ({ id: `evt_${type}`, type, data: { object: { id: "dp_1", amount: 5000, currency: "usd", status: "needs_response", payment_intent: "pi_1", balance_transactions: [{ amount: -5000, fee: 1500 }], ...o } } });
const seeded = async () => { const f = fakeDb(); await shadowRecordStripeEvent(f.db, paidInvoice, "shadow"); return f; };
const names = (f: ReturnType<typeof fakeDb>, i: number) => f.entries[i].lines.map((l) => [[...f.accounts].find(([, v]) => v === l.account_id)![0].split("|").slice(1, 2)[0], l.direction, l.amount_minor]);

describe("KrePay dispute shadow recording", () => {
  it("is off unless set to shadow", async () => {
    const f = await seeded();
    expect(await shadowRecordDispute(f.db, dispute("charge.dispute.created"), "off")).toEqual({ status: "off" });
    expect(f.entries).toHaveLength(1);
  });

  it("money withdrawn is held at platform level, once, and never touches the payee", async () => {
    const f = await seeded();
    expect(await shadowRecordStripeEvent(f.db, dispute("charge.dispute.created"), "shadow")).toMatchObject({ status: "recorded", amountMinor: 5000 });
    await shadowRecordStripeEvent(f.db, dispute("charge.dispute.funds_withdrawn"), "shadow"); // same dispute, other event: same entry
    expect(f.entries).toHaveLength(2);
    expect(f.entries[1]).toMatchObject({ kind: "dispute_withdrawal", currency: "USD", key: "stripe:dispute:dp_1:withdrawn", provider_ref: "pi_1" });
    expect(names(f, 1)).toEqual([["dispute_holds", "debit", 5000], ["provider_clearing", "credit", 5000]]);
    const payee = f.entries[0].lines.find((l) => l.direction === "credit")!.account_id;
    expect(f.entries[1].lines.some((l) => l.account_id === payee)).toBe(false);
  });

  it("waits for evidence the money left: an inquiry, or a created event without a withdrawal, posts nothing", async () => {
    const f = await seeded();
    expect(await shadowRecordDispute(f.db, dispute("charge.dispute.created", { status: "warning_needs_response" }), "shadow")).toMatchObject({ status: "ignored", reason: "dispute_status" });
    expect(await shadowRecordDispute(f.db, dispute("charge.dispute.created", { balance_transactions: [] }), "shadow")).toMatchObject({ status: "ignored", reason: "dispute_status" });
    expect(await shadowRecordDispute(f.db, dispute("charge.dispute.funds_withdrawn", { balance_transactions: [] }), "shadow")).toMatchObject({ status: "recorded" }); // the money event itself
    expect(f.entries).toHaveLength(2);
  });

  it("skips what it cannot attribute to a recorded payment", async () => {
    const f = await seeded();
    expect(await shadowRecordDispute(f.db, dispute("charge.dispute.created", { payment_intent: "pi_unknown" }), "shadow")).toMatchObject({ status: "skipped", reason: "no_original_payment" });
    expect(await shadowRecordDispute(f.db, dispute("charge.dispute.created", { payment_intent: null }), "shadow")).toMatchObject({ status: "skipped", reason: "no_original_payment" });
    expect(await shadowRecordDispute(f.db, dispute("charge.dispute.created", { currency: "eur" }), "shadow")).toMatchObject({ status: "skipped", reason: "currency_mismatch" });
    expect(await shadowRecordDispute(f.db, dispute("charge.dispute.created", { amount: 5001 }), "shadow")).toMatchObject({ status: "skipped", reason: "refund_exceeds_payment" });
    expect(await shadowRecordDispute(f.db, dispute("charge.dispute.created", { amount: 0 }), "shadow")).toMatchObject({ status: "skipped", reason: "bad_amount" });
    expect(await shadowRecordDispute(f.db, dispute("charge.dispute.created", { currency: "xyz" }), "shadow")).toMatchObject({ status: "skipped", reason: "unsupported_currency" });
    expect(f.entries).toHaveLength(1);
  });

  it("won: the exact mirror of the withdrawal, once (closed won and funds_reinstated are the same fact)", async () => {
    const f = await seeded();
    await shadowRecordDispute(f.db, dispute("charge.dispute.created"), "shadow");
    expect(await shadowRecordDispute(f.db, dispute("charge.dispute.closed", { status: "won" }), "shadow")).toMatchObject({ status: "recorded", amountMinor: 5000 });
    await shadowRecordDispute(f.db, dispute("charge.dispute.funds_reinstated"), "shadow");
    expect(f.entries.filter((e) => e.kind === "reversal:dispute_withdrawal")).toHaveLength(1);
    expect(f.entries[2].reverses).toBe(f.entries[1].id);
    expect(names(f, 2)).toEqual([["dispute_holds", "credit", 5000], ["provider_clearing", "debit", 5000]]);
  });

  it("lost: the hold becomes an unallocated loss, once; a lost dispute is never reinstated afterwards", async () => {
    const f = await seeded();
    await shadowRecordDispute(f.db, dispute("charge.dispute.created"), "shadow");
    expect(await shadowRecordDispute(f.db, dispute("charge.dispute.closed", { status: "lost" }), "shadow")).toMatchObject({ status: "recorded", amountMinor: 5000 });
    await shadowRecordDispute(f.db, dispute("charge.dispute.closed", { status: "lost" }), "shadow");
    expect(f.entries.filter((e) => e.kind === "dispute_loss")).toHaveLength(1);
    expect(names(f, 2)).toEqual([["dispute_losses", "debit", 5000], ["dispute_holds", "credit", 5000]]);
    expect(await shadowRecordDispute(f.db, dispute("charge.dispute.funds_reinstated"), "shadow")).toMatchObject({ status: "skipped", reason: "nothing_new" });
  });

  it("an outcome without a recorded withdrawal posts nothing; other closing statuses are ignored", async () => {
    const f = await seeded();
    expect(await shadowRecordDispute(f.db, dispute("charge.dispute.closed", { status: "lost" }), "shadow")).toMatchObject({ status: "skipped", reason: "no_original_payment" });
    expect(await shadowRecordDispute(f.db, dispute("charge.dispute.closed", { status: "won" }), "shadow")).toMatchObject({ status: "skipped", reason: "no_original_payment" });
    expect(await shadowRecordDispute(f.db, dispute("charge.dispute.closed", { status: "warning_closed" }), "shadow")).toMatchObject({ status: "ignored", reason: "dispute_status" });
    expect(await shadowRecordDispute(f.db, dispute("charge.dispute.updated"), "shadow")).toMatchObject({ status: "ignored", reason: "event_type" });
    expect(f.entries).toHaveLength(1);
  });

  it("a lost dispute after a reinstatement is not posted either", async () => {
    const f = await seeded();
    await shadowRecordDispute(f.db, dispute("charge.dispute.created"), "shadow");
    await shadowRecordDispute(f.db, dispute("charge.dispute.funds_reinstated"), "shadow");
    expect(await shadowRecordDispute(f.db, dispute("charge.dispute.closed", { status: "lost" }), "shadow")).toMatchObject({ status: "skipped", reason: "nothing_new" });
  });

  it("never throws, whatever the database does", async () => {
    const boom = { from: () => { throw new Error("boom"); }, rpc: () => { throw new Error("boom"); } };
    expect(await shadowRecordDispute(boom, dispute("charge.dispute.created"), "shadow")).toMatchObject({ status: "failed", message: "boom" });
    const f = await seeded();
    const broken = { ...f.db, rpc: async () => ({ data: null, error: { message: "relation does not exist" } }) };
    expect(await shadowRecordDispute(broken, dispute("charge.dispute.created"), "shadow")).toMatchObject({ status: "failed" });
  });
});
