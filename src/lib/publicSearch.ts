import { supabase } from "@/integrations/supabase/client";
import { escapePostgrestValue } from "@/lib/postgrestFilter";
import { searchScoutPeople } from "@/lib/scoutPeopleSearch";
import { opportunityTiming, snippetAround, whyOpportunity, whyPerson } from "@/lib/searchResultView";

/**
 * The public reads behind every search surface: the hero's dropdown and the Search Page ask the same questions of the same public
 * sources and get the same rows, so a result means the same thing wherever it is shown. Public only, for a visitor and a member
 * alike: the public profile view, the public opportunity columns (the guest contact columns stay locked, see opportunityColumns.ts),
 * public upcoming events and project credits. Nothing here ranks or scores; `why` only names the field that matched the words.
 */

export type PublicResultType = "creator" | "gig" | "event" | "credit";

export interface PublicSearchResult {
  type: PublicResultType;
  id: string;
  title: string;
  subtitle?: string;
  avatar?: string | null;
  /** The miniature: a photo, a poster, a project still. */
  thumbnail?: string | null;
  /** One line of evidence. */
  detail?: string | null;
  /** Why the row appears: the field that matched. */
  why?: string | null;
  /** Timing, said honestly (a deadline, a date, the age of a post). */
  timing?: string | null;
  /** The timing says it is over: the row is not presented as open. */
  closed?: boolean;
}

export interface PublicSearchSources {
  people: boolean;
  opportunities: boolean;
  events: boolean;
  work: boolean;
}

export interface PublicSearchLimits {
  people: number;
  opportunities: number;
  events: number;
  work: number;
}

export interface PublicSearchResults {
  people: PublicSearchResult[];
  opportunities: PublicSearchResult[];
  work: PublicSearchResult[];
  events: PublicSearchResult[];
}

interface OpportunityRow { id: string; title: string; type?: string | null; compensation?: string | null; location?: string | null; image_url?: string | null; application_deadline?: string | null; created_at?: string | null; skills?: string[] | null; claim_status?: string | null; scouted_by?: string | null }
interface JamRow { id: string; title: string; start_time?: string | null; venue_name?: string | null; cover_image_url?: string | null }
interface CreditRow { id: string; project_name?: string | null; role?: string | null; year?: number | string | null; project_type?: string | null; thumbnail_url?: string | null }

const rowsOf = <T,>(outcome: PromiseSettledResult<unknown> | undefined): T[] | null => {
  if (!outcome || outcome.status !== "fulfilled") return null;
  if (outcome.value === null) return [];
  const reply = outcome.value as { error: unknown; data: unknown[] | null };
  return reply.error ? null : ((reply.data ?? []) as T[]);
};

/** Where a result opens: its own public page. */
export function resultHref(result: Pick<PublicSearchResult, "type" | "id" | "title">): string {
  switch (result.type) {
    case "creator": return `/profile/${result.id}`;
    case "gig": return `/opportunity/${result.id}`;
    case "event": return `/event/${result.id}`;
    default: return `/production?name=${encodeURIComponent(result.title)}`;
  }
}

/** How many typed words narrow the opportunity title match: enough for a role and a place, bounded so one question stays one cheap read. */
const MAX_OPPORTUNITY_WORDS = 4;

/**
 * Asks the public sources the caller wants and returns their rows. It fails only when every source that was asked failed (a
 * partial answer is still an answer); work is a bonus source and its absence is never an error.
 */
async function fetchPublicSearchFresh(q: string, want: PublicSearchSources, limits: PublicSearchLimits, onPartial?: (partial: PublicSearchResults) => void): Promise<PublicSearchResults> {
  const nothing = Promise.resolve(null);
  const like = escapePostgrestValue(`%${q}%`);
  // The first opportunities read adds the miniature and the timing; if a deployment lacks one of those columns it repeats with the
  // basics, so a missing thumbnail never costs the answer.
  const readOpportunities = async () => {
    // Every word must be in the title, in any order ("model bali" finds "MODEL CALL — SANUR, BALI"), and the newest listings come first, so a
    // fresh post is among the few rows a short answer keeps rather than lost behind older matches.
    const words = q.split(/\s+/).filter(Boolean).slice(0, MAX_OPPORTUNITY_WORDS);
    const read = (columns: string) => {
      let query = supabase.from("opportunities").select(columns).eq("status", "active");
      for (const word of words) query = query.ilike("title", `%${word.replace(/[\\%_]/g, "\\$&")}%`);
      return query.order("created_at", { ascending: false }).limit(limits.opportunities);
    };
    const RICH = "id, title, type, compensation, location, image_url, application_deadline, created_at, skills";
    // Scouted listings also say so (claim_status, scouted_by); a deployment without those two columns repeats without them.
    const scouted = await read(`${RICH}, claim_status, scouted_by`);
    if (!scouted.error) return scouted;
    const rich = await read(RICH);
    if (!rich.error) return rich;
    return read("id, title, type, compensation, location");
  };
  const sources: Array<PromiseLike<unknown>> = [
    want.people ? searchScoutPeople(q, 0) : nothing,
    want.opportunities ? readOpportunities() : nothing,
    want.events
      ? supabase
          .from("creative_jams")
          .select("id, title, start_time, venue_name, cover_image_url")
          .eq("is_public", true)
          .gte("start_time", new Date().toISOString())
          .or(`title.ilike.${like},venue_name.ilike.${like}`)
          .order("start_time", { ascending: true })
          .limit(limits.events)
      : nothing,
    want.work ? supabase.from("credits").select("id, project_name, role, year, project_type, thumbnail_url").ilike("project_name", `%${q}%`).limit(limits.work * 3) : nothing,
  ];
  // Each source answers on its own clock: the rows that are ready are shown at once (onPartial) while the slower ones are still on their way.
  const settled: Array<PromiseSettledResult<unknown> | undefined> = [undefined, undefined, undefined, undefined];
  const assemble = (final: boolean): PublicSearchResults => {
    const [people, gigs, jams, credits] = settled;
    const gigRows = rowsOf<OpportunityRow>(gigs);
    const jamRows = rowsOf<JamRow>(jams);
    const peopleOk = people?.status === "fulfilled";
    const failed = [want.people && !peopleOk, want.opportunities && gigRows === null, want.events && jamRows === null].filter(Boolean).length;
    const asked = [want.people, want.opportunities, want.events].filter(Boolean).length;
    if (final && asked > 0 && failed === asked) throw people?.status === "rejected" ? people.reason : new Error("search failed");

    const peopleRows: PublicSearchResult[] = people?.status === "fulfilled" && people.value
      ? (people.value as Awaited<ReturnType<typeof searchScoutPeople>>).users.slice(0, limits.people).map((p) => {
          const why = whyPerson(q, { name: p.full_name, role: p.role, bio: p.bio, location: p.location });
          const evidence = snippetAround(p.bio, q);
          return {
            type: "creator" as const,
            id: p.user_id,
            title: p.full_name || "Kretopia user",
            subtitle: [p.role, p.location].filter(Boolean).join(" · "),
            avatar: p.avatar_url,
            thumbnail: p.avatar_url,
            why,
            detail: evidence && evidence !== why ? evidence : null,
          };
        })
      : [];
    const opportunities: PublicSearchResult[] = (gigRows ?? []).map((o) => {
      const timing = opportunityTiming(o.application_deadline, o.created_at);
      return {
        type: "gig" as const,
        id: o.id,
        title: o.title,
        subtitle: [o.type, o.compensation, o.location].filter(Boolean).join(" · "),
        thumbnail: o.image_url ?? null,
        // Only a listing an admin scouted and nobody has claimed yet; a member's own post also defaults to "unclaimed" and says nothing.
        detail: o.scouted_by && (o.claim_status ?? "unclaimed") === "unclaimed" ? "Scouted by Kretopia · not claimed yet" : null,
        why: whyOpportunity(q, { title: o.title, type: o.type, skills: o.skills, location: o.location }),
        timing: timing?.label ?? null,
        closed: timing?.closed ?? false,
      };
    });
    const events: PublicSearchResult[] = (jamRows ?? []).map((j) => ({
      type: "event" as const,
      id: j.id,
      title: j.title,
      subtitle: [j.start_time ? new Date(j.start_time).toLocaleDateString(undefined, { day: "numeric", month: "short" }) : null, j.venue_name].filter(Boolean).join(" · "),
      thumbnail: j.cover_image_url ?? null,
    }));
    // Work: one row per project name (a credit is one person's line on it), with the kind of project and how many credits carry it.
    const projects = new Map<string, { row: CreditRow; count: number }>();
    for (const c of rowsOf<CreditRow>(credits) ?? []) {
      const key = String(c.project_name ?? "").trim().toLowerCase();
      if (!key) continue;
      const seen = projects.get(key);
      if (seen) seen.count += 1;
      else projects.set(key, { row: c, count: 1 });
    }
    const work: PublicSearchResult[] = Array.from(projects.values()).slice(0, limits.work).map(({ row, count }) => ({
      type: "credit" as const,
      id: row.id,
      title: row.project_name ?? "",
      subtitle: [row.project_type, row.year].filter(Boolean).join(" · "),
      thumbnail: row.thumbnail_url ?? null,
      detail: `${count} ${count === 1 ? "credit" : "credits"} on Kretopia`,
    }));

    return { people: peopleRows, opportunities, work, events };
  };
  // (the answers are awaited only now, after assemble exists: each one that lands calls it, so a partial is never empty by accident)
  await Promise.all(sources.map((source, i) => Promise.resolve(source).then(
    (value): PromiseSettledResult<unknown> => ({ status: "fulfilled", value }),
    (reason): PromiseSettledResult<unknown> => ({ status: "rejected", reason }),
  ).then((outcome) => { settled[i] = outcome; if (onPartial) onPartial(assemble(false)); })));
  return assemble(true);
}


// ── Speed: what was just asked is answered at once ──────────────────────────────────────────────────────────────────────────────
// A short, bounded, public-only memory of the answers. Typing, backspacing and switching topics ask the same questions again and again; the
// answer to a question already asked (or on its way) is reused for 30 seconds, and the answer to All also serves any topic that asks for a part
// of it. Only public rows ever pass through here, so nothing private can be remembered.
const TTL_MS = 30_000;
const MAX_ENTRIES = 40;
interface Entry { at: number; want: PublicSearchSources; limits: PublicSearchLimits; result: Promise<PublicSearchResults>; done: PublicSearchResults | null }
const memory = new Map<string, Entry>();
const FAMILIES = ["people", "opportunities", "events", "work"] as const;

const norm = (q: string) => q.trim().toLowerCase();
const sameLimits = (a: PublicSearchLimits, b: PublicSearchLimits) => FAMILIES.every((f) => a[f] === b[f]);
const covers = (have: PublicSearchSources, need: PublicSearchSources) => FAMILIES.every((f) => !need[f] || have[f]);
const pick = (all: PublicSearchResults, need: PublicSearchSources): PublicSearchResults => ({
  people: need.people ? all.people : [],
  opportunities: need.opportunities ? all.opportunities : [],
  events: need.events ? all.events : [],
  work: need.work ? all.work : [],
});

function recall(q: string, want: PublicSearchSources, limits: PublicSearchLimits): { entry: Entry; exact: boolean } | null {
  const now = Date.now();
  for (const [key, e] of memory) if (now - e.at > TTL_MS) memory.delete(key);
  const key = norm(q);
  let partial: Entry | null = null;
  for (const [entryKey, e] of memory) {
    if (!sameLimits(e.limits, limits) || !entryKey.startsWith(`${key}\u0000`)) continue;
    if (FAMILIES.every((f) => e.want[f] === want[f])) return { entry: e, exact: true };
    if (!partial && covers(e.want, want)) partial = e;
  }
  return partial ? { entry: partial, exact: false } : null;
}

/** True when this question can be answered from memory right now (no network): the caller can skip its typing delay. */
export function hasCachedPublicSearch(q: string, want: PublicSearchSources, limits: PublicSearchLimits): boolean {
  const hit = recall(q, want, limits);
  return !!hit && hit.entry.done !== null;
}

/**
 * Asks the public sources the caller wants and returns their rows. It fails only when every source that was asked failed (a partial answer is
 * still an answer); work is a bonus source and its absence is never an error. `onPartial` receives the rows that are ready while slower
 * sources are still answering, so the first result is as early as the fastest source.
 */
export function fetchPublicSearch(q: string, want: PublicSearchSources, limits: PublicSearchLimits, onPartial?: (partial: PublicSearchResults) => void): Promise<PublicSearchResults> {
  const hit = recall(q, want, limits);
  if (hit) {
    const { entry, exact } = hit;
    if (entry.done) { const out = exact ? entry.done : pick(entry.done, want); onPartial?.(out); return Promise.resolve(out); }
    return entry.result.then((all) => (exact ? all : pick(all, want)));
  }
  const key = `${norm(q)}\u0000${FAMILIES.map((f) => (want[f] ? 1 : 0)).join("")}\u0000${FAMILIES.map((f) => limits[f]).join(",")}`;
  const entry: Entry = { at: Date.now(), want, limits, done: null, result: undefined as unknown as Promise<PublicSearchResults> };
  entry.result = fetchPublicSearchFresh(q, want, limits, onPartial).then(
    (result) => { entry.done = result; return result; },
    (error) => { memory.delete(key); throw error; },
  );
  if (memory.size >= MAX_ENTRIES) memory.delete(memory.keys().next().value ?? "");
  memory.set(key, entry);
  return entry.result;
}

/** Test seam: forget everything. */
export function clearPublicSearchMemory(): void {
  memory.clear();
}
