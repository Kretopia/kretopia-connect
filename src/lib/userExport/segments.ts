// Who is "dormant", "low activity" or "active", decided from facts only. Pure: no I/O, no clock of its own (the caller passes `now`).
// The same rule is in SQL for the segment emails (segment__members). The three numbers are the CEO's to give: there is NO built-in value, and without all
// three the export says "not_set" instead of guessing.

export type Segment = "unknown" | "dormant" | "active" | "low_activity" | "in_between" | "not_set";

export interface Thresholds {
  /** PLACEHOLDER_DORMANT_DAYS: no sign-in for MORE than this many days = dormant. */
  dormantDays: number | null;
  /** PLACEHOLDER_LOW_PASSPORT_PCT: Passport UNDER this, and 0 projects = low activity. */
  lowPassportPct: number | null;
  /** PLACEHOLDER_ACTIVE_PASSPORT_PCT: Passport at or above this, and at least 1 project or Co-Sign = active. */
  activePassportPct: number | null;
}
export const NO_THRESHOLDS: Thresholds = { dormantDays: null, lowPassportPct: null, activePassportPct: null };

export interface ActivityFacts {
  /** auth.users.last_sign_in_at as an ISO string, or null when the backend holds none. Null is UNKNOWN, never "dormant". */
  lastSignInAt: string | null;
  /** Null when the account has no profile row: unknown, never 0. */
  passportCompletionPct: number | null;
  projectsOwned: number;
  projectsMemberAccepted: number;
  cosignsSent: number;
  cosignsReceivedAccepted: number;
}

export const daysSince = (iso: string, now: Date): number | null => {
  const t = Date.parse(iso);
  return Number.isNaN(t) ? null : (now.getTime() - t) / 86_400_000;
};

/**
 * Exactly one segment each. PRECEDENCE, first match wins (a test pins this order):
 *   0. not_set       one of the three numbers was not given.
 *   1. unknown       no profile row, or no readable last sign-in. Never guessed into another segment.
 *   2. dormant       last sign-in more than `dormantDays` ago, WHATEVER the person did before.
 *   3. active        Passport at or above `activePassportPct` AND at least one project (owned or accepted) or Co-Sign (requested, or received and accepted).
 *   4. low_activity  Passport under `lowPassportPct` AND no project.
 *   5. in_between    none of the above, for example a full Passport and nothing done, or a thin one with a project.
 * "Studio action" has no separate reliable source: a Studio project is a row in projects and counts there.
 */
export function classify(f: ActivityFacts, t: Thresholds, now: Date): Segment {
  if (t.dormantDays === null || t.lowPassportPct === null || t.activePassportPct === null) return "not_set";
  const since = f.lastSignInAt === null ? null : daysSince(f.lastSignInAt, now);
  if (f.passportCompletionPct === null || since === null) return "unknown";
  if (since > t.dormantDays) return "dormant";
  const project = f.projectsOwned + f.projectsMemberAccepted > 0, cosign = f.cosignsSent + f.cosignsReceivedAccepted > 0;
  if (f.passportCompletionPct >= t.activePassportPct && (project || cosign)) return "active";
  if (f.passportCompletionPct < t.lowPassportPct && !project) return "low_activity";
  return "in_between";
}
