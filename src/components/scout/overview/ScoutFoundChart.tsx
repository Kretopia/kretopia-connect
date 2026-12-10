import { useState } from "react";
import { Area, Bar, Brush, CartesianGrid, ComposedChart, Line, ResponsiveContainer, Tooltip, XAxis, YAxis } from "recharts";
import { ArrowDownRight, ArrowUpRight, ChevronDown } from "lucide-react";
import { cn } from "@/lib/utils";
import { FeaturePanel } from "@/components/features/kit/FeaturePanel";
import { changeFraction, SCOUT_RANGES, type FoundPoint, type ScoutRange } from "@/lib/scoutAnalytics";

type View = "total" | "daily";

interface ScoutFoundChartProps {
  range: ScoutRange;
  onRangeChange: (range: ScoutRange) => void;
  series: FoundPoint[];
  previous: FoundPoint[];
}

interface Row extends FoundPoint {
  prev: number | null;
}

function Tip({ active, label, payload }: { active?: boolean; label?: string; payload?: { payload: Row }[] }) {
  const p = payload?.[0]?.payload;
  if (!active || !p) return null;
  return (
    <div className="min-w-40 rounded-xl border border-border bg-popover px-3 py-2 font-mono text-xs shadow-lg">
      <p className="mb-1 font-sans font-semibold">{label}</p>
      <dl className="space-y-0.5 tabular-nums">
        <div className="flex justify-between gap-6"><dt className="text-muted-foreground">Found that day</dt><dd className="font-semibold">{p.found}</dd></div>
        <div className="flex justify-between gap-6"><dt className="text-muted-foreground">Total so far</dt><dd className="font-semibold">{p.cumulative}</dd></div>
        {p.prev !== null && <div className="flex justify-between gap-6"><dt className="text-muted-foreground">Period before</dt><dd>{p.prev}</dd></div>}
      </dl>
    </div>
  );
}

/**
 * How many gigs Scout found, read like a market screen: the running total as the quote with its change against the period before,
 * the earlier period dashed beneath, a daily view as bars, a brush to zoom, and the same numbers as a table. Counted from the
 * `scouted_at` of the gigs on your list; nothing is scored or predicted.
 */
export function ScoutFoundChart({ range, onRangeChange, series, previous }: ScoutFoundChartProps) {
  const [view, setView] = useState<View>("total");
  const rows: Row[] = series.map((p, i) => ({ ...p, prev: previous[i]?.cumulative ?? null }));
  const total = series[series.length - 1]?.cumulative ?? 0;
  const before = previous[previous.length - 1]?.cumulative ?? 0;
  const change = changeFraction(total, before);
  const up = change !== null && change >= 0;
  const empty = total === 0;

  return (
    <FeaturePanel
      title="Opportunity flow"
      description="Gigs Scout found for you, from the job boards."
      action={
        <div className="flex items-center gap-1" role="group" aria-label="Date range">
          {SCOUT_RANGES.map((r) => (
            <button key={r} type="button" aria-pressed={range === r} onClick={() => onRangeChange(r)} className={cn("min-h-11 min-w-11 rounded-full px-3 font-mono text-xs font-semibold transition-colors", range === r ? "bg-primary text-primary-foreground shadow-[var(--shadow-glow)]" : "bg-muted text-muted-foreground hover:bg-muted/70")}>
              {r}
            </button>
          ))}
        </div>
      }
    >
      <div className="mb-3 flex flex-wrap items-end justify-between gap-3">
        <div>
          <p className="text-[11px] font-semibold uppercase tracking-wider text-muted-foreground">Found · {range}</p>
          <div className="flex flex-wrap items-baseline gap-2">
            <p className="k-gradient-text font-mono text-3xl font-black tabular-nums tracking-tight">{total}</p>
            {change !== null && (
              <span className={cn("inline-flex items-center gap-0.5 rounded-full px-2 py-0.5 font-mono text-xs font-semibold tabular-nums", up ? "bg-success/10 text-success" : "bg-destructive/10 text-destructive")}>
                {up ? <ArrowUpRight className="h-3 w-3" aria-hidden="true" /> : <ArrowDownRight className="h-3 w-3" aria-hidden="true" />}
                {up ? "+" : "−"}{Math.round(Math.abs(change) * 100)}%
              </span>
            )}
          </div>
        </div>
        <div className="flex items-center gap-1 rounded-full bg-muted p-1" role="group" aria-label="Chart view">
          {([["total", "Total"], ["daily", "Per day"]] as const).map(([id, label]) => (
            <button key={id} type="button" aria-pressed={view === id} onClick={() => setView(id)} className={cn("min-h-9 rounded-full px-3 text-xs font-semibold transition-colors", view === id ? "bg-background shadow-sm" : "text-muted-foreground")}>{label}</button>
          ))}
        </div>
      </div>

      {empty ? (
        <div className="flex h-56 items-center justify-center rounded-2xl border border-dashed border-border px-4 text-center text-sm text-muted-foreground">
          Nothing found in this range yet. Scan now and new gigs draw here.
        </div>
      ) : (
        <div role="img" aria-label={`${total} gigs found over ${range}${change === null ? "" : `, ${up ? "up" : "down"} ${Math.round(Math.abs(change) * 100)} percent on the period before`}`}>
          <ResponsiveContainer width="100%" height={series.length > 12 ? 280 : 240}>
            <ComposedChart data={rows} margin={{ top: 8, right: 4, left: -8, bottom: 0 }}>
              <defs>
                <linearGradient id="scout-found-fill" x1="0" y1="0" x2="0" y2="1">
                  <stop offset="0%" stopColor="hsl(var(--primary))" stopOpacity={0.32} />
                  <stop offset="100%" stopColor="hsl(var(--primary))" stopOpacity={0} />
                </linearGradient>
              </defs>
              <CartesianGrid stroke="hsl(var(--border))" strokeOpacity={0.5} strokeDasharray="2 4" />
              <XAxis dataKey="label" tick={{ fontSize: 11, fill: "hsl(var(--muted-foreground))" }} axisLine={false} tickLine={false} interval="preserveStartEnd" />
              <YAxis orientation="right" allowDecimals={false} tick={{ fontSize: 11, fill: "hsl(var(--muted-foreground))" }} axisLine={false} tickLine={false} width={32} />
              <Tooltip cursor={{ stroke: "hsl(var(--foreground))", strokeOpacity: 0.3, strokeDasharray: "3 3" }} content={<Tip />} />
              {view === "total" ? (
                <>
                  <Line type="monotone" dataKey="prev" stroke="hsl(var(--muted-foreground))" strokeWidth={1.5} strokeDasharray="5 4" dot={false} isAnimationActive={false} connectNulls />
                  <Area type="monotone" dataKey="cumulative" stroke="hsl(var(--primary))" strokeWidth={2.5} fill="url(#scout-found-fill)" isAnimationActive={false} dot={false} activeDot={{ r: 4, strokeWidth: 2, stroke: "hsl(var(--card))" }} />
                </>
              ) : (
                <Bar dataKey="found" fill="hsl(var(--primary))" radius={[4, 4, 0, 0]} maxBarSize={18} isAnimationActive={false} />
              )}
              {series.length > 12 && <Brush dataKey="label" height={22} stroke="hsl(var(--primary))" fill="hsl(var(--muted))" travellerWidth={8} />}
            </ComposedChart>
          </ResponsiveContainer>
        </div>
      )}

      <div className="mt-2 flex flex-wrap items-center gap-4 text-[11px] text-muted-foreground" aria-hidden={view !== "total"}>
        <span className="inline-flex items-center gap-1.5"><span className="inline-block h-2.5 w-2.5 rounded-full bg-primary" /> {view === "total" ? "This period" : "Found per day"}</span>
        {view === "total" && <span className="inline-flex items-center gap-1.5"><span className="inline-block h-0.5 w-4 bg-muted-foreground" /> Period before</span>}
      </div>

      <details className="mt-3 rounded-xl border border-border px-3 py-1">
        <summary className="flex min-h-11 cursor-pointer list-none items-center justify-between gap-2 text-xs font-semibold">
          View as table <ChevronDown className="h-3.5 w-3.5" aria-hidden="true" />
        </summary>
        <div className="max-h-64 overflow-auto pb-2">
          <table className="w-full text-left text-xs">
            <caption className="sr-only">Gigs found per day</caption>
            <thead><tr className="border-b border-border text-muted-foreground"><th scope="col" className="py-2 pr-3">Day</th><th scope="col" className="py-2 pr-3">Found</th><th scope="col" className="py-2 pr-3">Total</th><th scope="col" className="py-2">Period before</th></tr></thead>
            <tbody className="font-mono tabular-nums">
              {rows.map((p, i) => (
                <tr key={`${p.label}-${i}`} className="border-b border-border/60"><th scope="row" className="py-2 pr-3 font-sans font-medium">{p.label}</th><td className="py-2 pr-3">{p.found}</td><td className="py-2 pr-3">{p.cumulative}</td><td className="py-2">{p.prev ?? "—"}</td></tr>
              ))}
            </tbody>
          </table>
        </div>
      </details>
    </FeaturePanel>
  );
}
