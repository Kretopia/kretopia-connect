import type { ReactNode } from "react";
import { AlertCircle, Clock } from "lucide-react";
import { BrandLogo } from "@/components/BrandLogo";
import { KretoMark } from "@/components/brand/KretoMark";
import { cn } from "@/lib/utils";

interface FeatureHeroProps {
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
 * The feature hero (KrePay, Scout): the Kretopia lockup, one number, and one large action in the middle of the deck. The K mark behind it is
 * decoration only.
 */
export function FeatureHero({ kicker, figure, figureLabel, note, primary, secondary, children }: FeatureHeroProps) {
  return (
    <div className="relative isolate overflow-hidden rounded-[2rem] border border-primary/25 bg-card shadow-[var(--shadow-glow)]">
      <div aria-hidden className="pointer-events-none absolute inset-0 -z-10">
        <div className="absolute -left-24 -top-24 size-80 rounded-full bg-primary/15 blur-3xl" />
        <div className="absolute -bottom-28 -right-20 size-80 rounded-full bg-accent/15 blur-3xl" />
        <div className="absolute inset-0 bg-grid-quadrille opacity-60" />
        <KretoMark className="absolute -right-6 -top-6 h-40 w-40 opacity-[0.06]" />
        <div className="absolute inset-x-0 top-0 h-px bg-gradient-to-r from-transparent via-primary/60 to-transparent" />
      </div>

      <div className="p-5 sm:p-8">
        <div className="mx-auto flex max-w-xl flex-col items-center gap-4 text-center">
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

      </div>
      {children}
    </div>
  );
}
