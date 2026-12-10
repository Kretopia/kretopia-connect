import { useState } from "react";
import { format } from "date-fns";
import { Badge } from "@/components/ui/badge";
import { cn } from "@/lib/utils";
import { formatCurrencyAmount } from "@/lib/currency";
import type { Commission, CommissionTotals } from "@/lib/talentManagerAnalytics";

type Filter = "all" | "pending" | "paid";

interface TalentEarningsProps {
  commissions: Commission[];
  totals: CommissionTotals;
  rate: number;
  formatAmount: (n: number) => string;
}

/**
 * The commissions booked on the manager's talents: each row says what it came from, the rate and the gross it was taken from, and
 * whether it is paid. Totals add only amounts in one currency; commissions in another stay listed, in their own currency.
 */
export function TalentEarnings({ commissions, totals, rate, formatAmount }: TalentEarningsProps) {
  const [filter, setFilter] = useState<Filter>("all");
  const rows = commissions.filter((c) => filter === "all" || c.status === filter);

  if (commissions.length === 0) {
    return (
      <div className="rounded-3xl border border-dashed border-border bg-card px-4 py-12 text-center">
        <p className="k-gradient-text inline-block text-lg font-black tracking-tight">{rate}% on every job your talent completes</p>
        <p className="mx-auto mt-1 max-w-sm text-sm text-muted-foreground">Nothing has been booked yet. When a talent from your roster is paid for a job, the commission appears here as pending, then paid.</p>
      </div>
    );
  }

  return (
    <div className="space-y-3">
      <div className="grid grid-cols-2 gap-2">
        <div className="rounded-2xl border border-border/70 bg-card p-3"><p className="text-[11px] font-semibold uppercase tracking-wider text-muted-foreground">Paid</p><p className="k-gradient-text font-mono text-2xl font-black tabular-nums">{formatAmount(totals.paid)}</p></div>
        <div className="rounded-2xl border border-border/70 bg-card p-3"><p className="text-[11px] font-semibold uppercase tracking-wider text-muted-foreground">Pending</p><p className="k-gradient-text font-mono text-2xl font-black tabular-nums">{formatAmount(totals.pending)}</p></div>
      </div>
      {totals.otherCurrency > 0 && <p className="text-xs text-muted-foreground">{totals.otherCurrency} commission{totals.otherCurrency === 1 ? " is" : "s are"} in another currency: listed below, not added to these totals.</p>}
      <div className="flex items-center gap-1 rounded-full bg-muted p-1 w-fit" role="group" aria-label="Filter commissions">
        {([["all", "All"], ["pending", "Pending"], ["paid", "Paid"]] as const).map(([id, label]) => (
          <button key={id} type="button" aria-pressed={filter === id} onClick={() => setFilter(id)} className={cn("min-h-9 rounded-full px-3 text-xs font-semibold transition-colors", filter === id ? "bg-primary text-primary-foreground shadow-[var(--shadow-glow)]" : "text-muted-foreground")}>{label}</button>
        ))}
      </div>
      {rows.length === 0 ? (
        <p className="rounded-2xl border border-dashed border-border px-4 py-8 text-center text-sm text-muted-foreground">No {filter} commission.</p>
      ) : (
        <ul className="space-y-2">
          {rows.slice(0, 50).map((c) => (
            <li key={c.id} className="flex items-center justify-between gap-3 rounded-2xl border border-border/70 bg-card p-3">
              <div className="min-w-0">
                <p className="truncate text-sm font-semibold capitalize">{c.source_type.replace(/_/g, " ")} booking</p>
                <p className="truncate text-xs text-muted-foreground">{format(new Date(c.created_at), "MMM d, yyyy")} · {c.commission_rate}% of {formatCurrencyAmount(c.gross_amount, c.currency) ?? c.gross_amount.toFixed(2)}</p>
              </div>
              <div className="shrink-0 text-right">
                <p className="k-gradient-text font-mono text-base font-black tabular-nums">{formatCurrencyAmount(c.commission_amount, c.currency) ?? c.commission_amount.toFixed(2)}</p>
                <Badge variant={c.status === "paid" ? "default" : "secondary"} className="rounded-full text-[10px] capitalize">{c.status}</Badge>
              </div>
            </li>
          ))}
        </ul>
      )}
      {rows.length > 50 && <p className="text-center text-xs text-muted-foreground">Showing the latest 50 of {rows.length}.</p>}
    </div>
  );
}
