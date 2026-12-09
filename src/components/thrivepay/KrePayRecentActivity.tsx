import { useEffect, useMemo, useState } from "react";
import { Button } from "@/components/ui/button";
import { KretopiaLoader } from "@/components/brand/KretopiaLoader";
import { useKrePayOverview } from "@/hooks/useKrePayOverview";
import { KREPAY_SAMPLES, examplesVisible, readExamplesPref, writeExamplesPref, type ExamplesPref } from "@/lib/krePaySamples";
import { buildTimeline } from "@/lib/krePayOverview";
import { SampleRow, TimelineRow, WalletRow, type WalletRowData } from "./KrePayActivityRows";

interface KrePayRecentActivityProps {
  /** The wallet movements the page already reads; they are merged in by date. */
  walletTransactions: (WalletRowData & { created_at: string | null })[];
  onOpenTransaction: (id: string) => void;
  /** True only while the realtime channel is subscribed. */
  live: boolean;
}

/**
 * The one list of what happened: invoices and expenses recorded in Kretopia (with their own currency and amount) and wallet
 * movements, newest first. It refreshes the moment something is saved here or changed from another device. Labelled examples
 * appear only while there is nothing real, or when asked for; they are never counted.
 */
export function KrePayRecentActivity({ walletTransactions, onOpenTransaction, live }: KrePayRecentActivityProps) {
  const { userId, data, isLoading, isError, refetch } = useKrePayOverview();
  const [pref, setPref] = useState<ExamplesPref>(() => readExamplesPref(userId));
  useEffect(() => setPref(readExamplesPref(userId)), [userId]);

  const rows = useMemo(() => {
    const records = buildTimeline(data?.invoices ?? [], data?.expenses ?? [], 12).map((item) => ({ at: new Date(item.at).getTime(), node: <TimelineRow key={item.id} item={item} /> }));
    const wallet = walletTransactions
      .filter((tx) => tx.created_at)
      .map((tx) => ({ at: new Date(tx.created_at as string).getTime(), node: <WalletRow key={`wallet-${tx.id}`} tx={tx} onOpen={() => onOpenTransaction(tx.id)} /> }));
    return [...records, ...wallet].sort((a, b) => b.at - a.at).slice(0, 15);
  }, [data, walletTransactions, onOpenTransaction]);

  const loaded = !isLoading && !isError;
  const showExamples = loaded && examplesVisible(pref, rows.length);
  const toggle = () => {
    const next = showExamples ? "hide" : "show";
    setPref(next);
    writeExamplesPref(userId, next);
  };

  if (isLoading) return <div className="flex h-32 items-center justify-center"><KretopiaLoader label="Loading your activity" /></div>;
  if (isError) {
    return (
      <div className="flex flex-col items-start gap-3 rounded-2xl border border-border/60 p-4 text-sm text-muted-foreground">
        <p>Couldn't load your activity right now.</p>
        <Button variant="outline" size="sm" className="min-h-11" onClick={() => void refetch()}>Try again</Button>
      </div>
    );
  }

  return (
    <div className="space-y-2">
      <div className="flex items-center justify-between gap-2">
        <p className="inline-flex items-center gap-1.5 text-[11px] font-semibold uppercase tracking-wider text-muted-foreground">
          {live && <span aria-hidden className="size-1.5 rounded-full bg-success motion-safe:animate-pulse" />}
          {live ? "Live" : "Latest"}
        </p>
        <Button variant="link" size="sm" className="min-h-11 text-xs" onClick={toggle}>{showExamples ? "Hide examples" : "Show examples"}</Button>
      </div>
      {rows.length === 0 && !showExamples ? (
        <p className="rounded-xl border border-dashed border-border px-4 py-5 text-sm text-muted-foreground">
          Nothing yet. Invoices you create, receipts you scan and wallet payments appear here as soon as they are saved.
        </p>
      ) : (
        <ol className="space-y-1.5">
          {rows.map((row) => row.node)}
          {showExamples && KREPAY_SAMPLES.map((sample) => <SampleRow key={sample.id} sample={sample} />)}
        </ol>
      )}
      {showExamples && <p className="text-[11px] text-muted-foreground">Examples show how money appears here. They are not real and are never counted in your totals.</p>}
    </div>
  );
}
