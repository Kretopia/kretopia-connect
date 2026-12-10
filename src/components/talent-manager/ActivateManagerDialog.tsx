import { useState } from "react";
import { Check, Link2, ShieldCheck, Users } from "lucide-react";
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { KretopiaSpinner } from "@/components/brand/KretopiaLoader";
import { APP_URL } from "@/lib/constants";
import { buildReferralCode, MAX_CODE, MIN_CODE } from "@/lib/talentManagerCode";
import { KREPAY_CTA, KREPAY_CTA_QUIET } from "@/lib/krePayCta";

interface ActivateManagerDialogProps {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  busy: boolean;
  onActivate: (code: string) => void;
}

/**
 * Activating the manager profile: pick a code (or leave it blank for a generated one), see the link it makes, read what the link means,
 * then confirm. Fixed header and footer, so the dialog never changes size while the code is typed.
 */
export function ActivateManagerDialog({ open, onOpenChange, busy, onActivate }: ActivateManagerDialogProps) {
  const [code, setCode] = useState("");
  const cleaned = code.toUpperCase().replace(/[^A-Z0-9]/g, "");
  const built = buildReferralCode(code, () => "XXXXXX");
  const error = code.trim() && built.ok !== true ? built.error : null;
  const preview = code.trim() ? (built.ok === true ? built.code : cleaned || "…") : "MGR······";

  return (
    <Dialog open={open} onOpenChange={(v) => { if (!busy) onOpenChange(v); }}>
      <DialogContent brand blurBackdrop className="flex max-h-[90vh] w-[calc(100vw-2rem)] max-w-lg flex-col gap-0 overflow-hidden rounded-3xl p-0">
        <DialogHeader className="shrink-0 space-y-1 border-b border-border/60 p-5 text-left">
          <DialogTitle className="k-gradient-text inline-block text-xl font-black tracking-tight">Activate your manager profile</DialogTitle>
          <DialogDescription>Get your invite link. Talent who sign up through it are attributed to you.</DialogDescription>
        </DialogHeader>
        <div className="min-h-0 flex-1 space-y-4 overflow-y-auto p-5">
          <div className="space-y-2">
            <Label htmlFor="manager-code">Referral code (optional)</Label>
            <Input id="manager-code" value={code} onChange={(e) => setCode(e.target.value.toUpperCase())} placeholder="e.g. TTPANETWORK" maxLength={MAX_CODE} autoComplete="off" aria-invalid={!!error} aria-describedby="manager-code-help" className="min-h-11 font-mono" />
            <p id="manager-code-help" className={error ? "text-xs text-destructive" : "text-xs text-muted-foreground"} role={error ? "alert" : undefined}>{error ?? `${MIN_CODE} to ${MAX_CODE} letters or numbers. Leave it blank for a generated code.`}</p>
          </div>
          <div className="rounded-2xl border border-primary/25 bg-primary/5 p-3">
            <p className="flex items-center gap-1.5 text-[11px] font-semibold uppercase tracking-wider text-muted-foreground"><Link2 className="h-3.5 w-3.5" aria-hidden="true" />Your link will be</p>
            <p className="k-gradient-text mt-1 break-all font-mono text-base font-black">/join/{preview}</p>
            <p className="mt-0.5 break-all font-mono text-[11px] text-muted-foreground">{APP_URL}/join/{preview}</p>
          </div>
          <ul className="space-y-2 text-sm">
            {[
              [Users, "Your roster, in one place: who joined, when, and who is active."],
              [Check, "10% ongoing commission on every job your talent completes, not a one-time bonus."],
              [ShieldCheck, "Your link permanently connects talent to you. They can't be reassigned."],
            ].map(([Icon, text], i) => {
              const I = Icon as typeof Users;
              return <li key={i} className="flex items-start gap-2.5"><span className="mt-0.5 grid size-6 shrink-0 place-items-center rounded-full bg-primary/10 text-primary"><I className="h-3.5 w-3.5" aria-hidden="true" /></span><span className="text-muted-foreground">{text as string}</span></li>;
            })}
          </ul>
        </div>
        <DialogFooter className="shrink-0 gap-2 border-t border-border/60 p-4 sm:justify-between">
          <Button type="button" variant="outline" className={KREPAY_CTA_QUIET} disabled={busy} onClick={() => onOpenChange(false)}>Not now</Button>
          <Button type="button" className={KREPAY_CTA} disabled={busy || !!error} onClick={() => onActivate(code)}>
            {busy ? <KretopiaSpinner className="h-4 w-4" /> : <Users className="h-4 w-4" aria-hidden="true" />}
            Activate manager profile
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}
