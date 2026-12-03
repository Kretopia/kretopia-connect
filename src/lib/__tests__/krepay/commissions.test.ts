import { describe, expect, it } from "vitest";
import { money, sum } from "../../../../supabase/functions/_shared/krepay/money";
import { proportionalRefund, splitPayment, undistributed } from "../../../../supabase/functions/_shared/krepay/commissions";

const base = { gross: money(10_001, "EUR"), platformFeeBps: 1000, payerId: "payer", recipients: [{ id: "a", weight: 1 }, { id: "b", weight: 1 }, { id: "c", weight: 1 }] };
const total = (r: ReturnType<typeof splitPayment>) => r.platformFee.amountMinor + r.recruiterCommission.amountMinor + sum(r.recipientShares.map((s) => s.amount), "EUR").amountMinor;

describe("KrePay split", () => {
  it("gross equals shares + fee + commission, to the cent, for awkward amounts", () => {
    for (const g of [1, 2, 3, 99, 10_001, 123_457]) {
      const r = splitPayment({ ...base, gross: money(g, "EUR"), recruiterId: "rec", recruiterCommissionBps: 500 });
      expect(total(r)).toBe(g);
      expect(r.recipientShares.every((s) => s.amount.amountMinor >= 0)).toBe(true);
    }
  });
  it("pays no commission to a self-referring recruiter (payer or recipient)", () => {
    expect(splitPayment({ ...base, recruiterId: "payer", recruiterCommissionBps: 500 })).toMatchObject({ recruiterCommissionBlocked: "self_referral", recruiterCommission: { amountMinor: 0 } });
    expect(splitPayment({ ...base, recruiterId: "b", recruiterCommissionBps: 500 }).recruiterCommissionBlocked).toBe("self_referral");
    expect(splitPayment({ ...base, recruiterId: "rec", recruiterCommissionBps: 500 }).recruiterCommission.amountMinor).toBeGreaterThan(0);
  });
  it("refuses duplicate recipients, no recipients, absurd rates and non-positive gross", () => {
    expect(() => splitPayment({ ...base, recipients: [{ id: "a", weight: 1 }, { id: "a", weight: 1 }] })).toThrow();
    expect(() => splitPayment({ ...base, recipients: [] })).toThrow();
    expect(() => splitPayment({ ...base, platformFeeBps: 9000, recruiterId: "r", recruiterCommissionBps: 2000 })).toThrow();
    expect(() => splitPayment({ ...base, platformFeeBps: 1.5 })).toThrow();
    expect(() => splitPayment({ ...base, gross: money(0, "EUR") })).toThrow();
  });
  it("releases each recipient once", () => {
    const r = splitPayment(base);
    expect(undistributed(r.recipientShares, new Set(["a"]))).toEqual(["b", "c"]);
    expect(undistributed(r.recipientShares, new Set(["a", "b", "c"]))).toEqual([]);
  });
  it("refunds proportionally and exactly, even with zero components", () => {
    const r = splitPayment(base); // no recruiter: commission is zero
    const refund = money(3333, "EUR");
    const p = proportionalRefund(r, refund);
    expect(p.platformFee.amountMinor + p.recruiterCommission.amountMinor + sum(p.recipientShares.map((s) => s.amount), "EUR").amountMinor).toBe(3333);
    expect(p.recruiterCommission.amountMinor).toBe(0);
    expect(() => proportionalRefund(r, money(10_002, "EUR"))).toThrow();
    expect(() => proportionalRefund(r, money(1, "USD"))).toThrow();
  });
});
