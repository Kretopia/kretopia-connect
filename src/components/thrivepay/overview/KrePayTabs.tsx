import type { ReactNode } from "react";
import type { LucideIcon } from "lucide-react";
import { TabsList, TabsTrigger } from "@/components/ui/tabs";
import { KretoScene, type KretoSceneId } from "@/components/brand/KretoScene";
import { KretoMark } from "@/components/brand/KretoMark";
import { cn } from "@/lib/utils";

export interface KrePayTabDef {
  id: string;
  label: string;
  /** One line, shown from the small breakpoint up. */
  hint: string;
  icon: LucideIcon;
  scene: KretoSceneId;
}

/** The three sections as illustrated cards: a Kreto scene, the name and one line each. It sits inside a Radix `Tabs`. */
export function KrePayTabBar({ tabs, value }: { tabs: KrePayTabDef[]; value: string }) {
  return (
    <TabsList className="grid h-auto w-full grid-cols-3 gap-2 bg-transparent p-0">
      {tabs.map((t) => (
        <TabsTrigger
          key={t.id}
          value={t.id}
          className={cn(
            "group relative min-h-20 flex-col items-start justify-end gap-0.5 overflow-hidden rounded-2xl border border-border/70 bg-card p-3 text-left shadow-none transition-all",
            "data-[state=active]:border-primary/60 data-[state=active]:bg-card data-[state=active]:shadow-[var(--shadow-glow)]",
          )}
        >
          <KretoScene scene={t.scene} size="thumb" className="absolute inset-0 h-full w-full opacity-25 transition-opacity group-data-[state=active]:opacity-45" />
          <span aria-hidden className="absolute inset-0 bg-gradient-to-t from-card via-card/70 to-transparent" />
          <span className="relative flex items-center gap-1.5 text-xs font-bold sm:text-sm">
            <t.icon className="h-4 w-4 text-primary" aria-hidden="true" />
            {t.label}
          </span>
          <span className="relative hidden text-[11px] font-normal text-muted-foreground sm:block">{t.hint}</span>
          {value === t.id && <span aria-hidden className="absolute inset-x-3 bottom-0 h-0.5 rounded-full bg-gradient-to-r from-primary to-accent" />}
        </TabsTrigger>
      ))}
    </TabsList>
  );
}

/** The head of a tab: a scene as a soft banner on the right, the section's title and what it is for. */
export function KrePayTabIntro({ title, body, scene, children }: { title: string; body: string; scene: KretoSceneId; children?: ReactNode }) {
  return (
    <div className="relative mb-4 overflow-hidden rounded-3xl border border-border/70 bg-card p-4 sm:p-5">
      <KretoScene scene={scene} className="absolute inset-y-0 right-0 hidden h-full w-1/2 opacity-40 sm:block" />
      <span aria-hidden className="absolute inset-0 bg-gradient-to-r from-card via-card/90 to-transparent" />
      <div className="relative max-w-md">
        <p className="mb-1 flex items-center gap-1.5 text-[10px] font-semibold uppercase tracking-[0.18em] text-muted-foreground"><KretoMark className="h-3.5 w-3.5" /> KrePay</p>
        <h2 className="text-lg font-black tracking-tight sm:text-xl">{title}</h2>
        <p className="mt-0.5 text-xs text-muted-foreground sm:text-sm">{body}</p>
        {children && <div className="mt-3 flex flex-wrap gap-2">{children}</div>}
      </div>
    </div>
  );
}
