import { useCallback, useMemo, useState } from "react";
import { AlertCircle, Camera, FilePlus, Plus } from "lucide-react";
import { Button } from "@/components/ui/button";
import { KretopiaLoader, KretopiaSpinner } from "@/components/brand/KretopiaLoader";
import { KretoMark } from "@/components/brand/KretoMark";
import { KretoInvoicePrefillDialog } from "@/components/thrivepay/KretoInvoicePrefillDialog";
import type { InvoicePrefill } from "@/lib/invoicePrefill";
import { BankLogo } from "@/components/banks/BankLogo";
import { useKrePayOverview } from "@/hooks/useKrePayOverview";
import { maskFromParts } from "@/lib/banks/iban";
import { currenciesFor } from "@/lib/krePayCashFlow";
import { countWithoutCurrency, summarizeOwed } from "@/lib/krePayOverview";
import { buildFlowSeries, expectedInflow, invoicePipeline, rangeComparison, spendingByCategory, type FlowRange } from "@/lib/krePayAnalytics";
import { fmtMoney } from "@/lib/krePayMoney";
import { useBankAccountManager } from "./useBankAccountManager";
import { KrePayHero } from "./overview/KrePayHero";
import { KrePayMetricCards } from "./overview/KrePayMetricCards";
import { KrePayFlowChart } from "./overview/KrePayFlowChart";
import { KrePayPipeline } from "./overview/KrePayPipeline";
import { KrePayInflowChart } from "./overview/KrePayInflowChart";
import { KrePaySpendingBars } from "./overview/KrePaySpendingBars";

interface KrePayCommandCenterProps {
  /** Starts the invoice flow (the form lives in the Invoices tab), optionally with a Kreto proposal to check. This is the page's one "Create invoice". */
  onCreateInvoice: (prefill?: InvoicePrefill) => void;
  /** Takes the person to the full list of invoices and expenses. */
  onOpenActivity: () => void;
}

const RANGE_DAYS: Record<FlowRange, number> = { "7d": 7, "30d": 30, "90d": 90, "12m": 365 };

/**
 * KrePay's overview for creators: the hero with its one central "Create invoice", then the figures that matter, cash flow over
 * a range, the invoice pipeline, what is due when, and where spending went. Every figure comes from the person's own invoice and
 * expense rows (row-level security keeps them to the owner); nothing is estimated, and a record without a supported currency is
 * left out of the totals and said so. Kretopia does not hold or guarantee payments.
 */
export function KrePayCommandCenter({ onCreateInvoice, onOpenActivity }: KrePayCommandCenterProps) {
  // "Manage" and "Add bank" open the bank modal right here, the same one "Bank transfer for invoices" uses.
  const { connected, loading: bankLoading, openForm: openBankModal, dialogs: bankDialogs } = useBankAccountManager();
  const [currency, setCurrency] = useState<string | null>(null);
  const [range, setRange] = useState<FlowRange>("30d");
  const [prefillOpen, setPrefillOpen] = useState(false);
  const { data, isLoading, isError, refetch } = useKrePayOverview();

  const invoices = data?.invoices;
  const expenses = data?.expenses;
  const currencies = useMemo(() => (invoices && expenses ? currenciesFor(invoices, expenses) : []), [invoices, expenses]);
  const active = currency && currencies.includes(currency) ? currency : currencies[0] ?? null;
  const fmt = useCallback((n: number) => fmtMoney(n, active), [active]);

  const analytics = useMemo(() => {
    if (!active || !invoices || !expenses) return null;
    const cmp = rangeComparison(invoices, expenses, active, range);
    return {
      series: buildFlowSeries(invoices, expenses, active, range),
      cmp,
      pipeline: invoicePipeline(invoices, active),
      inflow: expectedInflow(invoices, active),
      spending: spendingByCategory(expenses, active, Math.min(RANGE_DAYS[range], 30)),
    };
  }, [active, invoices, expenses, range]);
  const owed = useMemo(() => summarizeOwed(invoices ?? [], active), [invoices, active]);
  const withoutCurrency = useMemo(() => countWithoutCurrency(invoices ?? [], expenses ?? []), [invoices, expenses]);
  const scan = () => window.dispatchEvent(new CustomEvent("thrivepay:scan-receipt"));

  return (
    <section aria-label="KrePay overview" className="mb-6 space-y-4">
      <KrePayHero
        kicker="Get paid · Pay"
        figure={isLoading || isError ? undefined : active ? fmt(owed.owed) : "—"}
        figureLabel="Owed to you"
        note={
          isLoading || isError
            ? undefined
            : owed.overdueCount
              ? { text: `${owed.overdueCount} overdue`, warn: true }
              : { text: active ? "Nothing overdue" : "Your first invoice or receipt sets your currency." }
        }
        primary={
          <Button size="lg" className="min-h-14 gap-2 rounded-full px-10 text-base font-bold shadow-[var(--shadow-glow)]" onClick={() => onCreateInvoice()}>
            <FilePlus className="h-5 w-5" aria-hidden="true" /> Create invoice
          </Button>
        }
        secondary={
          <>
            <Button variant="outline" className="min-h-11 gap-2 rounded-full" onClick={() => setPrefillOpen(true)}>
              <KretoMark className="h-4 w-4" /> Kreto drafts it
            </Button>
            <Button variant="outline" className="min-h-11 gap-2 rounded-full" onClick={scan}>
              <Camera className="h-4 w-4" aria-hidden="true" /> Scan a receipt
            </Button>
          </>
        }
      >
        <div className="border-t border-border/60 bg-background/50 px-5 py-3 sm:px-8">
          <div className="flex items-center gap-3" aria-label="Your bank for invoices">
            {bankLoading ? (
              <KretopiaSpinner className="h-5 w-5 text-muted-foreground" />
            ) : connected ? (
              <>
                <BankLogo bank={connected.bank} size="md" />
                <div className="min-w-0 flex-1">
                  <p className="truncate text-sm font-semibold">{connected.bank?.name ?? "Your bank account"}</p>
                  <p className="truncate font-mono text-xs text-muted-foreground">{maskFromParts(connected.country, connected.last4)}</p>
                </div>
                <Button variant="ghost" size="sm" className="min-h-11" onClick={openBankModal}>Manage</Button>
              </>
            ) : (
              <>
                <BankLogo bank={null} size="md" />
                <p className="min-w-0 flex-1 text-xs text-muted-foreground">Add your bank so clients can pay you by transfer.</p>
                <Button size="sm" className="min-h-11 shrink-0 gap-1.5" onClick={openBankModal}><Plus className="h-4 w-4" aria-hidden="true" /> Add bank</Button>
              </>
            )}
          </div>
        </div>
      </KrePayHero>

      {isLoading ? (
        <div className="flex h-40 items-center justify-center"><KretopiaLoader label="Loading your money overview" /></div>
      ) : isError ? (
        <div className="flex flex-col items-start gap-3 rounded-2xl border border-border bg-card p-4 text-sm text-muted-foreground">
          <p>Couldn't load your money overview right now.</p>
          <Button variant="outline" size="sm" className="min-h-11" onClick={() => void refetch()}>Try again</Button>
        </div>
      ) : (
        <>
          {withoutCurrency > 0 && (
            <div role="status" className="flex flex-wrap items-center gap-2 rounded-xl border border-border bg-muted/30 px-3 py-2 text-xs text-muted-foreground">
              <AlertCircle className="h-4 w-4 shrink-0" aria-hidden="true" />
              <span className="flex-1">{withoutCurrency} record{withoutCurrency === 1 ? " has" : "s have"} no currency and {withoutCurrency === 1 ? "is" : "are"} left out of these figures.</span>
              <Button variant="outline" size="sm" className="min-h-11" onClick={onOpenActivity}>Add currency</Button>
            </div>
          )}
          {analytics && active && (
            <>
              <KrePayMetricCards
                currency={active}
                range={range}
                series={analytics.series}
                received={analytics.cmp.current.income}
                spent={analytics.cmp.current.outgoing}
                net={analytics.cmp.current.net}
                changes={{ income: analytics.cmp.income, outgoing: analytics.cmp.outgoing, net: analytics.cmp.net }}
                owed={owed.owed}
                owedCount={owed.openCount}
                overdueCount={owed.overdueCount}
              />
              <KrePayFlowChart currency={active} currencies={currencies} onCurrencyChange={setCurrency} range={range} onRangeChange={setRange} series={analytics.series} />
              <div className="grid gap-4 lg:grid-cols-2">
                <KrePayPipeline slices={analytics.pipeline} currency={active} />
                <KrePayInflowChart buckets={analytics.inflow.buckets} undated={analytics.inflow.undated} total={analytics.inflow.total} currency={active} />
              </div>
              <KrePaySpendingBars slices={analytics.spending} currency={active} />
            </>
          )}
        </>
      )}
      <p className="text-[11px] text-muted-foreground">Kretopia does not hold or guarantee payments.</p>
      <KretoInvoicePrefillDialog open={prefillOpen} onOpenChange={setPrefillOpen} onUse={(prefill) => onCreateInvoice(prefill)} />
      {bankDialogs}
    </section>
  );
}

export default KrePayCommandCenter;
