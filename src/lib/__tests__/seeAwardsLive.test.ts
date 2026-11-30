import { describe, expect, it } from "vitest";
import { seeAwardsLiveView, stageJoinPath, youtubeEmbedUrl } from "../seeAwardsLive";
import { awardsQrUrl, isAwardsStage, readSeeAwardsConfig, resolveAwardsStageId, SEE_AWARDS_PUBLISHED } from "@/config/seeAwards";

describe("seeAwardsLiveView", () => {
  it("shows the stage when it is live, even if a backup stream is configured", () => {
    expect(seeAwardsLiveView({ stageState: "live", youtubeId: "abcdefghijk" })).toEqual({ kind: "stage_live" });
  });
  it("falls back to YouTube when the stage is not live, then to a calm 'starting soon'", () => {
    expect(seeAwardsLiveView({ stageState: "not_open", youtubeId: "abcdefghijk" })).toEqual({ kind: "youtube", videoId: "abcdefghijk" });
    expect(seeAwardsLiveView({ stageState: "not_open", youtubeId: null })).toEqual({ kind: "starting_soon" });
  });
  it("never says ended for unknown states (loading, signed out, error, offline)", () => {
    expect(seeAwardsLiveView({ stageState: "unknown", youtubeId: null })).toEqual({ kind: "starting_soon" });
  });
  it("says ended only when the stage row says the host ended it", () => {
    expect(seeAwardsLiveView({ stageState: "ended", youtubeId: null })).toEqual({ kind: "stage_ended" });
  });
  it("builds a privacy-friendly embed and the existing join deep link", () => {
    expect(youtubeEmbedUrl("abcdefghijk")).toContain("youtube-nocookie.com/embed/abcdefghijk");
    expect(stageJoinPath("11111111-2222-3333-4444-555555555555")).toBe("/circle?join=11111111-2222-3333-4444-555555555555&viewer=1");
  });
});

describe("readSeeAwardsConfig", () => {
  it("accepts a well-formed start, stage id and video id", () => {
    expect(readSeeAwardsConfig({ VITE_SEE_AWARDS_START: "2026-12-02T18:00:00+08:00", VITE_SEE_AWARDS_STAGE_ID: "11111111-2222-3333-4444-555555555555", VITE_SEE_AWARDS_YOUTUBE_ID: "abcdefghijk" }))
      .toEqual({ startAt: "2026-12-02T18:00:00+08:00", endAt: SEE_AWARDS_PUBLISHED.endAt, stageId: "11111111-2222-3333-4444-555555555555", youtubeId: "abcdefghijk" });
  });
  it("drops anything malformed instead of rendering it (no injection into the embed or the join link)", () => {
    expect(readSeeAwardsConfig({ VITE_SEE_AWARDS_START: "soon", VITE_SEE_AWARDS_STAGE_ID: "../x", VITE_SEE_AWARDS_YOUTUBE_ID: 'a"><script>' }))
      .toEqual({ startAt: null, endAt: SEE_AWARDS_PUBLISHED.endAt, stageId: null, youtubeId: null });
    expect(readSeeAwardsConfig({})).toEqual({ startAt: SEE_AWARDS_PUBLISHED.startAt, endAt: SEE_AWARDS_PUBLISHED.endAt, stageId: SEE_AWARDS_PUBLISHED.stageId, youtubeId: null });
  });
});

describe("published values (a published build receives no build variables)", () => {
  it("are the awards: Wednesday 2 December 2026, 17:00 to 01:00 Bali time, on the awards Stage", () => {
    expect(SEE_AWARDS_PUBLISHED).toMatchObject({ enabled: true, startAt: "2026-12-02T17:00:00+08:00", endAt: "2026-12-03T01:00:00+08:00", stageId: "1ca033d2-9fae-41a7-b304-f05d0d36ffe5", youtubeId: "" });
    expect(Date.parse(SEE_AWARDS_PUBLISHED.endAt) - Date.parse(SEE_AWARDS_PUBLISHED.startAt)).toBe(8 * 3600_000);
  });
  it("an environment value still wins over a published one", () => {
    expect(readSeeAwardsConfig({ VITE_SEE_AWARDS_START: "2026-12-02T19:00:00+08:00" }).startAt).toBe("2026-12-02T19:00:00+08:00");
    expect(readSeeAwardsConfig({ VITE_SEE_AWARDS_END: "nonsense" }).endAt).toBeNull();
  });
});

describe("replacing the Stage on the day", () => {
  const A = "11111111-2222-3333-4444-555555555555";
  const B = "99999999-2222-3333-4444-555555555555";
  it("a valid ?stage= id wins over the published one; an invalid one is ignored", () => {
    expect(resolveAwardsStageId(A, B)).toBe(B);
    expect(resolveAwardsStageId(A, "../x")).toBe(A);
    expect(resolveAwardsStageId(A, null)).toBe(A);
    expect(resolveAwardsStageId(null, B)).toBe(B);
  });
  it("a Stage is the awards Stage when it is the configured one or its name says so", () => {
    expect(isAwardsStage(A, "Night set", A)).toBe(true);
    expect(isAwardsStage(B, "SEE Events Bali Awards 2026", A)).toBe(true);
    expect(isAwardsStage(B, "SEE Awards x Kretopia", A)).toBe(true);
    expect(isAwardsStage(B, "Seeing awards later", A)).toBe(false);
    expect(isAwardsStage(B, "Late night jam", A)).toBe(false);
  });
  it("the awards QR carries the Stage, so the awards page opens already pointed at it", () => {
    expect(awardsQrUrl(B)).toBe(`https://www.kretopia.com/see-awards?stage=${B}`);
    expect(awardsQrUrl(null)).toBe("https://www.kretopia.com/see-awards");
    expect(awardsQrUrl("not-an-id")).toBe("https://www.kretopia.com/see-awards");
  });
});
