import { useEffect, useState } from "react";
import { AlertCircle, CheckCircle2, ExternalLink, Landmark, ShieldCheck, UserCheck } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Dialog, DialogContent, DialogDescription, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { KretopiaSpinner } from "@/components/brand/KretopiaLoader";
import { KREPAY_CTA, KREPAY_CTA_QUIET } from "@/lib/krePayCta";
import { BrandLogo } from "@/components/BrandLogo";
import { supabase } from "@/integrations/supabase/client";
import { describePayoutError, type PayoutSetupProblem } from "@/lib/payoutSetupError";

interface PayoutSetupDialogProps {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  /** "pending" or "restricted" means onboarding was started and is not finished. */
  status: string;
  /** What Stripe still needs, when it has said. */
  requirements?: string[];
  /** Called once the account turns out to be connected already, so the page reads its status again. */
  onConnected: () => void;
}

const STEPS = [
  { icon: UserCheck, title: "Confirm who you are", body: "Stripe asks for your details once, on its own secure page." },
  { icon: Landmark, title: "Choose where payouts go", body: "Your bank account, set up with Stripe, not with Kretopia." },
  { icon: ShieldCheck, title: "Start receiving", body: "Timing and availability depend on Stripe's checks." },
] as const;

/**
 * "Set up payout account" as a centred Kretopia modal. Continuing asks the payout service for Stripe's onboarding link and goes
 * there in this tab (a new tab opened after a wait is blocked by many browsers, which left the button doing nothing). A failure
 * stays in the modal with its reason and a retry; nothing changes on the account unless Stripe's page is completed.
 */
export function PayoutSetupDialog({ open, onOpenChange, status, requirements = [], onConnected }: PayoutSetupDialogProps) {
  const [starting, setStarting] = useState(false);
  const [problem, setProblem] = useState<PayoutSetupProblem | null>(null);
  const [already, setAlready] = useState(false);
  const unfinished = status === "pending" || status === "restricted";

  useEffect(() => {
    if (open) {
      setProblem(null);
      setAlready(false);
    }
  }, [open]);

  const start = async () => {
    setStarting(true);
    setProblem(null);
    try {
      const { data, error } = await supabase.functions.invoke("create-connect-account");
      if (error || data?.error) {
        setProblem(await describePayoutError(error, data));
        return;
      }
      if (data?.status === "active" && !data?.url) {
        setAlready(true);
        onConnected();
        return;
      }
      if (typeof data?.url !== "string" || !data.url.startsWith("https://")) {
        setProblem({ message: "The payout service didn't return Stripe's setup page. Try again in a moment." });
        return;
      }
      window.location.assign(data.url);
    } catch (e) {
      setProblem(await describePayoutError(e));
    } finally {
      setStarting(false);
    }
  };

  return (
    <Dialog open={open} onOpenChange={(next) => { if (!starting) onOpenChange(next); }}>
      <DialogContent brand blurBackdrop className="max-w-sm sm:max-w-md">
        <DialogHeader>
          <div className="mb-1 flex items-center gap-2 text-xs text-muted-foreground">
            <BrandLogo lockup size="sm" />
            <span aria-hidden>→</span>
            <span className="font-semibold text-foreground">Stripe</span>
          </div>
          <DialogTitle className="flex items-center gap-2">
            <ShieldCheck className="h-5 w-5 text-primary" aria-hidden="true" />
            {unfinished ? "Finish your payout setup" : "Set up your payout account"}
          </DialogTitle>
          <DialogDescription>
            Payouts to your bank are handled by Stripe. Kretopia doesn't hold or guarantee payments.
          </DialogDescription>
        </DialogHeader>

        {already ? (
          <div role="status" className="flex items-center gap-2 rounded-xl border border-success/30 bg-success/5 p-3 text-sm">
            <CheckCircle2 className="h-4 w-4 shrink-0 text-success" aria-hidden="true" /> Your payout account is already connected.
          </div>
        ) : (
          <>
            <ol className="space-y-3">
              {STEPS.map((step, i) => (
                <li key={step.title} className="flex items-start gap-3">
                  <span className="grid size-9 shrink-0 place-items-center rounded-full bg-primary/10 text-primary"><step.icon className="h-4 w-4" aria-hidden="true" /></span>
                  <div className="min-w-0">
                    <p className="text-sm font-semibold">{i + 1}. {step.title}</p>
                    <p className="text-xs text-muted-foreground">{step.body}</p>
                  </div>
                </li>
              ))}
            </ol>

            <div className="rounded-xl border border-border/70 bg-muted/30 p-3">
              <p className="mb-1 text-xs font-semibold">Have ready</p>
              <ul className="space-y-0.5 text-xs text-muted-foreground">
                <li>• An ID document and your date of birth</li>
                <li>• Your address, and a phone number for verification</li>
                <li>• The IBAN of the bank that should receive payouts</li>
              </ul>
            </div>
            <p className="flex items-start gap-2 text-[11px] text-muted-foreground">
              <ShieldCheck className="mt-0.5 h-3.5 w-3.5 shrink-0 text-primary" aria-hidden="true" />
              You'll leave Kretopia for Stripe's page and come back here when you're done. Kretopia never sees your ID or bank login.
            </p>

            {unfinished && requirements.length > 0 && (
              <div className="rounded-xl border border-warning/30 bg-warning/5 p-3">
                <p className="mb-1 text-xs font-semibold">Stripe still needs</p>
                <ul className="space-y-0.5 text-xs text-muted-foreground">
                  {requirements.slice(0, 5).map((r) => <li key={r}>• {r}</li>)}
                </ul>
              </div>
            )}

            {problem && (
              <div role="alert" className="flex items-start gap-2 rounded-xl border border-destructive/40 bg-destructive/10 p-3 text-sm text-destructive">
                <AlertCircle className="mt-0.5 h-4 w-4 shrink-0" aria-hidden="true" />
                <div className="min-w-0">
                  <p className="font-medium">{problem.message}</p>
                  {problem.detail && <p className="mt-1 break-words text-xs text-destructive/80">{problem.detail}</p>}
                </div>
              </div>
            )}
          </>
        )}

        <div className="flex flex-col-reverse gap-2 sm:flex-row sm:justify-end">
          <Button variant="outline" className={KREPAY_CTA_QUIET} onClick={() => onOpenChange(false)} disabled={starting}>{already ? "Close" : "Not now"}</Button>
          {!already && (
            <Button className={KREPAY_CTA} onClick={() => void start()} disabled={starting}>
              {starting ? <KretopiaSpinner className="h-4 w-4" /> : <ExternalLink className="h-4 w-4" aria-hidden="true" />}
              {starting ? "Opening Stripe…" : problem ? "Try again" : "Continue to Stripe"}
            </Button>
          )}
        </div>
      </DialogContent>
    </Dialog>
  );
}
