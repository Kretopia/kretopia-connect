import { useCallback, useMemo, useState } from "react";
import { AlertCircle, Camera, Clock, Plus, TrendingUp, ArrowUpRight } from "lucide-react";
import { Button } from "@/components/ui/button";
import { KretopiaLoader, KretopiaSpinner } from "@/components/brand/KretopiaLoader";
import { KretoMark } from "@/components/brand/KretoMark";
import { KretoInvoicePrefillDialog } from "@/components/thrivepay/KretoInvoicePrefillDialog";
import type { InvoicePrefill } from "@/lib/invoicePrefill";
import { BankLogo } from "@/components/banks/BankLogo";
import { useKrePayOverview } from "@/hooks/useKrePayOverview";
import { cn } from "@/lib/utils";
import { maskFromParts } from "@/lib/banks/iban";
import { buildCashFlow, currenciesFor } from "@/lib/krePayCashFlow";
import { countWithoutCurrency, summarizeOwed } from "@/lib/krePayOverview";
import { fmtMoney } from "@/lib/krePayMoney";
import { useBankAccountManager } from "./useBankAccountManager";

interface KrePayCommandCenterProps {
  /** Opens the invoice form (in another tab) with a Kreto proposal to check. The plain "Create invoice" lives in the page header only. */
  onCreateInvoice: (prefill?: InvoicePrefill) => void;
  /** Takes the person to the full list of invoices and expenses. */
  onOpenActivity: () => void;
}

/**
 * KrePay's money deck for creators: what is owed to you, what came in, what went out, the bank you are paid on, and one
 * (the list of movements is Recent Activity, below). Every figure comes from the person's own invoice and expense rows (row-level security
 * keeps them to the owner); nothing is estimated, and a record without a supported currency is left out of the totals and
 * said so. Kretopia does not hold or guarantee payments.
 */
export function KrePayCommandCenter({ onCreateInvoice, onOpenActivity }: KrePayCommandCenterProps) {
  // "Manage" and "Add bank" open the bank modal right here, the same one "Bank transfer for invoices" uses.
  const { connected, loading: bankLoading, openForm: openBankModal, dialogs: bankDialogs } = useBankAccountManager();
  const [currency, setCurrency] = useState<string | null>(null);
  const [prefillOpen, setPrefillOpen] = useState(false);
  const { data, isLoading, isError, refetch } = useKrePayOverview();

  const invoices = data?.invoices;
  const expenses = data?.expenses;
  const currencies = useMemo(() => (invoices && expenses ? currenciesFor(invoices, expenses) : []), [invoices, expenses]);
  const active = currency && currencies.includes(currency) ? currency : currencies[0] ?? null;

  const fmt = useCallback((n: number) => fmtMoney(n, active), [active]);

  // The last 30 days, in one currency.
  const totals = useMemo(
    () => (active && invoices && expenses ? buildCashFlow(invoices, expenses, active, "30d") : []).reduce((acc, p) => ({ income: acc.income + p.income, outgoing: acc.outgoing + p.outgoing }), { income: 0, outgoing: 0 }),
    [active, invoices, expenses],
  );
  const owed = useMemo(() => summarizeOwed(invoices ?? [], active), [invoices, active]);
  const withoutCurrency = useMemo(() => countWithoutCurrency(invoices ?? [], expenses ?? []), [invoices, expenses]);

  const scan = () => window.dispatchEvent(new CustomEvent("thrivepay:scan-receipt"));

  return (
    <section aria-label="KrePay overview" className="mb-6 space-y-4">
      <div className="relative isolate overflow-hidden rounded-3xl border border-primary/25 bg-card shadow-[var(--shadow-glow)]">
        {/* Deck backdrop: aurora, graph-paper grid and a hairline of light along the top edge. Decoration only. */}
        <div aria-hidden className="pointer-events-none absolute inset-0 -z-10">
          <div className="absolute -left-24 -top-24 size-72 rounded-full bg-primary/15 blur-3xl" />
          <div className="absolute -bottom-28 -right-20 size-72 rounded-full bg-accent/15 blur-3xl" />
          <div className="absolute inset-0 bg-grid-quadrille opacity-60" />
          <div className="absolute inset-x-0 top-0 h-px bg-gradient-to-r from-transparent via-primary/60 to-transparent" />
        </div>

        <div className="space-y-5 p-5 sm:p-7">
          <div className="flex flex-wrap items-center justify-between gap-3">
            <p className="inline-flex items-center gap-2 rounded-full border border-border/70 bg-background/70 px-3 py-1.5 text-[10px] font-semibold uppercase tracking-[0.18em] text-muted-foreground">
              <KretoMark className="h-3.5 w-3.5" />
              Kretopia · Money deck
              <span aria-hidden className="size-1.5 rounded-full bg-success motion-safe:animate-pulse" />
            </p>
            {currencies.length > 1 && (
              <label className="flex min-h-11 items-center gap-2 rounded-full border border-border bg-background/70 px-3 text-xs font-semibold">
                Currency
                <select value={active ?? ""} onChange={(e) => setCurrency(e.target.value)} className="bg-transparent text-foreground focus-visible:outline-none">
                  {currencies.map((code) => <option key={code} value={code}>{code}</option>)}
                </select>
              </label>
            )}
          </div>

          {isLoading ? (
            <div className="flex h-48 items-center justify-center"><KretopiaLoader label="Loading your money deck" /></div>
          ) : isError ? (
            <div className="flex flex-col items-start gap-3 py-4 text-sm text-muted-foreground">
              <p>Couldn't load your money overview right now.</p>
              <Button variant="outline" size="sm" className="min-h-11" onClick={() => void refetch()}>Try again</Button>
            </div>
          ) : (
            <>
              {/* The one number that matters first: what people owe you. */}
              <div>
                <p className="text-[11px] font-semibold uppercase tracking-wider text-muted-foreground">Owed to you</p>
                <p className="k-gradient-text mt-1 truncate text-4xl font-black tracking-tight sm:text-5xl" aria-label={`Owed to you ${fmt(owed.owed)}`}>
                  {active ? fmt(owed.owed) : "—"}
                </p>
                <p className={cn("mt-1.5 flex items-center gap-1.5 text-xs", owed.overdueCount ? "font-medium text-destructive" : "text-muted-foreground")}>
                  {owed.overdueCount ? <AlertCircle className="h-3.5 w-3.5" aria-hidden="true" /> : <Clock className="h-3.5 w-3.5" aria-hidden="true" />}
                  {owed.overdueCount ? `${owed.overdueCount} overdue` : active ? "Nothing overdue" : "Your first invoice or receipt sets your currency."}
                </p>
              </div>

              {withoutCurrency > 0 && (
                <div role="status" className="flex flex-wrap items-center gap-2 rounded-xl border border-border bg-muted/30 px-3 py-2 text-xs text-muted-foreground">
                  <AlertCircle className="h-4 w-4 shrink-0" aria-hidden="true" />
                  <span className="flex-1">
                    {withoutCurrency} record{withoutCurrency === 1 ? " has" : "s have"} no currency and {withoutCurrency === 1 ? "is" : "are"} left out of these totals.
                  </span>
                  <Button variant="outline" size="sm" className="min-h-11" onClick={onOpenActivity}>Add currency</Button>
                </div>
              )}

              <div className="grid gap-3 md:grid-cols-2">
                {/* Get paid: money in, and the bank it lands on. */}
                <section aria-label="Get paid" className="space-y-3 rounded-2xl border border-border/60 bg-background/70 p-4">
                  <div className="flex items-start justify-between gap-3">
                    <div>
                      <p className="text-[11px] font-semibold uppercase tracking-wider text-muted-foreground">Get paid · received 30d</p>
                      <p className="mt-1 text-2xl font-bold text-success">{fmt(totals.income)}</p>
                    </div>
                    <span className="grid size-9 place-items-center rounded-full bg-success/10 text-success"><TrendingUp className="h-4 w-4" aria-hidden="true" /></span>
                  </div>

                  <div className="flex items-center gap-3 rounded-xl border border-border/60 bg-card/70 p-2.5" aria-label="Your bank for invoices">
                    {bankLoading ? (
                      <div className="flex h-12 flex-1 items-center"><KretopiaSpinner className="h-5 w-5 text-muted-foreground" /></div>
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
                        <Button size="sm" className="min-h-11 shrink-0 gap-1.5" onClick={openBankModal}>
                          <Plus className="h-4 w-4" aria-hidden="true" /> Add bank
                        </Button>
                      </>
                    )}
                  </div>

                  <Button variant="outline" className="min-h-11 w-full gap-2 rounded-full" onClick={() => setPrefillOpen(true)}>
                    <KretoMark className="h-4 w-4" /> Describe a job, Kreto drafts the invoice
                  </Button>
                </section>

                {/* Pay: money out, and the receipt scanner that records it. */}
                <section aria-label="Pay" className="space-y-3 rounded-2xl border border-border/60 bg-background/70 p-4">
                  <div className="flex items-start justify-between gap-3">
                    <div>
                      <p className="text-[11px] font-semibold uppercase tracking-wider text-muted-foreground">Pay · spent 30d</p>
                      <p className="mt-1 text-2xl font-bold text-destructive">{fmt(totals.outgoing)}</p>
                    </div>
                    <span className="grid size-9 place-items-center rounded-full bg-destructive/10 text-destructive"><ArrowUpRight className="h-4 w-4" aria-hidden="true" /></span>
                  </div>
                  <p className="text-xs text-muted-foreground">Scan a receipt and it is logged as an expense, with its currency, in seconds.</p>
                  <Button className="min-h-11 w-full gap-2 rounded-full" onClick={scan}>
                    <Camera className="h-4 w-4" aria-hidden="true" /> Scan a receipt
                  </Button>
                </section>
              </div>
            </>
          )}

          <p className="text-[11px] text-muted-foreground">Kretopia does not hold or guarantee payments.</p>
        </div>
      </div>
      <KretoInvoicePrefillDialog open={prefillOpen} onOpenChange={setPrefillOpen} onUse={(prefill) => onCreateInvoice(prefill)} />
      {bankDialogs}
    </section>
  );
}

export default KrePayCommandCenter;
