import { Bar, BarChart, CartesianGrid, Cell, ResponsiveContainer, Tooltip, XAxis, YAxis } from "recharts";
import type { InflowBucket } from "@/lib/krePayAnalytics";
import { fmtMoney } from "@/lib/krePayMoney";
import { KrePayPanel } from "./KrePayPanel";

interface KrePayInflowChartProps {
  buckets: InflowBucket[];
  undated: { amount: number; count: number };
  total: number;
  currency: string;
  embedded?: boolean;
}

const compact = (n: number) => new Intl.NumberFormat(undefined, { notation: "compact", maximumFractionDigits: 1 }).format(n);

function Tip({ active, payload, currency }: { active?: boolean; payload?: { payload: InflowBucket }[]; currency: string }) {
  const b = payload?.[0]?.payload;
  if (!active || !b) return null;
  return (
    <div className="rounded-xl border border-border bg-popover px-3 py-2 text-xs shadow-lg">
      <p className="font-semibold">{b.overdue ? "Already overdue" : `Week of ${b.label}`}</p>
      <p className="text-muted-foreground">{b.count} invoice{b.count === 1 ? "" : "s"} · {fmtMoney(b.amount, currency)}</p>
    </div>
  );
}

/**
 * What is due week by week from invoices already sent. It uses the due dates on the invoices, not a guess of when a client will
 * pay, and says so. Overdue money is its own first bar, in the status colour for trouble.
 */
export function KrePayInflowChart({ buckets, undated, total, currency, embedded }: KrePayInflowChartProps) {
  const empty = total === 0;
  return (
    <KrePayPanel embedded={embedded} title="Expected inflow" description="Sent invoices by due date, the next 8 weeks. Due dates, not predictions.">
      {empty ? (
        <p className="rounded-2xl border border-dashed border-border px-4 py-8 text-center text-sm text-muted-foreground">Nothing is waiting on a due date. Sent invoices show up here by the week they are due.</p>
      ) : (
        <>
          <p className="k-gradient-text mb-2 inline-block text-2xl font-black tracking-tight">{fmtMoney(total, currency)} <span className="text-xs font-medium text-muted-foreground">outstanding</span></p>
          <div role="img" aria-label={`${fmtMoney(total, currency)} outstanding across ${buckets.filter((b) => b.amount > 0).length} due periods`}>
            <ResponsiveContainer width="100%" height={200}>
              <BarChart data={buckets} margin={{ top: 8, right: 4, left: -8, bottom: 0 }}>
                <CartesianGrid stroke="hsl(var(--border))" strokeOpacity={0.6} vertical={false} />
                <XAxis dataKey="label" tick={{ fontSize: 11, fill: "hsl(var(--muted-foreground))" }} axisLine={false} tickLine={false} interval={0} />
                <YAxis tick={{ fontSize: 11, fill: "hsl(var(--muted-foreground))" }} axisLine={false} tickLine={false} width={52} tickFormatter={compact} />
                <Tooltip cursor={{ fill: "hsl(var(--muted))", fillOpacity: 0.5 }} content={<Tip currency={currency} />} />
                <Bar dataKey="amount" radius={[4, 4, 0, 0]} maxBarSize={28} isAnimationActive={false}>
                  {buckets.map((b, i) => <Cell key={`${b.label}-${i}`} fill={b.overdue ? "hsl(var(--destructive))" : "hsl(var(--primary))"} />)}
                </Bar>
              </BarChart>
            </ResponsiveContainer>
          </div>
          {undated.count > 0 && (
            <p className="mt-2 text-xs text-muted-foreground">{undated.count} sent invoice{undated.count === 1 ? " has" : "s have"} no due date ({fmtMoney(undated.amount, currency)}) and {undated.count === 1 ? "is" : "are"} not on the chart.</p>
          )}
          <details className="mt-3 rounded-xl border border-border px-3 py-1">
            <summary className="flex min-h-11 cursor-pointer list-none items-center text-xs font-semibold">View as table</summary>
            <table className="mb-2 w-full text-left text-xs">
              <caption className="sr-only">Outstanding invoices by due week</caption>
              <thead><tr className="border-b border-border text-muted-foreground"><th scope="col" className="py-2">Due</th><th scope="col" className="py-2">Invoices</th><th scope="col" className="py-2">Amount</th></tr></thead>
              <tbody>
                {buckets.filter((b) => b.count > 0).map((b, i) => (
                  <tr key={`${b.label}-${i}`} className="border-b border-border/60"><th scope="row" className="py-2 font-medium">{b.overdue ? "Overdue" : `Week of ${b.label}`}</th><td className="py-2">{b.count}</td><td className="py-2">{fmtMoney(b.amount, currency)}</td></tr>
                ))}
              </tbody>
            </table>
          </details>
        </>
      )}
    </KrePayPanel>
  );
}
