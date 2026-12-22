// Turns raw rows (read from the backend by scripts/export-users.ts, or synthetic in tests) into the CSV and a summary of COUNTS ONLY. Pure and read-only.
//
// Rules that hold throughout: unknown stays unknown (an empty cell or the word "unknown", never 0, never today, never a guessed brand); suppressed and
// opted-out people are left out by default; no visit count exists, so none is written; the summary never contains a name or an address.
import { checkProfileCompletion } from "../profileCompletion";
import { classify, activitySignals, PLACEHOLDER_THRESHOLDS, type ActivityFacts, type Segment, type Thresholds } from "./segments";
import { toCsv } from "./csv";

export interface AuthUserRow { id: string; email: string | null; created_at: string | null; last_sign_in_at: string | null }
export interface ProfileRowLite {
  user_id: string; full_name: string | null; role: string | null; bio: string | null; avatar_url: string | null; location: string | null;
  professional_skills: unknown; passion_skills: unknown; account_type: string | null; onboarding_completed: boolean | null;
}
export interface CreditRowLite { id: string; user_id: string; source: string | null }
export interface EndorsementRowLite { credit_id: string; requested_by: string | null; status: string | null }
export interface CollaboratorRowLite { user_id: string | null; accepted_at: string | null }

/** Everything the export reads. Each method is a plain read; there is no write method, so the builder cannot change anything. */
export interface DataSource {
  authUsers(): Promise<AuthUserRow[]>;
  profiles(): Promise<ProfileRowLite[]>;
  credits(): Promise<CreditRowLite[]>;
  endorsements(): Promise<EndorsementRowLite[]>;
  projectOwners(): Promise<Array<{ created_by: string | null }>>;
  collaborators(): Promise<CollaboratorRowLite[]>;
  matches(): Promise<Array<{ user1_id: string | null; user2_id: string | null }>>;
  suppressedEmails(): Promise<string[]>;
  usedUnsubscribeEmails(): Promise<string[]>;
  newsletterUnsubscribedEmails(): Promise<string[]>;
  emailPreferencesOffUserIds(): Promise<string[]>;
}

export type Preset = "minimum" | "full";
export interface ExportOptions {
  preset: Preset;
  thresholds: Thresholds;
  now: Date;
  includeOptedOut: boolean;
  /** Credits counted for the Passport completion's "work item": all credits (what the Today page uses) or only source = 'portfolio' (what the Profile page loads). */
  completionInput: "credits" | "portfolio";
  /** ISO date. Only when given does `source` say anything, and then only "before_cutover" / "on_or_after_cutover": a date, never a brand. */
  eraCutover?: string;
}

export const MINIMUM_COLUMNS = ["name", "email", "signup_date", "source", "last_login", "opted_out", "segment"] as const;
export const FULL_EXTRA_COLUMNS = [
  "user_id", "account_type", "passport_completion_pct", "passport_sections_done", "projects_owned", "projects_member", "cosigns_sent", "cosigns_received_accepted",
  "match_rows", "activity_signals", "email_preferences_off",
] as const;

export interface ExportSummary {
  generatedAt: string;
  preset: Preset;
  columns: string[];
  thresholds: Thresholds & { status: "PLACEHOLDER: none of these numbers is approved" };
  completionInput: "credits" | "portfolio";
  eraCutover: string | null;
  totalAccounts: number;
  writtenRows: number;
  excludedOptedOut: number;
  includedOptedOut: boolean;
  bySegment: Record<Segment, number>;
  noProfile: number;
  noLastSignIn: number;
  noEmail: number;
  notes: string[];
}

const PLACEHOLDER_NAME = "new user";
const lc = (s: string | null | undefined) => (s ?? "").trim().toLowerCase();
const day = (iso: string | null | undefined) => (iso && !Number.isNaN(Date.parse(iso)) ? new Date(iso).toISOString().slice(0, 10) : "");
const countBy = <T,>(items: T[], key: (t: T) => string | null | undefined) => { const m = new Map<string, number>(); for (const i of items) { const k = key(i); if (k) m.set(k, (m.get(k) ?? 0) + 1); } return m; };

export async function buildExport(src: DataSource, opts: ExportOptions): Promise<{ csv: string; summary: ExportSummary }> {
  // One read of each source; any failure rejects here and nothing is written (the caller stops at the first failure).
  const [users, profiles, credits, endorsements, owners, collaborators, matches, suppressed, unsub, newsletter, prefsOff] = await Promise.all([
    src.authUsers(), src.profiles(), src.credits(), src.endorsements(), src.projectOwners(), src.collaborators(), src.matches(),
    src.suppressedEmails(), src.usedUnsubscribeEmails(), src.newsletterUnsubscribedEmails(), src.emailPreferencesOffUserIds(),
  ]);

  const profileById = new Map(profiles.map((p) => [p.user_id, p]));
  const suppressedSet = new Set(suppressed.map(lc));
  const unsubSet = new Set(unsub.map(lc));
  const newsletterSet = new Set(newsletter.map(lc));
  const prefsOffSet = new Set(prefsOff);
  const creditsAll = countBy(credits, (c) => c.user_id);
  const creditsPortfolio = countBy(credits.filter((c) => c.source === "portfolio"), (c) => c.user_id);
  const ownerOfCredit = new Map(credits.map((c) => [c.id, c.user_id]));
  const sent = countBy(endorsements, (e) => e.requested_by);
  const received = countBy(endorsements.filter((e) => e.status === "accepted"), (e) => ownerOfCredit.get(e.credit_id));
  const owned = countBy(owners, (p) => p.created_by);
  const member = countBy(collaborators.filter((c) => c.accepted_at), (c) => c.user_id);
  const matchRows = new Map<string, number>();
  for (const m of matches) for (const id of [m.user1_id, m.user2_id]) if (id) matchRows.set(id, (matchRows.get(id) ?? 0) + 1);

  const full = opts.preset === "full";
  const header = [...MINIMUM_COLUMNS, ...(full ? FULL_EXTRA_COLUMNS : [])] as string[];
  const bySegment: Record<Segment, number> = { dormant: 0, low_activity: 0, active: 0, unknown: 0 };
  const rows: Array<Array<string | number | boolean | null>> = [];
  let excludedOptedOut = 0, noProfile = 0, noLastSignIn = 0, noEmail = 0;

  for (const u of [...users].sort((a, b) => a.id.localeCompare(b.id))) {
    const email = lc(u.email) || null;
    const p = profileById.get(u.id) ?? null;
    const optedOut = email !== null && (suppressedSet.has(email) || unsubSet.has(email) || newsletterSet.has(email));
    if (optedOut && !opts.includeOptedOut) { excludedOptedOut++; continue; }

    if (!email) noEmail++;
    if (!p) noProfile++;
    if (!u.last_sign_in_at) noLastSignIn++;

    const workItems = opts.completionInput === "credits" ? creditsAll.get(u.id) ?? 0 : creditsPortfolio.get(u.id) ?? 0;
    const completion = p ? checkProfileCompletion(p as unknown as Parameters<typeof checkProfileCompletion>[0], workItems) : null;
    const facts: ActivityFacts = {
      hasProfile: p !== null, lastSignInAt: u.last_sign_in_at, onboardingCompleted: p?.onboarding_completed === true,
      passportCompletionPct: completion ? completion.percentage : null,
      projectsOwned: owned.get(u.id) ?? 0, projectsMemberAccepted: member.get(u.id) ?? 0,
      cosignsSent: sent.get(u.id) ?? 0, cosignsReceivedAccepted: received.get(u.id) ?? 0,
    };
    const segment = classify(facts, opts.thresholds, opts.now);
    bySegment[segment]++;

    const name = p?.full_name && lc(p.full_name) !== PLACEHOLDER_NAME ? p.full_name.trim() : "";
    const signup = day(u.created_at);
    const source = !opts.eraCutover ? "unknown" : !signup ? "unknown" : signup < opts.eraCutover ? "before_cutover" : "on_or_after_cutover";
    const row: Array<string | number | boolean | null> = [name, email ?? "", signup, source, day(u.last_sign_in_at), optedOut, segment];
    if (full) {
      row.push(
        u.id, p?.account_type ?? "", completion ? completion.percentage : "", completion ? `${completion.completedFields.length}/${completion.completedFields.length + completion.missingFields.length}` : "",
        facts.projectsOwned, facts.projectsMemberAccepted, facts.cosignsSent, facts.cosignsReceivedAccepted,
        matchRows.get(u.id) ?? 0, activitySignals(facts, opts.thresholds).count, prefsOffSet.has(u.id),
      );
    }
    rows.push(row);
  }

  const summary: ExportSummary = {
    generatedAt: opts.now.toISOString(), preset: opts.preset, columns: header,
    thresholds: { ...opts.thresholds, status: "PLACEHOLDER: none of these numbers is approved" },
    completionInput: opts.completionInput, eraCutover: opts.eraCutover ?? null,
    totalAccounts: users.length, writtenRows: rows.length, excludedOptedOut, includedOptedOut: opts.includeOptedOut, bySegment, noProfile, noLastSignIn, noEmail,
    notes: [
      "An empty cell means unknown, not zero. source is 'unknown' unless an era cutover date was given; it never says ThriveIN or Kretopia, because no reliable field records it.",
      "last_login is auth last sign-in (a silent session refresh does not move it). There is no visit count anywhere in this file.",
      "segment: unknown when there is no profile or no readable last sign-in; dormant wins over active; thresholds are placeholders.",
      "opted_out = suppressed OR unsubscribe link used OR newsletter unsubscribed. Per-category email preferences are a separate column in the full preset and are not an exclusion here.",
      "Studio creations and Scout use are not exported: no reliable source exists.",
    ],
  };
  return { csv: toCsv(header, rows), summary };
}

export const DEFAULT_OPTIONS = (now: Date): ExportOptions => ({ preset: "minimum", thresholds: PLACEHOLDER_THRESHOLDS, now, includeOptedOut: false, completionInput: "credits" });
