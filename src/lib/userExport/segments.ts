// Who is "dormant", "low activity" or "active", decided from facts only. Pure: no I/O, no clock of its own (the caller passes `now`).
//
// EVERY NUMBER BELOW IS A PLACEHOLDER. None has been approved; each is named PLACEHOLDER_* so that nobody mistakes it for a decision, and the export
// prints and records them as placeholders. Approving a value means changing it here or passing it on the command line.
export const PLACEHOLDER_DORMANT_DAYS = 90;          // PLACEHOLDER: no sign-in for MORE than this many days = dormant
export const PLACEHOLDER_ACTIVE_MIN_SIGNALS = 2;     // PLACEHOLDER: this many of the four activity signals below = "did things"
export const PLACEHOLDER_PASSPORT_SIGNAL_PCT = 70;   // PLACEHOLDER: Passport completion at or above this counts as one signal

export type Segment = "dormant" | "low_activity" | "active" | "unknown";

export interface Thresholds { dormantDays: number; activeMinSignals: number; passportSignalPct: number }
export const PLACEHOLDER_THRESHOLDS: Thresholds = {
  dormantDays: PLACEHOLDER_DORMANT_DAYS, activeMinSignals: PLACEHOLDER_ACTIVE_MIN_SIGNALS, passportSignalPct: PLACEHOLDER_PASSPORT_SIGNAL_PCT,
};

export interface ActivityFacts {
  /** False when the account has no profile row: nothing about what the person did can be trusted, so the segment stays unknown. */
  hasProfile: boolean;
  /** auth.users.last_sign_in_at as an ISO string, or null when the backend holds none. Null is UNKNOWN, never "dormant". */
  lastSignInAt: string | null;
  onboardingCompleted: boolean;
  passportCompletionPct: number | null;
  projectsOwned: number;
  projectsMemberAccepted: number;
  cosignsSent: number;
  cosignsReceivedAccepted: number;
}

/** The four signals, each a plain yes/no from a real row. Visits are not among them: they do not exist and are never inferred. */
export function activitySignals(f: ActivityFacts, t: Thresholds): { onboarding: boolean; passport: boolean; project: boolean; cosign: boolean; count: number } {
  const onboarding = f.onboardingCompleted === true;
  const passport = f.passportCompletionPct !== null && f.passportCompletionPct >= t.passportSignalPct;
  const project = f.projectsOwned + f.projectsMemberAccepted > 0;
  const cosign = f.cosignsSent + f.cosignsReceivedAccepted > 0;
  return { onboarding, passport, project, cosign, count: [onboarding, passport, project, cosign].filter(Boolean).length };
}

export const daysSince = (iso: string, now: Date): number | null => {
  const t = Date.parse(iso);
  return Number.isNaN(t) ? null : (now.getTime() - t) / 86_400_000;
};

/**
 * PRECEDENCE, first match wins (a test pins this order):
 *   1. unknown       no profile row, or no readable last sign-in. Never guessed into another segment.
 *   2. dormant       last sign-in more than `dormantDays` ago, WHATEVER the person did before. Someone who built a lot and has not returned is dormant.
 *   3. active        otherwise, at least `activeMinSignals` of the four signals.
 *   4. low_activity  otherwise.
 */
export function classify(f: ActivityFacts, t: Thresholds, now: Date): Segment {
  if (!f.hasProfile || f.lastSignInAt === null) return "unknown";
  const since = daysSince(f.lastSignInAt, now);
  if (since === null) return "unknown";
  if (since > t.dormantDays) return "dormant";
  return activitySignals(f, t).count >= t.activeMinSignals ? "active" : "low_activity";
}
