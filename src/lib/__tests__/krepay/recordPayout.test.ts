import { describe, expect, it } from "vitest";
import { shadowRecordPayout } from "../../../../supabase/functions/_shared/krepay/recordPayout";
import { fakeDb } from "./fakeLedgerDb";

const ACCT = "acct_creator";
const USER = "user-1";
const ev = (type: string, o: Record<string, unknown> = {}, account: string | null | undefined = ACCT, id = "evt_1") =>
  ({ id, type, account, data: { object: { id: "po_1", amount: 4000, currency: "usd", status: type === "payout.paid" ? "paid" : "failed", ...o } } });
const names = (f: ReturnType<typeof fakeDb>, i: number) => f.entries[i].lines.map((l) => [[...f.accounts].find(([, v]) => v === l.account_id)![0].split("|").slice(0, 2).join(":"), l.direction, l.amount_minor]);

describe("KrePay payout shadow recording", () => {
  it("is off unless set to shadow", async () => {
    const f = fakeDb({ creators: { [ACCT]: USER } });
    expect(await shadowRecordPayout(f.db, ev("payout.paid"), undefined)).toEqual({ status: "off" });
    expect(f.entries).toHaveLength(0);
  });

  it("a paid payout leaves the creator's settled funds for the bank, once per payout (even across different events)", async () => {
    const f = fakeDb({ creators: { [ACCT]: USER } });
    expect(await shadowRecordPayout(f.db, ev("payout.paid"), "shadow")).toMatchObject({ status: "recorded", amountMinor: 4000 });
    await shadowRecordPayout(f.db, ev("payout.paid", {}, ACCT, "evt_other"), "shadow");
    expect(f.entries).toHaveLength(1);
    expect(f.entries[0]).toMatchObject({ kind: "payout", currency: "USD", key: "stripe:payout:po_1:paid", provider_ref: "po_1" });
    expect(names(f, 0)).toEqual([[`${USER}:payee_settlement`, "debit", 4000], ["null:provider_clearing", "credit", 4000]]);
  });

  it("ignores anything that is not final, and skips what it cannot attribute", async () => {
    const f = fakeDb({ creators: { [ACCT]: USER } });
    expect(await shadowRecordPayout(f.db, ev("payout.created"), "shadow")).toMatchObject({ status: "ignored", reason: "event_type" });
    expect(await shadowRecordPayout(f.db, ev("payout.paid", { status: "in_transit" }), "shadow")).toMatchObject({ status: "ignored", reason: "not_paid" });
    expect(await shadowRecordPayout(f.db, ev("payout.paid", {}, null), "shadow")).toMatchObject({ status: "skipped", reason: "no_payee" }); // platform's own payout
    expect(await shadowRecordPayout(f.db, ev("payout.paid", {}, "acct_unknown"), "shadow")).toMatchObject({ status: "skipped", reason: "no_payee" });
    expect(await shadowRecordPayout(f.db, ev("payout.paid", { amount: 0 }), "shadow")).toMatchObject({ status: "skipped", reason: "bad_amount" });
    expect(await shadowRecordPayout(f.db, ev("payout.paid", { amount: 10.5 }), "shadow")).toMatchObject({ status: "skipped", reason: "bad_amount" });
    expect(await shadowRecordPayout(f.db, ev("payout.paid", { currency: "xyz" }), "shadow")).toMatchObject({ status: "skipped", reason: "unsupported_currency" });
    expect(f.entries).toHaveLength(0);
  });

  it("a payout that fails after it was paid is reversed exactly once; one that never paid has nothing to undo", async () => {
    const f = fakeDb({ creators: { [ACCT]: USER } });
    expect(await shadowRecordPayout(f.db, ev("payout.failed", { id: "po_never" }), "shadow")).toMatchObject({ status: "skipped", reason: "no_original_payment" });
    await shadowRecordPayout(f.db, ev("payout.paid"), "shadow");
    expect(await shadowRecordPayout(f.db, ev("payout.failed", {}, ACCT, "evt_f"), "shadow")).toMatchObject({ status: "recorded", amountMinor: 4000 });
    expect(await shadowRecordPayout(f.db, ev("payout.failed", {}, ACCT, "evt_f2"), "shadow")).toMatchObject({ status: "recorded" }); // same key: same entry
    expect(f.entries.filter((e) => e.kind === "reversal:payout")).toHaveLength(1);
    expect(f.entries[1].reverses).toBe(f.entries[0].id);
    expect(names(f, 1)).toEqual([[`${USER}:payee_settlement`, "credit", 4000], ["null:provider_clearing", "debit", 4000]]);
  });

  it("never throws, whatever the database does", async () => {
    const boom = { from: () => { throw new Error("boom"); }, rpc: () => { throw new Error("boom"); } };
    expect(await shadowRecordPayout(boom, ev("payout.paid"), "shadow")).toMatchObject({ status: "failed", message: "boom" });
    expect(await shadowRecordPayout(fakeDb({ creators: { [ACCT]: USER }, failPost: true }).db, ev("payout.paid"), "shadow")).toMatchObject({ status: "failed" });
  });
});
