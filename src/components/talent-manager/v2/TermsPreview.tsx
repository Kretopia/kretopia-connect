import { bpsToPercent, formatMinor, splitExample, type Bearer } from "@/lib/managerV2";

/**
 * What a talent will see before accepting: the rate, who bears it and a worked example on a round amount. The job's own currency is not known
 * here, so the example is in "the job's currency" and says so; the real split on a real job is shown in that job's currency before it is accepted.
 */
export function TermsPreview({ bps, bearer, title = "What the talent sees" }: { bps: number; bearer: Bearer; title?: string }) {
  const amount = 100000; // 1,000.00 in a two-decimal currency
  const s = splitExample(amount, { commissionBps: bps, bearer });
  const n = (minor: number) => formatMinor(minor, "USD")?.replace("$", "") ?? String(minor / 100);
  return (
    <div className="rounded-2xl border border-border/70 bg-background/50 p-3 text-sm" data-testid="terms-preview">
      <p className="text-[11px] font-semibold uppercase tracking-wider text-muted-foreground">{title}</p>
      <p className="mt-1 text-xs text-muted-foreground">
        {bearer === "talent"
          ? `${bpsToPercent(bps)} of what the talent receives goes to the agency. The client's price does not change.`
          : `${bpsToPercent(bps)} is added to the client's price for the agency. The talent keeps their whole rate.`}
      </p>
      <dl className="mt-2 grid grid-cols-[1fr_auto] gap-x-4 gap-y-1 text-sm">
        <dt className="text-muted-foreground">Example: a job of</dt><dd className="tabular-nums">{n(amount)}</dd>
        <dt>Talent receives</dt><dd className="font-semibold tabular-nums">{n(s.talentMinor)}</dd>
        <dt>Agency commission</dt><dd className="font-semibold tabular-nums">{n(s.managerMinor)}</dd>
        {s.clientExtraMinor > 0 && (<><dt className="text-muted-foreground">Added to the client's price</dt><dd className="tabular-nums">{n(s.clientExtraMinor)}</dd></>)}
      </dl>
      <p className="mt-2 text-[11px] text-muted-foreground">Amounts are in the job's own currency. This is a calculation, not a payment: nothing is held or paid out by Kretopia because of it.</p>
    </div>
  );
}
