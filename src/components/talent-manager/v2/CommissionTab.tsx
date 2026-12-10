import { useState } from "react";
import { format } from "date-fns";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Switch } from "@/components/ui/switch";
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { KretopiaLoader, KretopiaSpinner } from "@/components/brand/KretopiaLoader";
import { FeaturePanel } from "@/components/features/kit/FeaturePanel";
import { KREPAY_CTA, KREPAY_CTA_QUIET } from "@/lib/krePayCta";
import { bpsToPercent, formatMinor, hasTestRows, totalsByCurrency } from "@/lib/managerV2";
import { useLedger, useMarkPaidExternal, useRaiseDispute, type LedgerLine } from "./useManagerV2";

const KIND_LABEL: Record<LedgerLine["kind"], string> = { accrual: "Recorded", reversal: "Reversed", paid_external: "Settled outside Kretopia" };

interface Props {
  userId: string;
  /** manager: sees lines where they are the manager; talent: lines where they are the talent (RLS decides, this only picks the wording and actions). */
  viewer: "manager" | "talent";
}

/**
 * The commission ledger, per currency, never added together. A line is a RECORD of what the agreed terms say, not a payment: Kretopia
 * does not move this money. Test-mode lines are hidden unless asked for. A failed read says so; it is never shown as zero.
 */
export function CommissionTab({ userId, viewer }: Props) {
  const ledger = useLedger(userId);
  const paid = useMarkPaidExternal();
  const dispute = useRaiseDispute();
  const [showTest, setShowTest] = useState(false);
  const [target, setTarget] = useState<LedgerLine | null>(null);
  const [text, setText] = useState("");

  if (ledger.isLoading) return <div className="py-10"><KretopiaLoader label="Loading the ledger" /></div>;
  if (ledger.isError) {
    return (
      <FeaturePanel title="The ledger couldn't load">
        <p role="alert" className="text-sm text-muted-foreground">We couldn't read your commission lines, so nothing is shown rather than a wrong number. Nothing was changed.</p>
        <Button className={`${KREPAY_CTA} mt-3`} onClick={() => void ledger.refetch()}>Try again</Button>
      </FeaturePanel>
    );
  }
  const rows = ledger.data ?? [];
  const totals = totalsByCurrency(rows, { includeTest: showTest });
  const visible = rows.filter((r) => showTest || r.livemode);
  const settled = new Set(rows.filter((r) => r.kind === "paid_external").map((r) => r.related_id));
  const close = () => { setTarget(null); setText(""); };
  const submit = () => {
    if (!target) return;
    if (viewer === "manager") paid.mutate({ p_accrual: target.id, p_reference: text }, { onSuccess: close });
    else dispute.mutate({ p_ledger: target.id, p_reason: text }, { onSuccess: close });
  };
  const busy = paid.isPending || dispute.isPending;
  const minLen = viewer === "manager" ? 2 : 3;

  return (
    <div className="space-y-4">
      <FeaturePanel title={viewer === "manager" ? "Commission recorded" : "Commission taken from your jobs"} description="Per currency, never added together. These are records of what the agreed terms say. Kretopia does not hold or pay this money.">
        {totals.length === 0 ? (
          <p className="text-sm text-muted-foreground" data-testid="ledger-empty">No managed payment recorded yet.</p>
        ) : (
          <ul className="grid gap-3 sm:grid-cols-2" data-testid="ledger-totals">
            {totals.map((t) => (
              <li key={t.currency} className="rounded-2xl border border-border/70 bg-background/40 p-3">
                <p className="text-xs font-semibold text-muted-foreground">{t.currency}</p>
                <dl className="mt-1 grid grid-cols-[1fr_auto] gap-x-3 gap-y-0.5 text-sm">
                  <dt>{viewer === "manager" ? "Owed to you by the terms" : "Taken by the terms"}</dt><dd className="font-semibold tabular-nums">{formatMinor(t.owedMinor, t.currency) ?? `${t.owedMinor} (minor units)`}</dd>
                  <dt>Settled outside Kretopia</dt><dd className="tabular-nums">{formatMinor(t.paidExternalMinor, t.currency) ?? t.paidExternalMinor}</dd>
                  <dt>Still open</dt><dd className="tabular-nums">{formatMinor(t.openMinor, t.currency) ?? t.openMinor}</dd>
                </dl>
              </li>
            ))}
          </ul>
        )}
        {hasTestRows(rows) && (
          <div className="mt-3 flex min-h-11 items-center gap-2 text-xs text-muted-foreground">
            <Switch id="mv2-test" checked={showTest} onCheckedChange={setShowTest} aria-label="Show test-mode lines" />
            <Label htmlFor="mv2-test" className="font-normal">Show test-mode lines (never counted as earnings unless this is on)</Label>
          </div>
        )}
      </FeaturePanel>

      <FeaturePanel title="Lines">
        {visible.length === 0 ? (
          <p className="text-sm text-muted-foreground">Nothing to list.</p>
        ) : (
          <ul className="divide-y divide-border/60">
            {visible.map((r) => (
              <li key={r.id} className="flex min-h-14 flex-wrap items-center justify-between gap-2 py-2 text-sm">
                <span className="min-w-0">
                  <span className="block font-medium">{KIND_LABEL[r.kind]}{!r.livemode && " · test mode"}</span>
                  <span className="block text-xs text-muted-foreground">{format(new Date(r.recorded_at), "d MMM yyyy")}{r.kind !== "paid_external" && ` · ${bpsToPercent(r.rate_bps)} of ${formatMinor(Math.abs(r.base_minor), r.currency) ?? Math.abs(r.base_minor)}`}</span>
                </span>
                <span className="flex items-center gap-2">
                  <span className="font-semibold tabular-nums">{formatMinor(r.commission_minor, r.currency) ?? `${r.commission_minor} ${r.currency}`}</span>
                  {r.kind === "accrual" && viewer === "manager" && !settled.has(r.id) && r.livemode && (
                    <Button type="button" variant="outline" className={KREPAY_CTA_QUIET} onClick={() => setTarget(r)}>Mark settled</Button>
                  )}
                  {r.kind === "accrual" && viewer === "talent" && (
                    <Button type="button" variant="outline" className={KREPAY_CTA_QUIET} onClick={() => setTarget(r)}>Question this line</Button>
                  )}
                </span>
              </li>
            ))}
          </ul>
        )}
      </FeaturePanel>

      <Dialog open={!!target} onOpenChange={(o) => { if (!o) close(); }}>
        <DialogContent>
          <DialogHeader>
            <DialogTitle>{viewer === "manager" ? "Mark as settled outside Kretopia" : "Question this line"}</DialogTitle>
            <DialogDescription>
              {viewer === "manager"
                ? "Use this only after you were paid outside Kretopia (a bank transfer, for example). It is a record for both of you; no money moves."
                : "Tell us why this line should not apply. Kretopia support will review it; nothing changes automatically."}
            </DialogDescription>
          </DialogHeader>
          <Label htmlFor="mv2-note">{viewer === "manager" ? "Reference (bank transfer id, note)" : "What looks wrong?"}</Label>
          <Input id="mv2-note" value={text} onChange={(e) => setText(e.target.value)} maxLength={viewer === "manager" ? 500 : 1000} className="min-h-12" />
          <DialogFooter>
            <Button variant="outline" onClick={close}>Cancel</Button>
            <Button className={KREPAY_CTA} disabled={busy || text.trim().length < minLen} onClick={submit}>{busy && <KretopiaSpinner />}{viewer === "manager" ? "Record" : "Send"}</Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
    </div>
  );
}
