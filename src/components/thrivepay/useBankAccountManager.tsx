import { useMemo, useState, type ReactNode } from "react";
import { supabase } from "@/integrations/supabase/client";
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
import { Landmark } from "lucide-react";
import { KretopiaSpinner } from "@/components/brand/KretopiaLoader";
import { BankLogo } from "@/components/banks/BankLogo";
import { BankPicker } from "@/components/banks/BankPicker";
import { useAuth } from "@/hooks/useAuth";
import { useToast } from "@/hooks/use-toast";
import { useConnectedBank } from "@/hooks/useConnectedBank";
import { resolveBank, type BankEntry } from "@/lib/banks/bankRegistry";
import { rememberBankPick, summarizeConnectedBank } from "@/lib/banks/connectedBank";
import { maskFromParts, normalizeIban } from "@/lib/banks/iban";

const errorText = (e: unknown): string | undefined =>
  typeof e === "object" && e !== null && "message" in e && typeof e.message === "string" ? e.message : undefined;

/**
 * Adding, editing and removing the bank clients pay invoices into, as modals. One owner of that state, used by the
 * "Bank transfer for invoices" card and by the KrePay deck, so "Manage" opens the same modal everywhere. Money never
 * routes through Kretopia here: a client sends a SEPA credit transfer straight to this account.
 */
export function useBankAccountManager(): { connected: ReturnType<typeof useConnectedBank>["connected"]; loading: boolean; openForm: () => void; askRemove: () => void; dialogs: ReactNode } {
  const { toast } = useToast();
  const { user } = useAuth();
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
      rememberBankPick(user?.id, null);
      setConnected(null);
      setConfirmRemove(false);
      setFormOpen(false);
      toast({ title: "Bank removed", description: "New invoices won't offer bank transfer until you add an account again." });
    } catch (e) {
      toast({ title: "Couldn't remove", description: errorText(e) || "Try again in a moment.", variant: "destructive" });
    } finally {
      setRemoving(false);
    }
  };

  const dialogs = (
    <>
      <Dialog open={formOpen} onOpenChange={closeForm}>
        <DialogContent brand blurBackdrop className="max-w-sm sm:max-w-md">
          <DialogHeader>
            <DialogTitle className="flex items-center gap-2"><Landmark className="h-5 w-5 text-primary" aria-hidden="true" />{connected ? "Manage your bank" : "Add your bank"}</DialogTitle>
            <DialogDescription>
              Shown to clients on your invoice payment page. Re-enter the IBAN to change it; it is never displayed in full afterwards.
            </DialogDescription>
          </DialogHeader>
          {connected && (
            <div className="flex items-center gap-3 rounded-xl border border-border/60 bg-card/70 p-3" aria-label="Current bank">
              <BankLogo bank={connected.bank} size="md" />
              <div className="min-w-0 flex-1">
                <p className="truncate text-sm font-semibold">{connected.bank?.name ?? "Your bank account"}</p>
                <p className="truncate font-mono text-xs text-muted-foreground">{maskFromParts(connected.country, connected.last4)}</p>
              </div>
            </div>
          )}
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
          {connected && (
            <Button variant="ghost" className="min-h-11 text-destructive hover:text-destructive" onClick={() => setConfirmRemove(true)}>
              Remove this bank
            </Button>
          )}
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
    </>
  );

  return { connected, loading, openForm, askRemove: () => setConfirmRemove(true), dialogs };
}
