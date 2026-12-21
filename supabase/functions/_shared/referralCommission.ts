// Referral pilot: what a partner is owed on one collected subscription invoice. Pure: amounts are integers in the currency's smallest
// unit and every percentage goes through KrePay's explicit rounding. It computes; it does not pay, and it does not decide the terms.
//
// Terms encoded (Features Improvement Sprint, "Commission ledger", pending commercial sign-off):
//  - 20% of net collected subscription revenue: the amount collected less tax, discounts, credits, refunds and chargebacks.
//  - Project funds and AI top-ups are never part of the base.
//  - 12 calendar months from the first paid subscription invoice; a pause or a cancellation does not restart the clock.
//  - Each commission becomes eligible 45 days after the invoice was collected.
//  - A lead counts only when it was accepted, and the first payment falls within 90 days of that acceptance.
//  - A registration or a click never creates a commission.
import { money, mulRatio, type Money } from "./krepay/money.ts";

export const COMMISSION_BPS = 2000;
export const HOLD_DAYS = 45;
export const WINDOW_MONTHS = 12;
export const ATTRIBUTION_DAYS = 90;
const DAY_MS = 86_400_000;

export type InvoiceLineKind = "subscription" | "project_funds" | "ai_topup" | "other";

export interface CollectedInvoice {
  invoiceId: string;
  currency: string;
  collectedAt: string;
  lines: ReadonlyArray<{ kind: InvoiceLineKind; amountMinor: number }>;
  /** Portions of the subscription lines that are not revenue. All non-negative, in the invoice's currency. */
  taxMinor?: number;
  discountMinor?: number;
  creditMinor?: number;
}

const nonNegativeInt = (n: number | undefined, name: string): number => {
  const v = n ?? 0;
  if (!Number.isSafeInteger(v) || v < 0) throw new Error(`invalid_${name}`);
  return v;
};

/** The base a commission is taken from: subscription lines only, less tax, discounts and credits. Never negative. */
export function commissionBase(invoice: CollectedInvoice): Money {
  let subscription = 0;
  for (const line of invoice.lines) {
    if (!Number.isSafeInteger(line.amountMinor) || line.amountMinor < 0) throw new Error("invalid_line_amount");
    if (line.kind === "subscription") subscription += line.amountMinor;
  }
  const deductions = nonNegativeInt(invoice.taxMinor, "tax") + nonNegativeInt(invoice.discountMinor, "discount") + nonNegativeInt(invoice.creditMinor, "credit");
  return money(Math.max(0, subscription - deductions), invoice.currency);
}

/** 20% of the base, rounded down: a partner is never credited a fraction of a cent that was not collected. */
export const commissionOn = (base: Money): Money => mulRatio(base, COMMISSION_BPS, 10_000, "down");

/** Adds calendar months in UTC, clamping to the month's last day (31 January + 1 month = 28 or 29 February). */
export function addCalendarMonths(iso: string, months: number): string {
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) throw new Error("invalid_date");
  const target = new Date(Date.UTC(d.getUTCFullYear(), d.getUTCMonth() + months, 1, d.getUTCHours(), d.getUTCMinutes(), d.getUTCSeconds(), d.getUTCMilliseconds()));
  const lastDay = new Date(Date.UTC(target.getUTCFullYear(), target.getUTCMonth() + 1, 0)).getUTCDate();
  target.setUTCDate(Math.min(d.getUTCDate(), lastDay));
  return target.toISOString();
}

export interface AttributionContext {
  /** When Kretopia accepted the partner's introduction. Null: the lead was never accepted (a click or a registration is not a lead). */
  leadAcceptedAt: string | null;
  /** When this company's first subscription invoice was paid. Fixed once; never moved by a pause, a cancellation or a new subscription. */
  firstPaidAt: string | null;
  /** The company was already a customer or in the sales pipeline when the introduction was made. */
  existingCustomer?: boolean;
  /** The partner and the company are the same party. */
  selfReferral?: boolean;
}

export type CommissionEntry =
  | { kind: "commission"; invoiceId: string; base: Money; commission: Money; collectedAt: string; eligibleAt: string }
  | { kind: "none"; invoiceId: string; reason: "lead_not_accepted" | "existing_customer" | "self_referral" | "outside_attribution_window" | "outside_commission_window" | "nothing_collected" };

/** The ledger entry one collected invoice creates, or the reason it creates none. */
export function commissionForInvoice(invoice: CollectedInvoice, ctx: AttributionContext): CommissionEntry {
  const none = (reason: Extract<CommissionEntry, { kind: "none" }>["reason"]): CommissionEntry => ({ kind: "none", invoiceId: invoice.invoiceId, reason });
  if (ctx.selfReferral) return none("self_referral");
  if (ctx.existingCustomer) return none("existing_customer");
  if (!ctx.leadAcceptedAt) return none("lead_not_accepted");
  const collected = new Date(invoice.collectedAt).getTime();
  const accepted = new Date(ctx.leadAcceptedAt).getTime();
  if (Number.isNaN(collected) || Number.isNaN(accepted)) throw new Error("invalid_date");
  const firstPaidAt = ctx.firstPaidAt ?? invoice.collectedAt;
  const firstPaid = new Date(firstPaidAt).getTime();
  // The first payment must come after the acceptance and within 90 days of it.
  if (firstPaid < accepted || firstPaid > accepted + ATTRIBUTION_DAYS * DAY_MS) return none("outside_attribution_window");
  if (collected < firstPaid || collected >= new Date(addCalendarMonths(firstPaidAt, WINDOW_MONTHS)).getTime()) return none("outside_commission_window");
  const base = commissionBase(invoice);
  if (base.amountMinor === 0) return none("nothing_collected");
  return {
    kind: "commission", invoiceId: invoice.invoiceId, base, commission: commissionOn(base),
    collectedAt: invoice.collectedAt, eligibleAt: new Date(collected + HOLD_DAYS * DAY_MS).toISOString(),
  };
}

/**
 * A refund or a chargeback on an invoice takes back the commission on the part returned. `alreadyReversedMinor` is what earlier
 * reversals on this invoice took back, so replaying the same provider event, or refunding more than was paid, never reverses more
 * than the commission that was credited.
 */
export function reversalFor(entry: Extract<CommissionEntry, { kind: "commission" }>, returnedBaseMinor: number, alreadyReversedMinor = 0): Money {
  const returned = Math.min(nonNegativeInt(returnedBaseMinor, "returned"), entry.base.amountMinor);
  const wanted = commissionOn(money(returned, entry.base.currency)).amountMinor;
  const left = Math.max(0, entry.commission.amountMinor - nonNegativeInt(alreadyReversedMinor, "reversed"));
  return money(Math.min(wanted, left), entry.base.currency);
}

export type PayoutState = "held" | "eligible" | "reversed";

/** Where a commission stands on a given day: held until its 45 days have passed, reversed when nothing is left of it. */
export function payoutState(entry: Extract<CommissionEntry, { kind: "commission" }>, reversedMinor: number, now: Date): PayoutState {
  if (reversedMinor >= entry.commission.amountMinor) return "reversed";
  return now.getTime() >= new Date(entry.eligibleAt).getTime() ? "eligible" : "held";
}
