import { useMemo, useState } from "react";
import { Area, Bar, Brush, CartesianGrid, ComposedChart, Line, ReferenceLine, ResponsiveContainer, Tooltip, XAxis, YAxis } from "recharts";
import { ArrowDownRight, ArrowUpRight, ChevronDown } from "lucide-react";
import { cn } from "@/lib/utils";
import { changeFraction, FLOW_RANGES, type FlowPoint, type FlowRange } from "@/lib/krePayAnalytics";
import { fmtMoney } from "@/lib/krePayMoney";
import { KrePayPanel } from "./KrePayPanel";

interface KrePayFlowChartProps {
  currency: string;
  currencies: string[];
  onCurrencyChange: (code: string) => void;
  range: FlowRange;
  onRangeChange: (range: FlowRange) => void;
  series: FlowPoint[];
  /** The same range one period earlier, bucket for bucket. */
  previous: FlowPoint[];
}

type View = "position" | "flows";
type SeriesKey = "cumulative" | "prev" | "income" | "outgoing";

const VIEWS: { id: View; label: string }[] = [
  { id: "position", label: "Net position" },
  { id: "flows", label: "Flows" },
];

const LEGEND: Record<View, { key: SeriesKey; label: string; color: string; shape: string }[]> = {
  position: [
    { key: "cumulative", label: "This period", color: "hsl(var(--primary))", shape: "rounded-full" },
    { key: "prev", label: "Period before", color: "hsl(var(--muted-foreground))", shape: "rounded-none h-0.5 w-4" },
  ],
  flows: [
    { key: "income", label: "Received", color: "hsl(var(--success))", shape: "rounded-sm" },
    { key: "outgoing", label: "Spent", color: "hsl(var(--destructive))", shape: "rounded-sm" },
  ],
};

const compact = (n: number) => new Intl.NumberFormat(undefined, { notation: "compact", maximumFractionDigits: 1 }).format(n);

interface Row extends FlowPoint {
  prev: number | null;
  prevLabel: string | null;
}

function FlowTooltip({ active, label, payload, currency }: { active?: boolean; label?: string; payload?: { payload: Row }[]; currency: string }) {
  const p = payload?.[0]?.payload;
  if (!active || !p) return null;
  return (
    <div className="min-w-44 rounded-xl border border-border bg-popover px-3 py-2 font-mono text-xs shadow-lg">
      <p className="mb-1 font-sans font-semibold">{label}</p>
      <dl className="space-y-0.5 tabular-nums">
        <div className="flex justify-between gap-6"><dt className="text-muted-foreground">Received</dt><dd className="font-semibold text-success">{fmtMoney(p.income, currency)}</dd></div>
        <div className="flex justify-between gap-6"><dt className="text-muted-foreground">Spent</dt><dd className="font-semibold text-destructive">{fmtMoney(p.outgoing, currency)}</dd></div>
        <div className="flex justify-between gap-6 border-t border-border/60 pt-0.5"><dt className="text-muted-foreground">Net position</dt><dd className="font-semibold">{fmtMoney(p.cumulative, currency)}</dd></div>
        {p.prev !== null && <div className="flex justify-between gap-6"><dt className="text-muted-foreground">Period before</dt><dd>{fmtMoney(p.prev, currency)}</dd></div>}
      </dl>
    </div>
  );
}

/**
 * The money chart, read like a market screen: the running net position as the headline quote with its change against the
 * period before, the same line for that earlier period dashed beneath, flows as bars in the other view, a brush to zoom into a
 * stretch, and the identical numbers as a table. All of it from the person's own paid invoices and expenses; nothing is predicted.
 */
export function KrePayFlowChart({ currency, currencies, onCurrencyChange, range, onRangeChange, series, previous }: KrePayFlowChartProps) {
  const [view, setView] = useState<View>("position");
  const [hidden, setHidden] = useState<Set<SeriesKey>>(new Set());
  const toggle = (key: SeriesKey) =>
    setHidden((prev) => {
      const next = new Set(prev);
      if (next.has(key)) next.delete(key);
      else next.add(key);
      return next;
    });

  const rows: Row[] = useMemo(() => series.map((p, i) => ({ ...p, prev: previous[i]?.cumulative ?? null, prevLabel: previous[i]?.label ?? null })), [series, previous]);
  const empty = useMemo(() => series.every((p) => p.income === 0 && p.outgoing === 0), [series]);
  const last = series[series.length - 1]?.cumulative ?? 0;
  const before = previous[previous.length - 1]?.cumulative ?? 0;
  const change = changeFraction(last, before);
  const totals = useMemo(() => series.reduce((a, p) => ({ income: a.income + p.income, outgoing: a.outgoing + p.outgoing }), { income: 0, outgoing: 0 }), [series]);
  const up = change !== null && change >= 0;

  return (
    <KrePayPanel
      title="Cash flow"
      description="Live from your paid invoices and expenses."
      action={
        <>
          {currencies.length > 1 && (
            <label className="flex min-h-11 items-center gap-2 rounded-full border border-border bg-background px-3 text-xs font-semibold">
              Currency
              <select value={currency} onChange={(e) => onCurrencyChange(e.target.value)} className="bg-transparent focus-visible:outline-none">
                {currencies.map((code) => <option key={code} value={code}>{code}</option>)}
              </select>
            </label>
          )}
          <div className="flex items-center gap-1" role="group" aria-label="Date range">
            {FLOW_RANGES.map((r) => (
              <button key={r} type="button" aria-pressed={range === r} onClick={() => onRangeChange(r)} className={cn("min-h-11 min-w-11 rounded-full px-3 font-mono text-xs font-semibold transition-colors", range === r ? "bg-primary text-primary-foreground" : "bg-muted text-muted-foreground hover:bg-muted/70")}>
                {r}
              </button>
            ))}
          </div>
        </>
      }
    >
      <div className="mb-3 flex flex-wrap items-end justify-between gap-3">
        <div>
          <p className="text-[11px] font-semibold uppercase tracking-wider text-muted-foreground">Net position · {range}</p>
          <div className="flex flex-wrap items-baseline gap-2">
            <p className="k-gradient-text font-mono text-3xl font-black tabular-nums tracking-tight">{fmtMoney(last, currency)}</p>
            {change !== null && (
              <span className={cn("inline-flex items-center gap-0.5 rounded-full px-2 py-0.5 font-mono text-xs font-semibold tabular-nums", up ? "bg-success/10 text-success" : "bg-destructive/10 text-destructive")}>
                {up ? <ArrowUpRight className="h-3 w-3" aria-hidden="true" /> : <ArrowDownRight className="h-3 w-3" aria-hidden="true" />}
                {up ? "+" : "−"}{Math.round(Math.abs(change) * 100)}%
              </span>
            )}
          </div>
        </div>
        <div className="flex items-center gap-1 rounded-full bg-muted p-1" role="group" aria-label="Chart view">
          {VIEWS.map((v) => (
            <button key={v.id} type="button" aria-pressed={view === v.id} onClick={() => setView(v.id)} className={cn("min-h-9 rounded-full px-3 text-xs font-semibold transition-colors", view === v.id ? "bg-background shadow-sm" : "text-muted-foreground")}>
              {v.label}
            </button>
          ))}
        </div>
      </div>

      <div className="mb-2 flex flex-wrap items-center gap-2" role="group" aria-label="Chart series">
        {LEGEND[view].map((s) => (
          <button key={s.key} type="button" aria-pressed={!hidden.has(s.key)} onClick={() => toggle(s.key)} className={cn("inline-flex min-h-11 items-center gap-2 rounded-full border border-border px-3 text-xs font-medium transition-opacity", hidden.has(s.key) && "opacity-50")}>
            <span aria-hidden className={cn("inline-block", s.shape.includes("w-") ? s.shape : cn("h-2.5 w-2.5", s.shape))} style={{ backgroundColor: s.color }} />
            {s.label}
          </button>
        ))}
      </div>

      {empty ? (
        <div className="flex h-56 items-center justify-center rounded-2xl border border-dashed border-border px-4 text-center text-sm text-muted-foreground">
          No money moved in this range yet. A paid invoice or a saved expense draws here.
        </div>
      ) : (
        <div role="img" aria-label={`Net position ${fmtMoney(last, currency)}. Received ${fmtMoney(totals.income, currency)} and spent ${fmtMoney(totals.outgoing, currency)} over ${range}`}>
          <ResponsiveContainer width="100%" height={series.length > 12 ? 300 : 260}>
            <ComposedChart data={rows} margin={{ top: 8, right: 4, left: -8, bottom: 0 }} barGap={2}>
              <defs>
                <linearGradient id="krepay-net-fill" x1="0" y1="0" x2="0" y2="1">
                  <stop offset="0%" stopColor="hsl(var(--primary))" stopOpacity={0.32} />
                  <stop offset="100%" stopColor="hsl(var(--primary))" stopOpacity={0} />
                </linearGradient>
              </defs>
              <CartesianGrid stroke="hsl(var(--border))" strokeOpacity={0.5} strokeDasharray="2 4" />
              <XAxis dataKey="label" tick={{ fontSize: 11, fill: "hsl(var(--muted-foreground))" }} axisLine={false} tickLine={false} interval="preserveStartEnd" />
              <YAxis orientation="right" tick={{ fontSize: 11, fill: "hsl(var(--muted-foreground))" }} axisLine={false} tickLine={false} width={48} tickFormatter={compact} />
              <Tooltip cursor={{ stroke: "hsl(var(--foreground))", strokeOpacity: 0.3, strokeDasharray: "3 3" }} content={<FlowTooltip currency={currency} />} />
              <ReferenceLine y={0} stroke="hsl(var(--muted-foreground))" strokeOpacity={0.5} />
              {view === "position" ? (
                <>
                  {!hidden.has("prev") && <Line type="monotone" dataKey="prev" stroke="hsl(var(--muted-foreground))" strokeWidth={1.5} strokeDasharray="5 4" dot={false} isAnimationActive={false} connectNulls />}
                  {!hidden.has("cumulative") && <Area type="monotone" dataKey="cumulative" stroke="hsl(var(--primary))" strokeWidth={2.5} fill="url(#krepay-net-fill)" isAnimationActive={false} dot={false} activeDot={{ r: 4, strokeWidth: 2, stroke: "hsl(var(--card))" }} />}
                </>
              ) : (
                <>
                  {!hidden.has("income") && <Bar dataKey="income" fill="hsl(var(--success))" radius={[4, 4, 0, 0]} maxBarSize={18} isAnimationActive={false} />}
                  {!hidden.has("outgoing") && <Bar dataKey="outgoing" fill="hsl(var(--destructive))" radius={[4, 4, 0, 0]} maxBarSize={18} isAnimationActive={false} />}
                </>
              )}
              {series.length > 12 && <Brush dataKey="label" height={22} stroke="hsl(var(--primary))" fill="hsl(var(--muted))" travellerWidth={8} />}
            </ComposedChart>
          </ResponsiveContainer>
        </div>
      )}

      <details className="mt-3 rounded-xl border border-border px-3 py-1">
        <summary className="flex min-h-11 cursor-pointer list-none items-center justify-between gap-2 text-xs font-semibold">
          View as table <ChevronDown className="h-3.5 w-3.5" aria-hidden="true" />
        </summary>
        <div className="overflow-x-auto pb-2">
          <table className="w-full min-w-[420px] text-left text-xs">
            <caption className="sr-only">Cash flow by bucket, in {currency}</caption>
            <thead>
              <tr className="border-b border-border text-muted-foreground">
                <th scope="col" className="py-2 pr-3">Period</th>
                <th scope="col" className="py-2 pr-3">Received</th>
                <th scope="col" className="py-2 pr-3">Spent</th>
                <th scope="col" className="py-2 pr-3">Net position</th>
                <th scope="col" className="py-2">Period before</th>
              </tr>
            </thead>
            <tbody className="font-mono tabular-nums">
              {rows.map((p, i) => (
                <tr key={`${p.label}-${i}`} className="border-b border-border/60">
                  <th scope="row" className="py-2 pr-3 font-sans font-medium">{p.label}</th>
                  <td className="py-2 pr-3">{fmtMoney(p.income, currency)}</td>
                  <td className="py-2 pr-3">{fmtMoney(p.outgoing, currency)}</td>
                  <td className="py-2 pr-3">{fmtMoney(p.cumulative, currency)}</td>
                  <td className="py-2">{p.prev === null ? "—" : fmtMoney(p.prev, currency)}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </details>
    </KrePayPanel>
  );
}
