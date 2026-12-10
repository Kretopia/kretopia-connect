// Pure helpers for going live safely: the pre-live check, the recording state as Daily reports it, and the host's
// post-live numbers. No React, no network: every rule here is tested, because a wrong "all clear" costs a live event.
//
// Principles (same as the rest of the app):
//  - Unknown is never rendered as OK or as zero.
//  - "Recording" is true only after the provider confirmed it (recording-started). Pressing Record is a request, not a fact.
//  - Numbers about people are aggregates; identities are not part of this module.
import { ROOM_SESSION_CEILING_SECONDS } from "../../supabase/functions/_shared/roomSessionLimits";
import { AWARDS_SESSION_SECONDS } from "../../supabase/functions/_shared/stageToken";

// ── Session length (single source of truth is on the server side; the client only mirrors it for display) ──────────────
export const STAGE_SESSION_SECONDS = ROOM_SESSION_CEILING_SECONDS;
export const AWARDS_STAGE_SESSION_SECONDS = AWARDS_SESSION_SECONDS;
export const sessionLimitHours = (isAwards: boolean): number =>
  (isAwards ? Math.max(STAGE_SESSION_SECONDS, AWARDS_STAGE_SESSION_SECONDS) : STAGE_SESSION_SECONDS) / 3600;

// ── Recording state, from the provider's events ───────────────────────────────────────────────────────────────────────
export type RecordingPhase = "off" | "requested" | "recording" | "stopping" | "failed";
export interface RecordingState {
  phase: RecordingPhase;
  /** Provider's own message when it failed. */
  error: string | null;
}
export type RecordingEvent =
  | { type: "request-start" }
  | { type: "request-stop" }
  | { type: "provider-started" }
  | { type: "provider-stopped" }
  | { type: "provider-error"; message?: string | null };

export const INITIAL_RECORDING: RecordingState = { phase: "off", error: null };

export function reduceRecording(state: RecordingState, ev: RecordingEvent): RecordingState {
  switch (ev.type) {
    case "request-start":
      return state.phase === "recording" ? state : { phase: "requested", error: null };
    case "request-stop":
      return state.phase === "recording" ? { phase: "stopping", error: null } : state;
    case "provider-started":
      return { phase: "recording", error: null };
    case "provider-stopped":
      // A stop after a failure must not hide the failure.
      return state.phase === "failed" ? state : { phase: "off", error: null };
    case "provider-error":
      return { phase: "failed", error: (ev.message ?? "").trim() || "The recording service reported an error." };
  }
}

export const isRecordingConfirmed = (s: RecordingState): boolean => s.phase === "recording" || s.phase === "stopping";

// ── Pre-live check ────────────────────────────────────────────────────────────────────────────────────────────────────
export type CheckStatus = "ok" | "warn" | "fail" | "unknown" | "info";
export interface PreflightItem {
  id: "microphone" | "camera" | "connection" | "recording" | "consent" | "session";
  label: string;
  status: CheckStatus;
  detail: string;
  /** A failing blocking item stops the host from going live without an explicit override. */
  blocking: boolean;
}
export interface PreflightInput {
  mode: "audio" | "video";
  /** Mic level was above the speech threshold at least once during the check. */
  micHeard: boolean;
  micPermission: "granted" | "denied" | "unknown";
  /** A camera preview stream is live. */
  cameraReady: boolean;
  online: boolean | null;
  /** navigator.connection.effectiveType when the browser exposes it. */
  effectiveType?: string | null;
  downlinkMbps?: number | null;
  recording: RecordingState;
  isAwards: boolean;
}

export function evaluatePreflight(i: PreflightInput): { items: PreflightItem[]; readyToGoLive: boolean; attention: number } {
  const items: PreflightItem[] = [];

  items.push(
    i.micPermission === "denied"
      ? { id: "microphone", label: "Microphone", status: "fail", blocking: true, detail: "Blocked by the browser. Allow the microphone for this site, then reload." }
      : i.micHeard
        ? { id: "microphone", label: "Microphone", status: "ok", blocking: true, detail: "We hear you." }
        : { id: "microphone", label: "Microphone", status: "unknown", blocking: true, detail: "Say a few words: the bars should move." },
  );

  if (i.mode === "video") {
    items.push(
      i.cameraReady
        ? { id: "camera", label: "Camera", status: "ok", blocking: true, detail: "Preview is live." }
        : { id: "camera", label: "Camera", status: "unknown", blocking: true, detail: "No preview yet. Check the browser permission and that no other app uses the camera." },
    );
  }

  const slow = i.effectiveType === "2g" || i.effectiveType === "slow-2g" || (typeof i.downlinkMbps === "number" && i.downlinkMbps > 0 && i.downlinkMbps < 1.5);
  items.push(
    i.online === false
      ? { id: "connection", label: "Connection", status: "fail", blocking: true, detail: "You are offline." }
      : slow
        ? { id: "connection", label: "Connection", status: "warn", blocking: false, detail: "The connection looks slow. Prefer wired or stronger Wi-Fi before a long live." }
        : i.online === true && (i.effectiveType || typeof i.downlinkMbps === "number")
          ? { id: "connection", label: "Connection", status: "ok", blocking: false, detail: "Online. This is the browser's estimate; the live room shows the real quality once you are in." }
          : { id: "connection", label: "Connection", status: "unknown", blocking: false, detail: "This browser cannot estimate speed. The live room shows the real quality once you are in." },
  );

  switch (i.recording.phase) {
    case "recording":
    case "stopping":
      items.push({ id: "recording", label: "Recording", status: "ok", blocking: false, detail: "Confirmed by the recording service: this stage is being recorded." });
      break;
    case "failed":
      items.push({ id: "recording", label: "Recording", status: "fail", blocking: false, detail: i.recording.error ?? "The recording service reported an error." });
      break;
    case "requested":
      items.push({ id: "recording", label: "Recording", status: "unknown", blocking: false, detail: "Requested, waiting for the recording service to confirm." });
      break;
    default:
      items.push({
        id: "recording",
        label: "Recording",
        status: "warn",
        blocking: false,
        detail: i.isAwards
          ? "Not recording. Recording does not start by itself: press Record as soon as you are live, and wait for the red REC badge."
          : "Not recording. Press Record after you go live if you want a replay, and wait for the red REC badge.",
      });
  }

  items.push({
    id: "consent",
    label: "Participant notice",
    status: "info",
    blocking: false,
    detail: "Everyone in the room sees a REC badge while recording. Tell your guests before you start.",
  });

  const hours = sessionLimitHours(i.isAwards);
  items.push({ id: "session", label: "Session length", status: "info", blocking: false, detail: `This stage closes automatically after ${hours} hours.` });

  const blockers = items.filter((x) => x.blocking && (x.status === "fail" || x.status === "unknown"));
  const attention = items.filter((x) => x.status === "fail" || x.status === "warn" || x.status === "unknown").length;
  return { items, readyToGoLive: blockers.length === 0, attention };
}

// ── Attendance numbers (host only, aggregates) ────────────────────────────────────────────────────────────────────────
export interface AttendanceStats {
  /** "available": counted by us. "not_available": this stage ran before tracking existed, so the numbers are unknown, not zero. */
  tracking: "available" | "not_available";
  total_joins: number;
  unique_viewers: number;
  peak_concurrent: number;
  avg_watch_seconds: number | null;
  timeline: { t: string; joins: number; leaves: number }[];
}

export type AttendanceStatsResult =
  | { kind: "ok"; stats: AttendanceStats }
  | { kind: "not_tracked" }
  | { kind: "unavailable"; reason: string };

/** Turns the RPC answer into something the UI can render without ever showing unknown as zero. */
export function parseAttendanceStats(data: unknown, error: { code?: string; message?: string } | null): AttendanceStatsResult {
  if (error) {
    // 42883 / PGRST202: the function is not deployed on this backend yet.
    const code = error.code ?? "";
    const msg = error.message ?? "";
    if (code === "42883" || code === "PGRST202" || /could not find the function|does not exist/i.test(msg)) return { kind: "not_tracked" };
    return { kind: "unavailable", reason: msg || "Could not load the numbers." };
  }
  const d = data as Partial<AttendanceStats> | null;
  if (!d || typeof d !== "object") return { kind: "unavailable", reason: "Empty answer." };
  if (d.tracking === "not_available") return { kind: "not_tracked" };
  const num = (v: unknown) => (typeof v === "number" && Number.isFinite(v) ? v : null);
  const total = num(d.total_joins), uniq = num(d.unique_viewers), peak = num(d.peak_concurrent);
  if (total === null || uniq === null || peak === null) return { kind: "unavailable", reason: "Incomplete answer." };
  return {
    kind: "ok",
    stats: {
      tracking: "available",
      total_joins: total,
      unique_viewers: uniq,
      peak_concurrent: peak,
      avg_watch_seconds: num(d.avg_watch_seconds),
      timeline: Array.isArray(d.timeline) ? d.timeline.filter((r) => r && typeof r.t === "string") : [],
    },
  };
}

export function formatWatchTime(seconds: number | null): string {
  if (seconds === null) return "n/a";
  const s = Math.max(0, Math.round(seconds));
  if (s < 60) return `${s}s`;
  const m = Math.floor(s / 60);
  if (m < 60) return `${m} min`;
  return `${Math.floor(m / 60)} h ${String(m % 60).padStart(2, "0")} min`;
}

// ── What happened to the recording of an ended stage ──────────────────────────────────────────────────────────────────
export type StageRecordingOutcome = "ready" | "processing" | "missing" | "unknown";
export interface StageRecordingFacts {
  endedAt: string | null;
  /** call_transcripts rows with a recording id for this stage (the webhook writes one per finished recording). */
  recordingRows: number;
  /** The recordings list could not be loaded. */
  loadFailed?: boolean;
}
const PROCESSING_WINDOW_MS = 60 * 60 * 1000;
export function describeStageRecording(f: StageRecordingFacts, now: number = Date.now()): { outcome: StageRecordingOutcome; label: string; detail: string } {
  if (f.loadFailed) return { outcome: "unknown", label: "Unknown", detail: "We could not check recordings just now." };
  if (f.recordingRows > 0) return { outcome: "ready", label: "Recording ready", detail: "Open it from the list above." };
  const ended = f.endedAt ? Date.parse(f.endedAt) : NaN;
  if (Number.isFinite(ended) && now - ended < PROCESSING_WINDOW_MS)
    return { outcome: "processing", label: "Processing or not recorded", detail: "Finished recordings usually appear within an hour. If you never saw the REC badge, nothing was recorded." };
  return { outcome: "missing", label: "No recording found", detail: "No finished recording was received for this stage. If you never saw the REC badge, it was not recorded." };
}
