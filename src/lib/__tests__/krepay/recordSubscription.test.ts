import { describe, expect, it } from "vitest";
import { shadowRecordPaddleChargebackFee, shadowRecordPaddleEvent, shadowRecordPaddleEvents, shadowRecordPaddleTransaction } from "../../../../supabase/functions/_shared/krepay/recordSubscription";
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

  it("pending and rejected refunds post nothing", async () => {
    const f = await paidFirst();
    expect(await shadowRecordPaddleEvent(f.db, adj({ status: "pending_approval" }, {}, "adjustment.created"), "shadow")).toMatchObject({ status: "ignored", reason: "not_paid" });
    expect(await shadowRecordPaddleEvent(f.db, adj({ status: "rejected" }), "shadow")).toMatchObject({ status: "ignored", reason: "not_paid" });
    expect(await shadowRecordPaddleEvent(f.db, adj({ action: "something_new" }), "shadow")).toMatchObject({ status: "ignored", reason: "kind_not_wired" });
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

describe("KrePay Paddle chargeback shadow recording", () => {
  const half = { subtotal: "1450", tax: "116", total: "1566", fee: "86", earnings: "1364" };
  const adj = (over: Record<string, unknown> = {}, totals: Record<string, unknown> = {}) => ({
    event_id: "evt_cb", event_type: "adjustment.created",
    data: { id: "adj_cb", action: "chargeback", status: "approved", transaction_id: "txn_1", currency_code: "USD", totals: { currency_code: "USD", subtotal: "2900", tax: "232", total: "3132", fee: "172", earnings: "2728", ...totals }, ...over },
  });
  const paidFirst = async () => { const f = fakeDb(); await shadowRecordPaddleEvent(f.db, txn(), "shadow"); return f; };
  const kinds = (f: ReturnType<typeof fakeDb>) => f.entries.map((e) => e.kind);

  it("an approved chargeback gives the revenue back like a refund, under its own kind, once; with no fee in the payload nothing else is posted", async () => {
    const f = await paidFirst();
    expect(await shadowRecordPaddleEvent(f.db, adj(), undefined)).toEqual({ status: "off" });
    expect(await shadowRecordPaddleEvent(f.db, adj(), "shadow")).toMatchObject({ status: "recorded", amountMinor: 2900 });
    await shadowRecordPaddleEvent(f.db, adj(), "shadow"); // replay
    expect(kinds(f)).toEqual(["subscription_payment", "subscription_chargeback"]);
    expect(f.entries[1]).toMatchObject({ key: "paddle:adj:adj_cb:approved", provider_ref: "txn_1", currency: "USD" });
    expect(names(f, 1)).toEqual([["platform_revenue", "debit", 2900], ["provider_clearing", "credit", 2728], ["provider_fees", "credit", 172]]);
  });

  it("a chargeback and a refund share one ceiling: revenue given back never exceeds the payment", async () => {
    const f = await paidFirst();
    const refund = { event_id: "evt_r", event_type: "adjustment.updated", data: { id: "adj_r", action: "refund", status: "approved", transaction_id: "txn_1", currency_code: "USD", totals: { currency_code: "USD", ...half } } };
    expect(await shadowRecordPaddleEvent(f.db, refund, "shadow")).toMatchObject({ status: "recorded", amountMinor: 1450 });
    expect(await shadowRecordPaddleEvent(f.db, adj({ id: "adj_cb1" }, half), "shadow")).toMatchObject({ status: "recorded", amountMinor: 1450 });
    expect(await shadowRecordPaddleEvent(f.db, adj({ id: "adj_cb2" }, { subtotal: "100", tax: "8", total: "108", fee: "6", earnings: "94" }), "shadow")).toMatchObject({ status: "skipped", reason: "refund_exceeds_payment" });
    expect(await shadowRecordPaddleEvent(f.db, adj(), "shadow")).toMatchObject({ status: "skipped", reason: "refund_exceeds_payment" });
    expect(kinds(f)).toEqual(["subscription_payment", "subscription_refund", "subscription_chargeback"]);
  });

  it("only an approved chargeback posts; warnings are reported and post nothing; so do unknown statuses", async () => {
    const f = await paidFirst();
    for (const status of ["pending_approval", "rejected", "something_new", undefined]) expect(await shadowRecordPaddleEvent(f.db, adj({ status }), "shadow")).toMatchObject({ status: "ignored", reason: "not_paid" });
    for (const action of ["chargeback_warning", "chargeback_warning_reverse"]) expect(await shadowRecordPaddleEvent(f.db, adj({ action }), "shadow")).toEqual({ status: "ignored", reason: "chargeback_warning_not_recorded" });
    expect(kinds(f)).toEqual(["subscription_payment"]);
  });

  it("skips what it cannot attribute or trust, as for refunds", async () => {
    const f = await paidFirst();
    expect(await shadowRecordPaddleEvent(f.db, adj({ transaction_id: "txn_unknown" }), "shadow")).toMatchObject({ status: "skipped", reason: "no_original_payment" });
    expect(await shadowRecordPaddleEvent(f.db, adj({}, { earnings: "2729" }), "shadow")).toMatchObject({ status: "skipped", reason: "amount_mismatch" });
    expect(await shadowRecordPaddleEvent(f.db, adj({}, { retained_fee: "50" }), "shadow")).toMatchObject({ status: "skipped", reason: "no_breakdown" });
    expect(await shadowRecordPaddleEvent(f.db, adj({ currency_code: "EUR", totals: { currency_code: "EUR", subtotal: "2900", tax: "232", total: "3132", fee: "172", earnings: "2728" } }), "shadow")).toMatchObject({ status: "skipped", reason: "currency_mismatch" });
    expect(kinds(f)).toEqual(["subscription_payment"]);
  });

  it("a chargeback Paddle reports reversed is mirrored exactly once, whatever signal arrives first", async () => {
    const f = await paidFirst();
    await shadowRecordPaddleEvent(f.db, adj(), "shadow");
    expect(await shadowRecordPaddleEvent(f.db, adj({ status: "reversed" }), "shadow")).toMatchObject({ status: "recorded", amountMinor: 2900 });
    expect(await shadowRecordPaddleEvent(f.db, adj({ status: "reversed" }), "shadow")).toMatchObject({ status: "recorded" }); // replay: same entry
    // the chargeback_reverse that Paddle creates for it finds nothing left open
    expect(await shadowRecordPaddleEvent(f.db, adj({ id: "adj_rev", action: "chargeback_reverse" }), "shadow")).toEqual({ status: "skipped", reason: "no_open_chargeback" });
    expect(kinds(f)).toEqual(["subscription_payment", "subscription_chargeback", "reversal:subscription_chargeback"]);
    expect(names(f, 2)).toEqual([["platform_revenue", "credit", 2900], ["provider_clearing", "debit", 2728], ["provider_fees", "debit", 172]]);
  });

  it("a chargeback_reverse mirrors the one open chargeback with the same transaction, currency and revenue, and a later reversed status adds nothing", async () => {
    const f = await paidFirst();
    await shadowRecordPaddleEvent(f.db, adj({ id: "adj_a" }, half), "shadow");
    await shadowRecordPaddleEvent(f.db, adj({ id: "adj_b" }, { subtotal: "500", tax: "40", total: "540", fee: "30", earnings: "470" }), "shadow");
    expect(await shadowRecordPaddleEvent(f.db, adj({ id: "adj_rev", action: "chargeback_reverse" }, half), "shadow")).toMatchObject({ status: "recorded", amountMinor: 1450 });
    expect(f.entries[3]).toMatchObject({ kind: "reversal:subscription_chargeback", key: "paddle:adj:adj_a:reversed", reverses: f.entries[1].id });
    await shadowRecordPaddleEvent(f.db, adj({ id: "adj_a", status: "reversed" }, half), "shadow"); // second signal for the same fact
    expect(f.entries).toHaveLength(4);
    expect(await shadowRecordPaddleEvent(f.db, adj({ id: "adj_rev2", action: "chargeback_reverse" }, half), "shadow")).toEqual({ status: "skipped", reason: "no_open_chargeback" });
  });

  it("a chargeback_reverse that matches nothing or several chargebacks posts nothing", async () => {
    const f = await paidFirst();
    await shadowRecordPaddleEvent(f.db, adj({ id: "adj_a" }, half), "shadow");
    await shadowRecordPaddleEvent(f.db, adj({ id: "adj_b" }, half), "shadow");
    expect(await shadowRecordPaddleEvent(f.db, adj({ id: "adj_rev", action: "chargeback_reverse" }, half), "shadow")).toEqual({ status: "skipped", reason: "ambiguous_chargeback" });
    expect(await shadowRecordPaddleEvent(f.db, adj({ id: "adj_rev", action: "chargeback_reverse" }, { subtotal: "100", tax: "8", total: "108", fee: "6", earnings: "94" }), "shadow")).toEqual({ status: "skipped", reason: "no_open_chargeback" });
    expect(await shadowRecordPaddleEvent(f.db, adj({ id: "adj_rev", action: "chargeback_reverse", status: "pending_approval" }, half), "shadow")).toEqual({ status: "ignored", reason: "not_paid" });
    expect(kinds(f)).toEqual(["subscription_payment", "subscription_chargeback", "subscription_chargeback"]);
    // a refund is never taken for a chargeback
    const g = await paidFirst();
    await shadowRecordPaddleEvent(g.db, adj({ id: "adj_r", action: "refund" }, half), "shadow");
    expect(await shadowRecordPaddleEvent(g.db, adj({ id: "adj_rev", action: "chargeback_reverse" }, half), "shadow")).toEqual({ status: "skipped", reason: "no_open_chargeback" });
  });

  it("never throws, whatever the database does", async () => {
    const f = await paidFirst();
    const db = { ...f.db, rpc: async () => { throw new Error("boom"); } };
    expect(await shadowRecordPaddleEvent(db as never, adj(), "shadow")).toMatchObject({ status: "failed" });
    expect(await shadowRecordPaddleEvent(db as never, adj({ action: "chargeback_reverse" }), "shadow")).toMatchObject({ status: "failed" });
    expect(await shadowRecordPaddleEvent(db as never, adj({ status: "reversed" }), "shadow")).toMatchObject({ status: "skipped" }); // nothing recorded: nothing to undo, no database call needed
  });
});

describe("KrePay Paddle chargeback fee shadow recording", () => {
  const feeOf = (amount: string, original: unknown = null, currency = "USD") => ({ currency_code: currency, chargeback_fee: { amount, original } });
  const cb = (over: Record<string, unknown> = {}, payout: unknown = feeOf("1500")) => ({
    event_id: "evt_fee", event_type: "adjustment.created",
    data: { id: "adj_cb", action: "chargeback", status: "approved", transaction_id: "txn_1", currency_code: "USD", totals: { currency_code: "USD", subtotal: "2900", tax: "232", total: "3132", fee: "172", earnings: "2728" }, payout_totals: payout, ...over },
  });
  const paidFirst = async () => { const f = fakeDb(); await shadowRecordPaddleEvent(f.db, txn(), "shadow"); return f; };
  const kinds = (f: ReturnType<typeof fakeDb>) => f.entries.map((e) => e.kind);

  it("an approved chargeback with a fee posts the revenue entry and the fee entry, the fee in the payout currency, once", async () => {
    const f = await paidFirst();
    expect(await shadowRecordPaddleChargebackFee(f.db, cb(), undefined)).toEqual({ status: "off" });
    const results = await shadowRecordPaddleEvents(f.db, cb(), "shadow");
    expect(results.map((r) => r.status)).toEqual(["recorded", "recorded"]);
    await shadowRecordPaddleEvents(f.db, cb(), "shadow"); // replay: same two entries
    expect(kinds(f)).toEqual(["subscription_payment", "subscription_chargeback", "subscription_chargeback_fee"]);
    expect(f.entries[2]).toMatchObject({ key: "paddle:adj:adj_cb:chargeback_fee", provider_ref: "txn_1", currency: "USD" });
    expect(names(f, 2)).toEqual([["provider_fees", "debit", 1500], ["provider_clearing", "credit", 1500]]);
  });

  it("the fee stays in the payout currency even when the transaction is in another one; `original` is only validated, never posted", async () => {
    const f = fakeDb();
    const res = await shadowRecordPaddleChargebackFee(f.db, cb({}, feeOf("1680", { amount: "1500", currency_code: "EUR" }, "USD")), "shadow");
    expect(res).toMatchObject({ status: "recorded", amountMinor: 1680 });
    expect(f.entries[0].currency).toBe("USD");
    expect(names(f, 0)).toEqual([["provider_fees", "debit", 1680], ["provider_clearing", "credit", 1680]]);
  });

  it("the fee is posted even when the revenue entry could not be (it is a cost whatever happens to the revenue)", async () => {
    const f = fakeDb(); // no payment recorded: the revenue entry is skipped
    const results = await shadowRecordPaddleEvents(f.db, cb(), "shadow");
    expect(results[0]).toMatchObject({ status: "skipped", reason: "no_original_payment" });
    expect(results[1]).toMatchObject({ status: "recorded", amountMinor: 1500 });
    expect(kinds(f)).toEqual(["subscription_chargeback_fee"]);
  });

  it("reads the fee for approved chargebacks only: not refunds (the docs show a fee on a refund), warnings, credits, other statuses", async () => {
    const f = await paidFirst();
    for (const action of ["refund", "chargeback_warning", "chargeback_reverse", "credit"]) {
      expect(await shadowRecordPaddleEvents(f.db, cb({ action }), "shadow")).toHaveLength(1); // no second result: the fee is read for chargebacks only
    }
    expect(f.entries.some((e) => e.kind === "subscription_chargeback_fee")).toBe(false); // a refund (recorded as such) never yields a fee entry
    for (const status of ["pending_approval", "rejected", "reversed", undefined]) expect(await shadowRecordPaddleChargebackFee(f.db, cb({ status }), "shadow")).toMatchObject({ status: "ignored", reason: "not_paid" });
    expect(await shadowRecordPaddleChargebackFee(f.db, cb({ action: "refund" }), "shadow")).toMatchObject({ status: "ignored", reason: "kind_not_wired" });
    expect(kinds(f)).toEqual(["subscription_payment", "subscription_refund"]); // the approved refund of the loop above, its revenue only
  });

  it("no fee, a zero fee and an unreadable payload post nothing, and say why", async () => {
    const f = await paidFirst();
    expect(await shadowRecordPaddleChargebackFee(f.db, cb({}, null), "shadow")).toEqual({ status: "ignored", reason: "no_chargeback_fee" });
    expect(await shadowRecordPaddleChargebackFee(f.db, cb({}, { currency_code: "USD" }), "shadow")).toEqual({ status: "ignored", reason: "no_chargeback_fee" });
    expect(await shadowRecordPaddleChargebackFee(f.db, cb({}, feeOf("0")), "shadow")).toEqual({ status: "ignored", reason: "no_chargeback_fee" });
    expect(await shadowRecordPaddleChargebackFee(f.db, cb({}, feeOf("-5")), "shadow")).toMatchObject({ status: "skipped", reason: "bad_amount" });
    expect(await shadowRecordPaddleChargebackFee(f.db, cb({}, feeOf("15.00")), "shadow")).toMatchObject({ status: "skipped", reason: "bad_amount" });
    expect(await shadowRecordPaddleChargebackFee(f.db, cb({}, { chargeback_fee: { amount: "1500", original: null } }), "shadow")).toMatchObject({ status: "skipped", reason: "no_breakdown" }); // no payout currency
    expect(await shadowRecordPaddleChargebackFee(f.db, cb({}, feeOf("1500", null, "XXX")), "shadow")).toMatchObject({ status: "skipped", reason: "unsupported_currency" });
    expect(await shadowRecordPaddleChargebackFee(f.db, cb({}, feeOf("1500", "1500")), "shadow")).toMatchObject({ status: "skipped", reason: "no_breakdown" }); // original must be null or an object
    expect(await shadowRecordPaddleChargebackFee(f.db, cb({}, feeOf("1500", { amount: "x", currency_code: "EUR" })), "shadow")).toMatchObject({ status: "skipped", reason: "no_breakdown" });
    expect(await shadowRecordPaddleChargebackFee(f.db, cb({ transaction_id: "" }), "shadow")).toMatchObject({ status: "skipped", reason: "no_original_payment" });
    expect(kinds(f)).toEqual(["subscription_payment"]);
  });

  it("a chargeback that is later reversed keeps its fee: the reversal mirrors the revenue, never the fee", async () => {
    const f = await paidFirst();
    await shadowRecordPaddleEvents(f.db, cb(), "shadow");
    const reversed = await shadowRecordPaddleEvents(f.db, cb({ status: "reversed" }), "shadow");
    expect(reversed).toHaveLength(1); // no second result for a reversal
    expect(reversed[0]).toMatchObject({ status: "recorded" });
    expect(kinds(f)).toEqual(["subscription_payment", "subscription_chargeback", "subscription_chargeback_fee", "reversal:subscription_chargeback"]);
    expect(f.entries.filter((e) => e.kind === "subscription_chargeback_fee")).toHaveLength(1);
  });

  it("shadowRecordPaddleEvent keeps answering with the main result; never throws, whatever the database does", async () => {
    const f = await paidFirst();
    expect(await shadowRecordPaddleEvent(f.db, cb(), "shadow")).toMatchObject({ status: "recorded", amountMinor: 2900 });
    const g = await paidFirst();
    const db = { ...g.db, rpc: async () => { throw new Error("boom"); } };
    expect(await shadowRecordPaddleChargebackFee(db as never, cb(), "shadow")).toMatchObject({ status: "failed" });
    expect((await shadowRecordPaddleEvents(db as never, cb(), "shadow")).map((r) => r.status)).toEqual(["failed", "failed"]);
  });
});
