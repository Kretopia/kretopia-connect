import { ROUTES } from "@/lib/routes";

// Which view of the one Stages component a URL asks for, and where the old /circle (now /stages) tab links land.
// Every route that used to be its own page (/circle, /soundstages, a curated stage, the speed nights, the event
// backstage) still exists and still resolves here, so no saved or shared link stops working.

export type StagesView = "sound" | "curated" | "speed" | "speed-session" | "speed-recap" | "backstage" | "review";

export function stagesViewFor(pathname: string): StagesView {
  if (pathname === `${ROUTES.stages}/backstage` || pathname.startsWith(`${ROUTES.stages}/backstage/`)) return "backstage";
  if (/^\/stages\/speed\/[^/]+\/recap\/?$/.test(pathname)) return "speed-recap";
  if (/^\/stages\/speed\/[^/]+\/?$/.test(pathname)) return "speed-session";
  if (pathname === `${ROUTES.stages}/speed` || pathname === `${ROUTES.stages}/speed/`) return "speed";
  // The host's private audition review of a curated stage (/stages/stage/:id/review).
  if (/^\/stages\/stage\/[^/]+\/review\/?$/.test(pathname)) return "review";
  if (pathname.startsWith(`${ROUTES.stages}/stage/`)) return "curated";
  return "sound";
}

/**
 * /circle used to switch between Stages, Match, Browse and Network. Match and Browse are now the two views of
 * Match's own "Browse" tab (lib/matchSections.ts) and the accepted-connections list is a view of its "Connected"
 * tab, so those three values hand over to /match with every other query parameter kept (a shared ?join= or a
 * welcome handoff must not be lost). Any other value stays on Stages.
 */
export function legacyTabTarget(search: string): string | null {
  const params = new URLSearchParams(search);
  const tab = params.get("tab");
  const welcome = params.get("welcome") === "match";
  const target = tab === "match" || welcome ? "discover" : tab === "browse" ? "browse" : tab === "network" ? "connected" : null;
  if (!target) return null;
  const next = new URLSearchParams(params);
  next.set("tab", target);
  // "browse" meant the grid here, never the deck: say so explicitly, since Match's Browse tab now defaults to
  // its Deck view (matchTabFromParams) when no view is given.
  if (target === "browse") next.set("view", "grid");
  return `/match?${next.toString()}`;
}
