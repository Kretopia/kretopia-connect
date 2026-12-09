import { AlertCircle, ArrowDownRight, ArrowUpRight, Clock, Minus, TrendingDown, TrendingUp, type LucideIcon } from "lucide-react";
import { cn } from "@/lib/utils";
import { fmtMoney } from "@/lib/krePayMoney";
import type { FlowPoint, FlowRange } from "@/lib/krePayAnalytics";
import { KrePaySparkline } from "./KrePaySparkline";

interface Metric {
  key: string;
  label: string;
  value: number;
  /** Change against the period just before, as a fraction, or null when there is nothing to compare to. */
  change: number | null;
  /** Whether an increase is good news (spending going up is not). */
  upIsGood: boolean;
  icon: LucideIcon;
  trend: number[];
  color: string;
}

interface KrePayMetricCardsProps {
  currency: string;
  range: FlowRange;
  series: FlowPoint[];
  received: number;
  spent: number;
  net: number;
  changes: { income: number | null; outgoing: number | null; net: number | null };
  owed: number;
  owedCount: number;
  overdueCount: number;
}

const RANGE_WORDS: Record<FlowRange, string> = { "7d": "7 days", "30d": "30 days", "90d": "90 days", "12m": "12 months" };

function Delta({ change, upIsGood }: { change: number | null; upIsGood: boolean }) {
  if (change === null) return <span className="inline-flex items-center gap-1 text-[11px] text-muted-foreground"><Minus className="h-3 w-3" aria-hidden="true" /> No earlier period</span>;
  const up = change > 0;
  const flat = Math.abs(change) < 0.005;
  const good = flat ? null : up === upIsGood;
  const Icon = flat ? Minus : up ? ArrowUpRight : ArrowDownRight;
  return (
    <span className={cn("inline-flex items-center gap-1 text-[11px] font-semibold", good === null ? "text-muted-foreground" : good ? "text-success" : "text-destructive")}>
      <Icon className="h-3 w-3" aria-hidden="true" />
      {flat ? "Flat" : `${up ? "+" : "−"}${Math.round(Math.abs(change) * 100)}%`}
      <span className="font-normal text-muted-foreground">vs before</span>
    </span>
  );
}

/** The four figures that matter, each with its trend and its change against the period before. */
export function KrePayMetricCards({ currency, range, series, received, spent, net, changes, owed, owedCount, overdueCount }: KrePayMetricCardsProps) {
  const metrics: Metric[] = [
    { key: "received", label: `Received · ${RANGE_WORDS[range]}`, value: received, change: changes.income, upIsGood: true, icon: TrendingUp, trend: series.map((p) => p.income), color: "hsl(var(--success))" },
    { key: "spent", label: `Spent · ${RANGE_WORDS[range]}`, value: spent, change: changes.outgoing, upIsGood: false, icon: TrendingDown, trend: series.map((p) => p.outgoing), color: "hsl(var(--destructive))" },
    { key: "net", label: `Net · ${RANGE_WORDS[range]}`, value: net, change: changes.net, upIsGood: true, icon: net >= 0 ? TrendingUp : TrendingDown, trend: series.map((p) => p.cumulative), color: "hsl(var(--primary))" },
  ];
  return (
    <div className="grid grid-cols-2 gap-3 lg:grid-cols-4" role="list" aria-label="Key figures">
      <div role="listitem" className="col-span-2 rounded-2xl border border-border/70 bg-card p-4 lg:col-span-1">
        <div className="flex items-center justify-between gap-2">
          <p className="text-[11px] font-semibold uppercase tracking-wider text-muted-foreground">Owed to you</p>
          {overdueCount ? <AlertCircle className="h-4 w-4 text-destructive" aria-hidden="true" /> : <Clock className="h-4 w-4 text-muted-foreground" aria-hidden="true" />}
        </div>
        <p className="mt-2 truncate text-2xl font-black tracking-tight">{fmtMoney(owed, currency)}</p>
        <p className={cn("mt-1 text-[11px]", overdueCount ? "font-semibold text-destructive" : "text-muted-foreground")}>
          {overdueCount ? `${overdueCount} overdue · ` : ""}{owedCount} awaiting payment
        </p>
      </div>
      {metrics.map((m) => (
        <div key={m.key} role="listitem" className="rounded-2xl border border-border/70 bg-card p-4">
          <div className="flex items-center justify-between gap-2">
            <p className="truncate text-[11px] font-semibold uppercase tracking-wider text-muted-foreground">{m.label}</p>
            <m.icon className="h-4 w-4 shrink-0 text-muted-foreground" aria-hidden="true" />
          </div>
          <p className="mt-2 truncate text-2xl font-black tracking-tight">{fmtMoney(m.value, currency)}</p>
          <div className="mt-1"><Delta change={m.change} upIsGood={m.upIsGood} /></div>
          <div className="mt-2"><KrePaySparkline values={m.trend} color={m.color} /></div>
        </div>
      ))}
    </div>
  );
}
