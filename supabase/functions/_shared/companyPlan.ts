// Company plans: the one place that says what a Free Company, a Company Pro and a Pro evaluation may do, when a usage pool resets, and
// what happens to work when a plan ends. Pure and dependency-free: imported by edge functions (Deno), by the app and by tests.
//
// This module decides; it does not count. The counters, the company a user acts for and the billing state come from the server, and
// every gated action must be checked on the server with these functions. Nothing here grants access by itself.
//
// Source: "Plans & entitlements engine" and "30-day Pro evaluation" (Features Improvement Sprint). The Kreto allowances (10 / 100) are
// provisional until the unit cost per company-month is validated; they are marked so the app never advertises them as a promise.

export type CompanyPlan = "free" | "pro" | "trial";

/** What is counted per company. `seats`, `live_jobs` and `active_studios` are levels (how many exist now); the others are used up. */
export type CompanyMeter = "seats" | "live_jobs" | "active_studios" | "talent_invites" | "kreto_text_actions";

export const COMPANY_PRO_PRICE = { amountMinor: 9900, currency: "USD", interval: "month" } as const;

export const COMPANY_LIMITS: Readonly<Record<CompanyPlan, Readonly<Record<CompanyMeter, number>>>> = {
  free: { seats: 1, live_jobs: 3, active_studios: 1, talent_invites: 5, kreto_text_actions: 10 },
  pro: { seats: 3, live_jobs: 20, active_studios: 10, talent_invites: 50, kreto_text_actions: 100 },
  // An evaluation gets Pro's levels; its consumable pools are for the whole evaluation, not per month.
  trial: { seats: 3, live_jobs: 20, active_studios: 10, talent_invites: 50, kreto_text_actions: 100 },
};

/** Allowances that may not be advertised as a commitment until their cost is validated. */
export const PROVISIONAL_METERS: ReadonlySet<CompanyMeter> = new Set(["kreto_text_actions"]);

/** Capabilities that are on or off, never counted. Reviewing applicants, conversations and project guests are free on every plan. */
export type CompanyCapability =
  | "review_all_applicants" | "conversations" | "project_guests"
  | "advanced_talent_filters" | "saved_searches" | "shared_talent_lists" | "hiring_notes" | "assigned_hiring_team";

const FREE_CAPABILITIES: ReadonlySet<CompanyCapability> = new Set(["review_all_applicants", "conversations", "project_guests"]);

export function hasCapability(plan: CompanyPlan, capability: CompanyCapability): boolean {
  return plan === "free" ? FREE_CAPABILITIES.has(capability) : true;
}

const LEVEL_METERS: ReadonlySet<CompanyMeter> = new Set(["seats", "live_jobs", "active_studios"]);
export const isLevelMeter = (meter: CompanyMeter): boolean => LEVEL_METERS.has(meter);

export function limitFor(plan: CompanyPlan, meter: CompanyMeter): number {
  return COMPANY_LIMITS[plan][meter];
}

export const TRIAL_DAYS = 30;
const DAY_MS = 86_400_000;

/**
 * The start of the pool a consumable meter is counted in, as an ISO instant.
 *  - Free: the 1st of the month, 00:00 UTC.
 *  - Pro: the most recent monthly boundary of the billing anchor (the day and time the subscription started), clamped to the month's
 *    last day, so a subscription begun on the 31st renews on the 30th or 28th rather than skipping a month.
 *  - Trial: the trial's own start. One pool for the whole evaluation; it never resets.
 */
export function periodStart(plan: CompanyPlan, now: Date, anchor?: Date | null): string {
  if (Number.isNaN(now.getTime())) throw new Error("invalid_now");
  if (plan === "free") return new Date(Date.UTC(now.getUTCFullYear(), now.getUTCMonth(), 1)).toISOString();
  if (!anchor || Number.isNaN(anchor.getTime())) throw new Error("anchor_required");
  if (plan === "trial") return anchor.toISOString();
  if (now.getTime() < anchor.getTime()) return anchor.toISOString();
  const boundary = (year: number, month: number) => {
    const lastDay = new Date(Date.UTC(year, month + 1, 0)).getUTCDate();
    return new Date(Date.UTC(year, month, Math.min(anchor.getUTCDate(), lastDay), anchor.getUTCHours(), anchor.getUTCMinutes(), anchor.getUTCSeconds()));
  };
  let start = boundary(now.getUTCFullYear(), now.getUTCMonth());
  if (start.getTime() > now.getTime()) start = boundary(now.getUTCFullYear(), now.getUTCMonth() - 1);
  return start.toISOString();
}

export interface UsageDecision {
  allowed: boolean;
  limit: number;
  used: number;
  remaining: number;
  /** Why not, in a form the app can word: the plan's limit is reached, or the request itself is not valid. */
  reason?: "limit_reached" | "invalid_request";
}

/**
 * May `units` more be used? `used` is what the server counted for this company (in the current pool for a consumable meter, existing
 * now for a level meter). A non-integer, zero or negative request is refused, never rounded. This is the decision to make inside the
 * same statement that increments the counter, so two requests at once cannot both pass.
 */
export function decideUsage(plan: CompanyPlan, meter: CompanyMeter, used: number, units = 1): UsageDecision {
  const limit = limitFor(plan, meter);
  const safeUsed = Number.isFinite(used) && used > 0 ? Math.floor(used) : 0;
  const remaining = Math.max(0, limit - safeUsed);
  if (!Number.isSafeInteger(units) || units <= 0) return { allowed: false, limit, used: safeUsed, remaining, reason: "invalid_request" };
  if (safeUsed + units > limit) return { allowed: false, limit, used: safeUsed, remaining, reason: "limit_reached" };
  return { allowed: true, limit, used: safeUsed, remaining: remaining - units };
}

/**
 * An outbound talent invitation uses one credit only when it is a new, successful invitation to a profile this company has not invited
 * in the current pool. A retry of the same invitation, a failed send and a reply are free.
 */
export function inviteCreditsToCharge(input: { succeeded: boolean; isReply: boolean; profileId: string; alreadyInvitedProfileIds: ReadonlySet<string> }): 0 | 1 {
  if (!input.succeeded || input.isReply) return 0;
  return input.alreadyInvitedProfileIds.has(input.profileId) ? 0 : 1;
}

/** A Kreto text action is charged only when it succeeded; a failed or retried action gives its reserved credit back, once. */
export function kretoCreditsAfter(outcome: "succeeded" | "failed" | "retried_duplicate"): { charge: 0 | 1; release: 0 | 1 } {
  return outcome === "succeeded" ? { charge: 1, release: 0 } : { charge: 0, release: 1 };
}

// ---------------------------------------------------------------------------------------------------------------------------------
// The 30-day evaluation: one per company, no card, never billed at its end.

export interface TrialRecord { startedAt: string; endsAt: string }

export type TrialStart = { ok: true; trial: TrialRecord } | { ok: false; reason: "already_used" | "already_pro" | "not_owner" };

/** Only the owner starts the evaluation, once in the company's life, and never while the company already pays. */
export function startTrial(input: { now: Date; isOwner: boolean; hasUsedTrial: boolean; hasPaidSubscription: boolean }): TrialStart {
  if (!input.isOwner) return { ok: false, reason: "not_owner" };
  if (input.hasPaidSubscription) return { ok: false, reason: "already_pro" };
  if (input.hasUsedTrial) return { ok: false, reason: "already_used" };
  return { ok: true, trial: { startedAt: input.now.toISOString(), endsAt: new Date(input.now.getTime() + TRIAL_DAYS * DAY_MS).toISOString() } };
}

/** What the end of an evaluation does: the company returns to Free. Nothing is charged; there is no card to charge. */
export const TRIAL_END_BEHAVIOR = "return_to_free" as const;

export type BillingStatus = "none" | "active" | "past_due" | "canceled";

/**
 * The plan a company is on now. A paid subscription wins; a subscription whose payment failed keeps Pro until the grace date the billing
 * provider gave and no longer; an evaluation counts until its end; everything else is Free.
 */
export function resolveCompanyPlan(input: { now: Date; billing: BillingStatus; graceUntil?: string | null; paidThrough?: string | null; trial?: TrialRecord | null }): CompanyPlan {
  const t = input.now.getTime();
  const after = (iso?: string | null) => !!iso && new Date(iso).getTime() > t;
  if (input.billing === "active") return "pro";
  if (input.billing === "past_due" && after(input.graceUntil)) return "pro";
  // A cancelled subscription has been paid for until the end of its period.
  if (input.billing === "canceled" && after(input.paidThrough)) return "pro";
  if (input.trial && after(input.trial.endsAt) && new Date(input.trial.startedAt).getTime() <= t) return "trial";
  return "free";
}

/**
 * After a return to Free, what exists stays: records, reading, export, conversations and work in progress are never removed or locked.
 * Only starting something new is refused while the company is above a Free level. `canCreate` is that single rule.
 */
export function afterDowngrade(existing: Readonly<Record<"seats" | "live_jobs" | "active_studios", number>>) {
  const over = (meter: "seats" | "live_jobs" | "active_studios") => Math.max(0, existing[meter] - limitFor("free", meter));
  return {
    keeps: ["records", "read_access", "export", "conversations", "in_progress_work"] as const,
    overFreeLimit: { seats: over("seats"), live_jobs: over("live_jobs"), active_studios: over("active_studios") },
    canCreate: (meter: "seats" | "live_jobs" | "active_studios") => decideUsage("free", meter, existing[meter]).allowed,
  };
}
