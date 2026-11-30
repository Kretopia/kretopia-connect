import { describe, expect, it } from "vitest";
import { audioGridClass, DEFAULT_STAGE_PREFS, effectiveLayout, readStagePrefs, videoGridClass, writeStagePrefs } from "../stageLayout";
import { detailNotices, welcomeNotice, type StageDetails } from "../stageNotices";

const store = () => { const m = new Map<string, string>(); return { getItem: (k: string) => m.get(k) ?? null, setItem: (k: string, v: string) => { m.set(k, v); } }; };

describe("stage layout", () => {
  it("auto is what the room always did; a choice overrides it", () => {
    expect(effectiveLayout("auto", "audience")).toBe("spotlight");
    expect(effectiveLayout("auto", "open_group")).toBe("grid");
    expect(effectiveLayout("auto", "open_1to1")).toBe("grid");
    expect(effectiveLayout("grid", "audience")).toBe("grid");
    expect(effectiveLayout("spotlight", "open_group")).toBe("spotlight");
  });
  it("comfortable keeps the original column balance, compact packs more, large fewer", () => {
    expect([1, 2, 3, 4, 5, 9].map((n) => videoGridClass(n, "comfortable"))).toEqual(["grid-cols-1", "grid-cols-1 sm:grid-cols-2", "grid-cols-2 sm:grid-cols-3", "grid-cols-2", "grid-cols-2 sm:grid-cols-3", "grid-cols-2 sm:grid-cols-3"]);
    expect(videoGridClass(6, "compact")).toBe("grid-cols-3 sm:grid-cols-4");
    expect(videoGridClass(6, "large")).toBe("grid-cols-1 sm:grid-cols-2");
    expect([audioGridClass("compact"), audioGridClass("comfortable"), audioGridClass("large")]).toEqual(["grid-cols-4 sm:grid-cols-6", "grid-cols-3 sm:grid-cols-4", "grid-cols-2 sm:grid-cols-3"]);
  });
  it("remembers the viewer's choice, ignores anything unexpected, and survives a broken storage", () => {
    const s = store();
    expect(readStagePrefs(s)).toEqual(DEFAULT_STAGE_PREFS);
    writeStagePrefs(s, { layout: "grid", density: "compact" });
    expect(readStagePrefs(s)).toEqual({ layout: "grid", density: "compact" });
    s.setItem("kretopia.stage.layout.v1", JSON.stringify({ layout: "<script>", density: 7 }));
    expect(readStagePrefs(s)).toEqual(DEFAULT_STAGE_PREFS);
    s.setItem("kretopia.stage.layout.v1", "{not json");
    expect(readStagePrefs(s)).toEqual(DEFAULT_STAGE_PREFS);
    const broken = { getItem: () => { throw new Error("denied"); }, setItem: () => { throw new Error("denied"); } };
    expect(readStagePrefs(broken)).toEqual(DEFAULT_STAGE_PREFS);
    expect(() => writeStagePrefs(broken, DEFAULT_STAGE_PREFS)).not.toThrow();
    expect(readStagePrefs(null)).toEqual(DEFAULT_STAGE_PREFS);
  });
});

describe("stage notices", () => {
  const base: StageDetails = { hostUserId: "h1", title: "Awards", vibeTag: null, mode: "video", format: "audience" };
  it("welcomes a host, a viewer and an audience member in their own words", () => {
    expect(welcomeNotice({ title: "Awards", viewerOnly: false, isHost: true }).title).toBe("Your Stage is live");
    expect(welcomeNotice({ title: "Awards", viewerOnly: true, isHost: false }).description).toMatch(/Congratulations.*watching live/);
    expect(welcomeNotice({ title: "Awards", viewerOnly: false, isHost: false }).description).toMatch(/Congratulations.*raise your hand/);
  });
  it("says nothing when nothing changed", () => {
    expect(detailNotices(base, { ...base })).toEqual([]);
  });
  it("names the new host, the new title, the mode, the format and the vibe", () => {
    const next: StageDetails = { hostUserId: "h2", title: "Awards night", vibeTag: "live", mode: "audio", format: "open_group" };
    const notices = detailNotices(base, next, "Ada Lovelace");
    expect(notices.map((n) => n.title)).toEqual(["New host", "Stage renamed", "Audio only", "Stage format changed", "Vibe updated"]);
    expect(notices[0].description).toBe("Ada Lovelace is now hosting “Awards night”.");
    expect(notices[1].description).toBe("“Awards” is now “Awards night”.");
  });
  it("a host change without a known name still reads honestly; a cleared host or vibe is not announced", () => {
    expect(detailNotices(base, { ...base, hostUserId: "h2" })[0].description).toBe("Someone new is now hosting “Awards”.");
    expect(detailNotices(base, { ...base, hostUserId: null })).toEqual([]);
    expect(detailNotices({ ...base, vibeTag: "live" }, { ...base, vibeTag: null })).toEqual([]);
  });
});
