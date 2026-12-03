// KrePay lifecycle state machines. One table per object; a transition not in the table is refused, so a webhook that arrives late or twice
// cannot move an object backwards (a "succeeded" payment never becomes "pending" again, a "paid_out" payout is final).
//
// These are DISTINCT objects on purpose: a payment intent is a request to be paid, an attempt is one try, a confirmed payment is the provider's
// authoritative word, a transaction is KrePay's record of it, and ledger entries are the double-entry consequence. Success is only ever shown
// after the provider's confirmation reaches the server (see `isAuthoritativeSuccess`).

export type StateTable<S extends string> = Readonly<Record<S, readonly S[]>>;

export class TransitionError extends Error {
  constructor(public readonly object: string, public readonly from: string, public readonly to: string) {
    super(`${object}: transition ${from} -> ${to} is not allowed`);
    this.name = "TransitionError";
  }
}

export function canTransition<S extends string>(table: StateTable<S>, from: S, to: S): boolean {
  return from === to ? false : (table[from] ?? []).includes(to);
}

export function transition<S extends string>(object: string, table: StateTable<S>, from: S, to: S): S {
  if (!canTransition(table, from, to)) throw new TransitionError(object, from, to);
  return to;
}

export const isTerminal = <S extends string>(table: StateTable<S>, s: S): boolean => (table[s] ?? []).length === 0;

// ── Payment (what the payer sees) ────────────────────────────────────────────────────────────────────────────────
export type PaymentStatus = "created" | "requires_action" | "processing" | "succeeded" | "failed" | "canceled" | "refunded" | "partially_refunded" | "disputed";
export const PAYMENT: StateTable<PaymentStatus> = {
  created: ["requires_action", "processing", "failed", "canceled"],
  requires_action: ["processing", "failed", "canceled"],
  processing: ["succeeded", "failed"],
  succeeded: ["partially_refunded", "refunded", "disputed"],
  failed: [],
  canceled: [],
  partially_refunded: ["refunded", "disputed"],
  refunded: [],
  disputed: ["succeeded", "refunded"], // dispute won -> back to succeeded; lost -> refunded
};

/** The only states in which the UI may say "paid". Anything else is honest about being unconfirmed. */
export const isAuthoritativeSuccess = (s: PaymentStatus): boolean => s === "succeeded" || s === "partially_refunded";

// ── Creator earning (Recruit & Earn) ─────────────────────────────────────────────────────────────────────────────
export type EarningStatus = "draft" | "pending" | "eligible" | "approved" | "payable" | "paid" | "held" | "disputed" | "cancelled" | "reversed";
export const EARNING: StateTable<EarningStatus> = {
  draft: ["pending", "cancelled"],
  pending: ["eligible", "held", "cancelled"],
  eligible: ["approved", "held", "cancelled"],
  approved: ["payable", "held", "cancelled"],
  payable: ["paid", "held", "disputed", "reversed"],
  paid: ["disputed", "reversed"],
  held: ["pending", "eligible", "approved", "payable", "cancelled", "disputed"],
  disputed: ["payable", "reversed", "cancelled"],
  cancelled: [],
  reversed: [],
};

// ── Payout ───────────────────────────────────────────────────────────────────────────────────────────────────────
export type PayoutStatus = "requested" | "submitted" | "in_transit" | "paid" | "failed" | "canceled" | "returned";
export const PAYOUT: StateTable<PayoutStatus> = {
  requested: ["submitted", "canceled", "failed"],
  submitted: ["in_transit", "paid", "failed", "canceled"],
  in_transit: ["paid", "failed", "returned"],
  paid: ["returned"],
  failed: [],
  canceled: [],
  returned: [],
};

// ── Subscription (membership) ────────────────────────────────────────────────────────────────────────────────────
export type SubscriptionStatus = "incomplete" | "trialing" | "active" | "past_due" | "paused" | "canceled" | "expired";
export const SUBSCRIPTION: StateTable<SubscriptionStatus> = {
  incomplete: ["trialing", "active", "expired"],
  trialing: ["active", "past_due", "canceled"],
  active: ["past_due", "paused", "canceled"],
  past_due: ["active", "canceled", "expired"],
  paused: ["active", "canceled"],
  canceled: ["active"], // reactivation creates/restores a paid period; entitlement still follows the provider
  expired: [],
};

// ── Connected-account (onboarding) capability, mirrored from the provider, never invented ────────────────────────
export type OnboardingStatus =
  | "not_started" | "in_progress" | "information_required" | "under_review" | "restricted" | "rejected" | "payments_enabled" | "payouts_enabled" | "fully_enabled";
export const ONBOARDING: StateTable<OnboardingStatus> = {
  not_started: ["in_progress"],
  in_progress: ["information_required", "under_review", "restricted", "rejected", "payments_enabled", "payouts_enabled", "fully_enabled"],
  information_required: ["in_progress", "under_review", "restricted", "rejected"],
  under_review: ["information_required", "restricted", "rejected", "payments_enabled", "payouts_enabled", "fully_enabled"],
  restricted: ["information_required", "under_review", "payments_enabled", "payouts_enabled", "fully_enabled", "rejected"],
  rejected: [],
  payments_enabled: ["fully_enabled", "restricted", "information_required"],
  payouts_enabled: ["fully_enabled", "restricted", "information_required"],
  fully_enabled: ["restricted", "information_required"],
};

/** Derive the capability state from provider flags only. Unknown flags mean "not started", never "enabled". */
export function onboardingFromProvider(a: {
  detailsSubmitted?: boolean | null; chargesEnabled?: boolean | null; payoutsEnabled?: boolean | null;
  requirementsDue?: readonly string[] | null; disabledReason?: string | null;
}): OnboardingStatus {
  if (a.disabledReason?.startsWith("rejected")) return "rejected";
  if (a.chargesEnabled && a.payoutsEnabled) return "fully_enabled";
  if (a.disabledReason === "under_review") return "under_review";
  if (a.disabledReason) return "restricted";
  if ((a.requirementsDue?.length ?? 0) > 0) return "information_required";
  if (a.chargesEnabled) return "payments_enabled";
  if (a.payoutsEnabled) return "payouts_enabled";
  if (a.detailsSubmitted) return "under_review";
  return a.detailsSubmitted === undefined || a.detailsSubmitted === null ? "not_started" : "in_progress";
}
