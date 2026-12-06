import { useState } from "react";
import { useMutation } from "@tanstack/react-query";
import { toast } from "sonner";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { KretopiaSpinner } from "@/components/brand/KretopiaLoader";
import { formatIdr } from "@/components/booking/ServiceCard";
import { ClaimReview } from "@/components/booking/studio/ClaimReview";
import { ownerRpc, parseIdr, type StudioProject } from "@/lib/booking/bookingStudioApi";

const REQUEST_STATUS: Record<string, string> = { DUE: "Waiting for payment", PENDING_REVIEW: "Needs your check", MERCHANT_CONFIRMED: "Confirmed", CANCELLED: "Cancelled", EXPIRED: "Expired" };
const CAN_REQUEST = ["ACCEPTED", "DEPOSIT_DUE", "CONFIRMED", "IN_PROGRESS", "DELIVERED"];

/** Payment requests for one project, and the client's claims against them. Money is only ever recorded by confirming a claim. */
export function PaymentsSection({ ownerId, project, onChanged }: { ownerId: string; project: StudioProject; onChanged: () => void }) {
  const [kind, setKind] = useState<"deposit" | "balance" | "other">(project.requests.length ? "balance" : "deposit");
  const [amount, setAmount] = useState(project.project.deposit_due_idr && !project.requests.length ? String(project.project.deposit_due_idr) : "");
  const [error, setError] = useState<string | null>(null);

  const create = useMutation({
    mutationFn: async () => {
      const value = parseIdr(amount);
      if (value === null) throw new Error("Enter the amount as a whole number of rupiah.");
      await ownerRpc("booking_create_payment_request", { p_owner: ownerId, p_project: project.project.id, p_kind: kind, p_amount: value, p_due_at: null, p_quote: null });
    },
    onSuccess: () => { setError(null); setAmount(""); toast.success("Payment request sent."); onChanged(); },
    onError: (e) => setError(e instanceof Error ? e.message : "Something went wrong. Please try again."),
  });

  return (
    <section aria-labelledby="pay-heading" className="space-y-3">
      <h3 id="pay-heading" className="text-sm font-semibold text-foreground">Payments</h3>
      <p className="text-sm text-muted-foreground">Confirmed so far: <span className="font-medium text-foreground">{formatIdr(project.project.net_received_idr)}</span>{project.project.total_idr ? ` of ${formatIdr(project.project.total_idr)}` : ""}.</p>
      {project.requests.map((r) => (
        <div key={r.id} className="space-y-2 rounded-md border border-border p-3">
          <div className="flex items-center justify-between gap-2"><p className="text-sm font-medium text-foreground">{r.kind === "deposit" ? "Deposit" : r.kind === "balance" ? "Balance" : "Payment"} {formatIdr(r.amount_idr)}</p><Badge variant="outline">{REQUEST_STATUS[r.status] ?? r.status}</Badge></div>
          {r.claims.map((c) => <ClaimReview key={c.id} ownerId={ownerId} request={r} claim={c} onChanged={onChanged} />)}
          {r.claims.length === 0 && r.status === "DUE" && <p className="text-xs text-muted-foreground">Waiting for your client to say they've paid.</p>}
        </div>
      ))}
      {CAN_REQUEST.includes(project.project.status) && (
        <form className="flex flex-wrap items-end gap-2" noValidate onSubmit={(e) => { e.preventDefault(); setError(null); create.mutate(); }}>
          <div className="space-y-1.5"><Label htmlFor="pr-kind">Ask for</Label>
            <Select value={kind} onValueChange={(v) => setKind(v as typeof kind)}><SelectTrigger id="pr-kind" className="min-h-11 w-36"><SelectValue /></SelectTrigger><SelectContent><SelectItem value="deposit">Deposit</SelectItem><SelectItem value="balance">Balance</SelectItem><SelectItem value="other">Other</SelectItem></SelectContent></Select></div>
          <div className="space-y-1.5"><Label htmlFor="pr-amount">Amount (IDR)</Label><Input id="pr-amount" className="h-11 w-40" inputMode="numeric" value={amount} onChange={(e) => setAmount(e.target.value)} /></div>
          <Button type="submit" variant="outline" className="min-h-11" disabled={create.isPending}>{create.isPending ? <KretopiaSpinner className="h-4 w-4" /> : "Request payment"}</Button>
        </form>
      )}
      {error && <p role="alert" className="text-sm text-destructive">{error}</p>}
    </section>
  );
}
