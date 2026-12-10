import { useQuery } from "@tanstack/react-query";
import { AlertCircle, ArrowRight, BadgeCheck, CheckCircle2, CircleDashed, ExternalLink, Landmark, RefreshCw, ShieldCheck, UserRound, Wallet } from "lucide-react";
import { Button } from "@/components/ui/button";
import { KretopiaSpinner } from "@/components/brand/KretopiaLoader";
import { supabase } from "@/integrations/supabase/client";
import { cn } from "@/lib/utils";
import { fmtMoney } from "@/lib/krePayMoney";
import { KrePayPanel } from "./KrePayPanel";
import { KREPAY_CTA_BLOCK, KREPAY_CTA_QUIET } from "@/lib/krePayCta";

export interface StripeConnectDetails {
  chargesEnabled?: boolean;
  payoutsEnabled?: boolean;
  detailsSubmitted?: boolean;
  disabledReason?: string | null;
  requirements: string[];
}

interface StripeConnectPanelProps {
  status: string;
  details: StripeConnectDetails | null;
  checking: boolean;
  onSetup: () => void;
  onRefresh: () => void;
  onManage: () => void;
}

interface Balance {
  available: number;
  pending: number;
  currency: string;
}

/** Stripe's own balance for the connected account, read through the payout service. Only asked for once the account is active. */
function useConnectBalance(enabled: boolean) {
  return useQuery({
    queryKey: ["krepay-connect-balance"],
    enabled,
    retry: false,
    staleTime: 60_000,
    queryFn: async (): Promise<Balance> => {
      const { data, error } = await supabase.functions.invoke("get-connect-balance");
      if (error || !data || data.error) throw new Error("balance unavailable");
      return { available: Number(data.available ?? 0), pending: Number(data.pending ?? 0), currency: String(data.currency ?? "usd").toUpperCase() };
    },
  });
}

type StepState = "done" | "current" | "todo";

function Step({ icon: Icon, title, body, state }: { icon: typeof UserRound; title: string; body: string; state: StepState }) {
  return (
    <li className="flex items-start gap-3">
      <span className={cn("grid size-9 shrink-0 place-items-center rounded-full", state === "done" ? "bg-success/10 text-success" : state === "current" ? "bg-primary/10 text-primary" : "bg-muted text-muted-foreground")}>
        {state === "done" ? <CheckCircle2 className="h-4 w-4" aria-hidden="true" /> : state === "current" ? <Icon className="h-4 w-4" aria-hidden="true" /> : <CircleDashed className="h-4 w-4" aria-hidden="true" />}
      </span>
      <div className="min-w-0">
        <p className="text-sm font-semibold">{title} <span className="sr-only">({state === "done" ? "done" : state === "current" ? "next" : "later"})</span></p>
        <p className="text-xs text-muted-foreground">{body}</p>
      </div>
    </li>
  );
}

/**
 * Stripe, said plainly. Clients pay through Stripe, Stripe pays out to your bank, and Kretopia never holds the money. The panel
 * shows the three things Stripe has to confirm (details, charges, payouts), what it still needs, and, once active, Stripe's
 * own balance for the account.
 */
export function StripeConnectPanel({ status, details, checking, onSetup, onRefresh, onManage }: StripeConnectPanelProps) {
  const connected = status !== "not_connected";
  const active = status === "active";
  const balance = useConnectBalance(active);

  const submitted = active || !!details?.detailsSubmitted;
  const charges = active || !!details?.chargesEnabled;
  const payouts = active || !!details?.payoutsEnabled;
  const steps: { icon: typeof UserRound; title: string; body: string; done: boolean }[] = [
    { icon: UserRound, title: "Details submitted", body: "Who you are and what you do, given once on Stripe's page.", done: submitted },
    { icon: ShieldCheck, title: "Charges enabled", body: "Clients can pay your invoices by card or wallet.", done: charges },
    { icon: Landmark, title: "Payouts enabled", body: "Stripe can send what you earned to your bank.", done: payouts },
  ];
  const firstOpen = steps.findIndex((s) => !s.done);

  return (
    <KrePayPanel
      title="Stripe payouts"
      description="How the money gets from your client to your bank."
      action={
        connected ? (
          <Button variant="outline" size="sm" className="min-h-11 gap-2" onClick={onRefresh} disabled={checking}>
            {checking ? <KretopiaSpinner className="h-4 w-4" /> : <RefreshCw className="h-4 w-4" aria-hidden="true" />} Refresh status
          </Button>
        ) : undefined
      }
    >
      <div className="mb-4 flex flex-wrap items-center gap-2 text-xs font-semibold" aria-label="How a payment travels">
        {[
          { icon: UserRound, label: "Client pays" },
          { icon: ShieldCheck, label: "Stripe processes" },
          { icon: Landmark, label: "Your bank" },
        ].map((node, i, all) => (
          <span key={node.label} className="inline-flex items-center gap-2">
            <span className="inline-flex min-h-9 items-center gap-1.5 rounded-full border border-border bg-background px-3"><node.icon className="h-3.5 w-3.5 text-primary" aria-hidden="true" />{node.label}</span>
            {i < all.length - 1 && <ArrowRight className="h-3.5 w-3.5 text-muted-foreground" aria-hidden="true" />}
          </span>
        ))}
      </div>

      {active ? (
        <div className="mb-4 grid gap-3 sm:grid-cols-2">
          <div className="rounded-2xl border border-success/30 bg-success/5 p-4">
            <p className="flex items-center gap-1.5 text-[11px] font-semibold uppercase tracking-wider text-success"><BadgeCheck className="h-3.5 w-3.5" aria-hidden="true" /> Available at Stripe</p>
            {balance.isLoading ? <KretopiaSpinner className="mt-2 h-5 w-5" /> : balance.data ? <p className="k-gradient-text mt-1 text-2xl font-black">{fmtMoney(balance.data.available, balance.data.currency)}</p> : <p className="mt-1 text-xs text-muted-foreground">Stripe's balance couldn't be read right now.</p>}
          </div>
          <div className="rounded-2xl border border-border/70 bg-background/60 p-4">
            <p className="flex items-center gap-1.5 text-[11px] font-semibold uppercase tracking-wider text-muted-foreground"><Wallet className="h-3.5 w-3.5" aria-hidden="true" /> Pending at Stripe</p>
            {balance.isLoading ? <KretopiaSpinner className="mt-2 h-5 w-5" /> : balance.data ? <p className="k-gradient-text mt-1 text-2xl font-black">{fmtMoney(balance.data.pending, balance.data.currency)}</p> : <p className="mt-1 text-xs text-muted-foreground">Unavailable.</p>}
          </div>
        </div>
      ) : (
        <ol className="mb-4 space-y-3">
          {steps.map((s, i) => <Step key={s.title} icon={s.icon} title={s.title} body={s.body} state={s.done ? "done" : i === firstOpen ? "current" : "todo"} />)}
        </ol>
      )}

      {!active && details?.requirements?.length ? (
        <div className="mb-4 rounded-2xl border border-warning/30 bg-warning/5 p-3">
          <p className="mb-1 flex items-center gap-1.5 text-xs font-semibold"><AlertCircle className="h-3.5 w-3.5 text-warning" aria-hidden="true" /> Stripe still needs</p>
          <ul className="space-y-0.5 text-xs text-muted-foreground">{details.requirements.slice(0, 6).map((r) => <li key={r}>• {r}</li>)}</ul>
        </div>
      ) : null}

      <div className="flex flex-col gap-2 sm:flex-row">
        {active ? (
          <Button variant="outline" className={KREPAY_CTA_QUIET} onClick={onManage}><ExternalLink className="h-4 w-4" aria-hidden="true" /> Open Stripe dashboard</Button>
        ) : (
          <Button className={KREPAY_CTA_BLOCK} onClick={onSetup}>
            <ExternalLink className="h-4 w-4" aria-hidden="true" /> {connected ? "Complete setup" : "Set up payout account"}
          </Button>
        )}
      </div>
      <p className="mt-3 text-[11px] text-muted-foreground">Stripe handles card processing and payouts. Timing and availability depend on Stripe's checks. Kretopia does not hold or guarantee payments.</p>
    </KrePayPanel>
  );
}
