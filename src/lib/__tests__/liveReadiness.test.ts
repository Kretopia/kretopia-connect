import { describe, expect, it } from "vitest";
import {
  INITIAL_RECORDING, describeStageRecording, evaluatePreflight, formatWatchTime, isRecordingConfirmed,
  parseAttendanceStats, reduceRecording, sessionLimitHours, type PreflightInput, type RecordingState,
} from "../liveReadiness";

const base: PreflightInput = {
  mode: "audio", micHeard: true, micPermission: "granted", cameraReady: false, online: true,
  effectiveType: "4g", downlinkMbps: 10, recording: INITIAL_RECORDING, isAwards: false,
};
const item = (r: ReturnType<typeof evaluatePreflight>, id: string) => r.items.find((x) => x.id === id)!;

describe("recording state follows the provider, not the button", () => {
  it("pressing Record is only a request", () => {
    const s = reduceRecording(INITIAL_RECORDING, { type: "request-start" });
    expect(s.phase).toBe("requested");
    expect(isRecordingConfirmed(s)).toBe(false);
  });
  it("is confirmed only by the provider event", () => {
    const s = reduceRecording(reduceRecording(INITIAL_RECORDING, { type: "request-start" }), { type: "provider-started" });
    expect(isRecordingConfirmed(s)).toBe(true);
  });
  it("a provider error is kept, with its message, and survives a later stop event", () => {
    let s: RecordingState = reduceRecording(INITIAL_RECORDING, { type: "request-start" });
    s = reduceRecording(s, { type: "provider-error", message: "plan does not allow recording" });
    expect(s).toEqual({ phase: "failed", error: "plan does not allow recording" });
    expect(reduceRecording(s, { type: "provider-stopped" }).phase).toBe("failed");
  });
  it("an error without a message still says something", () => {
    expect(reduceRecording(INITIAL_RECORDING, { type: "provider-error" }).error).toMatch(/error/i);
  });
  it("stopping goes through 'stopping' until the provider confirms", () => {
    let s = reduceRecording(INITIAL_RECORDING, { type: "provider-started" });
    s = reduceRecording(s, { type: "request-stop" });
    expect(s.phase).toBe("stopping");
    expect(reduceRecording(s, { type: "provider-stopped" }).phase).toBe("off");
  });
  it("a second start request while recording changes nothing", () => {
    const rec = reduceRecording(INITIAL_RECORDING, { type: "provider-started" });
    expect(reduceRecording(rec, { type: "request-start" })).toBe(rec);
  });
});

describe("pre-live check", () => {
  it("never says recording is armed before the provider confirmed it", () => {
    const r = evaluatePreflight(base);
    expect(item(r, "recording").status).toBe("warn");
    expect(item(r, "recording").detail).toMatch(/not recording/i);
  });
  it("shows recording ok only when confirmed", () => {
    const r = evaluatePreflight({ ...base, recording: { phase: "recording", error: null } });
    expect(item(r, "recording").status).toBe("ok");
  });
  it("a failed recording is a failure with the provider's message", () => {
    const r = evaluatePreflight({ ...base, recording: { phase: "failed", error: "quota" } });
    expect(item(r, "recording")).toMatchObject({ status: "fail", detail: "quota" });
  });
  it("unknown microphone blocks going live; heard microphone does not", () => {
    expect(evaluatePreflight({ ...base, micHeard: false }).readyToGoLive).toBe(false);
    expect(evaluatePreflight(base).readyToGoLive).toBe(true);
  });
  it("denied microphone fails", () => {
    const r = evaluatePreflight({ ...base, micPermission: "denied", micHeard: false });
    expect(item(r, "microphone").status).toBe("fail");
    expect(r.readyToGoLive).toBe(false);
  });
  it("video mode requires a camera preview; audio mode has no camera row", () => {
    expect(evaluatePreflight(base).items.some((x) => x.id === "camera")).toBe(false);
    const v = evaluatePreflight({ ...base, mode: "video" });
    expect(item(v, "camera").status).toBe("unknown");
    expect(v.readyToGoLive).toBe(false);
    expect(evaluatePreflight({ ...base, mode: "video", cameraReady: true }).readyToGoLive).toBe(true);
  });
  it("offline blocks; slow warns without blocking; no estimate is unknown, not ok", () => {
    expect(evaluatePreflight({ ...base, online: false }).readyToGoLive).toBe(false);
    const slow = evaluatePreflight({ ...base, effectiveType: "2g" });
    expect(item(slow, "connection").status).toBe("warn");
    expect(slow.readyToGoLive).toBe(true);
    const none = evaluatePreflight({ ...base, effectiveType: null, downlinkMbps: null });
    expect(item(none, "connection").status).toBe("unknown");
  });
  it("states the session length that the server actually enforces", () => {
    expect(sessionLimitHours(false)).toBe(4);
    expect(sessionLimitHours(true)).toBe(10);
    expect(item(evaluatePreflight({ ...base, isAwards: true }), "session").detail).toContain("10 hours");
  });
});

describe("attendance numbers", () => {
  it("a missing function means 'not tracked', never zero", () => {
    expect(parseAttendanceStats(null, { code: "PGRST202", message: "Could not find the function" })).toEqual({ kind: "not_tracked" });
    expect(parseAttendanceStats(null, { code: "42883" })).toEqual({ kind: "not_tracked" });
  });
  it("other errors are 'unavailable', not zero", () => {
    expect(parseAttendanceStats(null, { message: "timeout" }).kind).toBe("unavailable");
  });
  it("a stage that ran before tracking is not_tracked", () => {
    expect(parseAttendanceStats({ tracking: "not_available" }, null)).toEqual({ kind: "not_tracked" });
  });
  it("genuine zero stays zero; a malformed answer is unavailable", () => {
    const ok = parseAttendanceStats({ tracking: "available", total_joins: 0, unique_viewers: 0, peak_concurrent: 0, avg_watch_seconds: null, timeline: [] }, null);
    expect(ok.kind).toBe("ok");
    expect(parseAttendanceStats({ tracking: "available", total_joins: "3" }, null).kind).toBe("unavailable");
  });
  it("formats watch time", () => {
    expect(formatWatchTime(null)).toBe("n/a");
    expect(formatWatchTime(45)).toBe("45s");
    expect(formatWatchTime(5 * 60)).toBe("5 min");
    expect(formatWatchTime(3600 + 7 * 60)).toBe("1 h 07 min");
  });
});

describe("recording outcome of an ended stage", () => {
  const now = Date.parse("2026-12-10T12:00:00Z");
  it("ready when a recording row exists", () => {
    expect(describeStageRecording({ endedAt: "2026-12-10T11:50:00Z", recordingRows: 1 }, now).outcome).toBe("ready");
  });
  it("processing-or-not-recorded within the first hour, then missing", () => {
    expect(describeStageRecording({ endedAt: "2026-12-10T11:30:00Z", recordingRows: 0 }, now).outcome).toBe("processing");
    expect(describeStageRecording({ endedAt: "2026-12-10T09:00:00Z", recordingRows: 0 }, now).outcome).toBe("missing");
  });
  it("unknown when the list could not be loaded", () => {
    expect(describeStageRecording({ endedAt: null, recordingRows: 0, loadFailed: true }, now).outcome).toBe("unknown");
  });
});
