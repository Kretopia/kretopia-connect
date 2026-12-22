import { readFileSync } from "node:fs";
import { act, cleanup, fireEvent, render } from "@testing-library/react";
import { MemoryRouter } from "react-router-dom";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { CHRISTMAS_KRETO, isChristmasKretoOn } from "@/config/christmasKreto";
import { KretopiaHero } from "../KretopiaHero";

vi.mock("@/lib/landingFunnel", () => ({ trackLandingCta: vi.fn() }));
vi.mock("@/lib/analytics", () => ({ analytics: { featureUsed: vi.fn() } }));
vi.mock("@/lib/scoutPeopleSearch", () => ({ SCOUT_PEOPLE_PAGE_SIZE: 50, scoutSearchTarget: (q: string) => q, searchScoutPeople: async () => ({ users: [], hasMore: false }) }));
vi.mock("@/integrations/supabase/client", () => ({ supabase: { from: () => ({ select: () => ({ eq: () => ({ ilike: () => ({ limit: async () => ({ data: [], error: null }) }) }) }) }) } }));

const flag = (v?: string) => vi.stubEnv("VITE_FEATURE_CHRISTMAS_KRETO", v as string);
const at = (y: number, m: number, d: number, h = 12, min = 0) => new Date(y, m - 1, d, h, min); // the visitor's own clock
const ON = { enabled: true, lastDay: "2027-01-01" };

beforeEach(() => { flag(undefined); vi.useFakeTimers({ now: at(2026, 12, 24), toFake: ["Date"] }); });
afterEach(() => { vi.unstubAllEnvs(); vi.useRealTimers(); });

describe("the switch and its last day", () => {
  it("1 January 2027 is the agreed last day, and nothing shows unless it is switched on", () => {
    expect(CHRISTMAS_KRETO.lastDay).toBe("2027-01-01");
    expect(isChristmasKretoOn(at(2026, 12, 24), { ...ON, enabled: false })).toBe(false);
    expect(isChristmasKretoOn(at(2026, 12, 24), ON)).toBe(true);
  });
  it("shows until the end of the last day on the visitor's clock, then never again, also next Christmas", () => {
    expect(isChristmasKretoOn(at(2027, 1, 1, 23, 59), ON)).toBe(true);
    for (const d of [at(2027, 1, 2, 0, 0), at(2027, 2, 1), at(2027, 12, 24)]) expect(isChristmasKretoOn(d, ON), String(d)).toBe(false);
  });
  it("the local switch works without the published one and obeys the same last day", () => {
    flag("true");
    expect(isChristmasKretoOn(at(2026, 12, 24), { ...ON, enabled: false })).toBe(true);
    expect(isChristmasKretoOn(at(2027, 1, 2), { ...ON, enabled: false })).toBe(false);
  });
});

describe("the hero", () => {
  const hero = () => {
    const c = render(<MemoryRouter><KretopiaHero /></MemoryRouter>).container;
    const waves = c.querySelectorAll<HTMLElement>("[data-kreto-wave]");
    expect(waves).toHaveLength(1);
    const [body, arm] = [...waves[0].querySelectorAll("img")];
    return { html: c.innerHTML, wave: waves[0], body, arm, figure: body.parentElement!.parentElement! };
  };
  /** Where the helmet's left edge and right edge fall in the box, in %. */
  const helmet = (fig: HTMLElement, canvasW: number, left: number, width: number) => {
    const w = parseFloat(fig.style.width), start = 100 - parseFloat(fig.style.right) - w;
    return [start + (left / canvasW) * w, start + ((left + width) / canvasW) * w];
  };

  it.runIf(!CHRISTMAS_KRETO.enabled)("off: the usual drawing, and the Christmas one is not even requested", () => {
    const { html, body, arm } = hero();
    expect(body.src).toContain("hero-wave-hd-body"); expect(arm.src).toContain("hero-wave-hd-arm");
    expect(html).not.toContain("christmas");
  });
  it("on: the Christmas drawing instead, in the same place, decorative as before", () => {
    vi.setSystemTime(at(2027, 1, 2)); const usual = hero(); cleanup();
    vi.setSystemTime(at(2026, 12, 24)); flag("true"); const { html, wave, body, arm, figure } = hero();
    expect(body.src).toContain("christmas-wave-body"); expect(arm.src).toContain("christmas-wave-arm");
    expect(html).not.toContain("hero-wave-hd");
    expect(wave).toHaveAttribute("aria-hidden", "true"); expect([body.alt, arm.alt]).toEqual(["", ""]);
    expect(wave.className).toBe(usual.wave.className);
    const a = helmet(usual.figure, 908, 6, 754), b = helmet(figure, 920, 164, 667);
    a.forEach((x, k) => expect(Math.abs(x - b[k])).toBeLessThan(1));
    expect(figure.style.bottom).toBe(usual.figure.style.bottom);
  });
  it("on: he waves exactly like the usual one, when he arrives and when pointed at, turning at his own elbow", async () => {
    const waves: { src: string; origin: string; frames: Keyframe[]; ms: unknown }[] = [];
    const seen = async (day: Date) => {
      vi.setSystemTime(day);
      const { wave, body, arm } = hero();
      for (const i of [body, arm]) { Object.defineProperty(i, "complete", { value: true }); Object.defineProperty(i, "naturalWidth", { value: 9 }); }
      const before = waves.length; let end: (() => void) | null = null;
      arm.animate = ((frames: Keyframe[], o: KeyframeAnimationOptions) => { waves.push({ src: arm.src, origin: arm.style.transformOrigin, frames, ms: o.duration }); return { cancel() {}, set onfinish(f: () => void) { end = f; } }; }) as never;
      await act(async () => { fireEvent.load(arm); });
      expect(waves.length).toBe(before + 1);
      act(() => end!());
      fireEvent.pointerEnter(wave.querySelector(".pointer-events-auto")!);
      expect(waves.length).toBe(before + 2);
      cleanup();
    };
    flag("true"); await seen(at(2026, 12, 24)); await seen(at(2027, 1, 2));
    expect(waves.map((w) => /christmas-wave-arm/.test(w.src))).toEqual([true, true, false, false]);
    for (const w of waves) { expect(w.frames).toEqual(waves[2].frames); expect(w.ms).toBe(waves[2].ms); }
    const [x, y] = waves[0].origin.split(" ").map(parseFloat);
    expect(x).toBeCloseTo((37 / 214) * 100, 1); expect(y).toBeCloseTo((206 / 261) * 100, 1);
  });
  it("after the last day: the usual Kreto is back although the switch is still on", () => {
    flag("true"); vi.setSystemTime(at(2027, 1, 2, 0, 1));
    expect(hero().html).not.toContain("christmas");
  });
  it("the two layers stay light", () => {
    for (const n of ["body", "arm"]) expect(readFileSync(`src/assets/brand/kreto/christmas-wave-${n}.webp`).length).toBeLessThan(160_000);
  });
});
