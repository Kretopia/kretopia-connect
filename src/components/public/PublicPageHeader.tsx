import type { ReactNode } from "react";
import type { TutorialStep } from "@/components/features/tutorial";
import { FeatureTutorialTrigger } from "@/components/features/FeatureTutorialTrigger";
import { CinematicHeaderPlate } from "./PublicHeaderPlate";
import { KGradientDefs } from "@/components/brand/KGradientDefs";
import { SceneBanner } from "@/components/brand/SceneBanner";
import type { KretoSceneId } from "@/components/brand/kretoScenes";
import { useFeatureSceneState, usePublishFeatureScene } from "@/components/features/featureSceneStore";
import "@/components/landing/kretopia/public-tokens.css";

interface FeaturePageHeaderProps {
  /** e.g. "Live gigs" — short, uppercase, pill-badged */
  eyebrow: string;
  /** White first line — keep it short (2-4 words). */
  title: ReactNode;
  /** Kretopia-gradient second line (any trailing "." in the string is
   *  swept into the gradient too, unlike the landing chapters' own
   *  pattern of a separate white period -- accentTitle is a caller-owned
   *  string/ReactNode here, not something this template can safely split). */
  accentTitle?: ReactNode;
  subtitle: string;
  /** Actions for editorial introductions, or a tab group on other surfaces. */
  tabs?: ReactNode;
  /** Feature key + tutorial steps -- omit to render the header with no tutorial trigger. */
  tutorial?: { featureKey: string; label: string; steps: TutorialStep[] };
  /** A header action on its own row, below the tutorial trigger (which is always alone on its line). */
  preTitleAction?: ReactNode;
  /** Prefer one line on wider screens; defaults to wrapping for long titles. */
  oneLine?: boolean;
  /** Tighter top padding -- see CinematicHeaderPlate's own doc. Default false. */
  compact?: boolean;
  /** Text-led public introduction with the shared spacing, animated grid and optional actions. */
  editorial?: boolean;
  /** Allow interactive footer content such as search results to extend over the page below. */
  allowOverflow?: boolean;
  /** A Kreto scene in the expression of this feature, shown under the title as a banner signed Kretopia. */
  scene?: KretoSceneId;
  company?: boolean;
  retainEyebrowWithTutorial?: boolean;
  bannerDescription?: string;
}

/** Public marketing pages opt into the editorial layout. Legal headers keep the tutorial layout. */
export function FeaturePageHeader({ eyebrow, title, accentTitle, subtitle, tabs, tutorial, preTitleAction, oneLine = false, compact = false, editorial = false, allowOverflow = false, scene, retainEyebrowWithTutorial = false, bannerDescription }: FeaturePageHeaderProps) {
  usePublishFeatureScene(scene, eyebrow, { title, accentTitle, subtitle });
  const { panels } = useFeatureSceneState();
  // The page's main Wrapped panel draws the banner as its head: never twice.
  const drawBanner = !editorial && scene && panels === 0;
  return (
    <div
      className={`feature-reference-header relative pt-[env(safe-area-inset-top)]${editorial ? " landing-theme" : ""} ${allowOverflow ? "overflow-visible z-[100]" : "overflow-hidden"}`}
      style={{ backgroundColor: "hsl(var(--background))" }}
    >
      <KGradientDefs />
      {/* aurora — neutral white glow (no purple): the gradient is reserved
          for title text, so the backdrop stays achromatic. */}
      <div
        aria-hidden
        className="pointer-events-none absolute inset-0 ai-ambient-breathe"
        style={{ background: "radial-gradient(60% 55% at 50% 0%, hsl(var(--foreground) / 0.07), transparent 62%)" }}
      />
      {/* quadrillé grid texture — restrained graph-paper lines, faded via mask */}
      <div aria-hidden className={`pointer-events-none absolute inset-0 bg-grid-quadrille${editorial ? " ai-ambient-breathe" : ""}`} />
      {/* grain */}
      <div
        aria-hidden
        className="pointer-events-none absolute inset-0 mix-blend-overlay opacity-[0.13]"
        style={{
          backgroundImage:
            "url(\"data:image/svg+xml;utf8,<svg xmlns='http://www.w3.org/2000/svg' width='160' height='160'><filter id='n'><feTurbulence type='fractalNoise' baseFrequency='0.9' numOctaves='2' stitchTiles='stitch'/><feColorMatrix values='0 0 0 0 0  0 0 0 0 0  0 0 0 0 0  0 0 0 0.55 0'/></filter><rect width='100%' height='100%' filter='url(%23n)'/></svg>\")",
        }}
      />
      <CinematicHeaderPlate
        eyebrow={tutorial ? undefined : eyebrow}
        title={title}
        accentTitle={accentTitle}
        subtitle={subtitle}
        /* Centered -- matches EditorialPageHero's own default and the
           canonical "III · Verified Credits" reference pattern. A recent
           edit hardcoded "left" here specifically, which every one of
           these ~17 feature-page headers inherited while every other page
           header in the app (EditorialPageHero-based) stayed centered --
           a visible UX inconsistency between two templates that render
           the same visual pattern. */
        align="center"
        oneLine={oneLine}
        compact={compact}
        roomy={editorial}
        preTitle={
          (tutorial || preTitleAction) && (
            <div className="flex flex-col items-center gap-3">
              {/* The "How this works" button is always alone on its line: nothing else ever shares its row. */}
              {tutorial && (
                <div className="flex justify-center" data-testid="feature-header-stickers">
                  <FeatureTutorialTrigger label={tutorial.label} steps={tutorial.steps} />
                </div>
              )}
              {preTitleAction && (
                <div className="flex flex-wrap items-center justify-center gap-2" data-testid="feature-header-actions">
                  {preTitleAction}
                </div>
              )}
              {tutorial && retainEyebrowWithTutorial && <span className="landing-eyebrow">{eyebrow}</span>}
            </div>
          )
        }
        footer={tabs && <div className={editorial ? "kt kt-fh-extra mt-8" : "mt-6"}>{tabs}</div>}
      />
      {/* As wide as the page's own content (StudioFeatureShell: max-w-6xl, px-4), not as wide as the title block. */}
      {drawBanner && (
        <div className="relative mx-auto -mt-2 w-full max-w-6xl px-4 pb-6">
          <SceneBanner scene={scene} label={eyebrow} description={bannerDescription} layout="split" lazy={false} className="rounded-3xl border border-border" />
        </div>
      )}
    </div>
  );
}

export default FeaturePageHeader;
