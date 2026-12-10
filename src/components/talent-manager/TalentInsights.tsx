import { useState } from "react";
import { cn } from "@/lib/utils";
import { FeaturePanel } from "@/components/features/kit/FeaturePanel";
import type { RankRow } from "@/lib/scoutAnalytics";

type Tab = "talents" | "status" | "sources";

const TABS: { id: Tab; label: string; hint: string }[] = [
  { id: "talents", label: "Top talents", hint: "Who has earned you the most commission so far." },
  { id: "status", label: "Status", hint: "Where the talents on your roster stand." },
  { id: "sources", label: "Sources", hint: "What your commissions came from." },
];

function Ranked({ rows, empty, format }: { rows: (RankRow & { display?: string })[]; empty: string; format?: (r: RankRow) => string }) {
  if (rows.length === 0) return <p className="rounded-2xl border border-dashed border-border px-4 py-8 text-center text-sm text-muted-foreground">{empty}</p>;
  const max = Math.max(...rows.map((r) => r.count), 1);
  return (
    <ul className="space-y-3">
      {rows.map((r) => (
        <li key={r.id}>
          <div className="mb-1 flex items-baseline justify-between gap-3 text-xs">
            <span className="truncate font-medium">{r.label}</span>
            <span className="k-gradient-text shrink-0 font-mono font-black tabular-nums">{format ? format(r) : r.count} <span className="font-sans font-normal text-muted-foreground">· {Math.round(r.share * 100)}%</span></span>
          </div>
          <div className="h-2.5 overflow-hidden rounded-full bg-muted" role="img" aria-label={`${r.label}: ${format ? format(r) : r.count}, ${Math.round(r.share * 100)} percent`}>
            <div className="h-full rounded-full bg-primary" style={{ width: `${Math.max(2, (r.count / max) * 100)}%` }} />
          </div>
        </li>
      ))}
    </ul>
  );
}

interface TalentInsightsProps {
  /** Per talent: `count` is the amount booked (in the manager's currency), `share` its part of the total. */
  talents: RankRow[];
  status: RankRow[];
  sources: RankRow[];
  formatAmount: (n: number) => string;
}

/** The three secondary reads of the roster in one panel with a switch, so the page stays short. */
export function TalentInsights({ talents, status, sources, formatAmount }: TalentInsightsProps) {
  const [active, setActive] = useState<Tab>("talents");
  const current = TABS.find((t) => t.id === active) ?? TABS[0];
  return (
    <FeaturePanel
      title="Insights"
      description={current.hint}
      action={
        <div className="flex items-center gap-1 rounded-full bg-muted p-1" role="tablist" aria-label="Insights">
          {TABS.map((t) => (
            <button key={t.id} type="button" role="tab" aria-selected={t.id === active} onClick={() => setActive(t.id)} className={cn("min-h-9 rounded-full px-3 text-xs font-semibold transition-colors", t.id === active ? "bg-background shadow-sm" : "text-muted-foreground")}>{t.label}</button>
          ))}
        </div>
      }
    >
      <div role="tabpanel">
        {active === "talents" ? <Ranked rows={talents} empty="No commission booked on a talent yet." format={(r) => formatAmount(r.count)} /> : active === "status" ? <Ranked rows={status} empty="Nobody on your roster yet." /> : <Ranked rows={sources} empty="No commission yet." />}
      </div>
    </FeaturePanel>
  );
}
