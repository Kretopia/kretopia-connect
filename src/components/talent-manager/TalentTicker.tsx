import { ArrowDownRight, ArrowUpRight, Banknote, Hourglass, Minus, UserCheck, Users, type LucideIcon } from "lucide-react";
import { cn } from "@/lib/utils";
import { FeatureSparkline } from "@/components/features/kit/FeatureSparkline";

export type TalentTab = "roster" | "earnings" | "invite" | "representation" | "clients" | "jobs" | "commission";

export interface TalentTickerCell {
  key: string;
  symbol: string;
  label: string;
  /** Already formatted: a count or an amount. */
  value: string;
  detail: string;
  icon: LucideIcon;
  tab: TalentTab;
  /** Change against the period before, as a fraction; undefined hides the delta. */
  change?: number | null;
  trend?: number[];
  /** Drawn as a bar when there is no time series to draw. */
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

/** Builds the four cells from numbers the page already has. Pure, so it can be tested without a chart. */
export function tickerCells(input: {
  talents: number;
  active: number;
  pending: string;
  paid: string;
  hasPending: boolean;
  weekChange: number | null;
  rosterPerDay: number[];
  earnedPerDay: number[];
  currencyNote?: string;
}): TalentTickerCell[] {
  const share = input.talents ? Math.min(1, input.active / input.talents) : 0;
  return [
    { key: "roster", symbol: "ROST", label: "Your roster", value: String(input.talents), detail: "Talents who joined by your link", icon: Users, tab: "roster", change: input.weekChange, trend: input.rosterPerDay },
    { key: "active", symbol: "ACTV", label: "Active talents", value: String(input.active), detail: input.talents ? `${Math.round(share * 100)}% of your roster` : "Nobody has joined yet", icon: UserCheck, tab: "roster", share },
    { key: "pending", symbol: "PEND", label: "Pending commission", value: input.pending, detail: input.hasPending ? "Waiting to be paid" : "Nothing waiting", icon: Hourglass, tab: "earnings", share: input.hasPending ? 1 : 0 },
    { key: "paid", symbol: "PAID", label: "Commission paid", value: input.paid, detail: input.currencyNote ?? "Paid out to you", icon: Banknote, tab: "earnings", trend: input.earnedPerDay },
  ];
}

/** Talent Manager's ticker: four quotes in one strip (symbol, figure, change, shape), each a way into the section it counts. */
export function TalentTicker({ cells, loading, onSelect }: { cells: TalentTickerCell[]; loading: boolean; onSelect: (tab: TalentTab) => void }) {
  return (
    <div className="grid grid-cols-2 overflow-hidden rounded-3xl border border-border/70 bg-card lg:grid-cols-4" role="list" aria-label="Talent Manager at a glance" aria-busy={loading}>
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
