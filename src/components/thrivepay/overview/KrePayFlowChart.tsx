import { useMemo, useState } from "react";
import { Area, Bar, CartesianGrid, ComposedChart, ResponsiveContainer, Tooltip, XAxis, YAxis } from "recharts";
import { ChevronDown } from "lucide-react";
import { cn } from "@/lib/utils";
import { FLOW_RANGES, type FlowPoint, type FlowRange } from "@/lib/krePayAnalytics";
import { fmtMoney } from "@/lib/krePayMoney";
import { KrePayPanel } from "./KrePayPanel";

interface KrePayFlowChartProps {
  currency: string;
  currencies: string[];
  onCurrencyChange: (code: string) => void;
  range: FlowRange;
  onRangeChange: (range: FlowRange) => void;
  series: FlowPoint[];
}

type SeriesKey = "income" | "outgoing" | "cumulative";

const SERIES: { key: SeriesKey; label: string; color: string; shape: string }[] = [
  { key: "income", label: "Received", color: "hsl(var(--success))", shape: "rounded-sm" },
  { key: "outgoing", label: "Spent", color: "hsl(var(--destructive))", shape: "rounded-sm" },
  { key: "cumulative", label: "Running net", color: "hsl(var(--primary))", shape: "rounded-full" },
];

const compact = (n: number) => new Intl.NumberFormat(undefined, { notation: "compact", maximumFractionDigits: 1 }).format(n);

interface TipProps {
  active?: boolean;
  label?: string;
  payload?: { payload: FlowPoint }[];
  currency: string;
}

function FlowTooltip({ active, label, payload, currency }: TipProps) {
  const point = payload?.[0]?.payload;
  if (!active || !point) return null;
  return (
    <div className="rounded-xl border border-border bg-popover px-3 py-2 text-xs shadow-lg">
      <p className="mb-1 font-semibold">{label}</p>
      <dl className="space-y-0.5">
        <div className="flex justify-between gap-6"><dt className="text-muted-foreground">Received</dt><dd className="font-semibold text-success">{fmtMoney(point.income, currency)}</dd></div>
        <div className="flex justify-between gap-6"><dt className="text-muted-foreground">Spent</dt><dd className="font-semibold text-destructive">{fmtMoney(point.outgoing, currency)}</dd></div>
        <div className="flex justify-between gap-6 border-t border-border/60 pt-0.5"><dt className="text-muted-foreground">Running net</dt><dd className="font-semibold">{fmtMoney(point.cumulative, currency)}</dd></div>
      </dl>
    </div>
  );
}

/**
 * Money in and out over time on one axis: bars for what was received and spent in each bucket, and the running net as a filled
 * line. Every series can be switched off from the legend, and the same numbers are a table below for anyone who cannot see
 * the picture.
 */
export function KrePayFlowChart({ currency, currencies, onCurrencyChange, range, onRangeChange, series }: KrePayFlowChartProps) {
  const [hidden, setHidden] = useState<Set<SeriesKey>>(new Set());
  const toggle = (key: SeriesKey) =>
    setHidden((prev) => {
      const next = new Set(prev);
      if (next.has(key)) next.delete(key);
      else next.add(key);
      return next;
    });
  const empty = useMemo(() => series.every((p) => p.income === 0 && p.outgoing === 0), [series]);
  const totals = useMemo(() => series.reduce((a, p) => ({ income: a.income + p.income, outgoing: a.outgoing + p.outgoing }), { income: 0, outgoing: 0 }), [series]);

  return (
    <KrePayPanel
      title="Cash flow"
      description="What came in and what went out, bucketed for the range."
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
              <button
                key={r}
                type="button"
                aria-pressed={range === r}
                onClick={() => onRangeChange(r)}
                className={cn("min-h-11 min-w-11 rounded-full px-3 text-xs font-semibold transition-colors", range === r ? "bg-primary text-primary-foreground" : "bg-muted text-muted-foreground hover:bg-muted/70")}
              >
                {r}
              </button>
            ))}
          </div>
        </>
      }
    >
      <div className="mb-3 flex flex-wrap items-center gap-2" role="group" aria-label="Chart series">
        {SERIES.map((s) => (
          <button
            key={s.key}
            type="button"
            aria-pressed={!hidden.has(s.key)}
            onClick={() => toggle(s.key)}
            className={cn("inline-flex min-h-11 items-center gap-2 rounded-full border border-border px-3 text-xs font-medium transition-opacity", hidden.has(s.key) && "opacity-50")}
          >
            <span aria-hidden className={cn("inline-block h-2.5 w-2.5", s.shape)} style={{ backgroundColor: s.color }} />
            {s.label}
          </button>
        ))}
      </div>

      {empty ? (
        <div className="flex h-56 items-center justify-center rounded-2xl border border-dashed border-border px-4 text-center text-sm text-muted-foreground">
          No money moved in this range yet. A paid invoice or a saved expense draws here.
        </div>
      ) : (
        <div role="img" aria-label={`Received ${fmtMoney(totals.income, currency)} and spent ${fmtMoney(totals.outgoing, currency)} over ${range}`}>
          <ResponsiveContainer width="100%" height={260}>
            <ComposedChart data={series} margin={{ top: 8, right: 4, left: -8, bottom: 0 }} barGap={2}>
              <defs>
                <linearGradient id="krepay-net-fill" x1="0" y1="0" x2="0" y2="1">
                  <stop offset="0%" stopColor="hsl(var(--primary))" stopOpacity={0.28} />
                  <stop offset="100%" stopColor="hsl(var(--primary))" stopOpacity={0} />
                </linearGradient>
              </defs>
              <CartesianGrid stroke="hsl(var(--border))" strokeOpacity={0.6} vertical={false} />
              <XAxis dataKey="label" tick={{ fontSize: 11, fill: "hsl(var(--muted-foreground))" }} axisLine={false} tickLine={false} interval="preserveStartEnd" />
              <YAxis tick={{ fontSize: 11, fill: "hsl(var(--muted-foreground))" }} axisLine={false} tickLine={false} width={52} tickFormatter={compact} />
              <Tooltip cursor={{ stroke: "hsl(var(--foreground))", strokeOpacity: 0.25 }} content={<FlowTooltip currency={currency} />} />
              {!hidden.has("cumulative") && <Area type="monotone" dataKey="cumulative" stroke="hsl(var(--primary))" strokeWidth={2} fill="url(#krepay-net-fill)" isAnimationActive={false} dot={false} />}
              {!hidden.has("income") && <Bar dataKey="income" fill="hsl(var(--success))" radius={[4, 4, 0, 0]} maxBarSize={18} isAnimationActive={false} />}
              {!hidden.has("outgoing") && <Bar dataKey="outgoing" fill="hsl(var(--destructive))" radius={[4, 4, 0, 0]} maxBarSize={18} isAnimationActive={false} />}
            </ComposedChart>
          </ResponsiveContainer>
        </div>
      )}

      <details className="mt-3 rounded-xl border border-border px-3 py-1">
        <summary className="flex min-h-11 cursor-pointer list-none items-center justify-between gap-2 text-xs font-semibold">
          View as table <ChevronDown className="h-3.5 w-3.5" aria-hidden="true" />
        </summary>
        <div className="overflow-x-auto pb-2">
          <table className="w-full min-w-[360px] text-left text-xs">
            <caption className="sr-only">Cash flow by bucket, in {currency}</caption>
            <thead>
              <tr className="border-b border-border text-muted-foreground">
                <th scope="col" className="py-2 pr-3">Period</th>
                <th scope="col" className="py-2 pr-3">Received</th>
                <th scope="col" className="py-2 pr-3">Spent</th>
                <th scope="col" className="py-2">Running net</th>
              </tr>
            </thead>
            <tbody>
              {series.map((p, i) => (
                <tr key={`${p.label}-${i}`} className="border-b border-border/60">
                  <th scope="row" className="py-2 pr-3 font-medium">{p.label}</th>
                  <td className="py-2 pr-3">{fmtMoney(p.income, currency)}</td>
                  <td className="py-2 pr-3">{fmtMoney(p.outgoing, currency)}</td>
                  <td className="py-2">{fmtMoney(p.cumulative, currency)}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </details>
    </KrePayPanel>
  );
}
