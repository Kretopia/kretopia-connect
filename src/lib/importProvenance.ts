// Where each value in the onboarding review came from, in words that never overstate it (docs/product/ONBOARDING_V2.md §3).
// Three kinds are kept apart and none of them is "verified": verification is a separate record (a Co-Sign, an evidence
// check) that onboarding cannot create.
//
//   self        the person typed or chose it  → no note on the field (absent entry)
//   public      read from a public page they gave us  → "From <site>. Check it."
//   suggested   proposed by Kreto from public sources or their own details  → "Suggested. Check it."

export type ReviewField = "full_name" | "role" | "bio" | "location" | "skills";
export type Origin = "public" | "suggested";
export type Confidence = "high" | "medium" | "low";

export interface Provenance {
  origin: Origin;
  /** Page the value was read from, for `public`. */
  sourceUrl?: string;
  confidence?: Confidence;
}

export type ProvenanceMap = Partial<Record<ReviewField, Provenance>>;

export function hostOf(url: string | undefined): string | null {
  if (!url) return null;
  try { return new URL(url).hostname.replace(/^www\./, ""); } catch { return null; }
}

/** The short note under a field. Never claims verification; always says what to do. */
export function provenanceNote(p: Provenance): string {
  if (p.origin === "suggested") return "Suggested by Kreto. Check it before you keep it.";
  const host = hostOf(p.sourceUrl);
  const from = host ? `From ${host}` : "From the page you gave us";
  return p.confidence === "low" ? `${from}, unsure. Check it.` : `${from}. Check it.`;
}

export const PROVENANCE_LEGEND =
  "What you write is yours. What we read from a public page or suggest is marked, and stays a draft until you keep it. Nothing here is verified.";

/** A value the person changed or removed is theirs again: drop its note. */
export function withoutProvenance(map: ProvenanceMap, field: ReviewField): ProvenanceMap {
  if (!(field in map)) return map;
  const next = { ...map };
  delete next[field];
  return next;
}

/** Notes for the values the link import filled, from the function's per-field report. */
export function provenanceFromImport(
  filled: ReviewField[],
  report: Record<string, { confidence?: Confidence } | undefined> | undefined,
  sourceUrl: string | undefined,
): ProvenanceMap {
  const out: ProvenanceMap = {};
  for (const f of filled) out[f] = { origin: "public", sourceUrl, confidence: report?.[f]?.confidence };
  return out;
}

export interface DiscoveredCredit {
  project_name: string;
  role?: string;
  project_type?: string;
  year?: number | null;
  source?: string;
  source_url?: string;
}

/** One line under an imported credit. Selecting it means "I did this", not "this is verified". */
export function creditNote(c: DiscoveredCredit): string {
  const host = hostOf(c.source_url);
  return `${host ? `From ${host}` : "Read from your page"}. Keep it only if you did this work.`;
}
