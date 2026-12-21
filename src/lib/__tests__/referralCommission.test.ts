import { describe, expect, it } from "vitest";
import {
  addCalendarMonths, commissionBase, commissionForInvoice, payoutState, reversalFor, type CollectedInvoice, type CommissionEntry,
} from "../../../supabase/functions/_shared/referralCommission";

const invoice = (over: Partial<CollectedInvoice> = {}): CollectedInvoice => ({
  invoiceId: "in_1", currency: "USD", collectedAt: "2027-01-10T00:00:00Z", lines: [{ kind: "subscription", amountMinor: 9900 }], ...over,
});
const accepted = { leadAcceptedAt: "2026-12-20T00:00:00Z", firstPaidAt: "2027-01-10T00:00:00Z" };
const commissionOf = (e: CommissionEntry) => (e.kind === "commission" ? e.commission.amountMinor : null);

describe("referral commission: 20% of net collected subscription revenue", () => {
  it("$99 collected gives $19.80", () => {
    expect(commissionOf(commissionForInvoice(invoice(), accepted))).toBe(1980);
  });
  it("20 companies over 12 months at $99 give $4,752", () => {
    let total = 0;
    for (let company = 0; company < 20; company++) {
      for (let month = 0; month < 12; month++) {
        const collectedAt = addCalendarMonths("2027-01-10T00:00:00Z", month);
        total += commissionOf(commissionForInvoice(invoice({ collectedAt }), accepted)) ?? 0;
      }
    }
    expect(total).toBe(475_200);
  });
  it("takes tax, discounts and credits out of the base, and never counts project funds or AI top-ups", () => {
    const mixed = invoice({
      lines: [{ kind: "subscription", amountMinor: 9900 }, { kind: "project_funds", amountMinor: 500_000 }, { kind: "ai_topup", amountMinor: 2000 }],
      taxMinor: 900, discountMinor: 1000, creditMinor: 500,
    });
    expect(commissionBase(mixed).amountMinor).toBe(7500);
    expect(commissionOf(commissionForInvoice(mixed, accepted))).toBe(1500);
  });
  it("rounds down, never up", () => {
    expect(commissionOf(commissionForInvoice(invoice({ lines: [{ kind: "subscription", amountMinor: 9999 }] }), accepted))).toBe(1999);
  });
});

describe("referral commission: who and when", () => {
  it("a click or a registration is not a lead: no accepted introduction, no commission", () => {
    expect(commissionForInvoice(invoice(), { leadAcceptedAt: null, firstPaidAt: null })).toMatchObject({ kind: "none", reason: "lead_not_accepted" });
  });
  it("excludes existing customers and self-referrals", () => {
    expect(commissionForInvoice(invoice(), { ...accepted, existingCustomer: true })).toMatchObject({ reason: "existing_customer" });
    expect(commissionForInvoice(invoice(), { ...accepted, selfReferral: true })).toMatchObject({ reason: "self_referral" });
  });
  it("needs the first payment within 90 days of the accepted introduction", () => {
    const late = { leadAcceptedAt: "2026-09-01T00:00:00Z", firstPaidAt: "2027-01-10T00:00:00Z" };
    expect(commissionForInvoice(invoice(), late)).toMatchObject({ reason: "outside_attribution_window" });
    const before = { leadAcceptedAt: "2027-02-01T00:00:00Z", firstPaidAt: "2027-01-10T00:00:00Z" };
    expect(commissionForInvoice(invoice(), before)).toMatchObject({ reason: "outside_attribution_window" });
  });
  it("pays for 12 calendar months from the first paid invoice, and a pause does not restart the clock", () => {
    expect(commissionForInvoice(invoice({ collectedAt: "2028-01-09T23:59:59Z" }), accepted).kind).toBe("commission");
    expect(commissionForInvoice(invoice({ collectedAt: "2028-01-10T00:00:00Z" }), accepted)).toMatchObject({ reason: "outside_commission_window" });
    // The company paused for six months and came back: the window is still counted from the first paid invoice.
    expect(commissionForInvoice(invoice({ collectedAt: "2028-03-10T00:00:00Z" }), accepted)).toMatchObject({ reason: "outside_commission_window" });
  });
  it("holds each commission for 45 days", () => {
    const entry = commissionForInvoice(invoice(), accepted);
    if (entry.kind !== "commission") throw new Error("expected a commission");
    expect(entry.eligibleAt).toBe("2027-02-24T00:00:00.000Z");
    expect(payoutState(entry, 0, new Date("2027-02-23T23:59:59Z"))).toBe("held");
    expect(payoutState(entry, 0, new Date("2027-02-24T00:00:00Z"))).toBe("eligible");
  });
});

describe("referral commission: refunds and chargebacks", () => {
  const entry = commissionForInvoice(invoice(), accepted);
  if (entry.kind !== "commission") throw new Error("expected a commission");
  it("a full refund takes the whole commission back, a partial one its share", () => {
    expect(reversalFor(entry, 9900).amountMinor).toBe(1980);
    expect(reversalFor(entry, 4950).amountMinor).toBe(990);
  });
  it("replaying the same refund, or refunding more than was paid, never reverses more than was credited", () => {
    expect(reversalFor(entry, 9900, 1980).amountMinor).toBe(0);
    expect(reversalFor(entry, 99_000).amountMinor).toBe(1980);
    expect(reversalFor(entry, 9900, 1000).amountMinor).toBe(980);
    expect(payoutState(entry, 1980, new Date("2027-06-01T00:00:00Z"))).toBe("reversed");
  });
});
