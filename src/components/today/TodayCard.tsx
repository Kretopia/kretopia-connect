import type { ReactNode } from "react";

import { SceneBanner } from "@/components/brand/SceneBanner";
import type { KretoSceneId } from "@/components/brand/kretoScenes";
import { cn } from "@/lib/utils";

interface TodayCardProps {
  /** Accessible name of the card's region. */
  label: string;
  /** Small uppercase line above the title. */
  eyebrow: string;
  title: ReactNode;
  /** The card's key figure, drawn in the brand gradient after the title ("43%"). Real data only. */
  highlight?: ReactNode;
  /** Which Kreto scene runs across the top of this card. Every card on Today has a different one. */
  scene: KretoSceneId;
  /** Words after the K in the banner's chip ("Passport" gives "Kretopia · Passport"). */
  sceneLabel?: string;
  /** The card's content; fills the space between the header and the actions. */
  children: ReactNode;
  /** Exactly one primary (GlassCta*) and one secondary (OutlineCta*) Landing CTA, each `w-full`. */
  actions: ReactNode;
  className?: string;
}

/**
 * The single shell for every Today card.
 *
 * Passport, the next move and the activity summary share one anatomy by
 * construction:
 *
 *   Kreto scene banner       (a different scene per card, signed Kretopia)
 *   eyebrow + title
 *   content (fills the card)
 *   ── hairline ──
 *   primary + secondary CTA  <- always the Landing pair, stacked, full width
 *
 * The card in front wears a slowly turning logo-gradient edge (see `.k-today-face` in index.css); the others stay plain. It does not tilt or
 * react to the pointer; the content and the actions do. Equal height comes from the grid's
 * `auto-rows-fr` (or the deck) plus the shared min height.
 */
export function TodayCard({ label, eyebrow, title, highlight, scene, sceneLabel, children, actions, className }: TodayCardProps) {
  return (
    <section
      aria-label={label}
      className={cn(
        // The footprint follows the screen so the whole deck stays above the fold: it is exactly this tall (shrinking with the viewport height, svh, between
        // 20rem and 24rem: the size of the Creative Circle rank cards) and never changes once rendered; content that does not fit is clipped, so cards keep what they show short.
        "k-today-face relative flex !h-[clamp(20rem,calc(100svh-21rem),24rem)] min-w-0 flex-col overflow-hidden rounded-2xl border-[1.5px] border-border bg-card",
        className,
      )}
    >
      <div className="relative h-[32%] min-h-[5rem] shrink-0 [@media(max-height:800px)]:h-[26%]">
        <SceneBanner scene={scene} label={sceneLabel} fade className="h-full w-full" />
        {/* The picture is scanned by a thin line of the logo's colours, and melts into the card below it. */}
        <span aria-hidden className="k-today-scan pointer-events-none absolute inset-x-0 top-0 h-px" style={{ background: "linear-gradient(90deg, transparent, var(--k-g-2), transparent)" }} />
        <span aria-hidden className="pointer-events-none absolute inset-x-0 bottom-0 h-8 bg-gradient-to-t from-card to-transparent" />
      </div>
      <div className="flex min-h-0 min-w-0 flex-1 flex-col p-3.5 pt-2">
        <header className="min-w-0">
          <p className="font-mono text-[10px] font-bold uppercase tracking-[0.18em] text-muted-foreground">{eyebrow}</p>
          <h2 className="mt-1 flex flex-wrap items-baseline gap-x-2 break-words text-xl font-black leading-tight tracking-[-0.02em] text-foreground"><span className="min-w-0 break-words">{title}</span>{highlight ? <span className="k-gradient-text shrink-0 text-2xl font-extrabold tabular-nums">{highlight}</span> : null}</h2>
        </header>
        <div className="mt-3 flex min-h-0 min-w-0 flex-1 flex-col overflow-hidden [&>*]:shrink-0">{children}</div>
        {/* One row: the primary action takes the room, the secondary sits beside it. */}
        <div className="mt-3 grid grid-cols-[minmax(0,1fr)_auto] gap-2 border-t border-border pt-3 [&>*]:!h-10 [&>*]:!w-auto [&>*]:!min-w-0 [&>*]:!whitespace-nowrap [&>*]:!px-3 [&>*]:!text-[13px] max-[360px]:[&>*]:!px-2 max-[360px]:[&>*]:!text-xs [&>*:first-child]:!w-full">{actions}</div>
      </div>
    </section>
  );
}

export default TodayCard;
