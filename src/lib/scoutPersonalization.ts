import { supabase } from "@/integrations/supabase/client";
import { passportFor, scoreCandidate, toTextList, type ScoutCandidate, type ScoutFeedback, type ScoutPrefsLite, type ScoutProfile } from "../../supabase/functions/_shared/scoutSources";
import { fieldOf, type FieldId, type MatchResult } from "../../supabase/functions/_shared/scoutMatch";
import { isPastFreshness } from "../../supabase/functions/_shared/scoutFreshness";
import { isThinListing } from "@/lib/scoutListing";

/**
 * The For You list, matched to the Passport as it is now.
 *
 * A scan stores each gig with the score and the reason it had on the day of the scan. The Passport changes after that, and rows
 * saved by an earlier version of the matcher are still in the table. So the list is scored again here, with the same engine the
 * scan uses (supabase/functions/_shared/scoutMatch.ts): a gig outside the person's fields is left out, the order follows today's
 * Passport, and each card can say which skills matched and which requirements are missing.
 *
 * Nothing is written back and nothing is invented: a gig that is left out is still in the table and in "All sources".
 */

export interface ScoutPassportFacts {
  profile: ScoutProfile;
  prefs: ScoutPrefsLite;
}

export const DEFAULT_SCOUT_PREFS: ScoutPrefsLite = {
  extra_keywords: null, exclude_keywords: null, remote_only: false, min_fit_score: 60,
  job_types: null, employment_types: null, locations: null, travel_ok: false,
};

const text = (v: unknown): string | null => (typeof v === "string" && v.trim() ? v.trim() : null);

/** Builds the facts from the three rows Scout reads. Exported for the test: no network here. */
export function passportFactsFrom(
  profileRow: Record<string, unknown>,
  credits: Array<{ role?: unknown; year?: unknown; start_date?: unknown }>,
  prefsRow: Record<string, unknown> | null,
  now: Date = new Date(),
): ScoutPassportFacts {
  const years = credits
    .map((c) => Number(c.year) || Number(String(c.start_date ?? "").slice(0, 4)))
    .filter((y) => y > 1950 && y <= now.getFullYear());
  const list = (v: unknown) => (Array.isArray(v) ? toTextList(v) : null);
  return {
    profile: {
      role: text(profileRow.role),
      sub_roles: toTextList(profileRow.sub_roles),
      // Professional skills only: passion skills are interests, and an interest is never a reason to recommend a job.
      skills: toTextList(profileRow.professional_skills),
      interests: toTextList(profileRow.passion_skills),
      experience_roles: credits.map((c) => text(c.role)).filter((r): r is string => !!r),
      experience_years: years.length ? now.getFullYear() - Math.min(...years) : null,
      location: text(profileRow.location),
      bio: text(profileRow.bio),
    },
    prefs: prefsRow
      ? {
          extra_keywords: list(prefsRow.extra_keywords), exclude_keywords: list(prefsRow.exclude_keywords),
          remote_only: prefsRow.remote_only === true,
          min_fit_score: typeof prefsRow.min_fit_score === "number" ? prefsRow.min_fit_score : DEFAULT_SCOUT_PREFS.min_fit_score,
          job_types: list(prefsRow.job_types), employment_types: list(prefsRow.employment_types), locations: list(prefsRow.locations),
          travel_ok: prefsRow.travel_ok === true,
        }
      : DEFAULT_SCOUT_PREFS,
  };
}

/** The person's own Passport, credits and Scout preferences. Throws when the Passport itself cannot be read. */
export async function loadScoutPassportFacts(userId: string): Promise<ScoutPassportFacts> {
  const [profile, credits, prefs] = await Promise.all([
    supabase.from("profiles").select("role, sub_roles, professional_skills, passion_skills, location, bio").eq("user_id", userId).maybeSingle(),
    supabase.from("credits").select("role, year, start_date").eq("user_id", userId).limit(200),
    supabase.from("scout_preferences").select("*").eq("user_id", userId).maybeSingle(),
  ]);
  if (profile.error || !profile.data) throw profile.error ?? new Error("Passport not found");
  return passportFactsFrom(profile.data as Record<string, unknown>, (credits.data ?? []) as Array<Record<string, unknown>>, (prefs.data ?? null) as Record<string, unknown> | null);
}

/** The fields of work the Passport holds, strongest first: the order the For You rails follow. */
export function passportFieldIds(facts: ScoutPassportFacts | null | undefined): FieldId[] {
  return facts ? passportFor(facts.profile).fields.map((f) => f.id) : [];
}

interface PersonalizableGig {
  id: string;
  source: string;
  source_name: string | null;
  source_url: string;
  apply_url: string | null;
  title: string;
  company: string | null;
  location: string | null;
  remote: boolean;
  description: string | null;
  full_description?: string | null;
  compensation: string | null;
  fit_score: number;
  fit_reason: string | null;
  scouted_at: string;
  posted_at?: string | null;
  skills?: unknown;
  raw?: unknown;
}

export interface PersonalizeOptions {
  now?: Date;
  /** The person's own actions on earlier gigs, with the gig each was on. */
  actions?: Array<{ scouted_gig_id: string; action: string }>;
}

/** What the person saved or applied to, per field: a nudge to the order inside their own fields, never a new field. */
export function feedbackFrom(gigs: Array<{ id: string; title: string }>, actions: PersonalizeOptions["actions"] = []): NonNullable<ScoutFeedback> {
  const titles = new Map(gigs.map((g) => [g.id, g.title]));
  const out: NonNullable<ScoutFeedback> = {};
  for (const a of actions) {
    if (a.action !== "saved" && a.action !== "applied") continue;
    const field = fieldOf(titles.get(a.scouted_gig_id))?.id;
    if (!field) continue;
    const f = (out[field] ??= {});
    if (a.action === "saved") f.saved = (f.saved ?? 0) + 1;
    else f.applied = (f.applied ?? 0) + 1;
  }
  return out;
}

/**
 * Scores the stored gigs against today's Passport. Returns them best first, each with its `match`; gigs that are not the
 * person's work, are below their minimum, are closed or are past 30 days unverified are left out.
 * With no facts (the Passport could not be read) the list comes back as stored: an error is not a verdict.
 */
export function personalizeGigs<T extends PersonalizableGig>(gigs: T[], facts: ScoutPassportFacts | null | undefined, options: PersonalizeOptions = {}): Array<T & { match?: MatchResult }> {
  if (!facts) return gigs;
  const now = options.now ?? new Date();
  const feedback = feedbackFrom(gigs, options.actions);
  const out: Array<T & { match?: MatchResult }> = [];
  for (const gig of gigs) {
    if (isPastFreshness(gig, now)) continue;
    const candidate: ScoutCandidate = {
      source: "gigboard", source_name: gig.source_name ?? gig.source, source_url: gig.source_url, apply_url: gig.apply_url ?? gig.source_url,
      title: gig.title, company: gig.company, location: gig.location, remote: gig.remote,
      // The fuller text, when it was fetched, states the requirements the short one cuts off.
      description: gig.full_description ?? gig.description, compensation: gig.compensation, posted_at: gig.posted_at ?? null,
      tags: toTextList(gig.skills),
    };
    const scored = scoreCandidate(candidate, facts.profile, facts.prefs, now, feedback);
    if (!scored || scored.fit_score < facts.prefs.min_fit_score) continue;
    out.push({ ...gig, fit_score: scored.fit_score, fit_reason: scored.fit_reason, match: scored.match });
  }
  return out.sort((a, b) => b.fit_score - a.fit_score || Date.parse(b.posted_at || b.scouted_at) - Date.parse(a.posted_at || a.scouted_at));
}

const TOP_GIG_COLUMNS = "id, source, source_name, source_url, apply_url, title, company, location, remote, description, full_description, compensation, fit_score, fit_reason, scouted_at, posted_at, skills, raw";

/**
 * The best few gigs for this person, for the surfaces outside Scout that name one (Today's next move, the Radar, Kreto's start screen).
 *
 * They used to read the stored order straight from the table, so Today could put forward a gig that Scout itself no longer
 * recommends. This is the same reading as the For You list: the person's own unexpired gigs, minus what they dismissed and minus
 * thin listings, scored against today's Passport. One page of the best stored rows is enough to fill a handful of places.
 */
export async function loadTopPersonalGigs(userId: string, limit = 3, now: Date = new Date()): Promise<Array<PersonalizableGig & { match?: MatchResult }>> {
  const [list, actions, facts] = await Promise.all([
    supabase
      .from("scouted_gigs")
      .select(TOP_GIG_COLUMNS)
      .eq("target_user_id", userId)
      .gt("expires_at", now.toISOString())
      .order("fit_score", { ascending: false })
      .order("scouted_at", { ascending: false })
      .order("id", { ascending: true })
      .limit(80),
    supabase.from("scouted_gig_actions").select("scouted_gig_id, action").eq("user_id", userId).in("action", ["dismissed", "saved", "applied"]).limit(2000),
    loadScoutPassportFacts(userId).catch(() => null),
  ]);
  if (list.error) throw list.error;
  const actionRows = (actions.data ?? []) as Array<{ scouted_gig_id: string; action: string }>;
  const dismissed = new Set(actionRows.filter((a) => a.action === "dismissed").map((a) => a.scouted_gig_id));
  const rows = ((list.data ?? []) as unknown as PersonalizableGig[]).filter((g) => !dismissed.has(g.id) && !isThinListing(g));
  return personalizeGigs(rows, facts, { actions: actionRows, now }).slice(0, Math.max(0, limit));
}
