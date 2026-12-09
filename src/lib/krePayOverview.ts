import { currencyOf, type CashFlowExpense, type CashFlowInvoice } from "@/lib/krePayCashFlow";

export interface OverviewInvoice extends CashFlowInvoice {
  id: string;
  invoice_number: string | null;
  recipient_name: string | null;
  document_type: string | null;
}

export interface OverviewExpense extends CashFlowExpense {
  id: string;
  title: string | null;
  vendor: string | null;
  category?: string | null;
}

export type TimelineKind = "invoice-paid" | "invoice-overdue" | "invoice-draft" | "invoice-open" | "expense";

export interface TimelineItem {
  id: string;
  kind: TimelineKind;
  title: string;
  detail: string | null;
  amount: number;
  /** A supported ISO currency code, or null when the record has none (its amount is then not shown). */
  currency: string | null;
  at: string;
}

const isQuote = (row: OverviewInvoice) => row.document_type === "quote";
const amountOf = (row: { total_amount?: number | null; amount?: number | null }) => Number(row.total_amount ?? row.amount ?? 0);

/** Money still owed to the person, in one currency. Paid, cancelled and quote documents are not owed. */
export function summarizeOwed(invoices: OverviewInvoice[], currency: string | null, now = new Date()) {
  let owed = 0;
  let overdueCount = 0;
  let openCount = 0;
  if (!currency) return { owed, overdueCount, openCount };
  for (const row of invoices) {
    if (isQuote(row) || currencyOf(row.currency) !== currency) continue;
    if (row.status === "paid" || row.status === "cancelled") continue;
    owed += amountOf(row);
    openCount += 1;
    if (row.due_date && new Date(row.due_date) < now) overdueCount += 1;
  }
  return { owed, overdueCount, openCount };
}

/** Records that carry no supported currency: left out of every total, so the page says so. */
export const countWithoutCurrency = (invoices: OverviewInvoice[], expenses: OverviewExpense[]) =>
  invoices.filter((row) => !isQuote(row) && currencyOf(row.currency) === null).length +
  expenses.filter((row) => currencyOf(row.currency) === null).length;

/** The most recent real invoice and expense events, newest first. Nothing is invented to fill the list. */
export function buildTimeline(invoices: OverviewInvoice[], expenses: OverviewExpense[], limit = 6, now = new Date()): TimelineItem[] {
  const items: TimelineItem[] = [];
  for (const row of invoices) {
    if (isQuote(row) || row.status === "cancelled") continue;
    const paid = row.status === "paid";
    const overdue = !paid && !!row.due_date && new Date(row.due_date) < now;
    const kind: TimelineKind = paid ? "invoice-paid" : overdue ? "invoice-overdue" : row.status === "draft" ? "invoice-draft" : "invoice-open";
    items.push({
      id: `invoice-${row.id}`,
      kind,
      title: { "invoice-paid": "Invoice paid", "invoice-overdue": "Invoice overdue", "invoice-draft": "Invoice draft", "invoice-open": "Waiting for payment", expense: "" }[kind],
      detail: [row.invoice_number, row.recipient_name].filter(Boolean).join(" · ") || null,
      amount: amountOf(row),
      currency: currencyOf(row.currency),
      at: paid && row.paid_at ? row.paid_at : row.created_at,
    });
  }
  for (const row of expenses) {
    items.push({
      id: `expense-${row.id}`,
      kind: "expense",
      title: "Expense",
      detail: row.title || row.vendor || null,
      amount: Number(row.amount ?? 0),
      currency: currencyOf(row.currency),
      at: row.date,
    });
  }
  return items
    .filter((item) => !Number.isNaN(new Date(item.at).getTime()))
    .sort((a, b) => new Date(b.at).getTime() - new Date(a.at).getTime())
    .slice(0, limit);
}
