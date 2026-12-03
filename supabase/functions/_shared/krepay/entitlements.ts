// The ONE place that turns billing facts into "may this account use paid features". Pure.
//
// Inputs are facts the SERVER holds (the profile's tier and status as written by a signature-verified provider event, a grace deadline,
// an internal-account flag). Nothing here reads a client value, and no price lives here: plans are tiers the existing providers already map
// (PADDLE_PRICE_* / Stripe products); this module only groups them into the plan families the product talks about.

export type PlanFamily = "free" | "creator_premium" | "company_studio" | "lifetime" | "internal";

const FAMILY_BY_TIER: Readonly<Record<string, PlanFamily>> = {
  free: "free",
  pro: "creator_premium",
  creator_pro: "creator_premium",
  brand_pro: "company_studio",
  brand_enterprise: "company_studio",
  founder: "lifetime",
};

export const planFamilyOf = (tier: string | null | undefined): PlanFamily => FAMILY_BY_TIER[(tier ?? "free").toLowerCase()] ?? "free";

export interface BillingFacts {
  tier: string | null;
  status: string | null; // provider status: active | trialing | past_due | paused | canceled | ...
  /** End of the paid period (cancel-at-period-end keeps access until then). */
  currentPeriodEnd?: string | null;
  /** Access kept after a failed renewal, set by policy when past_due is recorded; null when there is no grace. */
  graceEndsAt?: string | null;
  isInternalAccount?: boolean;
  now: Date;
}

export type EntitlementReason = "free" | "lifetime" | "internal" | "active" | "trialing" | "grace_period" | "period_remaining" | "past_due_no_grace" | "paused" | "canceled" | "unknown_tier";

export interface Entitlement {
  family: PlanFamily;
  /** True when paid features are available right now. */
  hasPaidAccess: boolean;
  reason: EntitlementReason;
  /** Shown to the person: what is true, without promising a state the provider has not confirmed. */
  until: string | null;
}

const future = (iso: string | null | undefined, now: Date) => !!iso && Number.isFinite(Date.parse(iso)) && Date.parse(iso) > now.getTime();

export function resolveEntitlement(f: BillingFacts): Entitlement {
  if (f.isInternalAccount) return { family: "internal", hasPaidAccess: true, reason: "internal", until: null };
  const family = planFamilyOf(f.tier);
  if (family === "lifetime") return { family, hasPaidAccess: true, reason: "lifetime", until: null };
  if (family === "free") return { family, hasPaidAccess: false, reason: f.tier && !(f.tier.toLowerCase() in FAMILY_BY_TIER) ? "unknown_tier" : "free", until: null };

  const status = (f.status ?? "").toLowerCase();
  if (status === "active") return { family, hasPaidAccess: true, reason: "active", until: f.currentPeriodEnd ?? null };
  if (status === "trialing") return { family, hasPaidAccess: true, reason: "trialing", until: f.currentPeriodEnd ?? null };
  if (status === "past_due") {
    return future(f.graceEndsAt, f.now)
      ? { family, hasPaidAccess: true, reason: "grace_period", until: f.graceEndsAt ?? null }
      : { family, hasPaidAccess: false, reason: "past_due_no_grace", until: null };
  }
  if (status === "canceled" && future(f.currentPeriodEnd, f.now)) return { family, hasPaidAccess: true, reason: "period_remaining", until: f.currentPeriodEnd ?? null };
  if (status === "paused") return { family, hasPaidAccess: false, reason: "paused", until: null };
  return { family, hasPaidAccess: false, reason: "canceled", until: null };
}

/** Upgrade/downgrade direction between two plan families, for proration messaging. Same family = "same". */
const RANK: Readonly<Record<PlanFamily, number>> = { free: 0, creator_premium: 1, company_studio: 2, lifetime: 3, internal: 3 };
export const planChange = (from: PlanFamily, to: PlanFamily): "upgrade" | "downgrade" | "same" => (RANK[to] > RANK[from] ? "upgrade" : RANK[to] < RANK[from] ? "downgrade" : "same");
