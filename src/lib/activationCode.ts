// Printed-card activation (SEE Events Bali Awards): the pure parts. The code is checked on the server (redeem_activation_code); nothing
// here decides who gets a plan. These helpers only tidy what a person types and say, in plain words, what the server answered.

export const ACTIVATION_PRODUCT_PREFIX = "activation:";
export const CODE_LENGTH = 12;

/** What a person typed or a QR carried, without spaces, dashes or case: the server hashes exactly this. */
export const normalizeActivationCode = (input: string | null | undefined): string => (input ?? "").toUpperCase().replace(/[^A-Z0-9]/g, "").slice(0, 32);

export const isPlausibleActivationCode = (input: string): boolean => normalizeActivationCode(input).length === CODE_LENGTH;

/** XXXX-XXXX-XXXX while typing. */
export const formatActivationCode = (input: string): string => (normalizeActivationCode(input).slice(0, CODE_LENGTH).match(/.{1,4}/g) ?? []).join("-");

/** A plan that was given by a card ends on its date; billing plans are never judged by this (their end date is a renewal date). */
export function isActivationGrantExpired(productId: string | null | undefined, endDate: string | null | undefined, now: number = Date.now()): boolean {
  if (!productId || !productId.startsWith(ACTIVATION_PRODUCT_PREFIX) || !endDate) return false;
  const end = Date.parse(endDate);
  return Number.isFinite(end) && end <= now;
}

export type ClaimOutcome =
  | { kind: "granted"; tier: string; endsAt: string; already: boolean; categoryLabel: string | null }
  | { kind: "invalid" }
  | { kind: "rate_limited" }
  | { kind: "already_subscribed" }
  | { kind: "error" };

/** The server's JSON (or a failure) as one of five outcomes. An unknown shape is an error, never a success. */
export function claimOutcome(result: { data: unknown; error: unknown }): ClaimOutcome {
  if (result.error) return { kind: "error" };
  const d = result.data as Record<string, unknown> | null;
  if (!d || typeof d !== "object") return { kind: "error" };
  if (d.ok === true && typeof d.tier === "string" && typeof d.ends_at === "string") {
    return { kind: "granted", tier: d.tier, endsAt: d.ends_at, already: d.already === true, categoryLabel: typeof d.category_label === "string" ? d.category_label : null };
  }
  if (d.ok === false) {
    if (d.error === "rate_limited") return { kind: "rate_limited" };
    if (d.error === "already_subscribed") return { kind: "already_subscribed" };
    if (d.error === "invalid_code") return { kind: "invalid" };
  }
  return { kind: "error" };
}
