import { describe, expect, it } from "vitest";
import { shadowRecordPaddleEvent, shadowRecordPaddleTransaction } from "../../../../supabase/functions/_shared/krepay/recordSubscription";
import { fakeDb } from "./fakeLedgerDb";

const txn = (over: Record<string, unknown> = {}, totals: Record<string, unknown> = {}) => ({
  event_id: "evt_1", event_type: "transaction.completed",
  data: { id: "txn_1", status: "completed", currency_code: "USD", subscription_id: "sub_1", details: { totals: { currency_code: "USD", subtotal: "2900", discount: "0", tax: "232", total: "3132", fee: "172", earnings: "2728", ...totals } }, ...over },
});
const names = (f: ReturnType<typeof fakeDb>, i: number) => f.entries[i].lines.map((l) => [[...f.accounts].find(([, v]) => v === l.account_id)![0].split("|")[1], l.direction, l.amount_minor]);

describe("KrePay Paddle plan-payment shadow recording", () => {
  it("is off unless set to shadow", async () => {
    const f = fakeDb();
    expect(await shadowRecordPaddleTransaction(f.db, txn(), undefined)).toEqual({ status: "off" });
    expect(f.entries).toHaveLength(0);
  });

  it("records revenue net of tax with Paddle's fee, once per transaction, and never the tax", async () => {
    const f = fakeDb();
    expect(await shadowRecordPaddleTransaction(f.db, txn(), "shadow")).toMatchObject({ status: "recorded", amountMinor: 2900 });
    await shadowRecordPaddleTransaction(f.db, { ...txn(), event_id: "evt_other" }, "shadow");
    expect(f.entries).toHaveLength(1);
    expect(f.entries[0]).toMatchObject({ kind: "subscription_payment", currency: "USD", key: "paddle:txn:txn_1:completed", provider_ref: "txn_1" });
    expect(names(f, 0)).toEqual([["provider_clearing", "debit", 2728], ["provider_fees", "debit", 172], ["platform_revenue", "credit", 2900]]);
  });

  it("a zero fee gives a two-line entry; a discounted price is the net the buyer actually paid", async () => {
    const f = fakeDb();
    await shadowRecordPaddleTransaction(f.db, txn({}, { fee: "0", earnings: "2900", tax: "232", total: "3132", discount: "0" }), "shadow");
    expect(names(f, 0)).toEqual([["provider_clearing", "debit", 2900], ["platform_revenue", "credit", 2900]]);
    const g = fakeDb();
    await shadowRecordPaddleTransaction(g.db, txn({ id: "txn_d" }, { subtotal: "2900", discount: "900", tax: "160", total: "2160", fee: "130", earnings: "1870" }), "shadow");
    expect(names(g, 0)).toEqual([["provider_clearing", "debit", 1870], ["provider_fees", "debit", 130], ["platform_revenue", "credit", 2000]]);
  });

  it("skips what it cannot trust: figures that do not add up, missing parts, free, foreign currency", async () => {
    const f = fakeDb();
    expect(await shadowRecordPaddleTransaction(f.db, txn({}, { earnings: "2729" }), "shadow")).toMatchObject({ status: "skipped", reason: "amount_mismatch" });
    expect(await shadowRecordPaddleTransaction(f.db, txn({}, { fee: null }), "shadow")).toMatchObject({ status: "skipped", reason: "no_breakdown" });
    expect(await shadowRecordPaddleTransaction(f.db, txn({}, { tax: "-5" }), "shadow")).toMatchObject({ status: "skipped", reason: "no_breakdown" });
    expect(await shadowRecordPaddleTransaction(f.db, txn({ details: {} }), "shadow")).toMatchObject({ status: "skipped", reason: "no_breakdown" });
    expect(await shadowRecordPaddleTransaction(f.db, txn({}, { earnings: "0", fee: "0", tax: "0", total: "0", subtotal: "0" }), "shadow")).toMatchObject({ status: "skipped", reason: "bad_amount" });
    expect(await shadowRecordPaddleTransaction(f.db, txn({ currency_code: "EUR" }), "shadow")).toMatchObject({ status: "skipped", reason: "currency_mismatch" });
    expect(await shadowRecordPaddleTransaction(f.db, txn({ currency_code: "XYZ" }, { currency_code: "XYZ" }), "shadow")).toMatchObject({ status: "skipped", reason: "unsupported_currency" });
    expect(await shadowRecordPaddleTransaction(f.db, txn({ id: "" }), "shadow")).toMatchObject({ status: "skipped" });
    expect(f.entries).toHaveLength(0);
  });

  it("ignores every other event and every status but completed", async () => {
    const f = fakeDb();
    expect(await shadowRecordPaddleTransaction(f.db, { ...txn(), event_type: "subscription.created" }, "shadow")).toMatchObject({ status: "ignored", reason: "event_type" });
    expect(await shadowRecordPaddleTransaction(f.db, txn({ status: "billed" }), "shadow")).toMatchObject({ status: "ignored", reason: "not_paid" });
    expect(f.entries).toHaveLength(0);
  });

  it("never throws, whatever the database does", async () => {
    const boom = { from: () => { throw new Error("boom"); }, rpc: () => { throw new Error("boom"); } };
    expect(await shadowRecordPaddleTransaction(boom, txn(), "shadow")).toMatchObject({ status: "failed", message: "boom" });
    expect(await shadowRecordPaddleTransaction(fakeDb({ failPost: true }).db, txn(), "shadow")).toMatchObject({ status: "failed" });
  });
});

describe("KrePay Paddle refund shadow recording", () => {
  const adj = (over: Record<string, unknown> = {}, totals: Record<string, unknown> = {}, type = "adjustment.updated") => ({
    event_id: `evt_${type}`, event_type: type,
    data: { id: "adj_1", action: "refund", type: "full", status: "approved", transaction_id: "txn_1", currency_code: "USD", totals: { currency_code: "USD", subtotal: "2900", tax: "232", total: "3132", fee: "172", earnings: "2728", ...totals }, ...over },
  });
  const paidFirst = async () => { const f = fakeDb(); await shadowRecordPaddleEvent(f.db, txn(), "shadow"); return f; };

  it("is off unless set to shadow, and the dispatcher keeps routing transactions", async () => {
    const f = await paidFirst();
    expect(await shadowRecordPaddleEvent(f.db, adj(), undefined)).toEqual({ status: "off" });
    expect(f.entries).toHaveLength(1);
    expect(f.entries[0].kind).toBe("subscription_payment");
  });

  it("an approved refund mirrors the payment: revenue reversed, clearing and fee given back, once per adjustment", async () => {
    const f = await paidFirst();
    expect(await shadowRecordPaddleEvent(f.db, adj(), "shadow")).toMatchObject({ status: "recorded", amountMinor: 2900 });
    await shadowRecordPaddleEvent(f.db, adj({}, {}, "adjustment.created"), "shadow"); // same adjustment, other event
    expect(f.entries).toHaveLength(2);
    expect(f.entries[1]).toMatchObject({ kind: "subscription_refund", currency: "USD", key: "paddle:adj:adj_1:approved", provider_ref: "txn_1" });
    expect(names(f, 1)).toEqual([["platform_revenue", "debit", 2900], ["provider_clearing", "credit", 2728], ["provider_fees", "credit", 172]]);
  });

  it("a partial refund, then another, up to the payment and not beyond", async () => {
    const f = await paidFirst();
    expect(await shadowRecordPaddleEvent(f.db, adj({ id: "adj_a", type: "partial" }, { subtotal: "1450", tax: "116", total: "1566", fee: "86", earnings: "1364" }), "shadow")).toMatchObject({ status: "recorded", amountMinor: 1450 });
    expect(await shadowRecordPaddleEvent(f.db, adj({ id: "adj_b", type: "partial" }, { subtotal: "1450", tax: "116", total: "1566", fee: "86", earnings: "1364" }), "shadow")).toMatchObject({ status: "recorded", amountMinor: 1450 });
    expect(await shadowRecordPaddleEvent(f.db, adj({ id: "adj_c", type: "partial" }, { subtotal: "100", tax: "8", total: "108", fee: "6", earnings: "94" }), "shadow")).toMatchObject({ status: "skipped", reason: "refund_exceeds_payment" });
    expect(f.entries.filter((e) => e.kind === "subscription_refund")).toHaveLength(2);
  });

  it("pending, rejected and chargeback adjustments post nothing", async () => {
    const f = await paidFirst();
    expect(await shadowRecordPaddleEvent(f.db, adj({ status: "pending_approval" }, {}, "adjustment.created"), "shadow")).toMatchObject({ status: "ignored", reason: "not_paid" });
    expect(await shadowRecordPaddleEvent(f.db, adj({ status: "rejected" }), "shadow")).toMatchObject({ status: "ignored", reason: "not_paid" });
    expect(await shadowRecordPaddleEvent(f.db, adj({ action: "chargeback" }), "shadow")).toMatchObject({ status: "ignored", reason: "kind_not_wired" });
    expect(f.entries).toHaveLength(1);
  });

  it("credits post nothing, in any status and whatever the figures, and say so distinctly", async () => {
    const f = await paidFirst();
    for (const action of ["credit", "credit_reverse"]) {
      for (const status of ["approved", "pending_approval", "reversed"]) {
        expect(await shadowRecordPaddleEvent(f.db, adj({ action, status }), "shadow")).toEqual({ status: "ignored", reason: "credit_not_recorded" });
      }
    }
    expect(await shadowRecordPaddleEvent(f.db, adj({ action: "credit" }, { fee: "0", earnings: "2900", tax: "232", total: "3132" }), "shadow")).toEqual({ status: "ignored", reason: "credit_not_recorded" });
    expect(await shadowRecordPaddleEvent(f.db, adj({ action: "credit", transaction_id: "txn_unknown" }), "shadow")).toEqual({ status: "ignored", reason: "credit_not_recorded" });
    expect(f.entries).toHaveLength(1); // only the payment
    expect(await shadowRecordPaddleEvent(f.db, adj({ action: "credit" }), undefined)).toEqual({ status: "off" });
  });

  it("a credit changes neither the refundable room nor an existing refund", async () => {
    const f = await paidFirst();
    await shadowRecordPaddleEvent(f.db, adj({ id: "adj_r", type: "partial" }, { subtotal: "1450", tax: "116", total: "1566", fee: "86", earnings: "1364" }), "shadow");
    await shadowRecordPaddleEvent(f.db, adj({ id: "adj_c1", action: "credit" }, { subtotal: "1450", tax: "116", total: "1566", fee: "86", earnings: "1364" }), "shadow");
    expect(f.entries.map((e) => e.kind)).toEqual(["subscription_payment", "subscription_refund"]);
    expect(await shadowRecordPaddleEvent(f.db, adj({ id: "adj_r2", type: "partial" }, { subtotal: "1450", tax: "116", total: "1566", fee: "86", earnings: "1364" }), "shadow")).toMatchObject({ status: "recorded", amountMinor: 1450 });
  });

  it("skips what it cannot attribute or trust, including a fee Paddle keeps", async () => {
    const f = await paidFirst();
    expect(await shadowRecordPaddleEvent(f.db, adj({ transaction_id: "txn_unknown" }), "shadow")).toMatchObject({ status: "skipped", reason: "no_original_payment" });
    expect(await shadowRecordPaddleEvent(f.db, adj({ transaction_id: "" }), "shadow")).toMatchObject({ status: "skipped", reason: "no_original_payment" });
    expect(await shadowRecordPaddleEvent(f.db, adj({ currency_code: "EUR" }), "shadow")).toMatchObject({ status: "skipped", reason: "currency_mismatch" });
    expect(await shadowRecordPaddleEvent(f.db, adj({}, { earnings: "2729" }), "shadow")).toMatchObject({ status: "skipped", reason: "amount_mismatch" });
    expect(await shadowRecordPaddleEvent(f.db, adj({}, { fee: null }), "shadow")).toMatchObject({ status: "skipped", reason: "no_breakdown" });
    expect(await shadowRecordPaddleEvent(f.db, adj({}, { retained_fee: "50" }), "shadow")).toMatchObject({ status: "skipped", reason: "no_breakdown" });
    expect(await shadowRecordPaddleEvent(f.db, adj({ totals: undefined }), "shadow")).toMatchObject({ status: "skipped", reason: "no_breakdown" });
    expect(f.entries).toHaveLength(1);
  });

  it("a refund Paddle reverses is mirrored exactly once; one never recorded has nothing to undo", async () => {
    const f = await paidFirst();
    expect(await shadowRecordPaddleEvent(f.db, adj({ id: "adj_never", status: "reversed" }), "shadow")).toMatchObject({ status: "skipped", reason: "no_original_payment" });
    await shadowRecordPaddleEvent(f.db, adj(), "shadow");
    expect(await shadowRecordPaddleEvent(f.db, adj({ status: "reversed" }), "shadow")).toMatchObject({ status: "recorded", amountMinor: 2900 });
    await shadowRecordPaddleEvent(f.db, adj({ status: "reversed" }), "shadow");
    expect(f.entries.filter((e) => e.kind === "reversal:subscription_refund")).toHaveLength(1);
    expect(f.entries[2].reverses).toBe(f.entries[1].id);
    expect(names(f, 2)).toEqual([["platform_revenue", "credit", 2900], ["provider_clearing", "debit", 2728], ["provider_fees", "debit", 172]]);
    // a refund that was reversed no longer counts against the payment: the full amount can be refunded again under a new adjustment
    expect(await shadowRecordPaddleEvent(f.db, adj({ id: "adj_again" }), "shadow")).toMatchObject({ status: "recorded", amountMinor: 2900 });
  });

  it("never throws, whatever the database does", async () => {
    const boom = { from: () => { throw new Error("boom"); }, rpc: () => { throw new Error("boom"); } };
    expect(await shadowRecordPaddleEvent(boom, adj(), "shadow")).toMatchObject({ status: "failed", message: "boom" });
  });
});
