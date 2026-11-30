import { describe, expect, it } from "vitest";
import { seeAwardsLiveView, stageJoinPath, youtubeEmbedUrl } from "../seeAwardsLive";
import { readSeeAwardsConfig, SEE_AWARDS_PUBLISHED } from "@/config/seeAwards";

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
      .toEqual({ startAt: "2026-12-02T18:00:00+08:00", stageId: "11111111-2222-3333-4444-555555555555", youtubeId: "abcdefghijk" });
  });
  it("drops anything malformed instead of rendering it (no injection into the embed or the join link)", () => {
    expect(readSeeAwardsConfig({ VITE_SEE_AWARDS_START: "soon", VITE_SEE_AWARDS_STAGE_ID: "../x", VITE_SEE_AWARDS_YOUTUBE_ID: 'a"><script>' }))
      .toEqual({ startAt: null, stageId: null, youtubeId: null });
    expect(readSeeAwardsConfig({})).toEqual({ startAt: null, stageId: null, youtubeId: null });
  });
});

describe("published values (a published build receives no build variables)", () => {
  it("ship switched off and empty, so merging this file alone shows nothing", () => {
    expect(SEE_AWARDS_PUBLISHED).toEqual({ enabled: false, startAt: "", stageId: "", youtubeId: "" });
  });
  it("an environment value still wins over a published one, and a malformed published value is dropped", () => {
    expect(readSeeAwardsConfig({ VITE_SEE_AWARDS_START: "2026-12-02T18:00:00+08:00" }).startAt).toBe("2026-12-02T18:00:00+08:00");
    expect(readSeeAwardsConfig({})).toEqual({ startAt: null, stageId: null, youtubeId: null });
  });
});
