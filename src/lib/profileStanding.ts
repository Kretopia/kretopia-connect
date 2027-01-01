import { trustLabelsEnabled } from "@/config/trustLabels";
import { IDENTITY_LABEL } from "@/lib/trustLabels";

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
  return standing ? standingText(standing) : null;
}

/** The word for a standing. "Verified" on its own does not say what was verified: with the three trust labels on, it names the identity. */
export function standingText(standing: Standing): string {
  return standing === "verified" && trustLabelsEnabled() ? IDENTITY_LABEL : STANDING_LABEL[standing];
}

/**
 * Every label for a document with room for more than one (the EPK, its PDF). Career standing never hides an approved identity: with the three
 * trust labels on, "Identity verified" comes first and "Industry Verified" follows.
 */
export function standingPills(profile: StandingFacts | null | undefined): string[] {
  const standing = standingOf(profile);
  if (!trustLabelsEnabled()) return standing ? [standing === "verified" ? "Verified Creator" : STANDING_LABEL[standing]] : [];
  const pills = profile?.id_verified === true ? [IDENTITY_LABEL] : [];
  return standing && standing !== "verified" ? [...pills, STANDING_LABEL[standing]] : pills;
}

/** The same rule as a PostgREST filter, for "Verified only" searches. */
export const VERIFIED_ONLY_FILTER = "id_verified.is.true,verification_tier.in.(industry,elite)";
