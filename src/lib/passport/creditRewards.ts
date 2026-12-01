/** How a credit's verification reads, and what a verified one is worth. The server decides both (credit_verification_rewards trigger); this mirrors it for display. */
export type CreditTrust = "verified" | "pending" | "needs_correction";

/** Points per first verification of a credit: a verified credit 50, a co-signed ('peer') one 25. Nothing else is worth points. */
export const CREDIT_REWARD_POINTS: Readonly<Record<string, number>> = { verified: 50, peer: 25 };

/** The one word a person sees for a credit: Verified, Pending, or Needs correction. Self-declared credits that nobody has confirmed are Pending. */
export function creditTrust(status: string | null | undefined): CreditTrust {
  if (status === "verified" || status === "peer") return "verified";
  if (status === "rejected" || status === "disputed") return "needs_correction";
  return "pending";
}

export const CREDIT_TRUST_LABEL: Record<CreditTrust, string> = {
  verified: "Verified",
  pending: "Pending",
  needs_correction: "Needs correction",
};

/** Only a verified credit counts towards the verified portfolio. */
export const countsAsVerified = (status: string | null | undefined): boolean => creditTrust(status) === "verified";

export interface CreditReward {
  creditId: string;
  creditName: string;
  status: string;
  points: number;
}

/** A reward row as the database returns it (credit name joined), or null when it cannot be shown. */
export function toCreditReward(row: unknown): CreditReward | null {
  const r = row as { credit_id?: unknown; status?: unknown; points?: unknown; credits?: { project_name?: unknown } | null } | null;
  if (!r || typeof r.credit_id !== "string" || typeof r.points !== "number" || r.points <= 0) return null;
  const name = typeof r.credits?.project_name === "string" && r.credits.project_name.trim() ? r.credits.project_name.trim() : "your credit";
  return { creditId: r.credit_id, creditName: name, status: typeof r.status === "string" ? r.status : "verified", points: r.points };
}
