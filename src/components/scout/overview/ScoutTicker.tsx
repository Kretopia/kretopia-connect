import { ArrowDownRight, ArrowUpRight, Bookmark, Clock, Hourglass, Layers, Minus, type LucideIcon } from "lucide-react";
import { cn } from "@/lib/utils";
import { FeatureSparkline } from "@/components/features/kit/FeatureSparkline";
import type { ScoutTab } from "../scout.types";

export interface TickerCell {
  key: string;
  symbol: string;
  label: string;
  value: number;
  detail: string;
  icon: LucideIcon;
  tab: ScoutTab;
  /** Change against the period before, as a fraction; undefined hides the delta (a figure with no earlier period to compare). */
  change?: number | null;
  /** A time series for the sparkline; without one the cell draws its share of the list instead. */
  trend?: number[];
  share?: number;
}

function Delta({ change }: { change: number | null }) {
  if (change === null) return <span className="inline-flex items-center gap-1 text-[11px] text-muted-foreground"><Minus className="h-3 w-3" aria-hidden="true" /> No earlier week</span>;
  const flat = Math.abs(change) < 0.005;
  const up = change > 0;
  const Icon = flat ? Minus : up ? ArrowUpRight : ArrowDownRight;
  return (
    <span className={cn("inline-flex items-center gap-1 font-mono text-[11px] font-semibold tabular-nums", flat ? "text-muted-foreground" : up ? "text-success" : "text-destructive")}>
      <Icon className="h-3 w-3" aria-hidden="true" />
      {flat ? "Flat" : `${up ? "+" : "−"}${Math.round(Math.abs(change) * 100)}%`}
      <span className="font-sans font-normal text-muted-foreground">vs last week</span>
    </span>
  );
}

/** Builds the four cells from counts the page already has. Pure, so it can be tested without a chart. */
export function tickerCells(input: {
  listed: number;
  fresh: number;
  saved: number;
  active: number;
  closing: number;
  weekChange: number | null;
  perDay: number[];
  freshPerDay: number[];
}): TickerCell[] {
  const share = (n: number) => (input.listed ? Math.min(1, n / input.listed) : 0);
  return [
    { key: "listed", symbol: "LIST", label: "On your list", value: input.listed, detail: "From the job boards", icon: Layers, tab: "scouted", change: input.weekChange, trend: input.perDay },
    { key: "fresh", symbol: "NEW", label: "Found in 24 h", value: input.fresh, detail: input.fresh ? "Checked by Scout" : "Nothing new since yesterday", icon: Clock, tab: "scouted", trend: input.freshPerDay },
    { key: "saved", symbol: "SAVE", label: "Saved to review", value: input.saved, detail: "In your shortlist", icon: Bookmark, tab: "shortlist", share: share(input.saved) },
    { key: "active", symbol: "LIVE", label: "In progress", value: input.active, detail: input.closing ? `${input.closing} closing within 7 days` : "Started or awaiting an outcome", icon: Hourglass, tab: "scouted", share: share(input.active) },
  ];
}

/** Scout's ticker: four quotes in one strip (symbol, figure, change, shape), each a way into the list it counts. */
export function ScoutTicker({ cells, loading, onSelect }: { cells: TickerCell[]; loading: boolean; onSelect: (tab: ScoutTab) => void }) {
  return (
    <div className="grid grid-cols-2 overflow-hidden rounded-3xl border border-border/70 bg-card lg:grid-cols-4" role="list" aria-label="Scout at a glance" aria-busy={loading}>
      {cells.map((c, i) => (
        <div key={c.key} role="listitem" className={cn("border-border/60", i % 2 === 1 && "border-l", i >= 2 && "border-t lg:border-t-0", i > 0 && "lg:border-l")}>
          <button type="button" onClick={() => onSelect(c.tab)} className="block min-h-11 w-full p-4 text-left transition-colors hover:bg-muted/40 focus-visible:outline focus-visible:outline-2 focus-visible:outline-ring">
            <span className="flex items-center justify-between gap-2">
              <span className="flex min-w-0 items-center gap-1.5 text-[11px] font-semibold uppercase tracking-wider text-muted-foreground">
                <c.icon className="h-3.5 w-3.5 shrink-0 text-primary" aria-hidden="true" />
                <span className="truncate">{c.label}</span>
              </span>
              <span className="rounded bg-muted px-1.5 py-0.5 font-mono text-[10px] font-bold text-muted-foreground">{c.symbol}</span>
            </span>
            <span className="k-gradient-text mt-2 block truncate font-mono text-3xl font-black tabular-nums tracking-tight">{loading ? "—" : c.value}</span>
            <span className="mt-1 block">{c.change !== undefined ? <Delta change={c.change} /> : <span className="text-[11px] text-muted-foreground">{c.detail}</span>}</span>
            <span className="mt-2 block">
              {c.trend ? (
                <FeatureSparkline values={c.trend} color="hsl(var(--primary))" />
              ) : (
                <span className="block h-10 pt-4" aria-hidden="true">
                  <span className="block h-1.5 overflow-hidden rounded-full bg-muted"><span className="block h-full rounded-full bg-primary" style={{ width: `${Math.round((c.share ?? 0) * 100)}%` }} /></span>
                </span>
              )}
            </span>
          </button>
        </div>
      ))}
    </div>
  );
}
