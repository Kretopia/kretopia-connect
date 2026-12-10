import { Suspense, useState } from "react";
import { useSearchParams } from "react-router-dom";
import { skipToken, useQuery, useQueryClient } from "@tanstack/react-query";
import { useAuth } from "@/hooks/useAuth";
import { summarizeScoutedGigs, type ScoutedGigSummary } from "@/lib/scoutGigSummary";
import { SEO } from "@/components/SEO";
import { OpportunitiesFeed } from "@/components/circle/OpportunitiesFeed";
import { ScoutedGigsSection } from "@/components/opportunity/ScoutedGigsSection";
import { ShortlistedGigs } from "@/components/opportunity/ShortlistedGigs";
import { Radar, Bookmark, Layers } from "lucide-react";
import { Tabs } from "@/components/ui/tabs";
import { FeatureTabBar, FeatureTabIntro, type FeatureTabDef } from "@/components/features/kit/FeatureTabs";
import { ScoutInsightsSection, ScoutMarket } from "@/components/scout/overview/ScoutOverview";
import { FeaturePageHeader } from "@/components/features/FeaturePageHeader";
import { StudioFeatureShell } from "@/components/studio-reference/StudioFeatureShell";
import { ScoutKretoAssist } from "@/components/scout/ScoutKretoAssist";
import { ScoutScanProvider } from "@/components/scout/ScoutScanProvider";
import { ScoutWrapped } from "@/components/scout/ScoutWrapped";
import { ScoutAllSources } from "@/components/scout/ScoutAllSources";
import { scoutCatalogQuery } from "@/hooks/useScoutCatalog";
import { ScoutResultsWrapped } from "@/components/scout/ScoutResultsWrapped";
import type { ScoutTab } from "@/components/scout/scout.types";
import { SCOUT_TUTORIAL } from "@/components/landing/kretopia/tutorialContent";
import { Button } from "@/components/ui/button";
import { ScoutPeopleResults } from "@/components/scout/ScoutPeopleResults";
import { lazyWithRetry } from "@/lib/lazyWithRetry";
import { refreshAfterOpportunityPost } from "@/lib/opportunityPosted";
import { useUserRole } from "@/hooks/useUserRole";
import { ScoutGigDialog } from "@/components/opportunity/ScoutGigDialog";
import { ScanText } from "lucide-react";

// The post form is large and only needed on click: load it then, and keep it mounted once opened so a draft survives closing.
const PostOpportunityDialog = lazyWithRetry(() =>
  import("@/components/PostOpportunityDialog").then((m) => ({ default: m.PostOpportunityDialog })),
);

type Tab = ScoutTab;

const TABS: (FeatureTabDef & { id: Tab; body: string })[] = [
  { id: "all", label: "All Sources", icon: Layers, scene: "talent-search", hint: "Every source, sorted into fields", body: "Every opportunity from every source, sorted into fields. Search it, filter it, save what fits." },
  { id: "scouted", label: "For You", icon: Radar, scene: "scout", hint: "Gigs scouted from the web", body: "Real gigs Scout found on public job boards, matched to your Passport. Each shows where it came from and how old it is." },
  { id: "shortlist", label: "Shortlist", icon: Bookmark, scene: "office", hint: "Gigs you saved for later", body: "The gigs you saved, and the open gigs posted on Kretopia, in one place." },
];

/**
 * Scout — gigs. People-discovery lives on Today (Discover Creatives) and in /circle.
 */
const Scout = () => {
  const [params, setParams] = useSearchParams();
  const requestedTab = params.get("tab");
  const initial = requestedTab === "marketplace" ? "shortlist" : TABS.some((t) => t.id === requestedTab) ? (requestedTab as Tab) : "all";
  const contextQuery = params.get("q") || "";
  const tab = initial;
  const [shortlistView, setShortlistView] = useState(requestedTab === "marketplace" ? "open" : "saved");
  const { user } = useAuth();
  const queryClient = useQueryClient();
  const { isAdmin } = useUserRole();
  const [postOpen, setPostOpen] = useState(false);
  const [postMounted, setPostMounted] = useState(false);

  const switchTab = (next: Tab) => {
    if (next === "marketplace") { next = "shortlist"; setShortlistView("open"); }
    const p = new URLSearchParams(params);
    p.set("tab", next);
    setParams(p, { replace: true });
  };

  // Kreto gets the list the user is actually looking at, so its answer is
  // about these gigs rather than gigs in general. Read at click time from the
  // same cache the For You tab renders from.
  const describeScoutedGigs = () => {
    const gigs = queryClient.getQueryData<ScoutedGigSummary[]>(["scouted-gigs", user?.id]) ?? [];
    return summarizeScoutedGigs(gigs);
  };

  // Watches that same cache without fetching (skipToken): Kreto's panel is for
  // "found one worth pursuing", so on For You it waits until there are gigs.
  const { data: scoutedCount = 0 } = useQuery({
    queryKey: ["scouted-gigs", user?.id],
    queryFn: skipToken,
    select: (gigs: unknown[]) => gigs.length,
    enabled: !!user,
  });
  const showKreto = tab !== "scouted" || scoutedCount > 0;

  // The catalog's own count for the status line of the All Sources tab. Same read as the list (one request, shared), so a refresh after a
  // post refetches it correctly; only on the tab that shows it.
  const { data: catalogCount = 0 } = useQuery({
    ...scoutCatalogQuery,
    select: (c) => c.items.length,
    enabled: tab === "all",
  });

  return (
    <div className="accent-scout min-h-screen bg-background">
      <SEO
        title="Scout — Find your next gig & collaborator | Kretopia"
        description="One feed for the gigs that fit your work — scouted from job boards and matched to your Passport."
      />

      {/* Same header as Studio: eyebrow slot holds the tutorial trigger, a
          white first line, a gradient second line, a subtitle -- and nothing
          else. The section switcher lives in the body, right under it. */}
      <FeaturePageHeader
        scene="scout"
        eyebrow="Scout"
        title="Find the gigs"
        accentTitle="that fit your work."
        subtitle="Looking for work? Filter the noise and shortlist real fits, or just chat with Kreto. Fresh gigs from job boards, matched to your Passport."
        tutorial={{ featureKey: "scout", label: "How Scout works", steps: SCOUT_TUTORIAL }}
      />

      {/* Body: two Wrapped surfaces. The top one says what is on your list and
          holds Scan now; the bottom one holds everything else (the section
          switcher, the list, Kreto's panel once there is something to act on).
          One scan state is shared by both. */}
      <ScoutScanProvider>
      <StudioFeatureShell wrapped={{ name: "Scout" }}>
        <ScoutWrapped onSelectTab={switchTab} onPostOpportunity={() => { setPostMounted(true); setPostOpen(true); }}
          // Admins only: the server checks the role too; this just keeps the button away from everyone else.
          extraActions={isAdmin ? (
            <ScoutGigDialog
              onCreated={() => refreshAfterOpportunityPost(queryClient)}
              trigger={<Button type="button" variant="ghost" className="w-full gap-2 sm:w-auto"><ScanText className="h-4 w-4" aria-hidden />Add from text or screenshot <span className="rounded-full border border-border px-2 py-0.5 text-[10px] font-semibold uppercase tracking-wide text-muted-foreground">Admin</span></Button>}
            />
          ) : undefined}
        />

        <ScoutMarket onSelectTab={switchTab} />

        <ScoutResultsWrapped
          status={tab === "all" ? { label: catalogCount === 0 ? "Every source, sorted" : `${catalogCount} opportunit${catalogCount === 1 ? "y" : "ies"} from every source`, active: catalogCount > 0 } : undefined}
        >
        <Tabs value={tab} onValueChange={(id) => switchTab(id as Tab)} className="min-w-0">
          <FeatureTabBar tabs={TABS} label="Scout sections" />
        </Tabs>
        <FeatureTabIntro eyebrow="Scout" scene={TABS.find((t) => t.id === tab)?.scene ?? "scout"} title={TABS.find((t) => t.id === tab)?.label ?? "Scout"} body={TABS.find((t) => t.id === tab)?.body ?? ""} />

        {contextQuery && (
          <div className="rounded-xl border border-border bg-card p-3 text-xs flex items-start gap-2">
            <Radar className="h-3.5 w-3.5 mt-0.5 text-foreground shrink-0" />
            <div className="flex-1 min-w-0">
              <p className="font-semibold text-foreground">Search:</p>
              <p className="text-muted-foreground truncate">{contextQuery}</p>
            </div>
          </div>
        )}
        {contextQuery && <ScoutPeopleResults query={contextQuery} />}
        {tab === "scouted" && <ScoutedGigsSection scanSurface="wrapped" />}
        {tab === "all" && <ScoutAllSources initialQuery={contextQuery} />}
        {tab === "shortlist" && <div className="space-y-4">
          <div role="group" aria-label="Shortlist lists" className="flex w-fit items-center gap-1 rounded-full bg-muted p-1">
            {([ ["saved", "Saved gigs"], ["open", "Open gigs"] ] as const).map(([id, label]) => <Button key={id} variant="ghost" size="sm" aria-pressed={shortlistView === id} onClick={() => setShortlistView(id)} className={`min-h-9 rounded-full px-4 text-xs font-semibold ${shortlistView === id ? "bg-primary text-primary-foreground shadow-[var(--shadow-glow)] hover:bg-primary" : "text-muted-foreground"}`}>{label}</Button>)}
          </div>
          {shortlistView === "saved" ? <ShortlistedGigs onOpenForYou={() => switchTab("scouted")} /> : <OpportunitiesFeed onOpenForYou={() => switchTab("scouted")} scoutCards />}
        </div>}
        </ScoutResultsWrapped>

        <ScoutInsightsSection />
        {showKreto && <ScoutKretoAssist getPromptContext={describeScoutedGigs} />}
      </StudioFeatureShell>
      </ScoutScanProvider>

      {postMounted && (
        <Suspense fallback={null}>
          <PostOpportunityDialog
            open={postOpen}
            onOpenChange={setPostOpen}
            onSuccess={() => { setPostOpen(false); refreshAfterOpportunityPost(queryClient); }}
          />
        </Suspense>
      )}
    </div>
  );
};

export default Scout;
