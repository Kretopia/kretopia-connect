import { trustLabelsEnabled } from "@/config/trustLabels";
import { classifyCreditEvidence, creditEvidenceBasis, type CreditEvidenceStatus, type EvidenceInput } from "@/lib/passport/creditEvidence";

/**
 * The three trust labels, in one place. Each answers a different question, so none can be mistaken for another:
 *
 *   Identity verified  about the PERSON: an admin approved their identity (`id_verified`). Drawn beside a name, never beside a credit.
 *   Co-Signed          about ONE CREDIT: a collaborator who worked on it confirmed it.
 *   Self-declared      about ONE CREDIT: its owner wrote it, nobody else has confirmed it.
 *
 * A credit that Kretopia or a platform recorded, with no Co-Sign, is neither: it keeps the sentence that says where it comes from ("Verified on
 * YouTube"), so the bare word "Verified" is never left to be read as the person's identity.
 */
export const IDENTITY_LABEL = "Identity verified";
export const COSIGNED_LABEL = "Co-Signed";
export const SELF_DECLARED_LABEL = "Self-declared";

/** The name shown for a review. Anyone who was a client can leave one, and nobody checks them: it must not read as verified. */
export const reviewerLabel = (): string => (trustLabelsEnabled() ? "Client review" : "Verified Client");

export type CreditMarkLevel = "co_signed" | "recorded" | "self_declared";

export interface CreditMark {
  level: CreditMarkLevel;
  label: string;
  meaning: string;
  className: string;
}

export interface CreditMarkInput extends EvidenceInput {
  source?: string | null;
  /** Set for a credit that was classified elsewhere (a role claimed from a project record). It wins over the row's own fields. */
  evidence?: CreditEvidenceStatus;
}

const MARK: Record<CreditMarkLevel, { meaning: string; className: string }> = {
  co_signed: { meaning: "A collaborator who worked on it confirmed this credit.", className: "bg-green-500/10 text-green-600 border-green-500/30" },
  recorded: { meaning: "Confirmed by the platform it comes from, or by Kretopia's own record of the work.", className: "bg-primary/10 text-primary border-primary/30" },
  self_declared: { meaning: "Added by its owner. Nothing independent confirms it yet.", className: "border-border text-muted-foreground" },
};

/** What a reader sees on a credit: always one of the three, and the weakest one whenever the data does not prove more. */
export function creditMark(credit: CreditMarkInput): CreditMark {
  const evidence = credit.evidence ?? classifyCreditEvidence(credit);
  const peers = credit.endorsement_count ?? 0;
  const level: CreditMarkLevel =
    evidence === "co_signed" || (evidence === "verified" && peers > 0) ? "co_signed" : evidence === "verified" ? "recorded" : "self_declared";
  const label =
    level === "co_signed" ? COSIGNED_LABEL : level === "self_declared" ? SELF_DECLARED_LABEL : creditEvidenceBasis({ ...credit, verification_status: "verified", endorsement_count: 0 });
  return { level, label, ...MARK[level] };
}

export interface CreditMarkCounts {
  total: number;
  cosigned: number;
  recorded: number;
  selfDeclared: number;
}

/** How many credits carry each label. The three always add up to the total. */
export function countCreditMarks(credits: readonly CreditMarkInput[]): CreditMarkCounts {
  const counts: CreditMarkCounts = { total: credits.length, cosigned: 0, recorded: 0, selfDeclared: 0 };
  for (const credit of credits) {
    const { level } = creditMark(credit);
    if (level === "co_signed") counts.cosigned += 1;
    else if (level === "recorded") counts.recorded += 1;
    else counts.selfDeclared += 1;
  }
  return counts;
}

/** What each label means, for the legend. */
export const TRUST_LABEL_LEGEND: ReadonlyArray<{ key: string; label: string; meaning: string }> = [
  { key: "identity", label: IDENTITY_LABEL, meaning: "About the person: a Kretopia admin approved their identity. It says nothing about their credits." },
  { key: "co_signed", label: COSIGNED_LABEL, meaning: MARK.co_signed.meaning },
  { key: "self_declared", label: SELF_DECLARED_LABEL, meaning: MARK.self_declared.meaning },
  { key: "recorded", label: "Verified on a platform, or by Kretopia", meaning: MARK.recorded.meaning },
];

