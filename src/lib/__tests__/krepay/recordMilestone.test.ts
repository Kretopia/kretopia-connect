import { describe, expect, it } from "vitest";
import { shadowRecordStripeEvent } from "../../../../supabase/functions/_shared/krepay/recordPayment";
import { fakeDb, type Entry } from "./fakeLedgerDb";

const MANAGERS = { mgr1: "manager-user" };
const meta = (over: Record<string, string> = {}) => ({ kind: "milestone", milestoneId: "m1", payeeUserId: "talent", useEscrow: "false", talentRate: "100", platformFee: "10", managerCommission: "10", managerTableId: "mgr1", ...over });
const session = (m: Record<string, string> = {}, over: Record<string, unknown> = {}, id = "evt_s1") => ({ id, type: "checkout.session.completed", data: { object: { id: "cs_m", payment_status: "paid", payment_intent: "pi_m", amount_total: 12000, currency: "usd", metadata: meta(m), ...over } } });
const escrowPi = (m: Record<string, string> = {}, over: Record<string, unknown> = {}, id = "evt_p1") => ({ id, type: "payment_intent.succeeded", data: { object: { id: "pi_m", amount_received: 12000, currency: "usd", metadata: { milestoneId: "m1", payeeUserId: "talent", talentRate: "100", platformFee: "10", managerCommission: "10", managerTableId: "mgr1", ...m }, ...over } } });
const transfer = (over: Record<string, unknown> = {}, id = "evt_t1") => ({ id, type: "transfer.created", data: { object: { id: "tr_1", amount: 1000, currency: "usd", destination: "acct_x", metadata: { milestone_id: "m1", manager_table_id: "mgr1" }, ...over } } });
const refund = (cum: number, id = "evt_r") => ({ id, type: "charge.refunded", data: { object: { id: "ch_m", payment_intent: "pi_m", amount_refunded: cum, currency: "usd" } } });

const byKind = (db: ReturnType<typeof fakeDb>, e: Entry) => e.lines.map((l) => [[...db.accounts].find(([, v]) => v === l.account_id)![0].split("|")[1], l.direction, l.amount_minor]);

describe("KrePay milestone recording", () => {
  it("non-escrow checkout: one balanced entry, talent owed (user_pending), fee as revenue, commission owed to the manager", async () => {
    const f = fakeDb({ managers: MANAGERS });
    const r = await shadowRecordStripeEvent(f.db, session(), "shadow");
    expect(r).toMatchObject({ status: "recorded", amountMinor: 12000 });
    expect(f.entries).toHaveLength(1);
    expect(f.entries[0]).toMatchObject({ kind: "payment", currency: "USD", provider_ref: "pi_m", key: "stripe:milestone:pi_m:payment" });
    expect(byKind(f, f.entries[0])).toEqual([["provider_clearing", "debit", 12000], ["user_pending", "credit", 10000], ["platform_revenue", "credit", 1000], ["recruiter_payable", "credit", 1000]]);
  });

  it("no manager, no fee: only the lines that exist", async () => {
    const f = fakeDb();
    await shadowRecordStripeEvent(f.db, session({ platformFee: "0", managerCommission: "0", managerTableId: "" }, { amount_total: 10000 }), "shadow");
    expect(byKind(f, f.entries[0])).toEqual([["provider_clearing", "debit", 10000], ["user_pending", "credit", 10000]]);
  });

  it("escrow: the authorisation records nothing; the capture records the payment once, and the two paths never both post", async () => {
    const f = fakeDb({ managers: MANAGERS });
    expect(await shadowRecordStripeEvent(f.db, session({ useEscrow: "true" }), "shadow")).toMatchObject({ status: "ignored", reason: "escrow_authorization" });
    expect(f.entries).toHaveLength(0);
    expect(await shadowRecordStripeEvent(f.db, escrowPi(), "shadow")).toMatchObject({ status: "recorded", amountMinor: 12000 });
    expect(await shadowRecordStripeEvent(f.db, escrowPi({}, {}, "evt_p1_redelivered"), "shadow")).toMatchObject({ status: "recorded" });
    expect(f.entries).toHaveLength(1);
    // a non-escrow PaymentIntent has no milestone metadata and is ignored (its checkout event already recorded it)
    expect(await shadowRecordStripeEvent(f.db, { id: "evt_p2", type: "payment_intent.succeeded", data: { object: { id: "pi_other", amount_received: 5, currency: "usd", metadata: {} } } }, "shadow")).toMatchObject({ status: "ignored", reason: "no_milestone" });
  });

  it("skips, and says why, instead of posting a split that is not the provider's total or names nobody", async () => {
    const f = fakeDb({ managers: MANAGERS });
    expect(await shadowRecordStripeEvent(f.db, session({}, { amount_total: 12001 }), "shadow")).toMatchObject({ status: "skipped", reason: "amount_mismatch" });
    expect(await shadowRecordStripeEvent(f.db, session({ payeeUserId: "" }), "shadow")).toMatchObject({ status: "skipped", reason: "no_payee" });
    expect(await shadowRecordStripeEvent(f.db, session({ talentRate: "abc" }), "shadow")).toMatchObject({ status: "skipped", reason: "no_breakdown" });
    expect(await shadowRecordStripeEvent(f.db, session({ managerTableId: "" }), "shadow")).toMatchObject({ status: "skipped", reason: "no_manager" });
    expect(await shadowRecordStripeEvent(f.db, session({ managerTableId: "unknown" }), "shadow")).toMatchObject({ status: "skipped", reason: "manager_unresolved" });
    expect(await shadowRecordStripeEvent(f.db, session({}, { payment_status: "unpaid" }), "shadow")).toMatchObject({ status: "ignored", reason: "not_paid" });
    expect(f.entries).toHaveLength(0);
  });

  it("manager transfer settles what the platform owed the manager, once, and is refused if it was never recorded as owed", async () => {
    const f = fakeDb({ managers: MANAGERS });
    expect(await shadowRecordStripeEvent(f.db, transfer(), "shadow")).toMatchObject({ status: "failed" }); // nothing owed yet: the database would refuse the overdraw
    await shadowRecordStripeEvent(f.db, session(), "shadow");
    expect(await shadowRecordStripeEvent(f.db, transfer(), "shadow")).toMatchObject({ status: "recorded", amountMinor: 1000 });
    expect(await shadowRecordStripeEvent(f.db, transfer({}, "evt_t1_again"), "shadow")).toMatchObject({ status: "recorded" });
    expect(f.entries.filter((e) => e.kind === "transfer")).toHaveLength(1);
    expect(byKind(f, f.entries.find((e) => e.kind === "transfer")!)).toEqual([["recruiter_payable", "debit", 1000], ["provider_clearing", "credit", 1000]]);
    expect(await shadowRecordStripeEvent(f.db, transfer({ metadata: {} }, "evt_t2"), "shadow")).toMatchObject({ status: "ignored" });
  });

  it("refunds spread over the credit lines by what each still holds; a full refund empties them; no line exceeds its original", async () => {
    const f = fakeDb({ managers: MANAGERS });
    await shadowRecordStripeEvent(f.db, session(), "shadow");
    expect(await shadowRecordStripeEvent(f.db, refund(3000, "evt_r1"), "shadow")).toMatchObject({ status: "recorded", amountMinor: 3000 });
    expect(await shadowRecordStripeEvent(f.db, refund(7777, "evt_r2"), "shadow")).toMatchObject({ status: "recorded", amountMinor: 4777 });
    expect(await shadowRecordStripeEvent(f.db, refund(12000, "evt_r3"), "shadow")).toMatchObject({ status: "recorded", amountMinor: 4223 });
    const per = new Map<string, number>();
    for (const e of f.entries.filter((x) => x.kind === "refund")) {
      expect(e.lines.filter((l) => l.direction === "debit").reduce((s, l) => s + l.amount_minor, 0)).toBe(e.lines.find((l) => l.direction === "credit")!.amount_minor);
      for (const l of e.lines.filter((x) => x.direction === "debit")) per.set(l.account_id, (per.get(l.account_id) ?? 0) + l.amount_minor);
    }
    const pay = f.entries[0];
    for (const l of pay.lines.filter((x) => x.direction === "credit")) expect(per.get(l.account_id)).toBe(l.amount_minor); // each line refunded exactly its original
    expect(await shadowRecordStripeEvent(f.db, refund(12001, "evt_r4"), "shadow")).toMatchObject({ status: "skipped", reason: "refund_exceeds_payment" });
  });

  it("a refund after the manager was already paid is refused rather than forced (commission line would overdraw)", async () => {
    const f = fakeDb({ managers: MANAGERS });
    await shadowRecordStripeEvent(f.db, session(), "shadow");
    await shadowRecordStripeEvent(f.db, transfer(), "shadow");
    expect(await shadowRecordStripeEvent(f.db, refund(12000), "shadow")).toMatchObject({ status: "failed", message: expect.stringContaining("krepay_account_non_negative") });
    expect(f.entries.filter((e) => e.kind === "refund")).toHaveLength(0);
  });
});
