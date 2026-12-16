// Consent gate for recorded-and-reviewed stages: who may be put on stage. See docs/product/SOUNDSTAGES_REVIEW_SCREEN.md.
import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";
import {
  CONSENT_CHECK_FAILED_MESSAGE, CONSENT_REQUIRED_MESSAGE, checkAuditionConsent, consentRequired,
} from "../../../../supabase/functions/_shared/stageConsent";

type Res = { data?: unknown; error?: { code?: string; message?: string } | null } | "throws";
/** A fake database: one canned answer per table. */
function db(stage: Res, consent: Res = { data: null, error: null }) {
  const answer = (r: Res) => ({ select: () => ({ eq: () => ({ eq: () => ({ maybeSingle: async () => settle(r) }), maybeSingle: async () => settle(r) }) }) });
  const settle = (r: Res) => { if (r === "throws") throw new Error("network"); return { data: r.data ?? null, error: r.error ?? null }; };
  return { from: (t: string) => answer(t === "curated_stages" ? stage : consent) };
}

describe("consentRequired", () => {
  it("applies only when the stage records AND reviews", () => {
    expect(consentRequired({ review_enabled: true, recording_enabled: true })).toBe(true);
    for (const s of [{ review_enabled: true, recording_enabled: false }, { review_enabled: false, recording_enabled: true }, { review_enabled: null, recording_enabled: true }, {}, null, undefined]) {
      expect(consentRequired(s)).toBe(false);
    }
  });
});

describe("checkAuditionConsent", () => {
  it("lets anyone through on a stage that is not reviewed", async () => {
    const r = await checkAuditionConsent(db({ data: { review_enabled: false, recording_enabled: true } }), "s", "u");
    expect(r).toEqual({ ok: true, required: false });
  });
  it("lets anyone through while the review migration has not been pasted (column missing), and says nothing was required", async () => {
    const r = await checkAuditionConsent(db({ error: { code: "42703", message: 'column curated_stages.review_enabled does not exist' } }), "s", "u");
    expect(r).toEqual({ ok: true, required: false });
  });
  it("refuses a candidate with no recorded acceptance on a reviewed, recorded stage", async () => {
    const r = await checkAuditionConsent(db({ data: { review_enabled: true, recording_enabled: true } }, { data: null }), "s", "u");
    expect(r).toEqual({ ok: false, code: "CONSENT_REQUIRED", message: CONSENT_REQUIRED_MESSAGE });
  });
  it("lets a candidate through once they accepted", async () => {
    const r = await checkAuditionConsent(db({ data: { review_enabled: true, recording_enabled: true } }, { data: { user_id: "u" } }), "s", "u");
    expect(r).toEqual({ ok: true, required: true });
  });
  it("fails closed when it cannot read the consent, whatever the reason", async () => {
    const stage = { data: { review_enabled: true, recording_enabled: true } };
    for (const consent of [{ error: { code: "XX000", message: "boom" } }, { error: { code: "42P01", message: 'relation "stage_audition_consents" does not exist' } }, "throws" as const]) {
      const r = await checkAuditionConsent(db(stage, consent), "s", "u");
      expect(r).toEqual({ ok: false, code: "CONSENT_CHECK_FAILED", message: CONSENT_CHECK_FAILED_MESSAGE });
    }
  });
  it("fails closed when the stage itself cannot be read (other error, throw, or no row)", async () => {
    for (const stage of [{ error: { code: "XX000", message: "boom" } }, "throws" as const, { data: null }]) {
      const r = await checkAuditionConsent(db(stage), "s", "u");
      expect(r.ok).toBe(false);
    }
  });
});

describe("the three functions that put someone on stage all use the gate", () => {
  for (const fn of ["start-stage-turn", "promote-raised-hand", "raise-hand-stage"]) {
    it(fn, () => {
      const src = readFileSync(`supabase/functions/${fn}/index.ts`, "utf8");
      expect(src).toContain('from "../_shared/stageConsent.ts"');
      expect(src).toMatch(/checkAuditionConsent\(admin, /);
      expect(src).toMatch(/consent\.ok === false/);
    });
  }
  it("promote-raised-hand checks before it mints a speaker token", () => {
    const src = readFileSync("supabase/functions/promote-raised-hand/index.ts", "utf8");
    expect(src.indexOf("checkAuditionConsent(admin")).toBeLessThan(src.indexOf("meeting-tokens"));
  });
  it("start-stage-turn checks before it inserts the turn", () => {
    const src = readFileSync("supabase/functions/start-stage-turn/index.ts", "utf8");
    expect(src.indexOf("checkAuditionConsent(admin")).toBeLessThan(src.indexOf('.from("curated_stage_turns")'));
  });
});
