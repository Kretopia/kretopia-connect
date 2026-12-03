// Fee, commission and multi-recipient allocation. Pure, integer minor units, one currency per call, exact sums.
//
//   gross = recipients' shares + platform fee + (optional) recruiter commission.   Nothing is created or lost by rounding.
//   Fee rates are inputs (basis points) taken from configuration, never hard-coded here: this module invents no price.

import { MoneyError, allocate, money, mulRatio, sub, type Money, type Rounding } from "./money.ts";

export interface Recipient { id: string; weight: number }

export interface SplitInput {
  gross: Money;
  /** Platform fee in basis points of gross (1 bp = 0.01%). 0 is allowed. */
  platformFeeBps: number;
  /** Recruiter commission in basis points of gross; 0 or absent when there is no recruiter. */
  recruiterCommissionBps?: number;
  recruiterId?: string | null;
  /** The payer. A recruiter who is the payer or one of the recipients earns nothing (self-referral). */
  payerId: string;
  recipients: readonly Recipient[];
  rounding?: Rounding;
}

export interface SplitResult {
  gross: Money;
  platformFee: Money;
  recruiterCommission: Money;
  recruiterCommissionBlocked: "self_referral" | null;
  recipientShares: { id: string; amount: Money }[];
}

const bps = (v: number, name: string) => {
  if (!Number.isInteger(v) || v < 0 || v > 10_000) throw new MoneyError("invalid_input", `${name} must be an integer between 0 and 10000 basis points`);
  return v;
};

export function splitPayment(input: SplitInput): SplitResult {
  const rounding = input.rounding ?? "half_up";
  if (input.gross.amountMinor <= 0) throw new MoneyError("invalid_amount", "gross must be positive");
  if (input.recipients.length === 0) throw new MoneyError("invalid_input", "at least one recipient is required");
  const ids = input.recipients.map((r) => r.id);
  if (new Set(ids).size !== ids.length) throw new MoneyError("invalid_input", "duplicate recipient (a recipient can be paid once per payment)");

  const feeBps = bps(input.platformFeeBps, "platformFeeBps");
  let recBps = bps(input.recruiterCommissionBps ?? 0, "recruiterCommissionBps");
  let blocked: SplitResult["recruiterCommissionBlocked"] = null;
  if (input.recruiterId && (input.recruiterId === input.payerId || ids.includes(input.recruiterId))) { recBps = 0; blocked = "self_referral"; }
  if (!input.recruiterId) recBps = 0;
  if (feeBps + recBps > 10_000) throw new MoneyError("invalid_input", "fees and commission exceed the gross amount");

  const platformFee = mulRatio(input.gross, feeBps, 10_000, rounding);
  const recruiterCommission = mulRatio(input.gross, recBps, 10_000, rounding);
  const distributable = sub(sub(input.gross, platformFee), recruiterCommission);
  if (distributable.amountMinor < 0) throw new MoneyError("invalid_input", "fees and commission exceed the gross amount");
  const shares = allocate(distributable, input.recipients.map((r) => r.weight));
  return {
    gross: input.gross,
    platformFee,
    recruiterCommission,
    recruiterCommissionBlocked: blocked,
    recipientShares: input.recipients.map((r, i) => ({ id: r.id, amount: shares[i] })),
  };
}

/** Distribution ledger guard: a payment's recipient shares may be released once. Returns the ids still to release. */
export function undistributed(shares: readonly { id: string }[], alreadyReleased: ReadonlySet<string>): string[] {
  return shares.map((s) => s.id).filter((id) => !alreadyReleased.has(id));
}

/** Refund of part of a payment: every component shrinks proportionally, remainders by largest remainder, total exact. */
export function proportionalRefund(split: SplitResult, refund: Money): { platformFee: Money; recruiterCommission: Money; recipientShares: { id: string; amount: Money }[] } {
  if (refund.currency !== split.gross.currency) throw new MoneyError("currency_mismatch", "refund currency differs from the payment");
  if (refund.amountMinor <= 0 || refund.amountMinor > split.gross.amountMinor) throw new MoneyError("invalid_amount", "refund must be between 0 and the gross amount");
  const parts = [split.platformFee, split.recruiterCommission, ...split.recipientShares.map((s) => s.amount)];
  // allocate() takes positive weights only: components that are zero stay zero and take no part of the refund.
  const idx = parts.map((p, i) => (p.amountMinor > 0 ? i : -1)).filter((i) => i >= 0);
  const out = parts.map(() => money(0, refund.currency));
  allocate(refund, idx.map((i) => parts[i].amountMinor)).forEach((m, k) => { out[idx[k]] = m; });
  return { platformFee: out[0], recruiterCommission: out[1], recipientShares: split.recipientShares.map((s, i) => ({ id: s.id, amount: out[2 + i] })) };
}
