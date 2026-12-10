import { AlertCircle, Clock, DollarSign, TrendingUp, type LucideIcon } from "lucide-react";
import { cn } from "@/lib/utils";

export interface EarningsKpiStats {
  totalIncome: number;
  totalSpend: number;
  pendingAmount: number;
  pendingCount: number;
  overdueAmount: number;
  overdueCount: number;
  totalInvoiced: number;
  totalInvoiceCount: number;
  marketplaceIncome: number;
  marketSalesCount: number;
  circleIncome: number;
  circleSubCount: number;
}

interface Cell {
  key: string;
  label: string;
  icon: LucideIcon;
  value: string;
  detail: string;
  /** Status colour for the detail line only; the figure itself always wears the Kretopia gradient. */
  warn?: boolean;
}

const money = (sym: string, n: number, digits = 2) => `${n < 0 ? "−" : ""}${sym}${Math.abs(n).toFixed(digits)}`;

/**
 * The four figures that matter, in one wrapped strip instead of eight cards. What the other four cards said (marketplace,
 * circles, invoiced, spend) is the detail line of the figure it belongs to.
 */
export function EarningsKpiStrip({ sym, stats, currency }: { sym: string; stats: EarningsKpiStats; currency: string }) {
  const net = stats.totalIncome - stats.totalSpend;
  const cells: Cell[] = [
    {
      key: "earned",
      label: "Total earned",
      icon: TrendingUp,
      value: money(sym, stats.totalIncome),
      detail: `Invoices · ${sym}${stats.marketplaceIncome.toFixed(0)} market (${stats.marketSalesCount}) · ${sym}${stats.circleIncome.toFixed(0)} circles (${stats.circleSubCount}) · ${currency}`,
    },
    {
      key: "pending",
      label: "Pending",
      icon: Clock,
      value: money(sym, stats.pendingAmount),
      detail: `${stats.pendingCount} awaiting payment · ${sym}${stats.totalInvoiced.toFixed(0)} invoiced (${stats.totalInvoiceCount})`,
    },
    {
      key: "outstanding",
      label: "Outstanding",
      icon: AlertCircle,
      value: money(sym, stats.overdueAmount),
      detail: stats.overdueCount ? `${stats.overdueCount} overdue` : "Nothing overdue",
      warn: stats.overdueCount > 0,
    },
    {
      key: "net",
      label: "Net profit",
      icon: DollarSign,
      value: money(sym, net),
      detail: `Income − ${sym}${stats.totalSpend.toFixed(0)} spend`,
    },
  ];
  return (
    <div className="grid grid-cols-2 overflow-hidden rounded-3xl border border-border/70 bg-card lg:grid-cols-4" role="list" aria-label="Earnings at a glance">
      {cells.map((c, i) => (
        <div key={c.key} role="listitem" className={cn("min-w-0 border-border/60 p-4", i % 2 === 1 && "border-l", i >= 2 && "border-t lg:border-t-0", i > 0 && "lg:border-l")}>
          <p className="flex items-center gap-1.5 text-[11px] font-semibold uppercase tracking-wider text-muted-foreground">
            <c.icon className="h-3.5 w-3.5 text-primary" aria-hidden="true" /> {c.label}
          </p>
          <p className="k-gradient-text mt-1.5 truncate font-mono text-2xl font-black tabular-nums tracking-tight">{c.value}</p>
          <p className={cn("mt-1 line-clamp-2 text-[11px]", c.warn ? "font-semibold text-destructive" : "text-muted-foreground")}>{c.detail}</p>
        </div>
      ))}
    </div>
  );
}
