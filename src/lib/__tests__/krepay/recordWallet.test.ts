import { describe, expect, it } from "vitest";
import { shadowRecordWalletTopup, shadowRecordWalletTransfer } from "../../../../supabase/functions/_shared/krepay/recordWallet";
import { fakeDb } from "./fakeLedgerDb";

const kinds = (f: ReturnType<typeof fakeDb>, i = 0) => f.entries[i].lines.map((l) => [[...f.accounts].find(([, v]) => v === l.account_id)![0].split("|").slice(0, 2).join(":"), l.direction, l.amount_minor]);
const U1 = "user-1";
const U2 = "user-2";

describe("KrePay wallet shadow recording", () => {
  it("is off unless set to shadow", async () => {
    const f = fakeDb();
    expect(await shadowRecordWalletTopup(f.db, { topupId: "t1", userId: U1, amountMinor: 2500, providerRef: "pi_1" }, undefined)).toEqual({ status: "off" });
    expect(await shadowRecordWalletTransfer(f.db, { transferId: "x", senderId: U1, recipientId: U2, amount: 5 }, "on")).toEqual({ status: "off" });
    expect(f.entries).toHaveLength(0);
  });

  it("a top-up credits the person's available balance against the provider, once", async () => {
    const f = fakeDb();
    const facts = { topupId: "t1", userId: U1, amountMinor: 2500, providerRef: "pi_1" };
    expect(await shadowRecordWalletTopup(f.db, facts, "shadow")).toMatchObject({ status: "recorded", amountMinor: 2500 });
    await shadowRecordWalletTopup(f.db, facts, "shadow");
    expect(f.entries).toHaveLength(1);
    expect(f.entries[0]).toMatchObject({ kind: "wallet_topup", currency: "USD", key: "wallet:topup:t1", provider_ref: "pi_1" });
    expect(kinds(f)).toEqual([["null:provider_clearing", "debit", 2500], [`${U1}:user_available`, "credit", 2500]]);
  });

  it("a transfer moves the balance between two people, and the database guard refuses an overdraw", async () => {
    const f = fakeDb();
    expect(await shadowRecordWalletTransfer(f.db, { transferId: "tr1", senderId: U1, recipientId: U2, amount: 10 }, "shadow")).toMatchObject({ status: "failed" }); // sender has nothing in the ledger
    await shadowRecordWalletTopup(f.db, { topupId: "t1", userId: U1, amountMinor: 2500, providerRef: null }, "shadow");
    expect(await shadowRecordWalletTransfer(f.db, { transferId: "tr1", senderId: U1, recipientId: U2, amount: 12.5 }, "shadow")).toMatchObject({ status: "recorded", amountMinor: 1250 });
    expect(await shadowRecordWalletTransfer(f.db, { transferId: "tr1", senderId: U1, recipientId: U2, amount: 12.5 }, "shadow")).toMatchObject({ status: "recorded" });
    expect(f.entries.filter((e) => e.kind === "wallet_transfer")).toHaveLength(1);
    expect(kinds(f, 1)).toEqual([[`${U1}:user_available`, "debit", 1250], [`${U2}:user_available`, "credit", 1250]]);
    expect(await shadowRecordWalletTransfer(f.db, { transferId: "tr2", senderId: U1, recipientId: U2, amount: 12.51 }, "shadow")).toMatchObject({ status: "failed" }); // 1251 > 1250
  });

  it("skips what it must not guess and never throws", async () => {
    const f = fakeDb();
    expect(await shadowRecordWalletTopup(f.db, { topupId: "t", userId: U1, amountMinor: 0, providerRef: null }, "shadow")).toMatchObject({ status: "skipped", reason: "bad_amount" });
    expect(await shadowRecordWalletTopup(f.db, { topupId: "t", userId: U1, amountMinor: 10.5, providerRef: null }, "shadow")).toMatchObject({ status: "skipped", reason: "bad_amount" });
    expect(await shadowRecordWalletTransfer(f.db, { transferId: "t", senderId: U1, recipientId: U1, amount: 5 }, "shadow")).toMatchObject({ status: "skipped" });
    expect(await shadowRecordWalletTransfer(f.db, { transferId: "t", senderId: U1, recipientId: U2, amount: 0.001 }, "shadow")).toMatchObject({ status: "skipped", reason: "bad_amount" });
    const boom = { from: () => { throw new Error("boom"); }, rpc: () => { throw new Error("boom"); } };
    expect(await shadowRecordWalletTopup(boom, { topupId: "t", userId: U1, amountMinor: 5, providerRef: null }, "shadow")).toMatchObject({ status: "failed", message: "boom" });
    expect(await shadowRecordWalletTransfer(boom, { transferId: "t", senderId: U1, recipientId: U2, amount: 5 }, "shadow")).toMatchObject({ status: "failed" });
    expect(f.entries).toHaveLength(0);
  });
});
