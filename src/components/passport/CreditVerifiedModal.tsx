import { useEffect, useState } from "react";
import Confetti from "react-dom-confetti";
import { Check } from "lucide-react";
import { Dialog, DialogContent, DialogDescription, DialogTitle } from "@/components/ui/dialog";
import { Button } from "@/components/ui/button";
import { KretoScene } from "@/components/brand/KretoScene";
import { CREDIT_TRUST_LABEL, creditTrust, type CreditReward } from "@/lib/passport/creditRewards";

const CONFETTI = { angle: 90, spread: 90, startVelocity: 38, elementCount: 60, dragFriction: 0.12, duration: 2600, stagger: 3, width: "8px", height: "8px", colors: ["#a864fd", "#29cdff", "#78ff44", "#ff718d", "#fdff6a"] };

interface CreditVerifiedModalProps {
  reward: CreditReward | null;
  totalXp?: number | null;
  onClose: () => void;
}

/** Shown once per verified credit: the credit, its new status, the points it earned, and a short word of congratulation. Reduced motion skips the confetti. */
export function CreditVerifiedModal({ reward, totalXp, onClose }: CreditVerifiedModalProps) {
  const [burst, setBurst] = useState(false);
  useEffect(() => {
    if (!reward) { setBurst(false); return; }
    const reduced = typeof window !== "undefined" && window.matchMedia?.("(prefers-reduced-motion: reduce)").matches;
    if (reduced) return;
    const t = window.setTimeout(() => setBurst(true), 250);
    return () => window.clearTimeout(t);
  }, [reward]);
  const co = reward?.status === "peer";
  return (
    <Dialog open={!!reward} onOpenChange={(open) => { if (!open) onClose(); }}>
      <DialogContent className="max-w-sm overflow-hidden border-border p-0">
        <div className="relative h-28">
          <KretoScene scene="celebration" size="thumb" className="h-full w-full" />
          <span aria-hidden className="pointer-events-none absolute inset-x-0 bottom-0 h-10 bg-gradient-to-t from-card to-transparent" />
          <div className="pointer-events-none absolute inset-x-0 top-0 flex justify-center"><Confetti active={burst} config={CONFETTI} /></div>
        </div>
        <div className="space-y-4 px-5 pb-5 text-center">
          <div>
            <p className="font-mono text-[10px] font-bold uppercase tracking-[0.18em] text-muted-foreground">Credit {co ? "co-signed" : "verified"}</p>
            <DialogTitle className="mt-1 text-xl font-black">{reward?.creditName}</DialogTitle>
            <DialogDescription className="mt-1.5 text-sm leading-relaxed">
              {co ? "Someone who worked with you stood behind it." : "It was confirmed, and it now counts in your verified portfolio."} Well done.
            </DialogDescription>
          </div>
          <div className="flex items-center justify-center gap-3">
            <span className="inline-flex items-center gap-1.5 rounded-full border border-[hsl(var(--energy)/0.4)] bg-[hsl(var(--energy)/0.12)] px-3 py-1 text-xs font-semibold">
              <Check className="h-3.5 w-3.5 text-[hsl(var(--energy))]" aria-hidden />{CREDIT_TRUST_LABEL[creditTrust(reward?.status)]}
            </span>
            <span className="k-gradient-text text-2xl font-extrabold tabular-nums" aria-label={`${reward?.points} points earned`}>+{reward?.points} pts</span>
          </div>
          {typeof totalXp === "number" ? <p className="text-xs text-muted-foreground">You now have {totalXp.toLocaleString()} points.</p> : null}
          <Button variant="hero" className="min-h-11 w-full" onClick={onClose}>Keep building</Button>
        </div>
      </DialogContent>
    </Dialog>
  );
}

export default CreditVerifiedModal;
