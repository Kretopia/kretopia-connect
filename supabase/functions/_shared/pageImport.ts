// Reading a person's public page for onboarding, without inventing anything.
//
// Pure functions (no Deno, no network) so the same code is unit-tested in the app's test runner. The edge function
// `import-profile-url` does the fetching; this file decides what a fetched page is and what may be taken from it.
//
// Rules, from docs/product/ONBOARDING_V2.md §5:
//  - structured data first (JSON-LD, then OpenGraph/meta), readable text last; every value carries where it came from;
//  - a login wall or an empty shell yields NO profile, never a guess;
//  - a model may only normalise what the page says: its output is dropped unless the page contains it (isGrounded).

export type ImportOutcome = "ok" | "partial" | "login_wall" | "blocked" | "not_found" | "timeout" | "empty" | "invalid_url";
export type Confidence = "high" | "medium" | "low";
export type Strategy = "json-ld" | "meta" | "text" | "model";

export interface FieldValue<T = string> {
  value: T;
  strategy: Strategy;
  confidence: Confidence;
}

export interface ExtractedPage {
  title: string;
  meta: Record<string, string>;
  person: PersonLd | null;
  /** The main readable text, navigation and footers removed, capped. */
  text: string;
}

export interface PersonLd {
  name?: string;
  jobTitle?: string;
  description?: string;
  image?: string;
  location?: string;
  knowsAbout: string[];
  sameAs: string[];
}

export interface ProfileFields {
  full_name?: FieldValue;
  role?: FieldValue;
  bio?: FieldValue;
  location?: FieldValue;
  avatar_url?: FieldValue;
  skills?: FieldValue<string[]>;
}

const TEXT_CAP = 6000;
const HTML_CAP = 1_500_000;

// ── URL typed by a person ───────────────────────────────────────────────────────────────────────────────────────
/** "janedoe.com" → "https://janedoe.com/". Returns null when it cannot be a web address. */
export function normalizeUserUrl(raw: unknown): string | null {
  if (typeof raw !== "string") return null;
  let value = raw.trim();
  if (!value || /\s/.test(value) || value.length > 2048) return null;
  if (!/^[a-z][a-z0-9+.-]*:\/\//i.test(value)) {
    if (/^[a-z][a-z0-9+.-]*:/i.test(value) && !/^[^/]*\.[^/]*:\d/.test(value)) return null; // mailto:, javascript:, …
    value = `https://${value.replace(/^\/\//, "")}`;
  }
  try {
    const u = new URL(value);
    if (u.protocol !== "https:" && u.protocol !== "http:") return null;
    if (!u.hostname.includes(".")) return null;
    return u.toString();
  } catch {
    return null;
  }
}

// ── HTML helpers ────────────────────────────────────────────────────────────────────────────────────────────────
const ENTITIES: Record<string, string> = { amp: "&", lt: "<", gt: ">", quot: '"', apos: "'", nbsp: " ", middot: "·", ndash: "–", mdash: "—", rsquo: "’", lsquo: "‘" };

export function decodeEntities(s: string): string {
  return s
    .replace(/&#x([0-9a-f]+);/gi, (_, h) => safeCodePoint(parseInt(h, 16)))
    .replace(/&#(\d+);/g, (_, d) => safeCodePoint(parseInt(d, 10)))
    .replace(/&([a-z]+);/gi, (m, n) => ENTITIES[n.toLowerCase()] ?? m);
}

function safeCodePoint(n: number): string {
  try { return n > 0 && n < 0x110000 ? String.fromCodePoint(n) : ""; } catch { return ""; }
}

const clean = (s: string) => decodeEntities(s).replace(/\s+/g, " ").trim();

function metaTags(html: string): Record<string, string> {
  const out: Record<string, string> = {};
  for (const m of html.matchAll(/<meta\b[^>]*>/gi)) {
    const tag = m[0];
    const key = /\b(?:property|name)\s*=\s*(?:"([^"]*)"|'([^']*)')/i.exec(tag);
    const content = /\bcontent\s*=\s*(?:"([^"]*)"|'([^']*)')/i.exec(tag);
    if (!key || !content) continue;
    const k = (key[1] ?? key[2]).toLowerCase();
    const v = clean(content[1] ?? content[2] ?? "");
    if (v && !(k in out)) out[k] = v;
  }
  return out;
}

function firstString(v: unknown): string | undefined {
  if (typeof v === "string") return clean(v) || undefined;
  if (Array.isArray(v)) return firstString(v[0]);
  if (v && typeof v === "object") {
    const o = v as Record<string, unknown>;
    return firstString(o.url ?? o.name ?? o["@id"] ?? o.contentUrl);
  }
  return undefined;
}

function strings(v: unknown): string[] {
  const list = Array.isArray(v) ? v : v == null ? [] : [v];
  return list.map((x) => firstString(x)).filter((x): x is string => !!x);
}

function typeOf(node: Record<string, unknown>): string[] {
  const t = node["@type"];
  return (Array.isArray(t) ? t : [t]).filter((x): x is string => typeof x === "string");
}

function flattenLd(node: unknown, out: Record<string, unknown>[] = [], depth = 0): Record<string, unknown>[] {
  if (depth > 4 || !node) return out;
  if (Array.isArray(node)) { node.forEach((n) => flattenLd(n, out, depth + 1)); return out; }
  if (typeof node !== "object") return out;
  const o = node as Record<string, unknown>;
  out.push(o);
  if (o["@graph"]) flattenLd(o["@graph"], out, depth + 1);
  if (o.mainEntity) flattenLd(o.mainEntity, out, depth + 1);
  return out;
}

export function extractPersonLd(html: string): PersonLd | null {
  const nodes: Record<string, unknown>[] = [];
  for (const m of html.matchAll(/<script\b[^>]*type\s*=\s*["']application\/ld\+json["'][^>]*>([\s\S]*?)<\/script>/gi)) {
    try { flattenLd(JSON.parse(m[1]), nodes); } catch { /* malformed block: skip it */ }
  }
  // A Person node on the page itself or as a ProfilePage's main entity. An Article's author is NOT taken: that is the
  // writer of one post (LinkedIn's wall carries one), not necessarily the person whose page this is.
  const person = nodes.find((n) => typeOf(n).includes("Person") && firstString(n.name));
  if (!person) return null;
  const addr = person.homeLocation ?? person.address;
  let location: string | undefined;
  if (addr && typeof addr === "object") {
    const a = addr as Record<string, unknown>;
    location = [firstString(a.addressLocality), firstString(a.addressRegion), firstString(a.addressCountry)].filter(Boolean).join(", ") || firstString(a.name);
  } else location = firstString(addr);
  return {
    name: firstString(person.name),
    // Several titles (every position a person has held) is not "their role": leave it to the page headline.
    jobTitle: Array.isArray(person.jobTitle) && person.jobTitle.length > 1 ? undefined : firstString(person.jobTitle),
    description: firstString(person.description),
    image: firstString(person.image),
    location,
    knowsAbout: strings(person.knowsAbout).slice(0, 12),
    sameAs: strings(person.sameAs).slice(0, 12),
  };
}

/** Main readable text: boilerplate removed, `<main>`/`<article>` preferred. Never includes script or style. */
export function readableText(html: string): string {
  let h = html.slice(0, HTML_CAP)
    .replace(/<!--[\s\S]*?-->/g, " ")
    .replace(/<(script|style|noscript|svg|template|iframe|nav|header|footer|aside|form|dialog)\b[\s\S]*?<\/\1>/gi, " ");
  const main = /<(main|article)\b[^>]*>([\s\S]*?)<\/\1>/i.exec(h);
  if (main && main[2].replace(/<[^>]+>/g, "").trim().length > 200) h = main[2];
  const text = h.replace(/<(br|\/p|\/div|\/li|\/h[1-6])\b[^>]*>/gi, "\n").replace(/<[^>]+>/g, " ");
  return decodeEntities(text).replace(/[ \t\f\v]+/g, " ").replace(/\s*\n\s*/g, "\n").trim().slice(0, TEXT_CAP);
}

export function extractPage(html: string): ExtractedPage {
  const capped = html.slice(0, HTML_CAP);
  const title = clean((/<title[^>]*>([\s\S]*?)<\/title>/i.exec(capped)?.[1] ?? ""));
  return { title, meta: metaTags(capped), person: extractPersonLd(capped), text: readableText(capped) };
}

// ── Login walls and empty shells ────────────────────────────────────────────────────────────────────────────────
const LOGIN_PATH = /\/(?:accounts\/login|login|log-in|signin|sign-in|sign_in|authwall|checkpoint|uas\/login|i\/flow\/login)(?:[/?#]|$)/i;
const LOGIN_TITLE = /^\s*(?:log ?in|sign ?in|sign up|join)\b/i;

/** True when the page that came back is a sign-in page rather than the profile that was asked for. */
export function isLoginWall(finalUrl: string, page: ExtractedPage, requestedUrl?: string): boolean {
  let path = "";
  try { path = new URL(finalUrl).pathname + new URL(finalUrl).search; } catch { /* keep empty */ }
  if (LOGIN_PATH.test(path) && !(requestedUrl && LOGIN_PATH.test(requestedUrl))) return true;
  if (LOGIN_TITLE.test(page.title) || LOGIN_TITLE.test(page.meta["og:title"] ?? "")) return true;
  const head = page.text.slice(0, 700).toLowerCase();
  const asksForCredentials = /(sign in|log in)/.test(head) && /password/.test(head);
  const viewFull = /sign in to view|log in to see|join to view|sign in to continue|you must be logged in/.test(head);
  return asksForCredentials || viewFull;
}

const GENERIC_SITE_TITLES = /^(?:login|log in|sign in|sign up|just a moment|attention required|access denied|403 forbidden|404|page not found|not found|error)\b/i;

// ── Candidates from structured data ─────────────────────────────────────────────────────────────────────────────
/** "Bill Gates - Chair, Gates Foundation | LinkedIn" → name and headline. Only for hosts known to use this shape. */
function splitTitle(title: string, host: string): { name?: string; role?: string } {
  if (!/(^|\.)linkedin\.com$/.test(host)) return {};
  const t = title.replace(/\s*[|·]\s*LinkedIn\s*$/i, "");
  const i = t.indexOf(" - ");
  if (i < 2) return { name: t.trim() || undefined };
  return { name: t.slice(0, i).trim(), role: t.slice(i + 3).trim() || undefined };
}

export function candidatesFromStructure(page: ExtractedPage, finalUrl: string): ProfileFields {
  const out: ProfileFields = {};
  const put = <K extends keyof ProfileFields>(k: K, value: string | undefined, strategy: Strategy, confidence: Confidence) => {
    if (value && !out[k]) (out as Record<string, unknown>)[k] = { value, strategy, confidence };
  };
  let host = "";
  try { host = new URL(finalUrl).hostname.toLowerCase(); } catch { /* ignore */ }
  const p = page.person;
  if (p) {
    put("full_name", p.name, "json-ld", "high");
    put("role", p.jobTitle, "json-ld", "high");
    put("bio", p.description, "json-ld", "high");
    put("location", p.location, "json-ld", "high");
    put("avatar_url", p.image, "json-ld", "high");
    if (p.knowsAbout.length) out.skills = { value: p.knowsAbout, strategy: "json-ld", confidence: "high" };
  }
  const ogTitle = page.meta["og:title"] ?? "";
  const usableTitle = ogTitle && !GENERIC_SITE_TITLES.test(ogTitle) ? ogTitle : "";
  const split = usableTitle ? splitTitle(usableTitle, host) : {};
  put("full_name", split.name, "meta", "medium");
  put("role", split.role, "meta", "medium");
  const desc = page.meta["og:description"] ?? page.meta["description"] ?? page.meta["twitter:description"];
  if (desc && !GENERIC_SITE_TITLES.test(desc) && !/^welcome back to/i.test(desc)) put("bio", desc, "meta", "medium");
  put("avatar_url", page.meta["og:image"], "meta", "low");
  return out;
}

// ── Grounding: nothing the page does not say ────────────────────────────────────────────────────────────────────
const norm = (s: string) => s.toLowerCase().normalize("NFKD").replace(/[̀-ͯ]/g, "").replace(/[^a-z0-9\s]/g, " ").replace(/\s+/g, " ").trim();

/** True when the page text contains the value, or (for longer values) most of its words. */
export function isGrounded(value: unknown, haystack: string): boolean {
  if (typeof value !== "string") return false;
  const v = norm(value);
  if (v.length < 2) return false;
  const h = norm(haystack);
  if (h.includes(v)) return true;
  const words = v.split(" ").filter((w) => w.length >= 3);
  if (words.length < 3) return false; // short values must match exactly
  const present = words.filter((w) => h.includes(w)).length;
  return present / words.length >= 0.85;
}

export interface CreditCandidate { project_name: string; role: string; project_type: string; year: number | null }

const CREDIT_TYPES = new Set(["film", "music", "tv", "commercial", "theater", "podcast", "other"]);

/** Keep only what the page supports; cap and normalise. */
export function groundModelProfile(raw: unknown, haystack: string): { fields: ProfileFields; credits: CreditCandidate[] } {
  const fields: ProfileFields = {};
  const credits: CreditCandidate[] = [];
  if (!raw || typeof raw !== "object") return { fields, credits };
  const o = raw as Record<string, unknown>;
  const keep = (k: "full_name" | "role" | "bio" | "location") => {
    const v = typeof o[k] === "string" ? (o[k] as string).trim() : "";
    if (v && v.length <= (k === "bio" ? 600 : 120) && isGrounded(v, haystack)) fields[k] = { value: v, strategy: "model", confidence: "medium" };
  };
  (["full_name", "role", "bio", "location"] as const).forEach(keep);
  if (Array.isArray(o.skills)) {
    const skills = [...new Set(o.skills.filter((s): s is string => typeof s === "string").map((s) => s.trim()).filter((s) => s && s.length <= 40 && isGrounded(s, haystack)))].slice(0, 10);
    if (skills.length) fields.skills = { value: skills, strategy: "model", confidence: "medium" };
  }
  if (Array.isArray(o.credits)) {
    const thisYear = new Date().getFullYear();
    for (const c of o.credits) {
      if (!c || typeof c !== "object") continue;
      const cc = c as Record<string, unknown>;
      const name = typeof cc.project_name === "string" ? cc.project_name.trim() : "";
      if (!name || name.length > 140 || !isGrounded(name, haystack)) continue;
      const role = typeof cc.role === "string" && isGrounded(cc.role, haystack) ? cc.role.trim().slice(0, 80) : "";
      const yearNum = Number(cc.year);
      const year = Number.isInteger(yearNum) && yearNum >= 1900 && yearNum <= thisYear + 1 && haystack.includes(String(yearNum)) ? yearNum : null;
      const type = typeof cc.project_type === "string" && CREDIT_TYPES.has(cc.project_type) ? cc.project_type : "other";
      credits.push({ project_name: name, role, project_type: type, year });
      if (credits.length >= 8) break;
    }
  }
  return { fields, credits };
}

// ── Final outcome ───────────────────────────────────────────────────────────────────────────────────────────────
export function outcomeFor(fields: ProfileFields, credits: CreditCandidate[], behindLoginWall = false): ImportOutcome {
  const got = (Object.keys(fields) as (keyof ProfileFields)[]).length + credits.length;
  if (got === 0) return "empty";
  if (behindLoginWall) return "partial"; // a name and headline from behind a wall are never a complete import
  return fields.full_name && (fields.role || fields.bio || credits.length) ? "ok" : "partial";
}

/** HTTP status → outcome, before any parsing. */
export function outcomeForStatus(status: number): ImportOutcome | null {
  if (status === 401 || status === 403 || status === 429 || status === 999 || status === 451) return "blocked";
  if (status === 404 || status === 410) return "not_found";
  if (status === 408 || status === 504) return "timeout";
  return null;
}

/** Outcome → the code `src/lib/importFailure.ts` words for people. */
export function failureCodeFor(outcome: ImportOutcome): "login_wall" | "unsupported" | "unreachable" | "timeout" | "invalid_url" | null {
  switch (outcome) {
    case "login_wall": return "login_wall";
    case "blocked": return "unsupported";
    case "not_found":
    case "empty": return "unreachable";
    case "timeout": return "timeout";
    case "invalid_url": return "invalid_url";
    default: return null;
  }
}

// ── One call for the edge function ──────────────────────────────────────────────────────────────────────────────
export interface PageAssessment {
  page: ExtractedPage;
  wall: boolean;
  /** Fields taken from structure. Under a login wall: at most the name and headline the site itself publishes. */
  fields: ProfileFields;
  /** Whether readable text is worth sending to a model: enough of it, and not a wall. */
  textUsable: boolean;
}

export function assessPage(html: string, finalUrl: string, requestedUrl?: string): PageAssessment {
  const page = extractPage(html);
  const wall = isLoginWall(finalUrl, page, requestedUrl);
  let fields: ProfileFields = {};
  if (!wall) {
    fields = candidatesFromStructure(page, finalUrl);
  } else {
    let path = "";
    try { path = new URL(finalUrl).pathname; } catch { /* ignore */ }
    const sentToLogin = LOGIN_PATH.test(path) || LOGIN_TITLE.test(page.title) || LOGIN_TITLE.test(page.meta["og:title"] ?? "");
    if (!sentToLogin) {
      const all = candidatesFromStructure(page, finalUrl);
      if (all.full_name) fields.full_name = all.full_name;
      if (all.role) fields.role = all.role;
    }
  }
  return { page, wall, fields, textUsable: !wall && page.text.length >= 200 };
}
