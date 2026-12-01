import type { CreditEvidenceStatus } from "./creditEvidence";

/**
 * What the Passport says about its credits at a glance. Only Verified and Co-signed are presented as achievements to a visitor: a credit the
 * owner merely added, or one still waiting on a reply, is never counted as proof. The owner additionally sees what is still open, so they know
 * what to do next. Totals and verified come from the database; Co-signed and the open counts come from the credits the page loaded, and say so when
 * that is only the newest part of the record.
 */
export interface TrustInput { evidence: CreditEvidenceStatus }

export interface CreditsTrust {
  total: number;
  verified: number;
  cosigned: number;
  /** Co-signed counted from the loaded credits only: more may exist. */
  cosignedIsLowerBound: boolean;
  /** Owner view: credits whose confirmation is under way. */
  pending: number;
  /** Owner view: credits nobody has confirmed yet (self-declared, or found in public sources). */
  unconfirmed: number;
  /** The share of the record that is verified, 0-100; null when there are no credits. */
  verifiedShare: number | null;
}

export function summarizeCreditsTrust(loaded: readonly TrustInput[], counts: { total?: number | null; confirmed?: number | null }): CreditsTrust {
  const total = Math.max(counts.total ?? 0, loaded.length);
  const loadedVerified = loaded.filter((c) => c.evidence === "verified").length;
  const verified = Math.min(Math.max(counts.confirmed ?? 0, loadedVerified), total);
  const cosigned = loaded.filter((c) => c.evidence === "co_signed").length;
  const pending = loaded.filter((c) => c.evidence === "pending").length;
  const unconfirmed = loaded.filter((c) => c.evidence === "self_claimed" || c.evidence === "publicly_sourced").length;
  return {
    total,
    verified,
    cosigned,
    cosignedIsLowerBound: total > loaded.length,
    pending,
    unconfirmed,
    verifiedShare: total > 0 ? Math.round((verified / total) * 100) : null,
  };
}
