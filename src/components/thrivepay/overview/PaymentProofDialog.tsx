import { useState } from "react";
import { BadgeCheck, Copy, Download, FileCheck2, ShieldAlert } from "lucide-react";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { Dialog, DialogContent, DialogDescription, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { BrandLogo } from "@/components/BrandLogo";
import { KretopiaSpinner } from "@/components/brand/KretopiaLoader";
import { fmtMoney } from "@/lib/krePayMoney";
import { KREPAY_CTA, KREPAY_CTA_QUIET } from "@/lib/krePayCta";
import { maskProviderRef, METHOD_LABEL, proofText, type PaymentProof } from "@/lib/krePayProofs";

interface PaymentProofDialogProps {
  proof: PaymentProof | null;
  onOpenChange: (open: boolean) => void;
}

const when = (iso: string) => new Date(iso).toLocaleString(undefined, { dateStyle: "long", timeStyle: "short" });

function Row({ label, children }: { label: string; children: React.ReactNode }) {
  return (
    <div className="flex items-baseline justify-between gap-4 border-b border-border/60 py-2 text-sm last:border-0">
      <dt className="shrink-0 text-xs text-muted-foreground">{label}</dt>
      <dd className="min-w-0 break-words text-right font-medium">{children}</dd>
    </div>
  );
}

/** Builds the PDF receipt on demand: the PDF library is only fetched when someone asks for the file. */
async function downloadPdf(proof: PaymentProof, money: string) {
  const { PDFDocument, StandardFonts, rgb } = await import("pdf-lib");
  const doc = await PDFDocument.create();
  const page = doc.addPage([420, 560]);
  const font = await doc.embedFont(StandardFonts.Helvetica);
  const bold = await doc.embedFont(StandardFonts.HelveticaBold);
  const ink = rgb(0.1, 0.1, 0.14);
  const muted = rgb(0.42, 0.42, 0.48);
  let y = 510;
  page.drawText("Kretopia", { x: 32, y, size: 20, font: bold, color: ink });
  page.drawText("Proof of payment", { x: 32, y: (y -= 22), size: 11, font, color: muted });
  page.drawText(money, { x: 32, y: (y -= 52), size: 30, font: bold, color: ink });
  const lines: [string, string][] = [
    ["Reference", proof.reference],
    ["Invoice", proof.invoiceNumber ?? "n/a"],
    ["From", proof.client ?? "Client"],
    ["Paid on", when(proof.paidAt)],
    ["Method", METHOD_LABEL[proof.method ?? ""] ?? (proof.providerConfirmed ? "Card or wallet via Stripe" : "Recorded by the issuer")],
  ];
  y -= 36;
  for (const [k, v] of lines) {
    page.drawText(k, { x: 32, y, size: 9, font, color: muted });
    page.drawText(v.slice(0, 48), { x: 130, y, size: 11, font: bold, color: ink });
    y -= 26;
  }
  const status = proof.providerConfirmed ? `Confirmed by Stripe (${maskProviderRef(proof.providerRef)})` : "Recorded by the issuer. No payment provider confirmed this payment.";
  page.drawText(status.slice(0, 70), { x: 32, y: (y -= 10), size: 9, font, color: muted });
  page.drawText("Kretopia does not hold or guarantee payments.", { x: 32, y: 40, size: 8, font, color: muted });
  const bytes = await doc.save();
  const url = URL.createObjectURL(new Blob([bytes as BlobPart], { type: "application/pdf" }));
  const a = document.createElement("a");
  a.href = url;
  a.download = `kretopia-proof-${proof.reference}.pdf`;
  a.click();
  setTimeout(() => URL.revokeObjectURL(url), 2_000);
}

/**
 * One payment, as a receipt a client or an accountant can use. It states exactly how the payment is known: confirmed by Stripe
 * (the signed provider reference is on the invoice) or recorded by the issuer (it is not). Nothing here is a bank statement.
 */
export function PaymentProofDialog({ proof, onOpenChange }: PaymentProofDialogProps) {
  const [busy, setBusy] = useState(false);
  const money = proof ? fmtMoney(proof.amount, proof.currency) : "";

  const copy = async () => {
    if (!proof) return;
    try {
      await navigator.clipboard.writeText(proofText(proof, money));
      toast.success("Proof copied");
    } catch {
      toast.error("Couldn't copy. Select the text instead.");
    }
  };

  const pdf = async () => {
    if (!proof) return;
    setBusy(true);
    try {
      await downloadPdf(proof, money);
    } catch {
      toast.error("Couldn't build the PDF. Try again.");
    } finally {
      setBusy(false);
    }
  };

  return (
    <Dialog open={!!proof} onOpenChange={onOpenChange}>
      <DialogContent brand blurBackdrop className="max-w-sm sm:max-w-md">
        {proof && (
          <>
            <DialogHeader>
              <div className="mb-1"><BrandLogo lockup size="sm" /></div>
              <DialogTitle className="flex items-center gap-2"><FileCheck2 className="h-5 w-5 text-success" aria-hidden="true" /> Proof of payment</DialogTitle>
              <DialogDescription>Reference {proof.reference}</DialogDescription>
            </DialogHeader>

            <p className="k-gradient-text truncate text-4xl font-black tracking-tight" aria-label={`Amount ${money}`}>{money}</p>

            {proof.providerConfirmed ? (
              <p role="status" className="flex items-start gap-2 rounded-xl border border-success/30 bg-success/5 p-3 text-xs">
                <BadgeCheck className="mt-0.5 h-4 w-4 shrink-0 text-success" aria-hidden="true" />
                <span><strong>Confirmed by Stripe.</strong> Stripe's signed notification marked this invoice paid ({maskProviderRef(proof.providerRef)}).</span>
              </p>
            ) : (
              <p role="status" className="flex items-start gap-2 rounded-xl border border-border bg-muted/40 p-3 text-xs text-muted-foreground">
                <ShieldAlert className="mt-0.5 h-4 w-4 shrink-0" aria-hidden="true" />
                <span><strong className="text-foreground">Recorded by the issuer.</strong> This invoice was marked paid on Kretopia; no payment provider confirmed it.</span>
              </p>
            )}

            <dl>
              <Row label="Invoice">{proof.invoiceNumber ?? "n/a"}</Row>
              <Row label="From">{proof.client ?? "Client"}{proof.clientEmail ? <span className="block text-xs font-normal text-muted-foreground">{proof.clientEmail}</span> : null}</Row>
              <Row label="Paid on">{when(proof.paidAt)}</Row>
              <Row label="Method">{METHOD_LABEL[proof.method ?? ""] ?? (proof.providerConfirmed ? "Card or wallet via Stripe" : "Recorded by the issuer")}</Row>
            </dl>

            <div className="flex flex-col gap-2 sm:flex-row sm:justify-end">
              <Button variant="outline" className={KREPAY_CTA_QUIET} onClick={() => void copy()}><Copy className="h-4 w-4" aria-hidden="true" /> Copy</Button>
              <Button className={KREPAY_CTA} onClick={() => void pdf()} disabled={busy}>
                {busy ? <KretopiaSpinner className="h-4 w-4" /> : <Download className="h-4 w-4" aria-hidden="true" />} Download PDF
              </Button>
            </div>
          </>
        )}
      </DialogContent>
    </Dialog>
  );
}
