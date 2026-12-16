// SoundStages audition review: where a recording began, and what a candidate is never told. See docs/product/SOUNDSTAGES_AUDITIONS.md.
import { readFileSync } from "node:fs";
import { describe, expect, it, vi } from "vitest";
import { noteRecordingStart, recordingStartIso } from "../../../../supabase/functions/_shared/recordingRow";

describe("recordingStartIso", () => {
  it("turns Daily's epoch seconds into an ISO time", () => {
    expect(recordingStartIso(1_766_253_600)).toBe("2025-12-20T18:00:00.000Z");
  });
  it("keeps an unknown start unknown: missing, non-numeric, and implausible values give null", () => {
    for (const v of [undefined, null, "1766253600", NaN, Infinity, 0, -5, 1_000, 4_102_444_800 * 10]) expect(recordingStartIso(v)).toBeNull();
  });
});

describe("noteRecordingStart", () => {
  const db = (result: { error: { message: string } | null } | "throws") => {
    const eq = vi.fn(async () => { if (result === "throws") throw new Error("network"); return result; });
    const update = vi.fn(() => ({ eq }));
    return { admin: { from: vi.fn(() => ({ update })) }, update, eq };
  };
  it("writes only the start time, to that one row", async () => {
    const d = db({ error: null });
    await noteRecordingStart(d.admin, "t1", 1_766_253_600);
    expect(d.update).toHaveBeenCalledWith({ recording_started_at: "2025-12-20T18:00:00.000Z" });
    expect(d.eq).toHaveBeenCalledWith("id", "t1");
  });
  it("does nothing, and touches no table, when there is no usable start", async () => {
    const d = db({ error: null });
    await noteRecordingStart(d.admin, "t1", undefined);
    expect(d.admin.from).not.toHaveBeenCalled();
  });
  it("never fails the recording: a backend without the column, or a network error, is only a warning", async () => {
    const warn = vi.spyOn(console, "warn").mockImplementation(() => {});
    await expect(noteRecordingStart(db({ error: { message: 'column "recording_started_at" does not exist' } }).admin, "t1", 1_766_253_600)).resolves.toBeUndefined();
    await expect(noteRecordingStart(db("throws").admin, "t1", 1_766_253_600)).resolves.toBeUndefined();
    expect(warn).toHaveBeenCalledTimes(2);
    warn.mockRestore();
  });
});

describe("the host's note stays private", () => {
  for (const fn of ["end-stage-turn", "record-stage-outcome"]) {
    it(`${fn} never puts the note in what the candidate is sent`, () => {
      const src = readFileSync(`supabase/functions/${fn}/index.ts`, "utf8");
      const notification = src.slice(src.indexOf('from("notifications")'));
      expect(notification).toContain("type: \"stage_outcome\"");
      expect(notification).not.toMatch(/message:\s*[^"\n]*(note|host_note)/);
    });
  }
  it("the audition migration gives a candidate no way to read scores, notes or the decision", () => {
    const sql = readFileSync("supabase/migrations/20261216110000_stage_audition_review.sql", "utf8");
    expect(sql).toContain('drop policy if exists "Host or applicant can view turn"');
    const body = sql.slice(sql.indexOf("create or replace function public.stage_audition_my_result"), sql.indexOf("revoke all on function public.stage_audition__host"));
    expect(body).toContain("'result', r.released_label");
    expect(body).not.toMatch(/scores|body|decision\b(?!\s*:)/);
  });
});
