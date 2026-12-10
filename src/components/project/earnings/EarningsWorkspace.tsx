import { useMemo, useState, type ReactNode } from "react";
import { format } from "date-fns";
import { ArrowDownLeft, ArrowUpRight, ChevronDown, FileText, Receipt, ShoppingBag, Store, type LucideIcon } from "lucide-react";
import { cn } from "@/lib/utils";

export interface LedgerRow {
  date: string;
  type: string;
  desc: string;
  status: string;
  amount: number;
  currency: string;
  isIncome: boolean;
}

type Filter = "all" | "in" | "out";

const FILTERS: { id: Filter; label: string }[] = [
  { id: "all", label: "All" },
  { id: "in", label: "Money in" },
  { id: "out", label: "Money out" },
];

const ICON: Record<string, { icon: LucideIcon; tone: string }> = {
  invoice: { icon: FileText, tone: "text-primary" },
  expense: { icon: Receipt, tone: "text-destructive" },
  "market sale": { icon: Store, tone: "text-success" },
  "market purchase": { icon: ShoppingBag, tone: "text-destructive" },
};

const DONE = new Set(["paid", "completed", "confirmed"]);
const BAD = new Set(["overdue", "failed"]);

/** A section that mounts its content only once opened, so a heavy chart or an AI read costs nothing until it is asked for. */
function Section({ title, hint, children }: { title: string; hint: string; children: ReactNode }) {
  const [open, setOpen] = useState(false);
  return (
    <div className="rounded-2xl border border-border/70 bg-card">
      <button type="button" aria-expanded={open} onClick={() => setOpen((v) => !v)} className="flex min-h-14 w-full items-center justify-between gap-3 px-4 text-left">
        <span>
          <span className="block text-sm font-bold">{title}</span>
          <span className="block text-[11px] text-muted-foreground">{hint}</span>
        </span>
        <ChevronDown className={cn("h-4 w-4 shrink-0 text-muted-foreground transition-transform", open && "rotate-180")} aria-hidden="true" />
      </button>
      {open && <div className="space-y-4 border-t border-border/60 p-4">{children}</div>}
    </div>
  );
}

interface EarningsWorkspaceProps {
  rows: LedgerRow[];
  formatAmount: (amount: number, currency: string) => string;
  expenseCount: number;
  /** Expense editing and deletion. Mounted when the section is opened. */
  expenses: ReactNode;
  /** Breakdown, goal, monthly revenue and the finance reads. Mounted when the section is opened. */
  insights: ReactNode;
}

/**
 * The one place for what used to be three tabs (Overview, Expenses, Analytics): the ledger of everything that moved, with a
 * Money in / Money out filter, and the two heavier sections, expenses and insights, one tap below it.
 */
export function EarningsWorkspace({ rows, formatAmount, expenseCount, expenses, insights }: EarningsWorkspaceProps) {
  const [filter, setFilter] = useState<Filter>("all");
  const [all, setAll] = useState(false);
  const counts = useMemo(() => ({ all: rows.length, in: rows.filter((r) => r.isIncome).length, out: rows.filter((r) => !r.isIncome).length }), [rows]);
  const shown = useMemo(() => rows.filter((r) => (filter === "all" ? true : filter === "in" ? r.isIncome : !r.isIncome)).sort((a, b) => new Date(b.date).getTime() - new Date(a.date).getTime()), [rows, filter]);
  const visible = all ? shown : shown.slice(0, 12);

  return (
    <div className="space-y-3">
      <section aria-label="Transactions" className="rounded-3xl border border-border/70 bg-card p-4 sm:p-5">
        <div className="mb-3 flex flex-wrap items-center justify-between gap-2">
          <div>
            <h3 className="text-base font-bold tracking-tight">Transactions</h3>
            <p className="text-[11px] text-muted-foreground">Invoices, payments, expenses and marketplace, newest first.</p>
          </div>
          <div className="flex gap-1 rounded-full bg-muted p-1" role="group" aria-label="Filter transactions">
            {FILTERS.map((f) => (
              <button key={f.id} type="button" aria-pressed={filter === f.id} onClick={() => setFilter(f.id)} className={cn("min-h-9 rounded-full px-3 text-xs font-semibold transition-colors", filter === f.id ? "bg-primary text-primary-foreground shadow-[var(--shadow-glow)]" : "text-muted-foreground")}>
                {f.label} <span className="font-mono opacity-70">{counts[f.id]}</span>
              </button>
            ))}
          </div>
        </div>

        {shown.length === 0 ? (
          <div className="rounded-2xl border border-dashed border-border px-4 py-8 text-center text-sm text-muted-foreground">No transactions for this period.</div>
        ) : (
          <ul className="divide-y divide-border/60">
            {visible.map((tx, i) => {
              const look = ICON[tx.type] ?? { icon: tx.isIncome ? ArrowDownLeft : ArrowUpRight, tone: tx.isIncome ? "text-success" : "text-destructive" };
              return (
                <li key={`${tx.date}-${i}`} className="flex items-center gap-3 py-2.5">
                  <span className={cn("grid size-9 shrink-0 place-items-center rounded-full bg-muted", look.tone)}><look.icon className="h-4 w-4" aria-hidden="true" /></span>
                  <div className="min-w-0 flex-1">
                    <p className="truncate text-sm font-medium">{tx.desc}</p>
                    <p className="text-[11px] capitalize text-muted-foreground">
                      {format(new Date(tx.date), "MMM d")} · {tx.type.replace(/_/g, " ")} ·{" "}
                      <span className={cn(DONE.has(tx.status) ? "text-success" : BAD.has(tx.status) ? "text-destructive" : "")}>{tx.status}</span>
                    </p>
                  </div>
                  <p className="k-gradient-text shrink-0 font-mono text-sm font-black tabular-nums">{tx.isIncome ? "+" : "−"}{formatAmount(tx.amount, tx.currency)}</p>
                </li>
              );
            })}
          </ul>
        )}
        {shown.length > 12 && (
          <button type="button" onClick={() => setAll((v) => !v)} className="mt-2 min-h-11 w-full rounded-full border border-border text-xs font-semibold hover:bg-muted">
            {all ? "Show fewer" : `Show all ${shown.length}`}
          </button>
        )}
      </section>

      <Section title={`Manage expenses (${expenseCount})`} hint="Edit, categorise or delete what you spent.">{expenses}</Section>
      <Section title="Insights & goals" hint="Where income comes from, monthly revenue, spending and finance reads.">{insights}</Section>
    </div>
  );
}
