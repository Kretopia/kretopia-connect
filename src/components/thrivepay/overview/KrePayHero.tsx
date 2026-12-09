import type { ReactNode } from "react";
import { AlertCircle, Clock } from "lucide-react";
import { BrandLogo } from "@/components/BrandLogo";
import { KretoScene } from "@/components/brand/KretoScene";
import { cn } from "@/lib/utils";

interface KrePayHeroProps {
  /** The kicker under the logo, e.g. "Get paid" or "Pay your team". */
  kicker: string;
  /** The one figure that matters first, already formatted; omit while loading. */
  figure?: string;
  figureLabel?: string;
  /** A line under the figure; `warn` turns it into the status colour for trouble. */
  note?: { text: string; warn?: boolean };
  /** The single primary action: it is the centre of the page, so it is drawn larger than anything else. */
  primary: ReactNode;
  /** Quieter actions in one row under it. */
  secondary?: ReactNode;
  children?: ReactNode;
}

/**
 * KrePay's hero: the Kretopia lockup, one number, and one large action in the middle of the deck, with Kreto's own scenes of
 * paying and getting paid either side. The scenes are decoration and drop away on narrow screens so the action stays central.
 */
export function KrePayHero({ kicker, figure, figureLabel, note, primary, secondary, children }: KrePayHeroProps) {
  return (
    <div className="relative isolate overflow-hidden rounded-[2rem] border border-primary/25 bg-card shadow-[var(--shadow-glow)]">
      <div aria-hidden className="pointer-events-none absolute inset-0 -z-10">
        <div className="absolute -left-24 -top-24 size-80 rounded-full bg-primary/15 blur-3xl" />
        <div className="absolute -bottom-28 -right-20 size-80 rounded-full bg-accent/15 blur-3xl" />
        <div className="absolute inset-0 bg-grid-quadrille opacity-60" />
        <div className="absolute inset-x-0 top-0 h-px bg-gradient-to-r from-transparent via-primary/60 to-transparent" />
      </div>

      <div className="grid items-center gap-4 p-5 sm:p-8 md:grid-cols-[minmax(0,1fr)_minmax(0,2fr)_minmax(0,1fr)]">
        <KretoScene scene="celebration" lazy={false} className="hidden aspect-[4/3] w-full rounded-2xl border border-border/60 md:block" />

        <div className="flex flex-col items-center gap-4 text-center">
          <BrandLogo lockup size="md" />
          <p className="rounded-full border border-border/70 bg-background/70 px-3 py-1 text-[10px] font-semibold uppercase tracking-[0.18em] text-muted-foreground">{kicker}</p>
          {figure !== undefined && (
            <div>
              {figureLabel && <p className="text-[11px] font-semibold uppercase tracking-wider text-muted-foreground">{figureLabel}</p>}
              <p className="k-gradient-text max-w-full truncate text-4xl font-black tracking-tight sm:text-5xl" aria-label={`${figureLabel ?? "Total"} ${figure}`}>{figure}</p>
              {note && (
                <p className={cn("mt-1.5 flex items-center justify-center gap-1.5 text-xs", note.warn ? "font-medium text-destructive" : "text-muted-foreground")}>
                  {note.warn ? <AlertCircle className="h-3.5 w-3.5" aria-hidden="true" /> : <Clock className="h-3.5 w-3.5" aria-hidden="true" />}
                  {note.text}
                </p>
              )}
            </div>
          )}
          <div className="flex w-full justify-center">{primary}</div>
          {secondary && <div className="flex flex-wrap items-center justify-center gap-2">{secondary}</div>}
        </div>

        <KretoScene scene="announcement" lazy={false} className="hidden aspect-[4/3] w-full rounded-2xl border border-border/60 md:block" />
      </div>
      {children}
    </div>
  );
}
