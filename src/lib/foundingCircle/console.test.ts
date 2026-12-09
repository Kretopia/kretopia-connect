import { describe, expect, it } from "vitest";
import {
  candidatesToCsv, clockLabel, commitmentBlocks, flagLabel, isWarningFlag, csvCell, errorCode, friendlyError, missionsFor, nextReminder, reminderDates, sourceHref,
  type ConsoleCandidate, type ConsoleOverview, type RulesConfig,
} from "./console";

const rules: RulesConfig = {
  cohort_size: 25, accept_window_hours: 72, challenge_days: 30, review_working_days: 10, lifetime_cap: 500, reminder_days: [7, 14, 21, 27],
  core_missions: ["identity", "credibility", "connection", "commitment"], impact_required: 2,
  commitment: { block_days: 7, blocks: 4, grace_days: 2 },
  impact_missions: { collaborator: { open: true }, pioneer: { open: true }, ambassador: { open: false }, connector: { open: false } },
};

const cand = (over: Partial<ConsoleCandidate> = {}): ConsoleCandidate => ({
  id: "c1", user_id: "u1", cohort_id: "cohort-001", state: "in_challenge", rules_version: "v1.1-proposed", username: "kai", name: "Kai", avatar_url: null,
  applied_at: "2026-12-01T00:00:00Z", invited_at: null, accept_by: null, accepted_at: "2026-12-02T00:00:00Z", deadline_at: "2027-01-01T00:00:00Z",
  review_started_at: null, review_due_at: null, review_hold: false, review_hold_reason: null, days_left: 5, accept_hours_left: null,
  reviewer_id: null, backup_reviewer_id: null, appeal_contact_id: null, decided_by: null, decided_at: null, decision_reason: null, member_no: null,
  last_activity: "2026-12-03T00:00:00Z", readiness: { ready: false, missing: [] }, decisions: [], evidence: [], exceptions: [], ...over,
});
const overview = (cs: ConsoleCandidate[]): ConsoleOverview => ({
  server_now: "2026-12-09T00:00:00Z", me: { id: "m", is_admin: true, staff_role: null }, capacity: { issued: 0, cap: 500 },
  rules: [{ version: "v1.1-proposed", status: "PROPOSED", config: rules }], cohorts: [], staff: [{ user_id: "r1", role: "reviewer", active: true, username: "rev", name: null }], candidates: cs,
});

describe("friendlyError", () => {
  it("shows the sentence, not the code", () => {
    expect(friendlyError("fc_on_hold: clear the hold before awarding")).toBe("clear the hold before awarding");
    expect(errorCode("fc_on_hold: x")).toBe("fc_on_hold");
  });
  it("handles permission and empty errors", () => {
    expect(friendlyError("permission denied for function fc_award")).toMatch(/do not have access/);
    expect(friendlyError(undefined)).toMatch(/Nothing was changed/);
    expect(errorCode("boom")).toBeNull();
  });
});

describe("missionsFor", () => {
  it("lists core missions then only the open impact missions", () => {
    expect(missionsFor(rules).map((m) => m.id)).toEqual(["identity", "credibility", "connection", "commitment", "collaborator", "pioneer"]);
    expect(missionsFor(undefined)).toEqual([]);
  });
});

describe("reminders", () => {
  it("computes each configured day from acceptance and picks the next", () => {
    const d = reminderDates("2026-12-02T00:00:00Z", [7, 14]);
    expect(d.map((r) => r.at.toISOString().slice(0, 10))).toEqual(["2026-12-09", "2026-12-16"]);
    expect(nextReminder("2026-12-02T00:00:00Z", [7, 14], new Date("2026-12-10T00:00:00Z"))?.day).toBe(14);
    expect(nextReminder("2026-12-02T00:00:00Z", [7, 14], new Date("2027-01-01T00:00:00Z"))).toBeNull();
    expect(reminderDates(null, [7])).toEqual([]);
  });
});

describe("clockLabel", () => {
  const now = new Date("2026-12-09T00:00:00Z");
  it("reads the server-computed clocks", () => {
    expect(clockLabel(cand({ days_left: 1 }), now)).toBe("1 day left");
    expect(clockLabel(cand({ days_left: 0 }), now)).toBe("Due today");
    expect(clockLabel(cand({ days_left: -2 }), now)).toBe("Past deadline");
    expect(clockLabel(cand({ state: "invited", accept_hours_left: 30 }), now)).toBe("30h to accept");
    expect(clockLabel(cand({ state: "in_review", review_due_at: "2026-12-01T00:00:00Z" }), now)).toBe("Review overdue");
    expect(clockLabel(cand({ state: "awarded" }), now)).toBe("");
  });
});

describe("sourceHref", () => {
  it("links only addresses that are certain", () => {
    expect(sourceHref("x", "https://example.com/a")).toEqual({ href: "https://example.com/a", external: true });
    expect(sourceHref("x", "javascript:alert(1)")).toBeNull();
    expect(sourceHref("x", null)).toBeNull();
    expect(sourceHref("work_records", "abc")).toBeNull();
  });
});

describe("csv", () => {
  it("neutralises spreadsheet formulas and quotes separators", () => {
    expect(csvCell("=HYPERLINK(\"x\")")).toBe(`"'=HYPERLINK(""x"")"`);
    expect(csvCell("+1")).toBe("'+1");
    expect(csvCell("-1")).toBe("'-1");
    expect(csvCell("@a")).toBe("'@a");
    expect(csvCell("a,b")).toBe('"a,b"');
    expect(csvCell(null)).toBe("");
    expect(csvCell(5)).toBe("5");
  });
  it("exports clocks and reminder dates for people still in play, never an email", () => {
    const csv = candidatesToCsv(overview([cand(), cand({ id: "c2", state: "awarded", username: "done" }), cand({ id: "c3", name: "=cmd|' /C calc'!A0" })]), new Date("2026-12-09T00:00:00Z"));
    const lines = csv.trim().split("\r\n");
    expect(lines[0]).toContain("reminder_dates_utc");
    expect(lines).toHaveLength(3);
    expect(lines[1]).toContain("day 7: 2026-12-09");
    expect(csv).not.toMatch(/@.*\./);
    expect(lines[2]).toContain("'=cmd");
    expect(candidatesToCsv(overview([cand({ state: "awarded" })]), new Date(), false).trim().split("\r\n")).toHaveLength(2);
  });
});

describe("commitmentBlocks", () => {
  const ev = (iso: string, status: "evidence_linked" | "rejected" = "evidence_linked", mission = "commitment") =>
    ({ id: iso, mission_id: mission, event_type: "commitment.application", source_table: "applications", source_id: iso, evidence_status: status, occurred_at: iso, flags: [], related_party: false, review_reason: null });
  it("marks which of the four blocks hold a commitment action", () => {
    const c = cand({ accepted_at: "2026-12-01T00:00:00Z", deadline_at: "2026-12-31T00:00:00Z", evidence: [ev("2026-12-02T00:00:00Z"), ev("2026-12-16T00:00:00Z"), ev("2026-12-10T00:00:00Z", "rejected"), ev("2026-12-03T00:00:00Z", "evidence_linked", "identity")] });
    expect(commitmentBlocks(c, rules).map((b) => b.covered)).toEqual([true, false, true, false]);
  });
  it("lets the last block run on through the grace days to the deadline", () => {
    const c = cand({ accepted_at: "2026-12-01T00:00:00Z", deadline_at: "2026-12-31T00:00:00Z", evidence: [ev("2026-12-30T12:00:00Z")] });
    expect(commitmentBlocks(c, rules)[3].covered).toBe(true);
  });
  it("shows nothing without a start or without rules", () => {
    expect(commitmentBlocks(cand({ accepted_at: null }), rules)).toEqual([]);
    expect(commitmentBlocks(cand(), { ...rules, commitment: undefined })).toEqual([]);
  });
});

describe("flags", () => {
  it("explains the flags a reviewer must look at", () => {
    expect(flagLabel("reciprocal_pair")).toMatch(/each other/);
    expect(isWarningFlag("self_confirmation")).toBe(true);
    expect(isWarningFlag("something_new")).toBe(false);
    expect(flagLabel("something_new")).toBe("something new");
  });
});

describe("the email dry run as CSV", () => {
  const run = {
    template: "fc-update-passport" as const, sends_nothing: true as const, truncated: false,
    policy: { status: "PROPOSED", cooldown_days: 30, daily_cap: 30, stale_profile_days: 30 },
    totals: { audience: 2, would_send: 1, over_daily_cap: 0, excluded: { suppressed: 1 } },
    rows: [
      { user_id: "u1", username: "alice", first_name: "Alice", email_masked: "a***@x***.test", decision: "would_send" as const, reason: null },
      { user_id: "u2", username: "=cmd|calc", first_name: "Bob, Jr", email_masked: "b***@x***.test", decision: "excluded" as const, reason: "suppressed" },
    ],
  };
  it("lists masked addresses, readable reasons, and neutralises formulas", async () => {
    const { emailDryRunToCsv } = await import("./console");
    const lines = emailDryRunToCsv(run, new Date("2026-12-09T10:00:00Z")).trimEnd().split("\n");
    expect(lines[0]).toBe("template,generated_at_utc,decision,reason,user_id,username,first_name,email_masked");
    expect(lines[1]).toBe("fc-update-passport,2026-12-09T10:00:00.000Z,would_send,,u1,alice,Alice,a***@x***.test");
    expect(lines[2]).toContain('"Unsubscribed, bounced or complained"');
    expect(lines[2]).toContain("'=cmd|calc");
    expect(lines[2]).toContain('"Bob, Jr"');
    expect(lines.join("\n")).not.toMatch(/@x\.test|alice@/);
  });
});
