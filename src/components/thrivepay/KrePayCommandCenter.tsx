import { useCallback, useEffect, useMemo, useState } from "react";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { Area, AreaChart, CartesianGrid, ResponsiveContainer, Tooltip, XAxis, YAxis } from "recharts";
import { AlertCircle, Camera, ChevronDown, Clock, FileText, Plus, Receipt, TrendingDown, TrendingUp, type LucideIcon } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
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
import { buildCashFlow, currenciesFor, currencyOf, type CashFlowRange } from "@/lib/krePayCashFlow";
import {
  buildTimeline,
  countWithoutCurrency,
  summarizeOwed,
  type OverviewExpense,
  type OverviewInvoice,
  type TimelineItem,
} from "@/lib/krePayOverview";

const RANGES: CashFlowRange[] = ["7d", "30d", "90d"];

interface KrePayCommandCenterProps {
  /** Opens the invoice form (in another tab), empty or with a Kreto proposal to check. */
  onCreateInvoice: (prefill?: InvoicePrefill) => void;
  /** Takes the person to where the bank is added or edited ("Payouts & Fees"). */
  onManageBank: () => void;
  /** Takes the person to the full list of invoices and expenses. */
  onOpenActivity: () => void;
}

/**
 * KrePay's overview for creators. Every figure comes from the person's own invoice and expense rows (row-level
 * security keeps them to the owner); nothing is estimated, and a record without a supported currency is left out
 * of the totals and said so. Kretopia does not hold or guarantee payments, so no balance is shown here.
 */
export function KrePayCommandCenter({ onCreateInvoice, onManageBank, onOpenActivity }: KrePayCommandCenterProps) {
  const { user } = useAuth();
  const queryClient = useQueryClient();
  const { connected, loading: bankLoading } = useConnectedBank();
  const [range, setRange] = useState<CashFlowRange>("30d");
  const [currency, setCurrency] = useState<string | null>(null);
  const [view, setView] = useState<"both" | "income" | "outgoing">("both");
  const [prefillOpen, setPrefillOpen] = useState(false);
  const userId = user?.id;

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

  const fmt = useCallback(
    (n: number, code: string | null = active) => (code ? new Intl.NumberFormat(undefined, { style: "currency", currency: code }).format(n) : "—"),
    [active],
  );

  const chart = useMemo(() => (active && invoices && expenses ? buildCashFlow(invoices, expenses, active, range) : []), [active, invoices, expenses, range]);
  const totals = useMemo(() => chart.reduce((acc, p) => ({ income: acc.income + p.income, outgoing: acc.outgoing + p.outgoing }), { income: 0, outgoing: 0 }), [chart]);
  const owed = useMemo(() => summarizeOwed(invoices ?? [], active), [invoices, active]);
  const withoutCurrency = useMemo(() => countWithoutCurrency(invoices ?? [], expenses ?? []), [invoices, expenses]);
  const timeline = useMemo(() => buildTimeline(invoices ?? [], expenses ?? []), [invoices, expenses]);
  const net = totals.income - totals.outgoing;

  const scan = () => window.dispatchEvent(new CustomEvent("thrivepay:scan-receipt"));

  return (
    <section aria-label="KrePay overview" className="mb-6 space-y-4">
      {/* Hero: the one place the Scan action leads; the floating button on phones opens the same flow. */}
      <div className="relative overflow-hidden rounded-3xl border border-primary/20 bg-gradient-to-br from-primary/10 via-card to-accent/10 p-5 sm:p-7">
        <div className="grid gap-6 md:grid-cols-[1.1fr_1fr] md:items-center">
          <div className="space-y-4">
            <div className="space-y-1.5">
              <h2 className="text-2xl font-black tracking-tight sm:text-3xl">Capture it. Then get paid.</h2>
              <p className="max-w-md text-sm text-muted-foreground">
                Scan a receipt to log the expense, or start an invoice your clients can pay by bank transfer.
              </p>
            </div>
            <div className="flex flex-wrap gap-2">
              <Button size="lg" className="min-h-12 gap-2 rounded-full px-6" onClick={scan}>
                <Camera className="h-5 w-5" aria-hidden="true" /> Scan
              </Button>
              <Button size="lg" variant="outline" className="min-h-12 gap-2 rounded-full px-6" onClick={() => onCreateInvoice()}>
                <FileText className="h-5 w-5" aria-hidden="true" /> Create invoice
              </Button>
              <Button size="lg" variant="ghost" className="min-h-12 gap-2 rounded-full px-4" onClick={() => setPrefillOpen(true)}>
                <KretoMark className="h-5 w-5" /> Fill with Kreto
              </Button>
            </div>
          </div>

          <div className="rounded-2xl border border-border/60 bg-background/70 p-4" aria-label="Your bank for invoices">
            <p className="mb-3 text-[11px] font-semibold uppercase tracking-wider text-muted-foreground">Your bank for invoices</p>
            {bankLoading ? (
              <div className="flex h-14 items-center"><KretopiaSpinner className="h-5 w-5 text-muted-foreground" /></div>
            ) : connected ? (
              <div className="flex items-center gap-3">
                <BankLogo bank={connected.bank} size="lg" />
                <div className="min-w-0 flex-1">
                  <p className="truncate font-semibold">{connected.bank?.name ?? "Your bank account"}</p>
                  <p className="truncate font-mono text-sm text-muted-foreground">{maskFromParts(connected.country, connected.last4)}</p>
                </div>
                <Button variant="ghost" size="sm" className="min-h-11" onClick={onManageBank}>Manage</Button>
              </div>
            ) : (
              <div className="flex items-center gap-3">
                <BankLogo bank={null} size="lg" />
                <p className="min-w-0 flex-1 text-sm text-muted-foreground">No bank yet. Add one so clients can pay you by transfer.</p>
                <Button size="sm" className="min-h-11 shrink-0 gap-1.5" onClick={onManageBank}>
                  <Plus className="h-4 w-4" aria-hidden="true" /> Add
                </Button>
              </div>
            )}
          </div>
        </div>
        <p className="mt-5 text-[11px] text-muted-foreground">Kretopia does not hold or guarantee payments.</p>
      </div>

      {isLoading ? (
        <Card className="rounded-2xl border-border/60 shadow-none">
          <CardContent className="flex h-56 items-center justify-center"><KretopiaLoader label="Loading your overview" /></CardContent>
        </Card>
      ) : isError ? (
        <Card className="rounded-2xl border-border/60 shadow-none">
          <CardContent className="flex flex-col items-start gap-3 p-6 text-sm text-muted-foreground">
            <p>Couldn't load your money overview right now.</p>
            <Button variant="outline" size="sm" className="min-h-11" onClick={() => void refetch()}>Try again</Button>
          </CardContent>
        </Card>
      ) : (
        <>
          <Card className="rounded-2xl border-border/60 shadow-none">
            <CardHeader className="pb-3">
              <div className="flex flex-wrap items-center justify-between gap-3">
                <CardTitle className="text-base">Income and outgoing</CardTitle>
                <div className="flex flex-wrap items-center gap-2">
                  {currencies.length > 1 && (
                    <label className="flex min-h-11 items-center gap-2 rounded-full border border-border bg-background px-3 text-xs font-semibold">
                      Currency
                      <select value={active ?? ""} onChange={(e) => setCurrency(e.target.value)} className="bg-transparent text-foreground focus-visible:outline-none">
                        {currencies.map((code) => <option key={code} value={code}>{code}</option>)}
                      </select>
                    </label>
                  )}
                  <div className="flex items-center gap-1" role="group" aria-label="Date range">
                    {RANGES.map((r) => (
                      <button
                        key={r}
                        type="button"
                        aria-pressed={range === r}
                        onClick={() => setRange(r)}
                        className={cn(
                          "min-h-11 min-w-11 rounded-full px-3 text-xs font-semibold transition-colors",
                          range === r ? "bg-primary text-primary-foreground" : "bg-muted text-muted-foreground hover:bg-muted/70",
                        )}
                      >
                        {r}
                      </button>
                    ))}
                  </div>
                </div>
              </div>
            </CardHeader>
            <CardContent className="space-y-4">
              {withoutCurrency > 0 && (
                <div role="status" className="flex flex-wrap items-center gap-2 rounded-xl border border-border bg-muted/30 px-3 py-2 text-xs text-muted-foreground">
                  <AlertCircle className="h-4 w-4 shrink-0" aria-hidden="true" />
                  <span className="flex-1">
                    {withoutCurrency} record{withoutCurrency === 1 ? " has" : "s have"} no currency and {withoutCurrency === 1 ? "is" : "are"} left out of these totals.
                  </span>
                  <Button variant="outline" size="sm" className="min-h-11" onClick={onOpenActivity}>Add currency</Button>
                </div>
              )}

              {!active ? (
                <div className="flex h-40 items-center justify-center rounded-xl border border-dashed border-border px-4 text-center text-sm text-muted-foreground">
                  Totals appear once an invoice or expense has a currency. Create an invoice or scan a receipt to start.
                </div>
              ) : (
                <>
                  <div className="grid grid-cols-2 gap-2.5 lg:grid-cols-4 sm:gap-3">
                    <Kpi label={`Income · ${range}`} value={fmt(totals.income)} tone="positive" icon={TrendingUp} />
                    <Kpi label={`Outgoing · ${range}`} value={fmt(totals.outgoing)} tone="negative" icon={TrendingDown} />
                    <Kpi label="Owed to you" value={fmt(owed.owed)} tone={owed.overdueCount ? "warn" : "neutral"} subtitle={owed.overdueCount ? `${owed.overdueCount} overdue` : undefined} icon={owed.overdueCount ? AlertCircle : Clock} />
                    <Kpi label={`Net · ${range}`} value={fmt(net)} tone={net >= 0 ? "positive" : "negative"} icon={net >= 0 ? TrendingUp : TrendingDown} />
                  </div>

                  <div className="flex items-center gap-1" role="group" aria-label="Chart series">
                    {([["both", "Both"], ["income", "Income"], ["outgoing", "Outgoing"]] as const).map(([key, label]) => (
                      <button
                        key={key}
                        type="button"
                        aria-pressed={view === key}
                        onClick={() => setView(key)}
                        className={cn(
                          "min-h-11 rounded-full px-3 text-[11px] font-semibold transition-colors",
                          view === key ? "bg-foreground text-background" : "bg-muted text-muted-foreground hover:bg-muted/70",
                        )}
                      >
                        {label}
                      </button>
                    ))}
                  </div>

                  {totals.income === 0 && totals.outgoing === 0 ? (
                    <div className="flex h-40 items-center justify-center rounded-xl border border-dashed border-border text-sm text-muted-foreground">
                      No recorded money movement in this range.
                    </div>
                  ) : (
                    <div role="img" aria-label={`Income ${fmt(totals.income)}, outgoing ${fmt(totals.outgoing)}, over the last ${range}`}>
                      <ResponsiveContainer width="100%" height={200}>
                        <AreaChart data={chart} margin={{ top: 4, right: 4, left: -20, bottom: 0 }}>
                          <CartesianGrid strokeDasharray="3 3" stroke="hsl(var(--border))" vertical={false} />
                          <XAxis dataKey="label" tick={{ fontSize: 10, fill: "hsl(var(--muted-foreground))" }} axisLine={false} tickLine={false} />
                          <YAxis tick={{ fontSize: 10, fill: "hsl(var(--muted-foreground))" }} axisLine={false} tickLine={false} width={40} />
                          <Tooltip
                            formatter={(value: number, name: string) => [fmt(value), name === "income" ? "Income" : "Outgoing"]}
                            contentStyle={{ borderRadius: 8, border: "1px solid hsl(var(--border))", background: "hsl(var(--card))", fontSize: 12 }}
                          />
                          {view !== "outgoing" && <Area type="monotone" dataKey="income" stroke="hsl(var(--success))" fill="hsl(var(--success) / 0.15)" strokeWidth={2} isAnimationActive={false} />}
                          {view !== "income" && <Area type="monotone" dataKey="outgoing" stroke="hsl(var(--destructive))" fill="hsl(var(--destructive) / 0.12)" strokeWidth={2} isAnimationActive={false} />}
                        </AreaChart>
                      </ResponsiveContainer>
                    </div>
                  )}

                  <details className="rounded-lg border border-border px-3 py-2">
                    <summary className="flex min-h-11 cursor-pointer list-none items-center justify-between gap-2 text-xs font-semibold">
                      View as table <ChevronDown className="h-3.5 w-3.5" aria-hidden="true" />
                    </summary>
                    <div className="mt-1 overflow-x-auto pb-2">
                      <table className="w-full min-w-[320px] text-left text-xs">
                        <caption className="sr-only">Income and outgoing by date, in {active}</caption>
                        <thead>
                          <tr className="border-b border-border text-muted-foreground">
                            <th scope="col" className="py-2 pr-3">Date</th>
                            <th scope="col" className="py-2 pr-3">Income ({active})</th>
                            <th scope="col" className="py-2">Outgoing ({active})</th>
                          </tr>
                        </thead>
                        <tbody>
                          {chart.map((p) => (
                            <tr key={p.label} className="border-b border-border/60">
                              <th scope="row" className="py-2 pr-3 font-medium">{p.label}</th>
                              <td className="py-2 pr-3">{fmt(p.income)}</td>
                              <td className="py-2">{fmt(p.outgoing)}</td>
                            </tr>
                          ))}
                        </tbody>
                      </table>
                    </div>
                  </details>
                </>
              )}
            </CardContent>
          </Card>

          <Card className="rounded-2xl border-border/60 shadow-none">
            <CardHeader className="pb-2">
              <div className="flex items-center justify-between gap-2">
                <CardTitle className="text-base">Latest activity</CardTitle>
                <Button variant="link" size="sm" className="min-h-11" onClick={onOpenActivity}>See all</Button>
              </div>
            </CardHeader>
            <CardContent>
              {timeline.length === 0 ? (
                <p className="py-4 text-sm text-muted-foreground">Nothing yet. Invoices you send and receipts you scan will appear here.</p>
              ) : (
                <ol className="space-y-1">
                  {timeline.map((item) => <TimelineRow key={item.id} item={item} />)}
                </ol>
              )}
            </CardContent>
          </Card>
        </>
      )}
      <KretoInvoicePrefillDialog open={prefillOpen} onOpenChange={setPrefillOpen} onUse={(prefill) => onCreateInvoice(prefill)} />
    </section>
  );
}

const TONE = {
  positive: "text-success",
  negative: "text-destructive",
  warn: "text-foreground",
  neutral: "text-foreground",
} as const;

function Kpi({ label, value, subtitle, tone, icon: Icon }: { label: string; value: string; subtitle?: string; tone: keyof typeof TONE; icon: LucideIcon }) {
  return (
    <div className="rounded-xl border border-border/60 bg-background/60 p-3">
      <div className="mb-1 flex items-center justify-between gap-2">
        <p className="text-[10px] uppercase tracking-wider text-muted-foreground">{label}</p>
        <Icon className={cn("h-3.5 w-3.5 shrink-0", TONE[tone])} aria-hidden="true" />
      </div>
      <p className={cn("truncate text-lg font-bold sm:text-xl", TONE[tone])}>{value}</p>
      {subtitle && <p className="mt-0.5 text-[11px] font-medium text-destructive">{subtitle}</p>}
    </div>
  );
}

const KIND_ICON: Record<TimelineItem["kind"], LucideIcon> = {
  "invoice-paid": TrendingUp,
  "invoice-overdue": AlertCircle,
  "invoice-draft": FileText,
  "invoice-open": Clock,
  expense: Receipt,
};

function TimelineRow({ item }: { item: TimelineItem }) {
  const Icon = KIND_ICON[item.kind];
  const income = item.kind === "invoice-paid";
  const amount = item.currency ? new Intl.NumberFormat(undefined, { style: "currency", currency: item.currency }).format(item.amount) : null;
  return (
    <li className="flex min-h-12 items-center gap-3 rounded-xl px-1 py-1.5">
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

export default KrePayCommandCenter;
