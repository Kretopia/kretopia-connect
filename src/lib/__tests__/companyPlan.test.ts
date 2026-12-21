import { describe, expect, it } from "vitest";
import {
  COMPANY_LIMITS, COMPANY_PRO_PRICE, PROVISIONAL_METERS, TRIAL_END_BEHAVIOR, afterDowngrade, decideUsage, hasCapability,
  inviteCreditsToCharge, kretoCreditsAfter, periodStart, resolveCompanyPlan, startTrial,
} from "../../../supabase/functions/_shared/companyPlan";

const at = (iso: string) => new Date(iso);

describe("company plans: the limits on the roadmap", () => {
  it("Free: 1 owner, 3 live jobs, 1 Studio, 5 invites and 10 Kreto text actions a month", () => {
    expect(COMPANY_LIMITS.free).toEqual({ seats: 1, live_jobs: 3, active_studios: 1, talent_invites: 5, kreto_text_actions: 10 });
  });
  it("Company Pro at $99 a month: 3 seats, 20 live jobs, 10 Studios, 50 invites and 100 Kreto text actions", () => {
    expect(COMPANY_PRO_PRICE).toEqual({ amountMinor: 9900, currency: "USD", interval: "month" });
    expect(COMPANY_LIMITS.pro).toEqual({ seats: 3, live_jobs: 20, active_studios: 10, talent_invites: 50, kreto_text_actions: 100 });
  });
  it("the evaluation gets 3 seats, 10 Studios, 50 invites and 100 text actions", () => {
    expect(COMPANY_LIMITS.trial).toMatchObject({ seats: 3, active_studios: 10, talent_invites: 50, kreto_text_actions: 100 });
  });
  it("marks the Kreto allowance as provisional until its cost is validated", () => {
    expect(PROVISIONAL_METERS.has("kreto_text_actions")).toBe(true);
    expect(PROVISIONAL_METERS.has("live_jobs")).toBe(false);
  });
  it("reviewing every applicant, conversations and project guests are free; sourcing tools are Pro", () => {
    for (const free of ["review_all_applicants", "conversations", "project_guests"] as const) expect(hasCapability("free", free)).toBe(true);
    for (const paid of ["advanced_talent_filters", "saved_searches", "shared_talent_lists", "hiring_notes", "assigned_hiring_team"] as const) {
      expect(hasCapability("free", paid)).toBe(false);
      expect(hasCapability("pro", paid)).toBe(true);
      expect(hasCapability("trial", paid)).toBe(true);
    }
  });
});

describe("company plans: when a pool resets", () => {
  it("Free resets on the 1st of the month at 00:00 UTC", () => {
    expect(periodStart("free", at("2026-12-21T10:43:00Z"))).toBe("2026-12-01T00:00:00.000Z");
    expect(periodStart("free", at("2027-01-01T00:00:00Z"))).toBe("2027-01-01T00:00:00.000Z");
  });
  it("Pro resets on its monthly billing boundary, clamped to the month's last day", () => {
    const anchor = at("2026-10-15T09:30:00Z");
    expect(periodStart("pro", at("2026-12-21T00:00:00Z"), anchor)).toBe("2026-12-15T09:30:00.000Z");
    expect(periodStart("pro", at("2026-12-15T09:29:59Z"), anchor)).toBe("2026-11-15T09:30:00.000Z");
    expect(periodStart("pro", at("2027-03-01T00:00:00Z"), at("2027-01-31T00:00:00Z"))).toBe("2027-02-28T00:00:00.000Z");
  });
  it("the evaluation is one pool that never resets", () => {
    const anchor = at("2026-12-01T08:00:00Z");
    expect(periodStart("trial", at("2026-12-29T00:00:00Z"), anchor)).toBe(anchor.toISOString());
  });
  it("refuses to guess a paid period without its anchor", () => {
    expect(() => periodStart("pro", at("2026-12-21T00:00:00Z"))).toThrow("anchor_required");
  });
});

describe("company plans: counting", () => {
  it("allows the third live job on Free and refuses the fourth", () => {
    expect(decideUsage("free", "live_jobs", 2)).toMatchObject({ allowed: true, remaining: 0 });
    expect(decideUsage("free", "live_jobs", 3)).toMatchObject({ allowed: false, reason: "limit_reached", remaining: 0 });
  });
  it("refuses a request that would pass the limit in one step, and a request that is not a whole positive number", () => {
    expect(decideUsage("pro", "talent_invites", 49, 2).allowed).toBe(false);
    for (const bad of [0, -1, 0.5, Number.NaN, Number.POSITIVE_INFINITY]) expect(decideUsage("pro", "talent_invites", 0, bad)).toMatchObject({ allowed: false, reason: "invalid_request" });
  });
  it("charges an invitation once: only a new, successful one to a profile not yet invited", () => {
    const invited = new Set(["p1"]);
    expect(inviteCreditsToCharge({ succeeded: true, isReply: false, profileId: "p2", alreadyInvitedProfileIds: invited })).toBe(1);
    expect(inviteCreditsToCharge({ succeeded: true, isReply: false, profileId: "p1", alreadyInvitedProfileIds: invited })).toBe(0);
    expect(inviteCreditsToCharge({ succeeded: false, isReply: false, profileId: "p2", alreadyInvitedProfileIds: invited })).toBe(0);
    expect(inviteCreditsToCharge({ succeeded: true, isReply: true, profileId: "p2", alreadyInvitedProfileIds: invited })).toBe(0);
  });
  it("charges a Kreto text action only when it succeeded, and gives the credit back otherwise", () => {
    expect(kretoCreditsAfter("succeeded")).toEqual({ charge: 1, release: 0 });
    expect(kretoCreditsAfter("failed")).toEqual({ charge: 0, release: 1 });
    expect(kretoCreditsAfter("retried_duplicate")).toEqual({ charge: 0, release: 1 });
  });
});

describe("company plans: the 30-day evaluation", () => {
  const now = at("2026-12-21T00:00:00Z");
  it("lasts 30 days, needs no card and returns to Free at its end", () => {
    const started = startTrial({ now, isOwner: true, hasUsedTrial: false, hasPaidSubscription: false });
    expect(started).toEqual({ ok: true, trial: { startedAt: "2026-12-21T00:00:00.000Z", endsAt: "2027-01-20T00:00:00.000Z" } });
    expect(TRIAL_END_BEHAVIOR).toBe("return_to_free");
    const trial = started.ok ? started.trial : null;
    expect(resolveCompanyPlan({ now: at("2027-01-19T23:59:59Z"), billing: "none", trial })).toBe("trial");
    expect(resolveCompanyPlan({ now: at("2027-01-20T00:00:00Z"), billing: "none", trial })).toBe("free");
  });
  it("is given once per company, only to its owner, and not to a company that already pays", () => {
    expect(startTrial({ now, isOwner: true, hasUsedTrial: true, hasPaidSubscription: false })).toEqual({ ok: false, reason: "already_used" });
    expect(startTrial({ now, isOwner: false, hasUsedTrial: false, hasPaidSubscription: false })).toEqual({ ok: false, reason: "not_owner" });
    expect(startTrial({ now, isOwner: true, hasUsedTrial: false, hasPaidSubscription: true })).toEqual({ ok: false, reason: "already_pro" });
  });
});

describe("company plans: payment state and downgrade", () => {
  const now = at("2026-12-21T00:00:00Z");
  it("keeps Pro while paid, during the grace period after a failed payment, and until the paid period ends after a cancellation", () => {
    expect(resolveCompanyPlan({ now, billing: "active" })).toBe("pro");
    expect(resolveCompanyPlan({ now, billing: "past_due", graceUntil: "2026-12-25T00:00:00Z" })).toBe("pro");
    expect(resolveCompanyPlan({ now, billing: "past_due", graceUntil: "2026-12-20T00:00:00Z" })).toBe("free");
    expect(resolveCompanyPlan({ now, billing: "past_due" })).toBe("free");
    expect(resolveCompanyPlan({ now, billing: "canceled", paidThrough: "2027-01-05T00:00:00Z" })).toBe("pro");
    expect(resolveCompanyPlan({ now, billing: "canceled", paidThrough: "2026-12-01T00:00:00Z" })).toBe("free");
  });
  it("a return to Free removes nothing and blocks only new activity above the Free limits", () => {
    const state = afterDowngrade({ seats: 3, live_jobs: 12, active_studios: 4 });
    expect(state.keeps).toEqual(["records", "read_access", "export", "conversations", "in_progress_work"]);
    expect(state.overFreeLimit).toEqual({ seats: 2, live_jobs: 9, active_studios: 3 });
    expect(state.canCreate("live_jobs")).toBe(false);
    expect(afterDowngrade({ seats: 1, live_jobs: 2, active_studios: 0 }).canCreate("live_jobs")).toBe(true);
  });
});
