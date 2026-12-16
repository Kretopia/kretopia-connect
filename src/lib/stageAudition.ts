import type { SupabaseClient } from "@supabase/supabase-js";
import { supabase } from "@/integrations/supabase/client";

/**
 * The host's private review of a Scout stage's auditions (docs/product/SOUNDSTAGES_AUDITIONS.md). Everything here talks to the host-only
 * functions of the audition review migration (supabase/migrations/20261216110000_stage_audition_review.sql). Until Noé pastes it, those
 * functions do not exist: that is reported as "unavailable", never as an empty queue. Nothing here reaches a candidate.
 */
const untyped = supabase as unknown as SupabaseClient;

export type Decision = "undecided" | "shortlist" | "pass";
export type ReleaseLabel = "shortlisted" | "not_this_time";

export interface AuditionNote { id: string; at_seconds: number; body: string }
export interface AuditionRow {
  turn_id: string;
  candidate_user_id: string;
  username: string | null;
  full_name: string | null;
  avatar_url: string | null;
  started_at: string;
  ended_at: string | null;
  /** The recording this turn is in; null when no recording with a known start time covers it. */
  transcript_id: string | null;
  recording_status: string | null;
  /** Seconds into that recording where the turn starts; null means unknown, never a guess. */
  offset_seconds: number | null;
  length_seconds: number | null;
  consent: boolean;
  decision: Decision;
  /** Criterion position ("1".."6") to 1..5. A criterion that is absent is NOT RATED, not zero. */
  scores: Record<string, number>;
  rated_count: number;
  total: number;
  released_label: ReleaseLabel | null;
  notes: AuditionNote[];
}
export interface AuditionQueue {
  stage: { id: string; title: string; type: string; status: string; recording_enabled: boolean; review_enabled: boolean };
  criteria: string[];
  rubric_locked: boolean;
  recordings_without_start_time: number;
  rows: AuditionRow[];
}

export type Outcome<T> = { ok: true; data: T } | { ok: false; reason: "unavailable" | "not_host" | "failed"; message: string };

const isMissingFunction = (e: { code?: string | null; message?: string | null } | null) =>
  !!e && (e.code === "PGRST202" || e.code === "42883" || (/stage_audition/.test(e.message ?? "") && /does not exist|schema cache/i.test(e.message ?? "")));

/** The sentence a person sees for a database refusal. The function names its own reasons (`sa_…`); anything else is generic. */
export function auditionErrorMessage(e: { message?: string | null } | null | undefined): string {
  const m = e?.message ?? "";
  if (m.includes("sa_not_host")) return "Only the host of this stage can review its auditions.";
  if (m.includes("sa_not_signed_in")) return "Sign in to continue.";
  if (m.includes("sa_not_reviewed")) return "This stage isn't set to be recorded and reviewed, so there is nothing to accept.";
  if (m.includes("sa_rubric_locked")) return "The rubric can't change once ratings exist.";
  if (m.includes("sa_release_conflict")) return "Take back the shared result before changing the decision.";
  if (m.includes("sa_label_mismatch")) return "That result doesn't match your decision.";
  if (m.includes("sa_bad_note")) return "A note needs 1 to 500 characters and a position inside the recording.";
  if (m.includes("sa_bad_scores")) return "A rating is a whole number from 1 to 5.";
  if (m.includes("sa_bad_rubric")) return "A rubric has 1 to 6 different criteria of up to 40 characters.";
  return "That didn't save. Nothing changed.";
}

async function call<T>(fn: string, args: Record<string, unknown>): Promise<Outcome<T>> {
  try {
    const { data, error } = await untyped.rpc(fn, args);
    if (error) {
      if (isMissingFunction(error)) return { ok: false, reason: "unavailable", message: "Audition review isn't switched on for this account yet." };
      return { ok: false, reason: (error.message ?? "").includes("sa_not_host") ? "not_host" : "failed", message: auditionErrorMessage(error) };
    }
    return { ok: true, data: data as T };
  } catch (e) {
    return { ok: false, reason: "failed", message: auditionErrorMessage(e as Error) };
  }
}

const isRecord = (v: unknown): v is Record<string, unknown> => !!v && typeof v === "object" && !Array.isArray(v);

/** Reads the queue answer defensively: a malformed answer is a failure, never an empty list of candidates. */
export function parseQueue(raw: unknown): AuditionQueue | null {
  if (!isRecord(raw) || !isRecord(raw.stage) || !Array.isArray(raw.criteria) || !Array.isArray(raw.rows)) return null;
  const rows: AuditionRow[] = [];
  for (const r of raw.rows) {
    if (!isRecord(r) || typeof r.turn_id !== "string" || typeof r.candidate_user_id !== "string" || typeof r.started_at !== "string") return null;
    const scores: Record<string, number> = {};
    if (isRecord(r.scores)) for (const [k, v] of Object.entries(r.scores)) if (typeof v === "number" && v >= 1 && v <= 5) scores[k] = v;
    rows.push({
      turn_id: r.turn_id, candidate_user_id: r.candidate_user_id,
      username: typeof r.username === "string" ? r.username : null, full_name: typeof r.full_name === "string" ? r.full_name : null,
      avatar_url: typeof r.avatar_url === "string" ? r.avatar_url : null,
      started_at: r.started_at, ended_at: typeof r.ended_at === "string" ? r.ended_at : null,
      transcript_id: typeof r.transcript_id === "string" ? r.transcript_id : null,
      recording_status: typeof r.recording_status === "string" ? r.recording_status : null,
      offset_seconds: typeof r.offset_seconds === "number" ? r.offset_seconds : null,
      length_seconds: typeof r.length_seconds === "number" ? r.length_seconds : null,
      consent: r.consent === true,
      decision: r.decision === "shortlist" || r.decision === "pass" ? r.decision : "undecided",
      scores, rated_count: Object.keys(scores).length, total: Object.values(scores).reduce((a, b) => a + b, 0),
      released_label: r.released_label === "shortlisted" || r.released_label === "not_this_time" ? r.released_label : null,
      notes: Array.isArray(r.notes)
        ? r.notes.filter((n): n is Record<string, unknown> => isRecord(n) && typeof n.id === "string" && typeof n.at_seconds === "number" && typeof n.body === "string")
            .map((n) => ({ id: n.id as string, at_seconds: n.at_seconds as number, body: n.body as string }))
        : [],
    });
  }
  const s = raw.stage;
  return {
    stage: {
      id: String(s.id), title: typeof s.title === "string" ? s.title : "Stage", type: String(s.type ?? ""), status: String(s.status ?? ""),
      recording_enabled: s.recording_enabled === true, review_enabled: s.review_enabled === true,
    },
    criteria: raw.criteria.filter((c): c is string => typeof c === "string"),
    rubric_locked: raw.rubric_locked === true,
    recordings_without_start_time: typeof raw.recordings_without_start_time === "number" ? raw.recordings_without_start_time : 0,
    rows,
  };
}

export async function loadQueue(stageId: string): Promise<Outcome<AuditionQueue>> {
  const res = await call<unknown>("stage_audition_queue", { p_stage: stageId });
  if (res.ok === false) return res;
  const queue = parseQueue(res.data);
  return queue ? { ok: true, data: queue } : { ok: false, reason: "failed", message: "The review list came back in a shape this screen doesn't understand. Nothing was changed." };
}

export const saveReview = (turnId: string, decision: Decision | null, scores: Record<string, number | null> | null) =>
  call<{ decision: Decision; scores: Record<string, number>; released_label: ReleaseLabel | null }>("stage_audition_save_review", { p_turn: turnId, p_decision: decision, p_scores: scores });
export const addNote = (turnId: string, atSeconds: number, body: string) => call<AuditionNote>("stage_audition_add_note", { p_turn: turnId, p_at_seconds: atSeconds, p_body: body });
export const deleteNote = (noteId: string) => call<null>("stage_audition_delete_note", { p_note: noteId });
export const setRubric = (stageId: string, criteria: string[]) => call<{ criteria: string[] }>("stage_audition_set_rubric", { p_stage: stageId, p_criteria: criteria });
export const acceptConsent = (stageId: string, version: string) => call<{ stage_id: string; accepted_at: string }>("stage_audition_accept_consent", { p_stage: stageId, p_version: version });
export type MyResult = { stage_id: string; result: ReleaseLabel; released_at: string } | null;
/** What the host chose to share with the signed-in candidate: a label and a time, never a score, note or decision. null = nothing shared. */
export const myResult = (stageId: string) => call<MyResult>("stage_audition_my_result", { p_stage: stageId });
export const releaseResult = (turnId: string, label: ReleaseLabel | null) => call<{ released_label: ReleaseLabel | null }>("stage_audition_release", { p_turn: turnId, p_label: label });

// ── Pure helpers for the screen ───────────────────────────────────────────────────────────────────────────────────────────────

/** 83 -> "1:23"; 3725 -> "1:02:05". */
export function formatClock(totalSeconds: number): string {
  const s = Math.max(0, Math.floor(totalSeconds));
  const h = Math.floor(s / 3600), m = Math.floor((s % 3600) / 60), sec = s % 60;
  return h > 0 ? `${h}:${String(m).padStart(2, "0")}:${String(sec).padStart(2, "0")}` : `${m}:${String(sec).padStart(2, "0")}`;
}

/** "1:23" or "83" -> 83. Null when it isn't a position (so a typo never becomes 0). */
export function parseClock(text: string): number | null {
  const t = text.trim();
  if (/^\d{1,5}$/.test(t)) return Number(t);
  const m = /^(?:(\d{1,2}):)?(\d{1,2}):(\d{2})$/.exec(t);
  if (!m) return null;
  const h = m[1] ? Number(m[1]) : 0, min = Number(m[2]), sec = Number(m[3]);
  if (sec > 59 || (m[1] && min > 59)) return null;
  const total = h * 3600 + min * 60 + sec;
  return total <= 86400 ? total : null;
}

export const DECISION_LABEL: Record<Decision, string> = { undecided: "Undecided", shortlist: "Shortlist", pass: "Pass" };
export const RELEASE_LABEL_TEXT: Record<ReleaseLabel, string> = { shortlisted: "Shortlisted", not_this_time: "Not this time" };
export const RELEASE_FOR_DECISION: Record<Decision, ReleaseLabel | null> = { undecided: null, shortlist: "shortlisted", pass: "not_this_time" };

/**
 * Whether the turn's position in the recording can be trusted. A turn recorded without being started (the one-tap outcomes of the live
 * console create one) has no length and a start equal to the moment the outcome was tapped: not where the person performed.
 */
export function positionKnown(r: Pick<AuditionRow, "offset_seconds" | "length_seconds">): boolean {
  return r.offset_seconds !== null && (r.length_seconds ?? 0) > 0;
}

/** How a candidate reads in lists: their name, then handle, never an id. */
export function candidateName(r: Pick<AuditionRow, "full_name" | "username">): string {
  return r.full_name?.trim() || (r.username ? `@${r.username}` : "Candidate");
}

/** "12 of 15 points over 3 rated criteria", or the truth that nothing is rated yet. */
export function ratingSummary(r: Pick<AuditionRow, "rated_count" | "total">, criteriaCount: number): string {
  if (r.rated_count === 0) return "Not rated";
  return `${r.total} / ${r.rated_count * 5} · ${r.rated_count} of ${criteriaCount} rated`;
}

/** The counts shown above the queue. */
export function tally(rows: Pick<AuditionRow, "decision">[]): Record<Decision, number> {
  const t: Record<Decision, number> = { undecided: 0, shortlist: 0, pass: 0 };
  for (const r of rows) t[r.decision] += 1;
  return t;
}

/** Candidate ids a host may put side by side: at most three, in the order picked. */
export const MAX_COMPARE = 3;
export function toggleCompare(current: string[], turnId: string): string[] {
  if (current.includes(turnId)) return current.filter((id) => id !== turnId);
  return current.length >= MAX_COMPARE ? current : [...current, turnId];
}
