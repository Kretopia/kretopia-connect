import { PaymentDisclaimer } from "@/components/booking/PaymentDisclaimer";
import { useState } from "react";
import { useMutation } from "@tanstack/react-query";
import { ExternalLink } from "lucide-react";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { Checkbox } from "@/components/ui/checkbox";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { KretopiaSpinner } from "@/components/brand/KretopiaLoader";
import { formatIdr } from "@/components/booking/ServiceCard";
import { formatClock, formatDayLong } from "@/lib/booking/bookingTime";
import { callStudioEndpoint, ownerRpc, parseIdr, type StudioClaim, type StudioRequest } from "@/lib/booking/bookingStudioApi";

export const EXCEPTION_LABEL: Record<string, string> = { partial: "Less than requested", overpayment: "More than requested", late_hold_expired: "Arrived after the held time ran out" };

/** One client's "I have paid". Confirming is the only thing that records money, and only after the professional says they checked their own account. */
export function ClaimReview({ ownerId, request, claim, onChanged }: { ownerId: string; request: StudioRequest; claim: StudioClaim; onChanged: () => void }) {
  const [checked, setChecked] = useState(false);
  const [amount, setAmount] = useState(String(claim.claimed_idr));
  const [reason, setReason] = useState("");
  const [rejecting, setRejecting] = useState(false);
  const [note, setNote] = useState("");
  const [error, setError] = useState<string | null>(null);
  const fail = (e: unknown) => setError(e instanceof Error ? e.message : "Something went wrong. Please try again.");

  const open = useMutation({
    mutationFn: () => callStudioEndpoint<{ url: string }>({ action: "proof_link", claim_id: claim.id }),
    onSuccess: (r) => { window.open(r.url, "_blank", "noopener,noreferrer"); },
    onError: fail,
  });
  const review = useMutation({
    mutationFn: async (accept: boolean) => {
      if (accept) {
        const confirmed = parseIdr(amount);
        if (confirmed === null) throw new Error("Enter the amount you received.");
        await ownerRpc("booking_review_claim", { p_owner: ownerId, p_claim: claim.id, p_accept: true, p_checked_account: checked, p_confirmed_amount: confirmed, p_reason: null });
      } else {
        if (!reason.trim()) throw new Error("Add a short reason so your client knows what to fix.");
        await ownerRpc("booking_review_claim", { p_owner: ownerId, p_claim: claim.id, p_accept: false, p_checked_account: false, p_confirmed_amount: null, p_reason: reason.trim() });
      }
      return accept;
    },
    onSuccess: (accepted) => { setError(null); toast.success(accepted ? "Payment confirmed." : "Sent back to your client."); onChanged(); },
    onError: fail,
  });
  const resolve = useMutation({
    mutationFn: () => ownerRpc("booking_resolve_exception", { p_owner: ownerId, p_claim: claim.id, p_note: note.trim() || null }),
    onSuccess: () => { toast.success("Marked as handled."); onChanged(); },
    onError: fail,
  });

  const paidIso = claim.paid_at;
  return (
    <div className="space-y-2 rounded-md border border-border bg-card p-3 text-sm">
      <PaymentDisclaimer variant="studio" />
      <p className="text-foreground">Client says they paid <span className="font-semibold">{formatIdr(claim.claimed_idr)}</span> by {claim.method === "qris" ? "QRIS" : "bank transfer"} on {formatDayLong(paidIso, "Asia/Makassar")}, {formatClock(paidIso, "Asia/Makassar")}.</p>
      {claim.reference && <p className="text-muted-foreground">Reference <span className="font-mono text-foreground">{claim.reference}</span></p>}
      {claim.has_proof && <Button type="button" variant="outline" size="sm" className="min-h-11" disabled={open.isPending} onClick={() => open.mutate()}>{open.isPending ? <KretopiaSpinner className="h-4 w-4" /> : <ExternalLink className="mr-1 h-4 w-4" aria-hidden="true" />}Open screenshot</Button>}
      {claim.status === "PENDING_REVIEW" && (
        <>
          <p className="text-xs text-muted-foreground">A screenshot can be edited. Only your own bank or QRIS app shows what really arrived.</p>
          {!rejecting ? (
            <div className="space-y-2">
              <div className="flex items-start gap-2"><Checkbox id={`chk-${claim.id}`} checked={checked} onCheckedChange={(v) => setChecked(v === true)} className="mt-0.5" /><Label htmlFor={`chk-${claim.id}`} className="text-sm font-normal leading-snug text-foreground">I checked my own account and this money arrived.</Label></div>
              <div className="space-y-1.5"><Label htmlFor={`amt-${claim.id}`}>Amount you received (IDR)</Label><Input id={`amt-${claim.id}`} className="h-11 max-w-xs" inputMode="numeric" value={amount} onChange={(e) => setAmount(e.target.value)} /><p className="text-xs text-muted-foreground">Requested {formatIdr(request.amount_idr)}; already confirmed {formatIdr(request.net_received_idr)}.</p></div>
              <div className="flex flex-wrap gap-2">
                <Button type="button" variant="hero" className="min-h-11" disabled={!checked || review.isPending} onClick={() => { setError(null); review.mutate(true); }}>{review.isPending ? <KretopiaSpinner className="h-4 w-4" /> : "Confirm payment"}</Button>
                <Button type="button" variant="outline" className="min-h-11" disabled={review.isPending} onClick={() => setRejecting(true)}>I didn't receive it</Button>
              </div>
            </div>
          ) : (
            <div className="space-y-2">
              <div className="space-y-1.5"><Label htmlFor={`why-${claim.id}`}>What should your client know?</Label><Input id={`why-${claim.id}`} className="h-11" maxLength={500} value={reason} onChange={(e) => setReason(e.target.value)} placeholder="For example: nothing arrived under this reference" /></div>
              <div className="flex gap-2"><Button type="button" variant="destructive" className="min-h-11" disabled={review.isPending} onClick={() => { setError(null); review.mutate(false); }}>Send back</Button><Button type="button" variant="ghost" className="min-h-11" onClick={() => setRejecting(false)}>Back</Button></div>
            </div>
          )}
        </>
      )}
      {claim.status === "MERCHANT_CONFIRMED" && <p className="text-foreground">Confirmed {claim.confirmed_idr ? formatIdr(claim.confirmed_idr) : ""}.</p>}
      {claim.status === "REJECTED" && <p className="text-muted-foreground">Sent back{claim.rejection_reason ? `: ${claim.rejection_reason}` : "."}</p>}
      {claim.exception && !claim.exception_resolved_at && claim.status !== "REJECTED" && (
        <div className="space-y-2 rounded-md bg-secondary p-2">
          <p className="font-medium text-foreground">Needs your attention: {EXCEPTION_LABEL[claim.exception] ?? claim.exception}</p>
          <div className="flex flex-wrap items-center gap-2"><Input aria-label="Note on how you handled it" className="h-11 flex-1" maxLength={500} value={note} onChange={(e) => setNote(e.target.value)} placeholder="How you handled it (optional)" /><Button type="button" variant="outline" className="min-h-11" disabled={resolve.isPending} onClick={() => resolve.mutate()}>Mark handled</Button></div>
        </div>
      )}
      {claim.exception_resolved_at && claim.exception_note && <p className="text-xs text-muted-foreground">Handled: {claim.exception_note}</p>}
      {error && <p role="alert" className="text-sm text-destructive">{error}</p>}
    </div>
  );
}
