import { Link, Navigate } from "react-router-dom";
import { SEO } from "@/components/SEO";
import { FeaturePageHeader } from "@/components/features/FeaturePageHeader";
import { StudioFeatureShell } from "@/components/studio-reference/StudioFeatureShell";
import { Button } from "@/components/ui/button";
import { useFeatureFlag } from "@/lib/featureFlags";
import { usePublicStatus } from "@/hooks/useFoundingCircle";
import { useAuth } from "@/hooks/useAuth";
import { BenefitsSection, FactsSection, JourneySection, MissionsSection, PrivacyNotice } from "@/components/founding-circle/ProgrammeSections";
import { CTA, HERO } from "@/content/foundingCircle";

/**
 * The public programme page. One call to action:
 *   - "Apply now" ONLY when the application flag is on AND the server says applications are open (cohort open and rules approved);
 *   - otherwise "Explore the programme", which only scrolls to how it works.
 * It shows no count of places, taken or left, because it reads none.
 */
export default function FoundingCircle() {
  const enabled = useFeatureFlag("FEATURE_FOUNDING_CIRCLE");
  const applyFlag = useFeatureFlag("FEATURE_FOUNDING_CIRCLE_APPLY");
  const { user } = useAuth();
  const status = usePublicStatus(enabled && applyFlag);
  if (!enabled) return <Navigate to="/" replace />;
  const applyLive = applyFlag && status.open;

  return (
    <div className="min-h-screen bg-background">
      <SEO title="Founding Circle | Kretopia" description="A free, optional programme for creatives who want to help shape Kretopia from the beginning." noindex={!applyLive} />
      <FeaturePageHeader eyebrow={HERO.eyebrow} title={HERO.title} accentTitle={HERO.accent} subtitle={HERO.subtitle} compact />
      <StudioFeatureShell as="main">
        <div className="space-y-8">
          <div className="flex flex-wrap items-center gap-3">
            {applyLive ? (
              <Button asChild className="min-h-11"><Link to="/founding-circle/apply">{CTA.apply}</Link></Button>
            ) : (
              <Button className="min-h-11" onClick={() => document.getElementById("how-it-works")?.scrollIntoView({ behavior: "smooth" })}>{CTA.explore}</Button>
            )}
            {user && <Button asChild variant="outline" className="min-h-11"><Link to="/founding-circle/status">See your status</Link></Button>}
            <p className="text-sm font-medium text-foreground">{HERO.tagline}</p>
          </div>
          <FactsSection />
          <JourneySection />
          <MissionsSection />
          <BenefitsSection />
          <PrivacyNotice />
        </div>
      </StudioFeatureShell>
    </div>
  );
}
