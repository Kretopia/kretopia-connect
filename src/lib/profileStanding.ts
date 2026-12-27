/**
 * The one rule for a person's "Verified" label.
 *
 * "Verified" means an admin approved the person's identity (`id_verified`). The `verified` tier is not that: the database gives it to anyone
 * with one listed credit, so on its own it earns no label. "Industry" and "Elite" keep theirs: they come from confirmed work and awards.
 * A row read without `id_verified` counts as not approved.
 */
export interface StandingFacts {
  verification_tier?: string | null;
  id_verified?: boolean | null;
}

export const STANDING_LABEL = {
  elite: "Elite Verified",
  industry: "Industry Verified",
  verified: "Verified",
} as const;

export type Standing = keyof typeof STANDING_LABEL;

export function standingOf(profile: StandingFacts | null | undefined): Standing | null {
  const tier = profile?.verification_tier?.toLowerCase();
  if (tier === "elite" || tier === "industry") return tier;
  return profile?.id_verified === true ? "verified" : null;
}

export function standingLabel(profile: StandingFacts | null | undefined): string | null {
  const standing = standingOf(profile);
  return standing ? STANDING_LABEL[standing] : null;
}

/** The same rule as a PostgREST filter, for "Verified only" searches. */
export const VERIFIED_ONLY_FILTER = "id_verified.is.true,verification_tier.in.(industry,elite)";
