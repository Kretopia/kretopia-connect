import { ROUTES } from "@/lib/routes";
import { Link, useLocation } from "react-router-dom";
import { Home, BadgeCheck, Briefcase, Heart, Inbox, LayoutGrid, MoreHorizontal, UserSearch, Wallet } from "lucide-react";
import { Sheet, SheetContent, SheetDescription, SheetHeader, SheetTitle } from "@/components/ui/sheet";
import { cn } from "@/lib/utils";
import { memo, useEffect, useState } from "react";
import { useAccountTone } from "@/hooks/useAccountTone";
import { SCOUT_PATH, OPPORTUNITIES_PATH, isOpportunitySpace } from "@/lib/opportunityRoutes";

/**
 * Kretopia V1 bottom nav — Home · Match · Passport · Opportunities · Studio. The Opportunities entry leads to /opportunities, the same place
 * as the desktop nav (Scout, the personalised search and shortlist, is inside it), and Match sits right after Home (Today) here as it does
 * in the top bar. It reads "Gigs" on the bar because "Opportunities" does not fit a fifth of a phone's width; its accessible name is the
 * full word (see `name`).
 *
 * Equal entries on a frosted-glass bar: the active entry gets the same soft translucent pill the top bar uses on hover.
 * Company accounts get Home · Jobs · Studio · Inbox · More: the four places a hiring decision cannot wait for, and a More sheet that keeps
 * the rest of the company menu (Hire, Match, Pay) one tap away, so nothing a company could reach on a phone before is lost.
 */
const CREATIVE_ITEMS = [
  { path: "/", icon: Home, label: "Home", hint: "Today, insights, and Kreto's brief" },
  { path: "/match", icon: Heart, label: "Match", hint: "People to work with, matched to you" },
  { path: "/profile", icon: BadgeCheck, label: "Passport", hint: "Your verified creative identity" },
  { path: SCOUT_PATH, icon: Briefcase, label: "Scout", name: "Scout", hint: "Find work: gigs matched to your Passport" },
  { path: ROUTES.studio, icon: LayoutGrid, label: "Studio", hint: "Projects, files, and collaborators" },
];

const COMPANY_ITEMS = [
  { path: "/", icon: Home, label: "Home", hint: "What needs a decision today" },
  { path: OPPORTUNITIES_PATH, icon: Briefcase, label: "Jobs", hint: "Jobs you've posted and their applicants" },
  { path: ROUTES.studio, icon: LayoutGrid, label: "Studio", hint: "Your briefs & active projects" },
  { path: "/inbox", icon: Inbox, label: "Inbox", hint: "Messages, invitations and requests" },
];

const COMPANY_MORE = [
  { path: "/talent-finder", icon: UserSearch, label: "Hire talent", hint: "Find creatives to hire" },
  { path: "/match", icon: Heart, label: "Match", hint: "Meet creatives matched to your brief" },
  { path: ROUTES.krepay, icon: Wallet, label: "Pay", hint: "Pay creators & manage invoices" },
];

type NavItem = (typeof CREATIVE_ITEMS)[number];

const KretopiaBottomNav = memo(() => {
  const location = useLocation();
  const { isBusiness } = useAccountTone();

  const items = isBusiness ? COMPANY_ITEMS : CREATIVE_ITEMS;
  const [moreOpen, setMoreOpen] = useState(false);
  // A new page closes the sheet, so choosing a destination never leaves it covering the page.
  useEffect(() => { setMoreOpen(false); }, [location.pathname]);

  // Hide when a Radix dialog/sheet/drawer is open (keeps parity with legacy BottomNav).
  const [overlayOpen, setOverlayOpen] = useState(false);
  useEffect(() => {
    if (typeof document === "undefined") return;
    const check = () => {
      const locked =
        document.body.hasAttribute("data-scroll-locked") ||
        !!document.querySelector(
          '[role="dialog"][data-state="open"], [data-radix-dialog-content][data-state="open"]'
        );
      setOverlayOpen(locked);
    };
    check();
    const obs = new MutationObserver(check);
    obs.observe(document.body, {
      attributes: true,
      attributeFilter: ["data-scroll-locked", "style"],
      childList: true,
      subtree: true,
    });
    return () => obs.disconnect();
  }, []);

  if (location.pathname === "/auth") return null;
  if (overlayOpen && !moreOpen) return null;

  const isActive = (path: string) => {
    if (path === "/") return location.pathname === "/";
    // One destination on desktop and mobile: the feed, Scout inside it, one opportunity and the poster's dashboard are all "Opportunities".
    if (path === SCOUT_PATH || path === OPPORTUNITIES_PATH) return isOpportunitySpace(location.pathname);
    if (path === "/profile") {
      return (
        location.pathname.startsWith("/profile") ||
        location.pathname.startsWith("/passport") ||
        location.pathname.startsWith(ROUTES.krepay) ||
        location.pathname.startsWith("/accounting") ||
        location.pathname.startsWith("/credits")
      );
    }
    if (path === ROUTES.studio) return location.pathname.startsWith(ROUTES.studio);
    if (path === "/inbox") return location.pathname.startsWith("/inbox") || location.pathname.startsWith("/messages");
    return location.pathname === path;
  };

  const moreActive = isBusiness && COMPANY_MORE.some((item) => location.pathname.startsWith(item.path));

  const renderItem = (item: NavItem) => {
    const active = isActive(item.path);
    return (
      <Link
        key={item.path + item.label}
        to={item.path}
        title={item.hint}
        aria-label={`${"name" in item ? item.name : item.label} — ${item.hint}`}
        aria-current={active ? "page" : undefined}
        data-active={active ? "true" : undefined}
        className={cn(
          "relative flex min-h-[52px] min-w-0 flex-col items-center justify-center gap-1 rounded-2xl px-1 pb-1.5 pt-2 transition-[background-color,color,box-shadow,transform] duration-200",
          "touch-manipulation select-none active:scale-95 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring",
          active
            ? "bg-foreground/10 text-foreground shadow-[inset_0_1px_0_hsl(0_0%_100%/0.18),0_1px_6px_hsl(0_0%_0%/0.12)] ring-1 ring-foreground/10 backdrop-blur-md"
            : "text-muted-foreground hover:bg-foreground/[0.07] hover:text-foreground"
        )}
        style={{ WebkitTapHighlightColor: "transparent" }}
      >
        <item.icon className="h-[22px] w-[22px] shrink-0" strokeWidth={active ? 2.2 : 1.8} aria-hidden />
        <span className={cn("max-w-full truncate text-[10px] leading-none", active ? "font-semibold" : "font-medium")}>
          {item.label}
        </span>
      </Link>
    );
  };

  return (
    <nav
      className="fixed bottom-0 left-0 right-0 z-50 border-t border-foreground/10 bg-background/55 shadow-[0_-8px_32px_hsl(0_0%_0%/0.10)] backdrop-blur-2xl backdrop-saturate-150 supports-[not(backdrop-filter:blur(1px))]:bg-background/95 lg:hidden"
      role="navigation"
      aria-label="Mobile navigation"
      style={{ paddingBottom: "max(env(safe-area-inset-bottom), 10px)" }}
    >
      <div data-testid="nav-grid" className="grid grid-cols-5 items-stretch gap-1 px-3 pt-1.5">
        {items.map(renderItem)}
        {isBusiness && (
          <button
            type="button"
            onClick={() => setMoreOpen(true)}
            aria-haspopup="dialog"
            aria-expanded={moreOpen}
            aria-label="More — Hire talent, Match and Pay"
            data-active={moreActive ? "true" : undefined}
            className={cn(
              "relative flex min-h-[52px] min-w-0 flex-col items-center justify-center gap-1 rounded-2xl px-1 pb-1.5 pt-2 transition-[background-color,color,box-shadow,transform] duration-200",
              "touch-manipulation select-none active:scale-95 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring",
              moreActive
                ? "bg-foreground/10 text-foreground shadow-[inset_0_1px_0_hsl(0_0%_100%/0.18),0_1px_6px_hsl(0_0%_0%/0.12)] ring-1 ring-foreground/10 backdrop-blur-md"
                : "text-muted-foreground hover:bg-foreground/[0.07] hover:text-foreground"
            )}
            style={{ WebkitTapHighlightColor: "transparent" }}
          >
            <MoreHorizontal className="h-[22px] w-[22px] shrink-0" strokeWidth={moreActive ? 2.2 : 1.8} aria-hidden />
            <span className={cn("max-w-full truncate text-[10px] leading-none", moreActive ? "font-semibold" : "font-medium")}>More</span>
          </button>
        )}
      </div>
      {isBusiness && (
        <Sheet open={moreOpen} onOpenChange={setMoreOpen}>
          <SheetContent side="bottom" className="pb-[max(env(safe-area-inset-bottom),1.25rem)]">
            <SheetHeader className="text-left">
              <SheetTitle>More</SheetTitle>
              <SheetDescription>The rest of your company menu.</SheetDescription>
            </SheetHeader>
            <ul className="mt-4 space-y-2">
              {COMPANY_MORE.map((item) => (
                <li key={item.path}>
                  <Link
                    to={item.path}
                    onClick={() => setMoreOpen(false)}
                    aria-current={location.pathname.startsWith(item.path) ? "page" : undefined}
                    className="flex min-h-[56px] items-center gap-3 rounded-2xl border border-border bg-background px-4 py-3 text-foreground transition-colors hover:bg-foreground/[0.06] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
                  >
                    <item.icon className="h-5 w-5 shrink-0" aria-hidden />
                    <span className="min-w-0">
                      <span className="block text-sm font-semibold">{item.label}</span>
                      <span className="block truncate text-xs text-muted-foreground">{item.hint}</span>
                    </span>
                  </Link>
                </li>
              ))}
            </ul>
          </SheetContent>
        </Sheet>
      )}
    </nav>
  );
});

KretopiaBottomNav.displayName = "KretopiaBottomNav";
export default KretopiaBottomNav;
