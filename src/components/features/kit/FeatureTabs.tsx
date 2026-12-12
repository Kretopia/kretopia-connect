import type { ReactNode } from "react";
import type { LucideIcon } from "lucide-react";
import { TabsList, TabsTrigger } from "@/components/ui/tabs";
import { KretoScene, type KretoSceneId } from "@/components/brand/KretoScene";
import { KretoMark } from "@/components/brand/KretoMark";
import { cn } from "@/lib/utils";

export interface FeatureTabDef {
  id: string;
  label: string;
  /** One line, shown from the small breakpoint up. */
  hint: string;
  icon: LucideIcon;
  scene: KretoSceneId;
}

/**
 * The three sections as illustrated cards: a Kreto scene thumbnail, the name and one line each. The one that is on is lifted
 * by a Kretopia-gradient outline, a soft glow, a gradient icon chip and a live dot; the others stay quiet. Nothing is drawn
 * under a tab (no bar, no dark wash), so the cards read the same on Daylight and Midnight.
 */
export function FeatureTabBar({ tabs, label }: { tabs: FeatureTabDef[]; value?: string; label?: string }) {
  return (
    <TabsList aria-label={label} className="grid h-auto w-full grid-cols-3 gap-2 bg-transparent p-0">
      {tabs.map((t) => (
        <TabsTrigger
          key={t.id}
          value={t.id}
          // The page draws the panel itself, so there is nothing for aria-controls to point at.
          aria-controls={undefined}
          className={cn(
            "group relative min-h-16 justify-start gap-3 rounded-2xl border border-border/70 bg-card p-2.5 text-left font-normal text-foreground shadow-none transition-all sm:p-3",
            "hover:border-primary/40 hover:bg-card",
            "data-[state=active]:border-transparent data-[state=active]:bg-card data-[state=active]:shadow-[var(--shadow-glow)]",
            "data-[state=active]:[background:linear-gradient(hsl(var(--card)),hsl(var(--card)))_padding-box,var(--k-text-gradient)_border-box]",
          )}
        >
          <span className="relative hidden size-11 shrink-0 overflow-hidden rounded-xl border border-border/60 sm:block">
            <KretoScene scene={t.scene} size="thumb" className="h-full w-full opacity-70 transition-opacity group-data-[state=active]:opacity-100" />
          </span>
          <span className="grid size-8 shrink-0 place-items-center rounded-full bg-muted text-muted-foreground transition-colors group-data-[state=active]:bg-primary group-data-[state=active]:text-primary-foreground sm:hidden">
            <t.icon className="h-4 w-4" aria-hidden="true" />
          </span>
          <span className="min-w-0 flex-1">
            <span className="flex items-center gap-1.5 text-xs font-bold group-data-[state=active]:[background-image:var(--k-text-gradient)] group-data-[state=active]:[-webkit-background-clip:text] group-data-[state=active]:[background-clip:text] group-data-[state=active]:[-webkit-text-fill-color:transparent] sm:text-sm">
              <t.icon className="hidden h-4 w-4 shrink-0 text-primary sm:block" aria-hidden="true" />
              <span className="truncate">{t.label}</span>
            </span>
            <span aria-hidden="true" className="hidden truncate text-[11px] text-muted-foreground sm:block">{t.hint}</span>
          </span>
          <span aria-hidden className="absolute right-2.5 top-2.5 hidden size-2 rounded-full bg-primary motion-safe:animate-pulse group-data-[state=active]:block" />
        </TabsTrigger>
      ))}
    </TabsList>
  );
}

/** The head of a tab: a scene as a soft banner on the right, the section's title and what it is for. */
export function FeatureTabIntro({ eyebrow, title, body, scene, children }: { eyebrow: string; title: string; body: string; scene: KretoSceneId; children?: ReactNode }) {
  return (
    <div className="relative mb-4 overflow-hidden rounded-3xl border border-border/70 bg-card p-4 sm:p-5">
      <KretoScene scene={scene} className="absolute inset-y-0 right-0 hidden h-full w-1/2 opacity-40 sm:block" />
      <span aria-hidden className="absolute inset-0 bg-gradient-to-r from-card via-card/90 to-transparent" />
      <div className="relative max-w-md">
        <p className="mb-1 flex items-center gap-1.5 text-[10px] font-semibold uppercase tracking-[0.18em] text-muted-foreground"><KretoMark className="h-3.5 w-3.5" /> {eyebrow}</p>
        <h2 className="text-lg font-black tracking-tight sm:text-xl">{title}</h2>
        <p className="mt-0.5 text-xs text-muted-foreground sm:text-sm">{body}</p>
        {children && <div className="mt-3 flex flex-wrap gap-2">{children}</div>}
      </div>
    </div>
  );
}
