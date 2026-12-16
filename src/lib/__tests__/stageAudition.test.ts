import { beforeEach, describe, expect, it, vi } from "vitest";

const h = vi.hoisted(() => ({ rpc: vi.fn() }));
vi.mock("@/integrations/supabase/client", () => ({ supabase: { rpc: (...a: unknown[]) => h.rpc(...a) } }));

import {
  MAX_COMPARE, RELEASE_FOR_DECISION, addNote, auditionErrorMessage, candidateName, formatClock, loadQueue, parseClock, parseQueue,
  positionKnown, ratingSummary, saveReview, tally, toggleCompare,
} from "../stageAudition";

const row = (over: Record<string, unknown> = {}) => ({
  turn_id: "t1", candidate_user_id: "u1", username: "ann", full_name: "Ann Lee", avatar_url: null, started_at: "2026-12-20T18:05:00Z", ended_at: "2026-12-20T18:07:00Z",
  transcript_id: "tr1", recording_status: "ready", offset_seconds: 300, length_seconds: 120, consent: true, decision: "undecided", scores: {}, notes: [], released_label: null, ...over,
});
const queue = (rows: unknown[] = [row()]) => ({
  stage: { id: "s1", title: "Scout night", type: "scout", status: "ended", recording_enabled: true, review_enabled: true },
  criteria: ["Voice", "Presence"], rubric_locked: false, recordings_without_start_time: 0, rows,
});

beforeEach(() => h.rpc.mockReset());

describe("clock", () => {
  it("formats and parses a position in the recording", () => {
    expect(formatClock(83)).toBe("1:23");
    expect(formatClock(3725)).toBe("1:02:05");
    expect(formatClock(-4)).toBe("0:00");
    expect(parseClock("1:23")).toBe(83);
    expect(parseClock("83")).toBe(83);
    expect(parseClock("1:02:05")).toBe(3725);
  });
  it("a typo is not a position (it never becomes 0)", () => {
    for (const t of ["", "abc", "1:7", "1:75", "1:99:00", "-3", "1.5", "25:00:00", "99999999"]) expect(parseClock(t)).toBeNull();
  });
});

describe("parseQueue", () => {
  it("reads rows, derives the totals from the scores and keeps an unrated criterion unrated", () => {
    const q = parseQueue(queue([row({ scores: { "1": 4, "2": 5 } }), row({ turn_id: "t2", scores: { "1": 3 } })]))!;
    expect(q.rows[0]).toMatchObject({ rated_count: 2, total: 9 });
    expect(q.rows[1]).toMatchObject({ rated_count: 1, total: 3, scores: { "1": 3 } });
    expect(ratingSummary(q.rows[1], 2)).toBe("3 / 5 · 1 of 2 rated");
  });
  it("ignores impossible scores instead of trusting them", () => {
    const q = parseQueue(queue([row({ scores: { "1": 9, "2": 0, "3": "5", "4": 2 } })]))!;
    expect(q.rows[0].scores).toEqual({ "4": 2 });
  });
  it("a malformed answer is not an empty list", () => {
    expect(parseQueue(null)).toBeNull();
    expect(parseQueue({ stage: {}, criteria: [] })).toBeNull();
    expect(parseQueue(queue([{ nope: true }]))).toBeNull();
  });
  it("an unknown decision reads as undecided and an unknown release as none", () => {
    const r = parseQueue(queue([row({ decision: "winner", released_label: "gold" })]))!.rows[0];
    expect(r.decision).toBe("undecided");
    expect(r.released_label).toBeNull();
  });
});

describe("what a host can trust", () => {
  it("a position is known only for a turn that was really started", () => {
    expect(positionKnown({ offset_seconds: 300, length_seconds: 120 })).toBe(true);
    expect(positionKnown({ offset_seconds: 300, length_seconds: 0 })).toBe(false);   // an outcome tapped without a turn: the time is the tap, not the performance
    expect(positionKnown({ offset_seconds: null, length_seconds: 120 })).toBe(false);
  });
  it("names people, never ids", () => {
    expect(candidateName({ full_name: "Ann Lee", username: "ann" })).toBe("Ann Lee");
    expect(candidateName({ full_name: " ", username: "ann" })).toBe("@ann");
    expect(candidateName({ full_name: null, username: null })).toBe("Candidate");
  });
  it("counts decisions, and compares at most three", () => {
    expect(tally([{ decision: "pass" }, { decision: "shortlist" }, { decision: "pass" }, { decision: "undecided" }])).toEqual({ undecided: 1, shortlist: 1, pass: 2 });
    let c: string[] = [];
    for (const id of ["a", "b", "c", "d"]) c = toggleCompare(c, id);
    expect(c).toEqual(["a", "b", "c"]);
    expect(MAX_COMPARE).toBe(3);
    expect(toggleCompare(c, "b")).toEqual(["a", "c"]);
  });
  it("only a matching decision can be shared with a candidate", () => {
    expect(RELEASE_FOR_DECISION).toEqual({ undecided: null, shortlist: "shortlisted", pass: "not_this_time" });
  });
});

describe("talking to the database", () => {
  it("a backend without the review functions is 'unavailable', never an empty queue", async () => {
    h.rpc.mockResolvedValue({ data: null, error: { code: "PGRST202", message: "Could not find the function public.stage_audition_queue" } });
    const r = await loadQueue("s1");
    expect(r).toMatchObject({ ok: false, reason: "unavailable" });
  });
  it("says it was not the host, in the database's own terms", async () => {
    h.rpc.mockResolvedValue({ data: null, error: { code: "42501", message: "sa_not_host: only the host" } });
    expect(await loadQueue("s1")).toMatchObject({ ok: false, reason: "not_host", message: "Only the host of this stage can review its auditions." });
  });
  it("a failed save is a failure with a plain sentence, and a thrown error is too", async () => {
    h.rpc.mockResolvedValueOnce({ data: null, error: { code: "22023", message: "sa_bad_scores: a score is a whole number from 1 to 5" } });
    expect(await saveReview("t1", null, { "1": 6 })).toMatchObject({ ok: false, message: "A rating is a whole number from 1 to 5." });
    h.rpc.mockRejectedValueOnce(new Error("network"));
    expect(await addNote("t1", 12, "x")).toMatchObject({ ok: false, reason: "failed" });
  });
  it("sends exactly the arguments the functions take", async () => {
    h.rpc.mockResolvedValue({ data: { decision: "shortlist", scores: { "1": 5 }, released_label: null }, error: null });
    await saveReview("t1", "shortlist", { "1": 5, "2": null });
    expect(h.rpc).toHaveBeenCalledWith("stage_audition_save_review", { p_turn: "t1", p_decision: "shortlist", p_scores: { "1": 5, "2": null } });
    h.rpc.mockResolvedValue({ data: queue(), error: null });
    expect(await loadQueue("s1")).toMatchObject({ ok: true });
    expect(h.rpc).toHaveBeenLastCalledWith("stage_audition_queue", { p_stage: "s1" });
  });
  it("a queue in a shape it does not understand is a failure that changed nothing", async () => {
    h.rpc.mockResolvedValue({ data: { weird: true }, error: null });
    expect(await loadQueue("s1")).toMatchObject({ ok: false, reason: "failed" });
  });
  it("every refusal has a sentence, and unknown ones do not claim anything was saved", () => {
    expect(auditionErrorMessage({ message: "sa_rubric_locked: x" })).toMatch(/can't change/);
    expect(auditionErrorMessage({ message: "boom" })).toBe("That didn't save. Nothing changed.");
    expect(auditionErrorMessage(null)).toBe("That didn't save. Nothing changed.");
  });
});
