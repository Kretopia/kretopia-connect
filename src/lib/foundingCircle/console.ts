// Founding Circle review console: types for what fc_console_overview returns, and the small pure helpers the page uses.
// Every programme number comes from the rules row the server sends (fc_rules_versions.config); nothing here writes a Bible number.

export type CandidateState =
  | "applied" | "waitlisted" | "invited" | "accepted" | "in_challenge" | "in_review" | "awarded" | "declined" | "expired" | "withdrawn" | "revoked";

export const STATE_LABEL: Record<CandidateState, string> = {
  applied: "Applied",
  waitlisted: "Waitlisted",
  invited: "Invited",
  accepted: "Accepted",
  in_challenge: "In challenge",
  in_review: "In review",
  awarded: "Member",
  declined: "Declined",
  expired: "Expired",
  withdrawn: "Withdrawn",
  revoked: "Revoked",
};

export const STATE_ORDER: CandidateState[] = ["applied", "waitlisted", "invited", "accepted", "in_challenge", "in_review", "awarded", "declined", "expired", "withdrawn", "revoked"];
/** States where the candidate still holds a cohort place or is waiting on a person. */
export const LIVE_STATES: CandidateState[] = ["applied", "waitlisted", "invited", "accepted", "in_challenge", "in_review"];

export interface RulesConfig {
  timezone?: string;
  cohort_size: number;
  accept_window_hours: number;
  challenge_days: number;
  review_working_days: number;
  lifetime_cap: number;
  reminder_days: number[];
  core_missions: string[];
  impact_required: number;
  impact_missions: Record<string, { open: boolean; needs?: string }>;
  commitment?: { block_days: number; blocks: number; grace_days: number };
}
export interface RulesVersion { version: string; status: "PROPOSED" | "APPROVED" | "RETIRED"; config: RulesConfig }

export interface EvidenceItem {
  id: string; mission_id: string; event_type: string; source_table: string | null; source_id: string | null;
  evidence_status: "self_reported" | "evidence_linked" | "externally_confirmed" | "rejected"; occurred_at: string; flags: string[]; related_party: boolean; review_reason: string | null;
}
export interface MissionDecision { mission_id: string; status: "approved" | "rejected"; missing_items: string | null; decided_by: string; decided_at: string }
export interface ExceptionItem {
  id: string; kind: string; mission_id: string | null; reason: string; decision: "granted" | "declined"; days_extended: number;
  agreed_in_writing: boolean; logged_before_deadline: boolean; new_deadline: string | null; decided_by: string; decided_at: string;
}
export interface Readiness { ready: boolean; missing: string[]; impact_approved?: number; impact_required?: number }

export interface ConsoleCandidate {
  id: string; user_id: string | null; cohort_id: string; state: CandidateState; rules_version: string;
  username: string | null; name: string | null; avatar_url: string | null;
  applied_at: string; invited_at: string | null; accept_by: string | null; accepted_at: string | null; deadline_at: string | null;
  review_started_at: string | null; review_due_at: string | null; review_hold: boolean; review_hold_reason: string | null;
  days_left: number | null; accept_hours_left: number | null;
  reviewer_id: string | null; backup_reviewer_id: string | null; appeal_contact_id: string | null;
  decided_by: string | null; decided_at: string | null; decision_reason: string | null; member_no: number | null; last_activity: string;
  readiness: Readiness; decisions: MissionDecision[]; evidence: EvidenceItem[]; exceptions: ExceptionItem[];
}
export interface ConsoleStaff { user_id: string; role: "reviewer" | "backup" | "appeal_contact"; active: boolean; username: string | null; name: string | null }
export interface ConsoleCohort { id: string; name: string; status: "draft" | "open" | "closed"; size_cap: number; rules_version: string; held: number }
export interface ConsoleOverview {
  server_now: string;
  me: { id: string; is_admin: boolean; staff_role: string | null };
  capacity: { issued: number; cap: number } | null;
  rules: RulesVersion[];
  cohorts: ConsoleCohort[];
  staff: ConsoleStaff[];
  candidates: ConsoleCandidate[];
}
export interface ReferralRow {
  id: string; referred_user_id: string; referred_username: string | null; attributed_at: string;
  status: "pending" | "qualified" | "rejected"; qualified_at: string | null; qualifying_source: string | null;
  note: string; rejection: string | null; recorded_by: string | null;
}
export interface ReferralList { used: number; max: number; connector_open: boolean; referrals: ReferralRow[] }

export const REFERRAL_STATUS_LABEL: Record<ReferralRow["status"], string> = { pending: "Waiting for a work record", qualified: "Qualified", rejected: "Rejected" };

export type EmailTemplateId = "fc-update-passport" | "fc-request-cosign";
export const EMAIL_TEMPLATES: { id: EmailTemplateId; label: string }[] = [
  { id: "fc-update-passport", label: "Update your Passport" },
  { id: "fc-request-cosign", label: "Request a co-sign" },
];
export interface EmailDryRunRow { user_id: string; username: string | null; first_name: string | null; email_masked: string | null; decision: "would_send" | "over_daily_cap" | "excluded"; reason: string | null }
export interface EmailDryRun {
  template: EmailTemplateId; sends_nothing: true; truncated: boolean;
  policy: { status: string; cooldown_days: number; daily_cap: number; stale_profile_days: number };
  totals: { audience: number; would_send: number; over_daily_cap: number; daily_cap_left?: number; excluded: Record<string, number> };
  rows: EmailDryRunRow[];
}
export const EMAIL_REASON_LABEL: Record<string, string> = {
  no_email: "No email address on the account",
  suppressed: "Unsubscribed, bounced or complained",
  unsubscribed: "Used an unsubscribe link",
  email_preferences_off: "Switched off a kind of email in settings",
  already_sent_this: "Already received this email",
  recently_emailed: "Received a similar email recently",
  already_claimed: "Already chosen for this email",
  recently_claimed: "Chosen for a similar email recently",
  over_daily_cap: "Held back by the daily cap",
};

export interface AuditEntry {
  id: number; at: string; action: string; actor_kind: string; actor_id: string | null; actor_username: string | null;
  from_state: string | null; to_state: string | null; reason: string | null; detail: Record<string, unknown>;
}

const MISSION_LABEL: Record<string, string> = {
  identity: "Identity", credibility: "Credibility", connection: "Connection", commitment: "Commitment",
  collaborator: "Collaborator", pioneer: "Pioneer", community_builder: "Community Builder", opportunity_seeker: "Opportunity Seeker",
  opportunity_maker: "Opportunity Maker", connector: "Connector", ambassador: "Ambassador", professional: "Professional",
};
export const missionLabel = (id: string): string => MISSION_LABEL[id] ?? id.replace(/_/g, " ").replace(/^./, (c) => c.toUpperCase());

/** Core missions first, then the impact missions the rules mark open. Closed ones are not offered, so they are not listed. */
export function missionsFor(rules: RulesConfig | undefined): { id: string; kind: "core" | "impact" }[] {
  if (!rules) return [];
  const impact = Object.entries(rules.impact_missions ?? {}).filter(([, v]) => v.open).map(([id]) => ({ id, kind: "impact" as const }));
  return [...rules.core_missions.map((id) => ({ id, kind: "core" as const })), ...impact];
}

export const rulesFor = (o: ConsoleOverview, version: string): RulesVersion | undefined => o.rules.find((r) => r.version === version);

/** The database raises "fc_code: sentence". The page shows the sentence. */
export function friendlyError(message: string | undefined | null): string {
  const m = (message ?? "").trim();
  const hit = /^fc_[a-z_]+:\s*(.+)$/s.exec(m);
  if (hit) return hit[1];
  if (/permission denied/i.test(m)) return "You do not have access to do that.";
  return m || "Something went wrong. Nothing was changed.";
}
export const errorCode = (message: string | undefined | null): string | null => /^(fc_[a-z_]+):/.exec((message ?? "").trim())?.[1] ?? null;

/** A link to the record a piece of evidence points at, only where the address is certain. Anything else is shown as table and id. */
export function sourceHref(table: string | null, id: string | null): { href: string; external: boolean } | null {
  if (!id) return null;
  if (/^https:\/\/[^\s]+$/i.test(id)) return { href: id, external: true };
  if (table === "profiles" && /^[0-9a-f-]{36}$/i.test(id)) return { href: `/profile/${id}`, external: false };
  return null;
}

/** The dates a person should be reminded by hand: accepted_at plus each configured reminder day. */
export function reminderDates(acceptedAt: string | null, days: number[]): { day: number; at: Date }[] {
  if (!acceptedAt) return [];
  const base = new Date(acceptedAt).getTime();
  return days.map((d) => ({ day: d, at: new Date(base + d * 86_400_000) }));
}
export function nextReminder(acceptedAt: string | null, days: number[], now: Date): { day: number; at: Date } | null {
  return reminderDates(acceptedAt, days).find((r) => r.at.getTime() >= now.getTime()) ?? null;
}

export function clockLabel(c: Pick<ConsoleCandidate, "state" | "days_left" | "accept_hours_left" | "review_due_at">, now: Date): string {
  if (c.state === "invited") return c.accept_hours_left == null ? "" : c.accept_hours_left < 0 ? "Acceptance window closed" : `${c.accept_hours_left}h to accept`;
  if (c.state === "accepted" || c.state === "in_challenge") return c.days_left == null ? "" : c.days_left < 0 ? "Past deadline" : c.days_left === 0 ? "Due today" : `${c.days_left} day${c.days_left === 1 ? "" : "s"} left`;
  if (c.state === "in_review" && c.review_due_at) return new Date(c.review_due_at) < now ? "Review overdue" : `Review due ${new Date(c.review_due_at).toISOString().slice(0, 10)}`;
  return "";
}

// ── CSV ────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────
/** A cell that starts with = + - @ tab or CR is read as a formula by spreadsheets. Names and reasons are typed by people, so they are neutralised. */
export function csvCell(value: unknown): string {
  let s = value == null ? "" : String(value);
  if (/^[=+\-@\t\r]/.test(s)) s = `'${s}`;
  return /[",\n\r]/.test(s) ? `"${s.replace(/"/g, '""')}"` : s;
}

const COLUMNS = ["candidate_id", "username", "name", "cohort", "state", "invited_at_utc", "accept_by_utc", "accepted_at_utc", "deadline_at_utc", "days_left",
  "reminder_dates_utc", "next_reminder_day", "review_due_at_utc", "on_hold", "reviewer", "missions_approved", "last_activity_utc"] as const;

/** One row per candidate who is still in play, with the clocks and the reminder days from the rules each was stamped with. */
export function candidatesToCsv(o: ConsoleOverview, now: Date, onlyLive = true): string {
  const staffName = (id: string | null) => (id ? o.staff.find((s) => s.user_id === id)?.username ?? id : "");
  const rows = o.candidates.filter((c) => !onlyLive || (LIVE_STATES as string[]).includes(c.state)).map((c) => {
    const rules = rulesFor(o, c.rules_version)?.config;
    const days = rules?.reminder_days ?? [];
    const next = nextReminder(c.accepted_at, days, now);
    return [
      c.id, c.username, c.name, c.cohort_id, STATE_LABEL[c.state], c.invited_at, c.accept_by, c.accepted_at, c.deadline_at, c.days_left,
      reminderDates(c.accepted_at, days).map((r) => `day ${r.day}: ${r.at.toISOString().slice(0, 10)}`).join(" | "), next ? next.day : "",
      c.review_due_at, c.review_hold ? "yes" : "no", staffName(c.reviewer_id), c.decisions.filter((d) => d.status === "approved").length, c.last_activity,
    ].map(csvCell).join(",");
  });
  return [COLUMNS.join(","), ...rows].join("\r\n") + "\r\n";
}

// ── Evidence ───────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────
export const FLAG_LABEL: Record<string, string> = {
  self_confirmation: "Confirmed by the candidate or a second account on their email",
  outside_window: "Outside the challenge window",
  unauthenticated_confirmer: "Confirmer has no account",
  reciprocal_pair: "They co-signed each other",
  both_candidates: "Both people are Founding Circle candidates",
  repeat_confirmer: "Same confirmer more than once",
};
export const flagLabel = (f: string): string => FLAG_LABEL[f] ?? f.replace(/_/g, " ");
/** Flags that should make a reviewer stop and look. */
export const isWarningFlag = (f: string): boolean => f in FLAG_LABEL;

export const EVIDENCE_STATUS_LABEL: Record<string, string> = {
  self_reported: "Self-reported", evidence_linked: "Evidence linked", externally_confirmed: "Confirmed by someone else", rejected: "Rejected",
};

export interface CommitmentBlock { block: number; start: Date; end: Date; covered: boolean }
/**
 * The four 7-day blocks after acceptance, and whether each holds at least one commitment action that was not rejected. The last block runs on
 * through the grace days up to the deadline. Block sizes come from the rules the candidate was stamped with; nothing is hard-coded here.
 */
export function commitmentBlocks(c: Pick<ConsoleCandidate, "accepted_at" | "deadline_at" | "evidence">, rules: RulesConfig | undefined): CommitmentBlock[] {
  const cfg = rules?.commitment;
  if (!c.accepted_at || !cfg) return [];
  const start = new Date(c.accepted_at).getTime();
  const day = 86_400_000;
  const end = c.deadline_at ? new Date(c.deadline_at).getTime() : start + (cfg.blocks * cfg.block_days + cfg.grace_days) * day;
  const times = c.evidence.filter((e) => e.mission_id === "commitment" && e.evidence_status !== "rejected").map((e) => new Date(e.occurred_at).getTime());
  return Array.from({ length: cfg.blocks }, (_, i) => {
    const bs = start + i * cfg.block_days * day;
    const be = i === cfg.blocks - 1 ? end : bs + cfg.block_days * day;
    return { block: i + 1, start: new Date(bs), end: new Date(be), covered: times.some((t) => t >= bs && (i === cfg.blocks - 1 ? t <= be : t < be)) };
  });
}

/** The dry run as a spreadsheet: masked addresses only, one row per person, with the decision and the reason. Every cell is formula-safe. */
export function emailDryRunToCsv(d: EmailDryRun, generatedAt: Date): string {
  const head = ["template", "generated_at_utc", "decision", "reason", "user_id", "username", "first_name", "email_masked"];
  const lines = d.rows.map((r) => [d.template, generatedAt.toISOString(), r.decision, r.reason ? EMAIL_REASON_LABEL[r.reason] ?? r.reason : "", r.user_id, r.username, r.first_name, r.email_masked].map(csvCell).join(","));
  return [head.join(","), ...lines].join("\n") + "\n";
}
