import { describe, expect, it } from "vitest";
import { shouldCountVisit } from "../referralVisit";

const memory = () => { const m: Record<string, string> = {}; return { getItem: (k: string) => m[k] ?? null, setItem: (k: string, v: string) => { m[k] = v; } }; };

describe("counting a /join link visit", () => {
  it("counts the first visit of a code on a day, not the repeats", () => {
    const store = memory();
    expect(shouldCountVisit("MGRONE", "2026-12-08", store)).toBe(true);
    expect(shouldCountVisit("MGRONE", "2026-12-08", store)).toBe(false);
  });
  it("counts again the next day, and counts each code separately", () => {
    const store = memory();
    shouldCountVisit("MGRONE", "2026-12-08", store);
    expect(shouldCountVisit("MGRTWO", "2026-12-08", store)).toBe(true);
    expect(shouldCountVisit("MGRONE", "2026-12-09", store)).toBe(true);
  });
  it("still counts when storage is unavailable or holds junk", () => {
    expect(shouldCountVisit("MGRONE", "2026-12-08", null)).toBe(true);
    expect(shouldCountVisit("MGRONE", "2026-12-08", { getItem: () => "{not json", setItem: () => undefined })).toBe(true);
    expect(shouldCountVisit("MGRONE", "2026-12-08", { getItem: () => { throw new Error("blocked"); }, setItem: () => undefined })).toBe(true);
  });
});
