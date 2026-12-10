import { AlertCircle, CheckCircle2, Clock, FileEdit, type LucideIcon } from "lucide-react";
import { cn } from "@/lib/utils";
import { fmtMoney } from "@/lib/krePayMoney";
import type { PipelineKey, PipelineSlice } from "@/lib/krePayAnalytics";
import { KrePayPanel } from "./KrePayPanel";

const LOOK: Record<PipelineKey, { icon: LucideIcon; bar: string; text: string }> = {
  draft: { icon: FileEdit, bar: "bg-muted-foreground/50", text: "text-muted-foreground" },
  sent: { icon: Clock, bar: "bg-primary", text: "text-primary" },
  overdue: { icon: AlertCircle, bar: "bg-destructive", text: "text-destructive" },
  paid: { icon: CheckCircle2, bar: "bg-success", text: "text-success" },
};

/**
 * Where every invoice stands, as one segmented bar (a share of the total) and a row per stage with its icon, label, count and
 * amount: status is never carried by colour alone.
 */
export function KrePayPipeline({ slices, currency, embedded }: { slices: PipelineSlice[]; currency: string; embedded?: boolean }) {
  const total = slices.reduce((sum, s) => sum + s.amount, 0);
  const count = slices.reduce((sum, s) => sum + s.count, 0);
  return (
    <KrePayPanel embedded={embedded} title="Invoice pipeline" description="From draft to paid, in this currency.">
      {count === 0 ? (
        <p className="rounded-2xl border border-dashed border-border px-4 py-8 text-center text-sm text-muted-foreground">No invoices yet. Create one and it appears here, stage by stage.</p>
      ) : (
        <>
          <div className="flex h-3 w-full gap-0.5 overflow-hidden rounded-full bg-muted" role="img" aria-label={slices.map((s) => `${s.label} ${fmtMoney(s.amount, currency)}`).join(", ")}>
            {slices.filter((s) => s.amount > 0).map((s) => (
              <div key={s.key} className={cn("h-full first:rounded-l-full last:rounded-r-full", LOOK[s.key].bar)} style={{ width: `${total ? (s.amount / total) * 100 : 0}%` }} />
            ))}
          </div>
          <ul className="mt-4 grid gap-2 sm:grid-cols-2">
            {slices.map((s) => {
              const look = LOOK[s.key];
              return (
                <li key={s.key} className="flex items-center gap-3 rounded-2xl border border-border/60 bg-background/60 p-3">
                  <span className={cn("grid size-9 shrink-0 place-items-center rounded-full bg-muted", look.text)}><look.icon className="h-4 w-4" aria-hidden="true" /></span>
                  <div className="min-w-0 flex-1">
                    <p className="truncate text-xs font-semibold">{s.label}</p>
                    <p className="text-[11px] text-muted-foreground">{s.count} invoice{s.count === 1 ? "" : "s"}</p>
                  </div>
                  <p className="k-gradient-text shrink-0 text-sm font-black">{fmtMoney(s.amount, currency)}</p>
                </li>
              );
            })}
          </ul>
        </>
      )}
    </KrePayPanel>
  );
}
