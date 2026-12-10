import type { SpendingSlice } from "@/lib/krePayAnalytics";
import { fmtMoney } from "@/lib/krePayMoney";
import { KrePayPanel } from "./KrePayPanel";

const titleCase = (s: string) => s.charAt(0).toUpperCase() + s.slice(1).replace(/[_-]+/g, " ");

/** What went out in the last 30 days by category, as ranked bars with their share: one hue, the number beside each bar. */
export function KrePaySpendingBars({ slices, currency, embedded }: { slices: SpendingSlice[]; currency: string; embedded?: boolean }) {
  const top = slices.slice(0, 6);
  const rest = slices.slice(6);
  const rows = rest.length ? [...top, { category: "other", amount: rest.reduce((a, s) => a + s.amount, 0), share: rest.reduce((a, s) => a + s.share, 0) }] : top;
  const max = Math.max(...rows.map((r) => r.amount), 0);
  return (
    <KrePayPanel embedded={embedded} title="Where it went" description="Spending by category, last 30 days.">
      {rows.length === 0 ? (
        <p className="rounded-2xl border border-dashed border-border px-4 py-8 text-center text-sm text-muted-foreground">No expenses in the last 30 days. Scan a receipt and it is sorted here.</p>
      ) : (
        <ul className="space-y-3">
          {rows.map((r) => (
            <li key={r.category}>
              <div className="mb-1 flex items-baseline justify-between gap-3 text-xs">
                <span className="truncate font-medium">{titleCase(r.category)}</span>
                <span className="k-gradient-text shrink-0 font-black">{fmtMoney(r.amount, currency)} <span className="font-normal text-muted-foreground">· {Math.round(r.share * 100)}%</span></span>
              </div>
              <div className="h-2.5 overflow-hidden rounded-full bg-muted" role="img" aria-label={`${titleCase(r.category)} ${fmtMoney(r.amount, currency)}, ${Math.round(r.share * 100)} percent`}>
                <div className="h-full rounded-full bg-primary" style={{ width: `${max ? Math.max(2, (r.amount / max) * 100) : 0}%` }} />
              </div>
            </li>
          ))}
        </ul>
      )}
    </KrePayPanel>
  );
}
