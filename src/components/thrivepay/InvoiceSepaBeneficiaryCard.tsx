import { Card, CardContent, CardHeader, CardTitle, CardDescription } from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import { Landmark, CheckCircle2, Plus, Link2 } from "lucide-react";
import { KretopiaSpinner } from "@/components/brand/KretopiaLoader";
import { BankLogo } from "@/components/banks/BankLogo";
import { getBankLinkProvider } from "@/lib/bankLinking";
import { maskFromParts } from "@/lib/banks/iban";
import { useBankAccountManager } from "./useBankAccountManager";

/**
 * The creator's bank for invoice payments: where a client's bank transfer goes. Money never routes through
 * Kretopia here: a client who chooses this option sends a SEPA credit transfer straight to this account,
 * from their own bank. Kretopia does not hold or guarantee payments.
 */
export function InvoiceSepaBeneficiaryCard() {
  const bankLink = getBankLinkProvider();
  const { connected, loading, openForm, askRemove, dialogs } = useBankAccountManager();

  if (loading) {
    return (
      <Card className="rounded-2xl border-border/60 shadow-none">
        <CardContent className="p-6 flex justify-center">
          <KretopiaSpinner className="h-5 w-5 text-muted-foreground" />
        </CardContent>
      </Card>
    );
  }

  return (
    <Card className="rounded-2xl border-border/60 shadow-none">
      <CardHeader>
        <CardTitle className="flex items-center gap-2 text-base">
          <Landmark className="h-5 w-5 text-primary" />
          Bank transfer for invoices
        </CardTitle>
        <CardDescription>
          EUR/SEPA only. When set, clients can pay your invoices by sending a bank transfer directly
          to this account. Kretopia does not hold or guarantee payments.
        </CardDescription>
      </CardHeader>
      <CardContent className="space-y-4">
        {connected ? (
          <article
            aria-label={`Connected bank: ${connected.bank?.name ?? "bank account"}`}
            className="relative overflow-hidden rounded-2xl border border-primary/20 bg-gradient-to-br from-primary/10 via-card to-accent/10 p-4 sm:p-5"
          >
            <div className="flex items-start gap-4">
              <BankLogo bank={connected.bank} size="lg" />
              <div className="min-w-0 flex-1">
                <p className="truncate text-base font-semibold text-foreground">{connected.bank?.name ?? "Your bank account"}</p>
                <p className="truncate text-sm text-muted-foreground">{connected.beneficiaryName}</p>
                <p className="mt-2 font-mono text-lg tracking-wider text-foreground" aria-label={`Account ending ${connected.last4}`}>
                  {maskFromParts(connected.country, connected.last4)}
                </p>
              </div>
            </div>
            <div className="mt-4 flex flex-wrap items-center justify-between gap-3">
              <span className="inline-flex items-center gap-1.5 text-sm font-medium text-success">
                <CheckCircle2 className="h-4 w-4" aria-hidden="true" /> Used for bank transfer on all your invoices
              </span>
              <div className="flex gap-2">
                <Button variant="outline" size="sm" className="min-h-11" onClick={openForm}>Edit details</Button>
                <Button variant="ghost" size="sm" className="min-h-11 text-destructive hover:text-destructive" onClick={askRemove}>
                  Remove
                </Button>
              </div>
            </div>
          </article>
        ) : (
          <div className="flex flex-col items-center gap-3 rounded-2xl border border-dashed border-border/70 bg-muted/20 px-4 py-8 text-center">
            <BankLogo bank={null} size="lg" />
            <div className="space-y-1">
              <p className="text-sm font-medium text-foreground">No bank connected yet</p>
              <p className="text-sm text-muted-foreground">Add your bank so clients can pay an invoice by transfer.</p>
            </div>
            <Button size="sm" className="min-h-11" onClick={openForm}>
              <Plus className="mr-1.5 h-4 w-4" aria-hidden="true" /> Add bank details
            </Button>
          </div>
        )}

        {/* Live linking is not available: this saves the details you type, it cannot see your account. */}
        <div className="flex flex-wrap items-center justify-between gap-3 rounded-xl border border-dashed border-border/70 px-3 py-2.5">
          <p id="bank-link-note" className="min-w-0 flex-1 text-xs text-muted-foreground">
            {bankLink.availability.live
              ? "Link your account to keep it in sync."
              : "Kretopia saves the details you type. It can't see your account or balance. Linking your bank in real time is coming soon."}
          </p>
          <Button variant="outline" size="sm" className="min-h-11 gap-1.5" disabled={!bankLink.availability.live} aria-describedby="bank-link-note">
            <Link2 className="h-4 w-4" aria-hidden="true" /> Connect in real time
            {!bankLink.availability.live && <span className="rounded-full bg-muted px-2 py-0.5 text-[10px] font-semibold text-muted-foreground">Coming soon</span>}
          </Button>
        </div>
      </CardContent>

      {dialogs}
    </Card>
  );
}

export default InvoiceSepaBeneficiaryCard;
