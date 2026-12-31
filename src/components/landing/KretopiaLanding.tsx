import { Suspense } from "react";
import { SEO } from "@/components/SEO";
import { KGradientDefs } from "@/components/brand/KGradientDefs";
import { KretopiaHero } from "@/components/landing/KretopiaHero";
import { EditorialFooter } from "@/components/landing/kretopia/EditorialFooter";
import { NewYearCountdown } from "@/components/landing/NewYearCountdown";
import { LandingFunnelTracker } from "@/components/landing/LandingFunnelTracker";
import { lazyWithRetry as lazy } from "@/lib/lazyWithRetry";

const LandingBelowFold = lazy(() => import("@/components/landing/kretopia/LandingBelowFold"));

interface KretopiaLandingProps {
  /** Kept for the callers that still pass it (UnifiedHome, Welcome): the hero search now answers inside its own results panel. */
  onSearchSubmit?: (query: string) => void;
}

/** Home for a visitor. Only the hero is on the critical path; the sections are one lazy chunk, requested as soon as it renders. */
export const KretopiaLanding = (_props: KretopiaLandingProps) => (
  <div className="landing-theme k-public k-gradient-scope relative overflow-x-clip bg-background text-foreground">
    <SEO title="Kretopia — Where Creativity Lives. The Creative Economy OS." />
    <KGradientDefs />
    <NewYearCountdown />
    <KretopiaHero />
    <Suspense fallback={<div aria-hidden className="min-h-[60vh]" />}>
      <LandingBelowFold />
    </Suspense>
    <EditorialFooter />
    <LandingFunnelTracker />
  </div>
);

export default KretopiaLanding;
