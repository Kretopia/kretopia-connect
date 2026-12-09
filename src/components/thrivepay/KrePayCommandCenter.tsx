import { useCallback, useEffect, useMemo, useState } from "react";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { AlertCircle, ArrowDownLeft, ArrowRight, ArrowUpRight, Camera, Clock, FileText, Plus, Receipt, TrendingUp, type LucideIcon } from "lucide-react";
import { Button } from "@/components/ui/button";
import { KretopiaLoader, KretopiaSpinner } from "@/components/brand/KretopiaLoader";
import { KretoMark } from "@/components/brand/KretoMark";
import { KretoInvoicePrefillDialog } from "@/components/thrivepay/KretoInvoicePrefillDialog";
import type { InvoicePrefill } from "@/lib/invoicePrefill";
import { BankLogo } from "@/components/banks/BankLogo";
import { useAuth } from "@/hooks/useAuth";
import { useConnectedBank } from "@/hooks/useConnectedBank";
import { supabase } from "@/integrations/supabase/client";
import { cn } from "@/lib/utils";
import { maskFromParts } from "@/lib/banks/iban";
import { buildCashFlow, currenciesFor } from "@/lib/krePayCashFlow";
import { KREPAY_SAMPLES, examplesVisible, readExamplesPref, writeExamplesPref, type ExamplesPref, type SampleFlow } from "@/lib/krePaySamples";
import {
  buildTimeline,
  countWithoutCurrency,
  summarizeOwed,
  type OverviewExpense,
  type OverviewInvoice,
  type TimelineItem,
} from "@/lib/krePayOverview";

interface KrePayCommandCenterProps {
  /** Opens the invoice form (in another tab) with a Kreto proposal to check. The plain "Create invoice" lives in the page header only. */
  onCreateInvoice: (prefill?: InvoicePrefill) => void;
  /** Takes the person to where the bank is added or edited ("Payouts & Fees"). */
  onManageBank: () => void;
  /** Takes the person to the full list of invoices and expenses. */
  onOpenActivity: () => void;
}

const fmtMoney = (n: number, code: string | null) => (code ? new Intl.NumberFormat(undefined, { style: "currency", currency: code }).format(n) : "—");

/**
 * KrePay's money deck for creators: what is owed to you, what came in, what went out, the bank you are paid on, and one
 * flow of the latest movements. Every figure comes from the person's own invoice and expense rows (row-level security
 * keeps them to the owner); nothing is estimated, and a record without a supported currency is left out of the totals and
 * said so. Worked examples are labelled, never saved and never counted. Kretopia does not hold or guarantee payments.
 */
export function KrePayCommandCenter({ onCreateInvoice, onManageBank, onOpenActivity }: KrePayCommandCenterProps) {
  const { user } = useAuth();
  const queryClient = useQueryClient();
  const { connected, loading: bankLoading } = useConnectedBank();
  const [currency, setCurrency] = useState<string | null>(null);
  const [prefillOpen, setPrefillOpen] = useState(false);
  const userId = user?.id;
  const [examplesPref, setExamplesPref] = useState<ExamplesPref>(() => readExamplesPref(userId));
  useEffect(() => setExamplesPref(readExamplesPref(userId)), [userId]);

  const { data, isLoading, isError, refetch } = useQuery({
    queryKey: ["krepay-overview", userId],
    enabled: !!userId,
    retry: false,
    staleTime: 30_000,
    queryFn: async () => {
      const [invoiceResult, expenseResult] = await Promise.all([
        supabase
          .from("invoices")
          .select("id,invoice_number,recipient_name,document_type,total_amount,amount,currency,status,paid_at,due_date,created_at")
          .eq("issued_by", userId as string),
        supabase.from("expenses").select("id,title,vendor,amount,currency,date").eq("user_id", userId as string),
      ]);
      if (invoiceResult.error) throw invoiceResult.error;
      if (expenseResult.error) throw expenseResult.error;
      return {
        invoices: (invoiceResult.data ?? []) as OverviewInvoice[],
        expenses: (expenseResult.data ?? []) as OverviewExpense[],
      };
    },
  });

  // A scanned receipt becomes an expense: read the overview again so it shows up at once.
  useEffect(() => {
    const refresh = () => void queryClient.invalidateQueries({ queryKey: ["krepay-overview", userId] });
    window.addEventListener("thrivepay:expense-added", refresh);
    return () => window.removeEventListener("thrivepay:expense-added", refresh);
  }, [queryClient, userId]);

  const invoices = data?.invoices;
  const expenses = data?.expenses;
  const currencies = useMemo(() => (invoices && expenses ? currenciesFor(invoices, expenses) : []), [invoices, expenses]);
  const active = currency && currencies.includes(currency) ? currency : currencies[0] ?? null;

  const fmt = useCallback((n: number) => fmtMoney(n, active), [active]);

  // The last 30 days, in one currency: the same window and the same rules as before, without the chart.
  const totals = useMemo(
    () => (active && invoices && expenses ? buildCashFlow(invoices, expenses, active, "30d") : []).reduce((acc, p) => ({ income: acc.income + p.income, outgoing: acc.outgoing + p.outgoing }), { income: 0, outgoing: 0 }),
    [active, invoices, expenses],
  );
  const owed = useMemo(() => summarizeOwed(invoices ?? [], active), [invoices, active]);
  const withoutCurrency = useMemo(() => countWithoutCurrency(invoices ?? [], expenses ?? []), [invoices, expenses]);
  const timeline = useMemo(() => buildTimeline(invoices ?? [], expenses ?? [], 4), [invoices, expenses]);

  const loaded = !isLoading && !isError;
  const showExamples = loaded && examplesVisible(examplesPref, timeline.length);
  const toggleExamples = () => {
    const next = showExamples ? "hide" : "show";
    setExamplesPref(next);
    writeExamplesPref(userId, next);
  };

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
                        <Button variant="ghost" size="sm" className="min-h-11" onClick={onManageBank}>Manage</Button>
                      </>
                    ) : (
                      <>
                        <BankLogo bank={null} size="md" />
                        <p className="min-w-0 flex-1 text-xs text-muted-foreground">Add your bank so clients can pay you by transfer.</p>
                        <Button size="sm" className="min-h-11 shrink-0 gap-1.5" onClick={onManageBank}>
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

              {/* One flow of the latest movements, real first. Examples are labelled and never counted above. */}
              <section aria-label="Flow" className="space-y-2">
                <div className="flex items-center justify-between gap-2">
                  <h3 className="text-[11px] font-semibold uppercase tracking-wider text-muted-foreground">Flow</h3>
                  <Button variant="link" size="sm" className="min-h-11 text-xs" onClick={toggleExamples}>
                    {showExamples ? "Hide examples" : "Show examples"}
                  </Button>
                </div>
                {timeline.length === 0 && !showExamples ? (
                  <p className="rounded-xl border border-dashed border-border px-4 py-5 text-sm text-muted-foreground">
                    Nothing yet. Invoices you send and receipts you scan appear here.
                  </p>
                ) : (
                  <ol className="space-y-1.5">
                    {timeline.map((item) => <TimelineRow key={item.id} item={item} />)}
                    {showExamples && KREPAY_SAMPLES.map((sample) => <SampleRow key={sample.id} sample={sample} />)}
                  </ol>
                )}
                {showExamples && (
                  <p className="text-[11px] text-muted-foreground">Examples show how money appears here. They are not real and are never counted in your totals.</p>
                )}
              </section>
            </>
          )}

          <p className="text-[11px] text-muted-foreground">Kretopia does not hold or guarantee payments.</p>
        </div>
      </div>
      <KretoInvoicePrefillDialog open={prefillOpen} onOpenChange={setPrefillOpen} onUse={(prefill) => onCreateInvoice(prefill)} />
    </section>
  );
}

const KIND_ICON: Record<TimelineItem["kind"], LucideIcon> = {
  "invoice-paid": ArrowDownLeft,
  "invoice-overdue": AlertCircle,
  "invoice-draft": FileText,
  "invoice-open": Clock,
  expense: Receipt,
};

const rowShell = "flex min-h-14 items-center gap-3 rounded-xl border border-border/50 bg-card/60 px-3 py-2";

function TimelineRow({ item }: { item: TimelineItem }) {
  const Icon = KIND_ICON[item.kind];
  const income = item.kind === "invoice-paid";
  const amount = item.currency ? fmtMoney(item.amount, item.currency) : null;
  return (
    <li className={rowShell}>
      <span className={cn("grid size-9 shrink-0 place-items-center rounded-full bg-muted", item.kind === "invoice-overdue" ? "text-destructive" : income ? "text-success" : "text-muted-foreground")}>
        <Icon className="h-4 w-4" aria-hidden="true" />
      </span>
      <div className="min-w-0 flex-1">
        <p className="truncate text-sm font-medium">{item.title}</p>
        {item.detail && <p className="truncate text-xs text-muted-foreground">{item.detail}</p>}
      </div>
      <div className="shrink-0 text-right">
        {amount ? (
          <p className={cn("text-sm font-semibold", income && "text-success")}>{item.kind === "expense" ? "−" : ""}{amount}</p>
        ) : (
          <p className="text-xs text-muted-foreground">No currency</p>
        )}
        <time className="text-[11px] text-muted-foreground" dateTime={item.at}>
          {new Date(item.at).toLocaleDateString(undefined, { month: "short", day: "numeric" })}
        </time>
      </div>
    </li>
  );
}

function SampleRow({ sample }: { sample: SampleFlow }) {
  const income = sample.direction === "in";
  const at = new Date(Date.now() - sample.daysAgo * 86_400_000);
  return (
    <li className={cn(rowShell, "border-dashed")} data-example="true">
      <span className={cn("grid size-9 shrink-0 place-items-center rounded-full", income ? "bg-success/10 text-success" : "bg-destructive/10 text-destructive")}>
        {income ? <ArrowDownLeft className="h-4 w-4" aria-hidden="true" /> : <ArrowUpRight className="h-4 w-4" aria-hidden="true" />}
      </span>
      <div className="min-w-0 flex-1">
        <p className="flex flex-wrap items-center gap-x-1.5 text-sm font-medium">
          <span>{sample.from}</span>
          <ArrowRight className="h-3 w-3 text-muted-foreground" aria-label="to" />
          <span>{sample.to}</span>
          <span className="rounded-full border border-border px-1.5 py-px text-[10px] font-semibold uppercase tracking-wide text-muted-foreground">Example</span>
        </p>
        <p className="truncate text-xs text-muted-foreground">{sample.detail}</p>
      </div>
      <div className="shrink-0 text-right">
        <p className={cn("text-sm font-semibold", income ? "text-success" : "text-destructive")}>
          {income ? "+" : "−"}{fmtMoney(sample.amount, sample.currency)}
        </p>
        <time className="text-[11px] text-muted-foreground" dateTime={at.toISOString()}>
          {sample.status} · {at.toLocaleDateString(undefined, { month: "short", day: "numeric" })}
        </time>
      </div>
    </li>
  );
}

export default KrePayCommandCenter;
