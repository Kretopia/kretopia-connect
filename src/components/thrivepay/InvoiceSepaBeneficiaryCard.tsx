import { useMemo, useState } from "react";
import { supabase } from "@/integrations/supabase/client";
import { Card, CardContent, CardHeader, CardTitle, CardDescription } from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Dialog, DialogContent, DialogDescription, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import {
  AlertDialog,
  AlertDialogAction,
  AlertDialogCancel,
  AlertDialogContent,
  AlertDialogDescription,
  AlertDialogFooter,
  AlertDialogHeader,
  AlertDialogTitle,
} from "@/components/ui/alert-dialog";
import { Landmark, CheckCircle2, Plus, Link2 } from "lucide-react";
import { KretopiaSpinner } from "@/components/brand/KretopiaLoader";
import { BankLogo } from "@/components/banks/BankLogo";
import { BankPicker } from "@/components/banks/BankPicker";
import { useAuth } from "@/hooks/useAuth";
import { useToast } from "@/hooks/use-toast";
import { useConnectedBank } from "@/hooks/useConnectedBank";
import { getBankLinkProvider } from "@/lib/bankLinking";
import { resolveBank, type BankEntry } from "@/lib/banks/bankRegistry";
import { rememberBankPick, summarizeConnectedBank } from "@/lib/banks/connectedBank";
import { maskFromParts, normalizeIban } from "@/lib/banks/iban";

const errorText = (e: unknown): string | undefined =>
  typeof e === "object" && e !== null && "message" in e && typeof e.message === "string" ? e.message : undefined;

/**
 * The creator's bank for invoice payments: where a client's bank transfer goes. Money never routes through
 * Kretopia here: a client who chooses this option sends a SEPA credit transfer straight to this account,
 * from their own bank. Kretopia does not hold or guarantee payments.
 */
export function InvoiceSepaBeneficiaryCard() {
  const { toast } = useToast();
  const { user } = useAuth();
  const bankLink = getBankLinkProvider();
  const { connected, loading, setConnected } = useConnectedBank();
  const [saving, setSaving] = useState(false);
  const [removing, setRemoving] = useState(false);
  const [formOpen, setFormOpen] = useState(false);
  const [confirmRemove, setConfirmRemove] = useState(false);
  const [name, setName] = useState("");
  const [iban, setIban] = useState("");
  const [bic, setBic] = useState("");
  const [bankName, setBankName] = useState("");
  const [pickedBank, setPickedBank] = useState<BankEntry | null>(null);

  const detected = useMemo(() => (normalizeIban(iban).length >= 8 ? resolveBank({ iban, bic }) : null), [iban, bic]);

  const openForm = () => {
    setName(connected?.beneficiaryName ?? "");
    setBic(connected?.bic ?? "");
    setBankName(connected?.bank?.name ?? "");
    setPickedBank(connected?.bank ?? null);
    setIban("");
    setFormOpen(true);
  };

  const closeForm = (open: boolean) => {
    setFormOpen(open);
    if (!open) setIban("");
  };

  const handleSave = async () => {
    setSaving(true);
    try {
      const { error } = await supabase.rpc("set_invoice_sepa_beneficiary", {
        p_beneficiary_name: name,
        p_iban: iban,
        p_bic: bic || null,
      });
      if (error) throw error;
      // The bank's tile: what the IBAN names, else what was picked (or typed exactly) in the bank field.
      const chosen = pickedBank ?? resolveBank({ bankName });
      rememberBankPick(user?.id, chosen);
      setConnected(summarizeConnectedBank(name, iban, bic || null, chosen));
      setIban("");
      setFormOpen(false);
      toast({ title: "Bank transfer details saved", description: "Your future invoice payment pages can now offer bank transfer." });
    } catch (e) {
      toast({ title: "Couldn't save", description: errorText(e) || "Check the IBAN and try again.", variant: "destructive" });
    } finally {
      setSaving(false);
    }
  };

  const handleRemove = async () => {
    setRemoving(true);
    try {
      const { error } = await supabase.rpc("remove_invoice_sepa_beneficiary");
      if (error) throw error;
      setConnected(null);
      setConfirmRemove(false);
      toast({ title: "Bank removed", description: "New invoices won't offer bank transfer until you add an account again." });
    } catch (e) {
      toast({ title: "Couldn't remove", description: errorText(e) || "Try again in a moment.", variant: "destructive" });
    } finally {
      setRemoving(false);
    }
  };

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
                <Button variant="ghost" size="sm" className="min-h-11 text-destructive hover:text-destructive" onClick={() => setConfirmRemove(true)}>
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

      <Dialog open={formOpen} onOpenChange={closeForm}>
        <DialogContent brand blurBackdrop className="max-w-sm sm:max-w-md">
          <DialogHeader>
            <DialogTitle>{connected ? "Edit bank details" : "Add your bank"}</DialogTitle>
            <DialogDescription>
              Shown to clients on your invoice payment page. Re-enter the IBAN to change it; it is never displayed in full afterwards.
            </DialogDescription>
          </DialogHeader>
          <div className="space-y-3">
            <div className="space-y-1.5">
              <Label htmlFor="sepa-bank">Your bank</Label>
              <BankPicker id="sepa-bank" value={bankName} picked={pickedBank} onChange={setBankName} onPick={setPickedBank} />
            </div>
            <div className="space-y-1.5">
              <Label htmlFor="sepa-name">Beneficiary name</Label>
              <Input id="sepa-name" value={name} onChange={(e) => setName(e.target.value)} placeholder="As it appears on your bank account" autoComplete="off" />
            </div>
            <div className="space-y-1.5">
              <Label htmlFor="sepa-iban">IBAN</Label>
              <Input
                id="sepa-iban"
                value={iban}
                onChange={(e) => setIban(e.target.value)}
                placeholder={connected ? maskFromParts(connected.country, connected.last4) : "DE00 0000 0000 0000 0000 00"}
                className="font-mono"
                autoComplete="off"
                spellCheck={false}
              />
              {detected && (
                <p className="flex items-center gap-2 pt-1 text-xs text-muted-foreground" role="status">
                  <BankLogo bank={detected} size="sm" /> {detected.name}
                </p>
              )}
            </div>
            <div className="space-y-1.5">
              <Label htmlFor="sepa-bic">BIC / SWIFT (optional)</Label>
              <Input id="sepa-bic" value={bic} onChange={(e) => setBic(e.target.value)} placeholder="COBADEFFXXX" className="font-mono" autoComplete="off" spellCheck={false} />
            </div>
          </div>
          <div className="flex gap-2">
            <Button onClick={handleSave} disabled={saving || !name.trim() || !iban.trim()} className="min-h-11 flex-1">
              {saving && <KretopiaSpinner className="mr-1.5 h-3.5 w-3.5" />}
              Save
            </Button>
            <Button variant="outline" onClick={() => closeForm(false)} className="min-h-11">Cancel</Button>
          </div>
        </DialogContent>
      </Dialog>

      <AlertDialog open={confirmRemove} onOpenChange={setConfirmRemove}>
        <AlertDialogContent>
          <AlertDialogHeader>
            <AlertDialogTitle>Remove this bank?</AlertDialogTitle>
            <AlertDialogDescription>
              Clients won't be offered bank transfer on new invoice pages until you add an account again. Invoices already paid are not affected.
            </AlertDialogDescription>
          </AlertDialogHeader>
          <AlertDialogFooter>
            <AlertDialogCancel disabled={removing}>Keep it</AlertDialogCancel>
            <AlertDialogAction
              disabled={removing}
              onClick={(e) => {
                e.preventDefault();
                void handleRemove();
              }}
            >
              {removing && <KretopiaSpinner className="mr-1.5 h-3.5 w-3.5" />}
              Remove bank
            </AlertDialogAction>
          </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>
    </Card>
  );
}

export default InvoiceSepaBeneficiaryCard;
