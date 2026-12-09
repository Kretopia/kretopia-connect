import { useState, type ReactNode } from "react";
import { cn } from "@/lib/utils";
import { KrePayPanel } from "./KrePayPanel";

export interface InsightTab {
  id: string;
  label: string;
  /** The one line under the title for this tab. */
  hint: string;
  content: ReactNode;
}

/** The three secondary charts (pipeline, what is due, spending) in one panel with a switch, so the overview stays short. */
export function KrePayInsights({ tabs }: { tabs: InsightTab[] }) {
  const [active, setActive] = useState(tabs[0]?.id);
  const current = tabs.find((t) => t.id === active) ?? tabs[0];
  if (!current) return null;
  return (
    <KrePayPanel
      title="Insights"
      description={current.hint}
      action={
        <div className="flex items-center gap-1 rounded-full bg-muted p-1" role="tablist" aria-label="Insights">
          {tabs.map((t) => (
            <button key={t.id} type="button" role="tab" aria-selected={t.id === current.id} onClick={() => setActive(t.id)} className={cn("min-h-9 rounded-full px-3 text-xs font-semibold transition-colors", t.id === current.id ? "bg-background shadow-sm" : "text-muted-foreground")}>
              {t.label}
            </button>
          ))}
        </div>
      }
    >
      <div role="tabpanel">{current.content}</div>
    </KrePayPanel>
  );
}
