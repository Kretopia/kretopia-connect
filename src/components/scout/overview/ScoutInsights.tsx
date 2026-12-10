import { useState } from "react";
import { cn } from "@/lib/utils";
import { FeaturePanel } from "@/components/features/kit/FeaturePanel";
import type { FunnelStep, RankRow } from "@/lib/scoutAnalytics";

type Tab = "funnel" | "fields" | "sources";

const TABS: { id: Tab; label: string; hint: string }[] = [
  { id: "funnel", label: "Pipeline", hint: "How far the gigs on your list have gone, from found to won." },
  { id: "fields", label: "Fields", hint: "What the titles on your list are about." },
  { id: "sources", label: "Sources", hint: "Which job boards the gigs came from." },
];

function Ranked({ rows, empty }: { rows: RankRow[]; empty: string }) {
  if (rows.length === 0) return <p className="rounded-2xl border border-dashed border-border px-4 py-8 text-center text-sm text-muted-foreground">{empty}</p>;
  const max = Math.max(...rows.map((r) => r.count), 1);
  return (
    <ul className="space-y-3">
      {rows.map((r) => (
        <li key={r.id}>
          <div className="mb-1 flex items-baseline justify-between gap-3 text-xs">
            <span className="truncate font-medium">{r.label}</span>
            <span className="k-gradient-text shrink-0 font-mono font-black tabular-nums">{r.count} <span className="font-sans font-normal text-muted-foreground">· {Math.round(r.share * 100)}%</span></span>
          </div>
          <div className="h-2.5 overflow-hidden rounded-full bg-muted" role="img" aria-label={`${r.label}: ${r.count}, ${Math.round(r.share * 100)} percent`}>
            <div className="h-full rounded-full bg-primary" style={{ width: `${Math.max(2, (r.count / max) * 100)}%` }} />
          </div>
        </li>
      ))}
    </ul>
  );
}

function Funnel({ steps }: { steps: FunnelStep[] }) {
  const top = Math.max(steps[0]?.count ?? 0, 1);
  if ((steps[0]?.count ?? 0) === 0) return <p className="rounded-2xl border border-dashed border-border px-4 py-8 text-center text-sm text-muted-foreground">Nothing on your list yet. Scan now and the pipeline starts here.</p>;
  return (
    <ol className="space-y-2.5">
      {steps.map((s, i) => (
        <li key={s.key} className="flex items-center gap-3">
          <span className="grid size-6 shrink-0 place-items-center rounded-full bg-muted font-mono text-[10px] font-bold text-muted-foreground">{i + 1}</span>
          <span className="w-24 shrink-0 text-xs font-medium sm:w-28">{s.label}</span>
          <div className="h-3 min-w-0 flex-1 overflow-hidden rounded-full bg-muted" role="img" aria-label={`${s.label}: ${s.count} of ${top}`}>
            <div className="h-full rounded-full bg-primary" style={{ width: `${s.count ? Math.max(3, (s.count / top) * 100) : 0}%`, opacity: 1 - i * 0.12 }} />
          </div>
          <span className="k-gradient-text w-8 shrink-0 text-right font-mono text-sm font-black tabular-nums">{s.count}</span>
        </li>
      ))}
    </ol>
  );
}

/** The three secondary reads of the list (pipeline, fields, sources) in one panel with a switch, so the page stays short. */
export function ScoutInsights({ steps, fields, sources }: { steps: FunnelStep[]; fields: RankRow[]; sources: RankRow[] }) {
  const [active, setActive] = useState<Tab>("funnel");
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
        {active === "funnel" ? <Funnel steps={steps} /> : active === "fields" ? <Ranked rows={fields} empty="No titles to read yet." /> : <Ranked rows={sources} empty="No sources yet." />}
      </div>
    </FeaturePanel>
  );
}
