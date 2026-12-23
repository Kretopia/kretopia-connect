import { ROUTES } from "@/lib/routes";
import { useEffect } from "react";

/**
 * Route prefetching: when the user hovers, focuses or touches an internal
 * link, we start downloading that page's lazy chunk immediately. By the time
 * the click lands, the module is already in the browser cache and React's
 * lazy() resolves without a network wait — navigation feels instant.
 *
 * The map mirrors the lazy() imports in App.tsx. Each entry is matched by
 * longest pathname prefix; "/" is exact-only so it doesn't swallow everything.
 */
const ROUTE_IMPORTS: Array<[string, () => Promise<unknown>]> = [
  ["/landing", () => import("../pages/Welcome")],
  ["/auth", () => import("../pages/Auth")],
  ["/match", () => import("../pages/Match")],
  // Scout lives inside Opportunities now. It must be listed on its own: the longest prefix wins, so "/opportunities" below would otherwise
  // warm the feed's chunk for a link to Scout. "/scout" is its old address; a link to it redirects to the same page.
  ["/opportunities/scout", () => import("../pages/Scout")],
  ["/scout", () => import("../pages/Scout")],
  ["/representation", () => import("../pages/Representation")],
  ["/perks", () => import("../pages/PerksTab")],
  ["/manage/bookings", () => import("../pages/ManageBookings")],
  ["/creative-circle", () => import("../pages/CreativeCircle")],
  // Founding Circle is a status inside Creative Circle; its old address redirects there.
  ["/founding-member", () => import("../pages/CreativeCircle")],
  ["/messages", () => import("../pages/Messages")],
  ["/notifications", () => import("../pages/Notifications")],
  ["/passport", () => import("../pages/Match")],
  ["/profile", () => import("../pages/Profile")],
  ["/credits", () => import("../pages/CreditsDashboard")],
  [ROUTES.studio, () => import("../pages/WorkHome")],
  ["/circles", () => import("../pages/Circles")],
  [ROUTES.stages, () => import("../pages/Stages")],
  ["/crews", () => import("../pages/Circles")],
  ["/opportunities", () => import("../pages/Opportunities")],
  ["/settings", () => import("../pages/Settings")],
  ["/search", () => import("../pages/SearchPage")],
  ["/billing/checkout", () => import("../pages/BillingCheckout")],
  ["/see-awards/claim", () => import("../pages/SeeAwardsClaim")],
  ["/see-awards", () => import("../pages/SeeAwards")],
  // Private-first credits: dormant, routed only while the switch in config/privateFirstCredits.ts is on.
  ["/private-work", () => import("../pages/PrivateWorkPreview")],
  ["/shared-work", () => import("../pages/SharedWorkPreview")],
  ["/discover", () => import("../pages/Discover")],
  ["/listing", () => import("../pages/ExternalListing")],
  ["/claim-listing", () => import("../pages/ClaimListing")],
  ["/admin/external", () => import("../pages/AdminExternal")],
  ["/admin/founding-circle", () => import("../pages/AdminFoundingCircle")],
  ["/founding-circle/apply", () => import("../pages/FoundingCircleApply")],
  ["/founding-circle/status", () => import("../pages/FoundingCircleStatus")],
  ["/founding-circle/invitation", () => import("../pages/FoundingCircleInvitation")],
  ["/founding-circle", () => import("../pages/FoundingCircle")],
  ["/nearby", () => import("../pages/NearbyCreators")],
  [ROUTES.krepay, () => import("../pages/ThrivePay")],
  ["/wallet", () => import("../pages/ThrivePay")],
  ["/about", () => import("../pages/About")],
  ["/magazine", () => import("../pages/Magazine")],
  [ROUTES.events, () => import("../pages/Meetup")],
  ["/shortlists", () => import("../pages/Shortlists")],
  ["/clients", () => import("../pages/Clients")],
  ["/subscription", () => import("../pages/Subscription")],
  ["/recordings", () => import("../pages/Recordings")],
  ["/onboarding", () => import("../pages/Onboarding")],
  // Pages reached from in-app links that were missing here: the longest prefix wins, so a detail path ends in "/" or has its own entry.
  ["/opportunity/", () => import("../pages/OpportunityDetail")],
  ["/post-opportunity", () => import("../pages/PostOpportunity")],
  ["/manage-opportunities", () => import("../pages/ManageOpportunities")],
  ["/opportunity-dashboard", () => import("../pages/OpportunityDashboard")],
  ["/kreto", () => import("../pages/KretoTab")],
  ["/inbox", () => import("../pages/Inbox")],
  ["/fund", () => import("../pages/Fund")],
  ["/fund/new", () => import("../pages/FundNew")],
  ["/fund/manage", () => import("../pages/FundManage")],
  ["/fund/", () => import("../pages/FundCampaign")],
  ["/event/", () => import("../pages/EventPage")],
  ["/events/manage", () => import("../pages/MeetupManage")],
  ["/talent-manager", () => import("../pages/TalentManager")],
  ["/talent-finder", () => import("../pages/TalentFinder")],
  ["/manage", () => import("../pages/ManageHub")],
  ["/magazine/", () => import("../pages/MagazineArticlePage")],
  ["/credits/project/", () => import("../pages/ICDBProjectPage")],
  ["/crew/", () => import("../pages/CircleDetail")],
  ["/brand-vault", () => import("../pages/BrandVault")],
  ["/website-builder", () => import("../pages/WebsiteBuilder")],
  ["/ambassadors", () => import("../pages/Ambassadors")],
  ["/clients/", () => import("../pages/ClientDetail")],
];

const HOME_IMPORT = () => import("../components/home/HomeEntry");

/**
 * Booking pages live under a handle segment (`/@noe/services/slug`), which the prefix table above cannot match. A service page warms its code
 * and the service list it renders first; the guest portal warms only its code (it reads nothing until the guest has a session).
 */
const HANDLE_ROUTE_IMPORTS: Array<[RegExp, (handle: string) => Promise<unknown>]> = [
  [/^\/@([^/]+)\/services\/[^/]+\/?$/, async (handle) => {
    const [page, endpoint] = await Promise.all([import("../pages/ServiceBookingPage"), import("./booking/bookingPublicEndpoint")]);
    endpoint.prefetchServices(handle.toLowerCase());
    return page;
  }],
  [/^\/@([^/]+)\/bookings\/?$/, () => import("../pages/BookingPortalPage")],
];

/** Module paths already requested this session — never fetch twice. */
const prefetched = new Set<string>();

export function prefetchRoute(pathname: string): void {
  const path = pathname.split(/[?#]/)[0];
  if (prefetched.has(path)) return;

  let importer: (() => Promise<unknown>) | undefined;
  if (path === "/" || path === "") {
    importer = HOME_IMPORT;
  } else if (path.startsWith("/@")) {
    for (const [pattern, fn] of HANDLE_ROUTE_IMPORTS) {
      const m = pattern.exec(path);
      if (m) { importer = () => fn(decodeURIComponent(m[1])); break; }
    }
  } else {
    // Longest-prefix match so "/circle/speed" prefers "/circle" over nothing
    // and "/soundstages" doesn't get swallowed by a shorter sibling.
    let best = "";
    for (const [prefix, fn] of ROUTE_IMPORTS) {
      if (path.startsWith(prefix) && prefix.length > best.length) {
        best = prefix;
        importer = fn;
      }
    }
  }
  if (!importer) return;

  prefetched.add(path);
  // Fire-and-forget: a failed prefetch must never break navigation — the
  // lazy() import on click will simply do its own fetch (with retry).
  void importer().catch(() => {
    prefetched.delete(path);
  });
}

/**
 * Global listener: warms route chunks on hover/focus/touch of internal links.
 * Mounted once near the app root; uses event delegation so it works for links
 * rendered later by any feature.
 */
export function RoutePrefetcher() {
  useEffect(() => {
    const onIntent = (event: Event) => {
      const target = event.target as HTMLElement | null;
      const anchor = target?.closest?.("a[href^='/']") as HTMLAnchorElement | null;
      if (!anchor) return;
      // Skip modifier-click/new-tab intents and external-lookalike URLs.
      if (anchor.target === "_blank" || anchor.origin !== window.location.origin) return;
      prefetchRoute(anchor.pathname);
    };

    document.addEventListener("pointerover", onIntent, { passive: true });
    document.addEventListener("focusin", onIntent, { passive: true });
    document.addEventListener("touchstart", onIntent, { passive: true });
    return () => {
      document.removeEventListener("pointerover", onIntent);
      document.removeEventListener("focusin", onIntent);
      document.removeEventListener("touchstart", onIntent);
    };
  }, []);

  return null;
}
