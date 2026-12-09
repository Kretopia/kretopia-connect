import type { StateKey } from "@/content/foundingCircle";

// What fc_my_status returns: the signed-in person's OWN record. Clocks are computed by the server, in seconds.
export interface MyMission { id: string; kind: "core" | "impact"; decision: "approved" | "rejected" | null; missing: string | null; evidence_count: number }
export interface MyCandidate {
  id: string; state: StateKey; cohort: string; rules_version: string;
  applied_at: string; invited_at: string | null; accept_by: string | null; accepted_at: string | null; deadline_at: string | null;
  review_started_at: string | null; review_due_at: string | null;
  accept_seconds_left: number | null; challenge_seconds_left: number | null;
  in_review_paused: boolean; what_is_missing: string | null; member_no: number | null; missions: MyMission[];
}
export interface MyStatus { applications_open: boolean; candidate: MyCandidate | null; rules?: { accept_window_hours: number; challenge_days: number; review_working_days: number } }
export interface PublicStatus { applications_open: boolean; cohort_id: string | null }

export interface ApplicationAnswers { discipline: string; based_in: string; availability: string; work_link?: string; why?: string }

/** "71h 59m 12s" while there are hours, "12m 03s" under an hour. The input is whole seconds from the server; never a device date. */
export function formatCountdown(totalSeconds: number): string {
  const s = Math.max(0, Math.floor(totalSeconds));
  const h = Math.floor(s / 3600), m = Math.floor((s % 3600) / 60), sec = s % 60;
  const two = (n: number) => String(n).padStart(2, "0");
  return h > 0 ? `${h}h ${two(m)}m ${two(sec)}s` : `${m}m ${two(sec)}s`;
}

/** Whole days for a longer clock, rounded up so "0 days" is never shown while time remains. */
export function formatDaysLeft(totalSeconds: number): string {
  const d = Math.ceil(Math.max(0, totalSeconds) / 86400);
  return d === 0 ? "Due now" : `${d} day${d === 1 ? "" : "s"} left`;
}

export const memberNumber = (n: number): string => `#${String(n).padStart(3, "0")}`;

/** The form's client-side check mirrors fc__validate_application; the server is still the authority. */
export function validateAnswers(a: Partial<ApplicationAnswers>, consent: boolean): Record<string, string> {
  const e: Record<string, string> = {};
  const len = (v?: string) => (v ?? "").trim().length;
  if (len(a.discipline) < 2 || len(a.discipline) > 80) e.discipline = "Say what you do, in 2 to 80 characters.";
  if (len(a.based_in) < 2 || len(a.based_in) > 80) e.based_in = "Say where you are based, in 2 to 80 characters.";
  if (!["full_time", "part_time", "evenings_weekends"].includes(a.availability ?? "")) e.availability = "Choose one.";
  if (len(a.work_link) > 0 && !/^https:\/\/\S{3,250}$/i.test((a.work_link ?? "").trim())) e.work_link = "The link must start with https://";
  if (len(a.why) > 500) e.why = "Keep it to 500 characters.";
  if (!consent) e.consent = "Please read and accept the privacy notice.";
  return e;
}
