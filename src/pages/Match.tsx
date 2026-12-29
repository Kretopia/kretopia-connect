import { lazy, Suspense, useEffect, useState } from "react";
import { useSearchParams } from "react-router-dom";
import { SEO } from "@/components/SEO";
import { LayoutGrid, UserCheck } from "lucide-react";
import { KretopiaSpinner } from "@/components/brand/KretopiaLoader";
import { MatchUniverse } from "@/components/swipe/MatchUniverse";
import { FeaturePageHeader } from "@/components/features/FeaturePageHeader";
import { StudioFeatureShell } from "@/components/studio-reference/StudioFeatureShell";
import { MATCH_TUTORIAL } from "@/components/landing/kretopia/tutorialContent";
import { FeatureSectionNav } from "@/components/features/FeatureSectionNav";
import {
  BROWSE_VIEW_IDS,
  matchTabFromParams,
  type BrowseViewId,
  type MatchTabId,
} from "@/lib/matchSections";
import { ReceivedRequests } from "@/components/circle/ReceivedRequests";
import { useReceivedRequests } from "@/hooks/useReceivedRequests";
import type { StudioSectionTab } from "@/components/studio-reference/StudioSectionTabs";

const ConnectedCollaborators = lazy(() =>
  import("@/components/circle/ConnectedCollaborators").then((m) => ({ default: m.ConnectedCollaborators }))
);

const BrowseCreators = lazy(() =>
  import("@/components/discover/BrowseCreators").then((m) => ({ default: m.BrowseCreators }))
);

const loadingRow = (label: string) => (
  <div className="flex items-center gap-2 text-xs text-muted-foreground py-10 justify-center">
    <KretopiaSpinner className="h-3.5 w-3.5" /> {label}
  </div>
);

export default function Match() {
  // StudioSectionTabs' uncontrolled mode only reads ?tab= once, at mount
  // (Radix's defaultValue semantics) -- a same-page navigate("/match?tab=
  // browse"), like the deck's empty-state "Browse the grid" CTA, updated
  // the URL but never the visible tab. Controlled mode (activeId) plus
  // this effect keep the two in sync in both directions: a manual tab
  // click still writes the URL (via StudioSectionTabs' own queryParam
  // handling), and an external URL change now updates the visible tab too.
  const [searchParams, setSearchParams] = useSearchParams();
  const resolved = () => matchTabFromParams(searchParams.get("tab"), searchParams.get("view"));
  const [{ tab: activeTab, view: activeView }, setActive] = useState<{ tab: MatchTabId; view: string }>(resolved);

  useEffect(() => {
    const next = resolved();
    if (next.tab !== activeTab || next.view !== activeView) setActive(next);
    // eslint-disable-next-line react-hooks/exhaustive-deps -- resolved() reads searchParams directly
  }, [searchParams]);

  const goTo = (tab: MatchTabId, view: string) => {
    setActive({ tab, view });
    const next = new URLSearchParams(searchParams);
    next.set("tab", tab);
    // A search term arrived with a link (the hero's Skills search) and belongs to the Grid it filled: moving between sections ends it.
    next.delete("q");
    if (view) next.set("view", view);
    else next.delete("view");
    setSearchParams(next, { replace: true });
  };

  const { requests } = useReceivedRequests();
  // Someone just accepted joins the list below, which reads the connections when it opens.
  const [acceptedCount, setAcceptedCount] = useState(0);

  const browseView = activeTab === "browse" ? (activeView as BrowseViewId) : BROWSE_VIEW_IDS.deck;

  // The handoff from onboarding (/circle?welcome=match used to open the deck with this toast).
  useEffect(() => {
    if (searchParams.get("welcome") !== "match") return;
    import("sonner")
      .then(({ toast }) => toast("Your discovery deck is ready", { description: "Explore profiles and express your interest.", duration: 5000 }))
      .catch(() => {});
    const next = new URLSearchParams(searchParams);
    next.delete("welcome");
    setSearchParams(next, { replace: true });
  }, [searchParams, setSearchParams]);

  const matchTabs: StudioSectionTab[] = [
    {
      id: "browse",
      label: "Browse",
      icon: LayoutGrid,
      content: (
        <div className="w-full min-w-0 space-y-4">
          {browseView === BROWSE_VIEW_IDS.deck ? (
            <MatchUniverse />
          ) : (
            <Suspense fallback={loadingRow("Loading creators…")}>
              <BrowseCreators />
            </Suspense>
          )}
        </div>
      ),
    },
    {
      id: "connected",
      label: "Connected",
      icon: UserCheck,
      content: (
        <div className="w-full min-w-0 space-y-4">
          <ReceivedRequests onAccepted={() => setAcceptedCount((n) => n + 1)} />
          <Suspense fallback={loadingRow("Loading…")}>
            <ConnectedCollaborators key={acceptedCount} />
          </Suspense>
        </div>
      ),
    },
  ];

  return (
    <div className="min-h-screen bg-background accent-match">
      <SEO
        title="Match — Find your collaborators | Kretopia"
        description="Swipe or browse creators whose work proves they can do the brief."
      />
      <FeaturePageHeader
        scene="match"
        eyebrow="Collaborators"
        title="Match."
        accentTitle="Find your people."
        subtitle="Creative connections without borders. Find familiar ground — or a whole new perspective. Match is for lasting connections; for one project, post an opportunity in Scout."
        tutorial={{ featureKey: "match", label: "How Match works", steps: MATCH_TUTORIAL }}
      />

      <StudioFeatureShell wrapped={{ name: "Match" }}>
        <FeatureSectionNav
          items={[
            { id: "browse:deck", label: "Browse", icon: LayoutGrid },
            { id: "browse:grid", label: "Grid", icon: LayoutGrid },
            { id: "connected:connected", label: "Connected", icon: UserCheck, waiting: { count: requests.length, label: requests.length === 1 ? "connection request" : "connection requests" } },
          ]}
          value={`${activeTab}:${activeView}`}
          label="Match sections"
          onChange={(id) => {
            const [tab, view = ""] = id.split(":");
            goTo(tab as MatchTabId, view);
          }}
        />
        <div role="tabpanel" aria-label={matchTabs.find((t) => t.id === activeTab)?.label} className="mt-4 min-w-0">
          {matchTabs.find((t) => t.id === activeTab)?.content}
        </div>
      </StudioFeatureShell>
    </div>
  );
}
