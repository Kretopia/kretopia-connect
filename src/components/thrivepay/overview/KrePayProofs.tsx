import { BadgeCheck, ChevronRight, ReceiptText, ShieldAlert } from "lucide-react";
import { formatDistanceToNow } from "date-fns";
import { KretopiaLoader } from "@/components/brand/KretopiaLoader";
import { Button } from "@/components/ui/button";
import { fmtMoney } from "@/lib/krePayMoney";
import type { PaymentProof } from "@/lib/krePayProofs";
import { KrePayPanel } from "./KrePayPanel";

interface KrePayProofsProps {
  proofs: PaymentProof[] | undefined;
  loading: boolean;
  failed: boolean;
  live: boolean;
  onRetry: () => void;
  onOpen: (proof: PaymentProof) => void;
}

/** Payments as they land: every paid invoice with a proof behind it. The list refreshes the moment an invoice is paid. */
export function KrePayProofs({ proofs, loading, failed, live, onRetry, onOpen }: KrePayProofsProps) {
  return (
    <KrePayPanel
      title="Proofs of payment"
      description="Every paid invoice, with a receipt you can share."
      action={
        <span className="inline-flex items-center gap-1.5 rounded-full border border-border bg-background px-2.5 py-1 text-[10px] font-semibold uppercase tracking-wider text-muted-foreground">
          <span aria-hidden className={live ? "size-1.5 rounded-full bg-success motion-safe:animate-pulse" : "size-1.5 rounded-full bg-muted-foreground/50"} />
          {live ? "Live" : "Updates on refresh"}
        </span>
      }
    >
      {loading ? (
        <div className="flex h-32 items-center justify-center"><KretopiaLoader label="Loading proofs" /></div>
      ) : failed ? (
        <div className="flex flex-col items-start gap-3 text-sm text-muted-foreground">
          <p>Couldn't load your proofs right now.</p>
          <Button variant="outline" size="sm" className="min-h-11" onClick={onRetry}>Try again</Button>
        </div>
      ) : !proofs?.length ? (
        <div className="flex flex-col items-center gap-2 rounded-2xl border border-dashed border-border px-4 py-8 text-center">
          <ReceiptText className="h-6 w-6 text-muted-foreground" aria-hidden="true" />
          <p className="text-sm text-muted-foreground">No payments yet. When an invoice is paid, its proof appears here at once.</p>
        </div>
      ) : (
        <ul className="space-y-2">
          {proofs.slice(0, 8).map((p) => (
            <li key={p.id}>
              <button type="button" onClick={() => onOpen(p)} className="flex min-h-14 w-full items-center gap-3 rounded-2xl border border-border/60 bg-background/60 p-3 text-left transition-colors hover:bg-muted/50 focus-visible:outline focus-visible:outline-2 focus-visible:outline-ring">
                <span className={p.providerConfirmed ? "grid size-9 shrink-0 place-items-center rounded-full bg-success/10 text-success" : "grid size-9 shrink-0 place-items-center rounded-full bg-muted text-muted-foreground"}>
                  {p.providerConfirmed ? <BadgeCheck className="h-4 w-4" aria-hidden="true" /> : <ShieldAlert className="h-4 w-4" aria-hidden="true" />}
                </span>
                <span className="min-w-0 flex-1">
                  <span className="block truncate text-sm font-semibold">{p.client ?? "Client"}{p.invoiceNumber ? ` · ${p.invoiceNumber}` : ""}</span>
                  <span className="block truncate text-[11px] text-muted-foreground">
                    {p.providerConfirmed ? "Confirmed by Stripe" : "Recorded by you"} · {formatDistanceToNow(new Date(p.paidAt), { addSuffix: true })}
                  </span>
                </span>
                <span className="shrink-0 text-sm font-bold text-success">{fmtMoney(p.amount, p.currency)}</span>
                <ChevronRight className="h-4 w-4 shrink-0 text-muted-foreground" aria-hidden="true" />
              </button>
            </li>
          ))}
        </ul>
      )}
    </KrePayPanel>
  );
}
