import { redirectTarget } from "@/lib/redirectTarget";

/**
 * The one place that names the app's feature paths. Each path carries its own feature's name: Studio is /studio, KrePay is /krepay, Stages is
 * /stages, Events is /events. Everything that links to one of them (navigation, emails, Stripe return URLs, notifications) builds the path from here.
 *
 * Old addresses (/desk, /thrivepay, /circle, /meetup, ...) are NOT stored anywhere new: they live only in LEGACY_REDIRECTS below, which the app
 * resolves at runtime. Shared links, printed QR codes, emails and notification rows that still carry an old path keep working indefinitely, and
 * no stored row is rewritten. A guard test (routes.guard.test.ts) fails if an old literal reappears anywhere else.
 *
 * supabase/functions/_shared/routes.ts mirrors the CONSTANTS (edge functions cannot import from src); routes.parity.test.ts keeps them equal.
 */
export const ROUTES = {
  studio: "/studio",
  krepay: "/krepay",
  stages: "/stages",
  events: "/events",
  /** The shared single-event page (QR codes, share links, tickets). Singular on purpose: it never changes. */
  event: "/event",
  crew: "/crew",
  crews: "/crews",
  profile: "/profile",
  match: "/match",
  scout: "/scout",
  kreto: "/kreto",
  messages: "/messages",
  clients: "/clients",
  talentManager: "/talent-manager",
  /** The talent's side of Manager Mode v2 (flagged): their representation, and /representation/:token to accept an invitation. */
  representation: "/representation",
} as const;

/** Builders for the paths that take an id, so no caller writes the shape by hand. */
export const routePath = {
  studioProject: (id: string, tab?: string) => `${ROUTES.studio}/${id}${tab ? `?tab=${encodeURIComponent(tab)}` : ""}`,
  stage: (id: string) => `${ROUTES.stages}/stage/${id}`,
  speedSession: (id: string) => `${ROUTES.stages}/speed/${id}`,
  backstage: () => `${ROUTES.stages}/backstage`,
  event: (id: string) => `${ROUTES.event}/${id}`,
  crew: (id: string) => `${ROUTES.crew}/${id}`,
  /** One group conversation (an event's chat included). */
  groupChat: (id: string) => `${ROUTES.messages}?group=${id}`,
  crewChat: (id: string) => `${ROUTES.crew}/${id}/chat`,
} as const;

export interface LegacyRule {
  /** Old path pattern: `:name` matches one segment, a trailing `*` matches the rest. */
  from: string;
  /** New path (may carry a query, merged with the visitor's own). `:name` and `*` are filled from `from`. */
  to: string;
}

/**
 * Every retired address, in the order they are tried (first match wins; specific before general). Old links redirect with the rest of the path, the query string and the hash kept.
 * `/circle/:id` is a legacy CREW link (invite emails still carry it), so it goes to /crew, never to Stages.
 */
export const LEGACY_REDIRECTS: readonly LegacyRule[] = [
  // Studio (was /desk)
  { from: "/desk/projects", to: "/studio" },
  { from: "/desk", to: "/studio" },
  { from: "/desk/*", to: "/studio/*" },
  // KrePay (was /thrivepay, and the wallet/accounting aliases)
  { from: "/thrivepay", to: "/krepay" },
  { from: "/thrivepay/*", to: "/krepay/*" },
  { from: "/wallet", to: "/krepay" },
  { from: "/purchases", to: "/krepay" },
  { from: "/accounting", to: "/krepay?tab=earnings" },
  { from: "/thrivemoney", to: "/krepay?tab=earnings" },
  // Stages (was /circle, /soundstages, /events/backstage). Static segments before the crew id.
  { from: "/circle", to: "/stages" },
  { from: "/circle/speed", to: "/stages/speed" },
  { from: "/circle/speed/*", to: "/stages/speed/*" },
  { from: "/circle/stage", to: "/stages" },
  { from: "/circle/stage/*", to: "/stages/stage/*" },
  { from: "/circle/:id/chat", to: "/crew/:id/chat" },
  { from: "/circle/:id", to: "/crew/:id" },
  { from: "/soundstages", to: "/stages" },
  { from: "/sound-stages", to: "/stages" },
  { from: "/agent", to: "/stages" },
  { from: "/thrive-ai", to: "/stages" },
  { from: "/events/backstage", to: "/stages/backstage" },
  { from: "/events/backstage/*", to: "/stages/backstage/*" },
  // Events (was /meetup). /events/:id was linked by older code but never existed: the shared page is /event/:id.
  { from: "/meetup", to: "/events" },
  { from: "/meetups", to: "/events" },
  { from: "/meetup/*", to: "/events/*" },
  { from: "/events/:id", to: "/event/:id" },
  // Addresses older code linked to but that never had a page. Stored notifications and shared links still carry them.
  { from: "/projects", to: "/studio" },
  { from: "/projects/new", to: "/studio/new-room" },
  { from: "/projects/:id", to: "/studio/:id" },
  { from: "/project/:id", to: "/studio/:id" },
  { from: "/gigs", to: "/opportunities" },
  { from: "/gigs/new", to: "/post-opportunity" },
  { from: "/gigs/:id", to: "/opportunity/:id" },
  { from: "/u/:id", to: "/:id" }, // a username or a user id: /:username resolves both
];

/** Paths that belong to the new /events feature and must never be treated as an event id by the `/events/:id` rule. */
const EVENTS_STATIC = new Set(["manage"]);

const segments = (p: string) => p.split("/").filter(Boolean);

function match(pattern: string, pathname: string): Record<string, string> | null {
  const pat = segments(pattern);
  const got = segments(pathname);
  const params: Record<string, string> = {};
  for (let i = 0; i < pat.length; i++) {
    const p = pat[i];
    if (p === "*") {
      if (got.length <= i) return null;
      params["*"] = got.slice(i).join("/");
      return params;
    }
    if (got[i] === undefined) return null;
    if (p.startsWith(":")) params[p.slice(1)] = got[i];
    else if (p !== got[i]) return null;
  }
  return got.length === pat.length ? params : null;
}

const fill = (to: string, params: Record<string, string>) => to.replace(/:([a-z]+)|\*/g, (m, name) => (name ? params[name] : params["*"]) ?? "");

/** Where an old path now lives, or null when the path is not a retired address. Keeps the query string and hash (see redirectTarget). */
export function resolveLegacyPath(pathname: string, search = "", hash = ""): { pathname: string; search: string; hash: string } | null {
  const path = pathname.length > 1 ? pathname.replace(/\/+$/, "") : pathname;
  const [root, second] = segments(path);
  if (root === "events" && second && EVENTS_STATIC.has(second)) return null;
  for (const rule of LEGACY_REDIRECTS) {
    const params = match(rule.from, path);
    if (params) return redirectTarget(fill(rule.to, params), search, hash);
  }
  return null;
}

/** The route patterns the app mounts a legacy redirector on (one per distinct old root, with its splat). Derived, so the map stays the single source. */
export const LEGACY_ROUTE_PATTERNS: readonly string[] = Array.from(
  new Set(
    LEGACY_REDIRECTS.map((r) => {
      const [root] = segments(r.from);
      return root;
    }),
  ),
).flatMap((root) => (root === "events" ? ["/events/backstage", "/events/backstage/*", "/events/:id"] : [`/${root}`, `/${root}/*`]));

/** Old first segments that a creator handle (/:username) must never take: they stay reserved forever (see lib/username.ts). */
export const LEGACY_ROOTS: readonly string[] = ["desk", "thrivepay", "circle", "meetup", "meetups", "soundstages", "wallet", "purchases", "accounting", "thrivemoney"];

/**
 * A stored or incoming internal link, rewritten to today's path (query and hash kept), for code that COMPARES a link (notification rows, push
 * payloads, action URLs written before the renames). Navigating to an old link needs no rewrite: the runtime redirect handles it. Anything that is
 * not an internal path (or not retired) comes back unchanged.
 */
export function canonicalPath(link: string | null | undefined): string {
  if (!link || !link.startsWith("/") || link.startsWith("//")) return link ?? "";
  const url = new URL(link, "https://redirect.invalid");
  const next = resolveLegacyPath(url.pathname, url.search, url.hash);
  return next ? `${next.pathname}${next.search}${next.hash}` : link;
}

/** Renamed roots, new to old, for the few places that FILTER stored rows by link (a database `in (...)` cannot follow a redirect). */
const RENAMED_ROOTS: readonly (readonly [string, string])[] = [["/studio", "/desk"], ["/krepay", "/thrivepay"], ["/stages", "/circle"], ["/events", "/meetup"]];

/** The link as written today plus the older forms stored rows may carry, for a query on stored links. */
export function linkForms(link: string): string[] {
  const forms = [link];
  for (const [now, before] of RENAMED_ROOTS) {
    if (link === now || link.startsWith(`${now}/`) || link.startsWith(`${now}?`)) forms.push(before + link.slice(now.length));
  }
  return forms;
}
