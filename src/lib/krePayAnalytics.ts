import {
  addDays,
  eachMonthOfInterval,
  endOfDay,
  endOfMonth,
  format,
  startOfDay,
  startOfMonth,
  startOfWeek,
  subDays,
  subMonths,
} from "date-fns";
import { buildCashFlow, currencyOf, type CashFlowRange } from "@/lib/krePayCashFlow";
import type { OverviewExpense, OverviewInvoice } from "@/lib/krePayOverview";

/**
 * Everything KrePay's charts show is computed here from the person's own invoice and expense rows, in one currency, and only
 * from what those rows say: nothing is predicted. A record without a supported currency is never counted.
 */

export type FlowRange = CashFlowRange | "12m";
export const FLOW_RANGES: FlowRange[] = ["7d", "30d", "90d", "12m"];

export interface FlowPoint {
  label: string;
  income: number;
  outgoing: number;
  /** Income minus outgoing in this bucket. */
  net: number;
  /** Running total of net from the start of the range. */
  cumulative: number;
}

const amountOf = (row: { total_amount?: number | null; amount?: number | null }) => Number(row.total_amount ?? row.amount ?? 0);
const isQuote = (row: OverviewInvoice) => row.document_type === "quote";
const toDate = (value: string) => {
  const dateOnly = /^(\d{4})-(\d{2})-(\d{2})$/.exec(value);
  return dateOnly ? new Date(Number(dateOnly[1]), Number(dateOnly[2]) - 1, Number(dateOnly[3])) : new Date(value);
};

function withRunningTotals(buckets: { label: string; income: number; outgoing: number }[]): FlowPoint[] {
  let cumulative = 0;
  return buckets.map((b) => {
    const net = b.income - b.outgoing;
    cumulative += net;
    return { ...b, net, cumulative };
  });
}

/** Money received (paid invoices, by the day they were paid) and spent (expenses, by their date), bucketed for the range. */
export function buildFlowSeries(invoices: OverviewInvoice[], expenses: OverviewExpense[], currency: string, range: FlowRange, now = new Date()): FlowPoint[] {
  if (range !== "12m") return withRunningTotals(buildCashFlow(invoices, expenses, currency, range, now));
  const months = eachMonthOfInterval({ start: startOfMonth(subMonths(now, 11)), end: startOfMonth(now) });
  return withRunningTotals(
    months.map((start) => {
      const end = endOfMonth(start);
      const within = (value: string | null) => {
        if (!value) return false;
        const d = toDate(value);
        return !Number.isNaN(d.getTime()) && d >= start && d <= end;
      };
      return {
        label: format(start, "MMM"),
        income: invoices.filter((r) => r.status === "paid" && currencyOf(r.currency) === currency && within(r.paid_at)).reduce((sum, r) => sum + amountOf(r), 0),
        outgoing: expenses.filter((r) => currencyOf(r.currency) === currency && within(r.date)).reduce((sum, r) => sum + Number(r.amount ?? 0), 0),
      };
    }),
  );
}

const daysOf = (range: FlowRange) => (range === "12m" ? 365 : Number.parseInt(range, 10));

export interface PeriodTotals {
  income: number;
  outgoing: number;
  net: number;
}

/** Totals for the `days` days ending `offsetDays` days ago (0 is the current period, `days` is the one just before it). */
export function periodTotals(invoices: OverviewInvoice[], expenses: OverviewExpense[], currency: string, days: number, offsetDays = 0, now = new Date()): PeriodTotals {
  const end = endOfDay(subDays(now, offsetDays));
  const start = startOfDay(subDays(end, days - 1));
  const within = (value: string | null) => {
    if (!value) return false;
    const d = toDate(value);
    return !Number.isNaN(d.getTime()) && d >= start && d <= end;
  };
  const income = invoices.filter((r) => r.status === "paid" && currencyOf(r.currency) === currency && within(r.paid_at)).reduce((sum, r) => sum + amountOf(r), 0);
  const outgoing = expenses.filter((r) => currencyOf(r.currency) === currency && within(r.date)).reduce((sum, r) => sum + Number(r.amount ?? 0), 0);
  return { income, outgoing, net: income - outgoing };
}

/** Change against the period just before, as a fraction (0.12 is +12 %), or null when there was nothing before to compare to. */
export const changeFraction = (current: number, previous: number): number | null => (previous === 0 ? null : (current - previous) / Math.abs(previous));

export function rangeComparison(invoices: OverviewInvoice[], expenses: OverviewExpense[], currency: string, range: FlowRange, now = new Date()) {
  const days = daysOf(range);
  const current = periodTotals(invoices, expenses, currency, days, 0, now);
  const previous = periodTotals(invoices, expenses, currency, days, days, now);
  return {
    current,
    previous,
    income: changeFraction(current.income, previous.income),
    outgoing: changeFraction(current.outgoing, previous.outgoing),
    net: changeFraction(current.net, previous.net),
  };
}

export type PipelineKey = "draft" | "sent" | "overdue" | "paid";
export interface PipelineSlice {
  key: PipelineKey;
  label: string;
  amount: number;
  count: number;
}

const PIPELINE_LABEL: Record<PipelineKey, string> = { draft: "Draft", sent: "Awaiting payment", overdue: "Overdue", paid: "Paid" };

/** Where every invoice stands, in the order a payment travels. Quotes and cancelled documents are not invoices owed. */
export function invoicePipeline(invoices: OverviewInvoice[], currency: string, now = new Date()): PipelineSlice[] {
  const slices: Record<PipelineKey, PipelineSlice> = {
    draft: { key: "draft", label: PIPELINE_LABEL.draft, amount: 0, count: 0 },
    sent: { key: "sent", label: PIPELINE_LABEL.sent, amount: 0, count: 0 },
    overdue: { key: "overdue", label: PIPELINE_LABEL.overdue, amount: 0, count: 0 },
    paid: { key: "paid", label: PIPELINE_LABEL.paid, amount: 0, count: 0 },
  };
  for (const row of invoices) {
    if (isQuote(row) || row.status === "cancelled" || currencyOf(row.currency) !== currency) continue;
    const paid = row.status === "paid";
    const overdue = !paid && row.status !== "draft" && !!row.due_date && toDate(row.due_date) < now;
    const key: PipelineKey = paid ? "paid" : row.status === "draft" ? "draft" : overdue ? "overdue" : "sent";
    slices[key].amount += amountOf(row);
    slices[key].count += 1;
  }
  return [slices.draft, slices.sent, slices.overdue, slices.paid];
}

export interface InflowBucket {
  label: string;
  amount: number;
  count: number;
  /** True for the bucket of invoices already past their due date. */
  overdue?: boolean;
}

/**
 * What is due, week by week, from invoices that were sent and are not paid: the due dates the person set, not a guess at
 * when a client will actually pay. Overdue invoices are their own first bucket; one with no due date is counted apart.
 */
export function expectedInflow(invoices: OverviewInvoice[], currency: string, weeks = 8, now = new Date()) {
  const open = invoices.filter((r) => !isQuote(r) && r.status !== "paid" && r.status !== "draft" && r.status !== "cancelled" && currencyOf(r.currency) === currency);
  const firstWeek = startOfWeek(now, { weekStartsOn: 1 });
  const buckets: InflowBucket[] = [{ label: "Overdue", amount: 0, count: 0, overdue: true }];
  for (let i = 0; i < weeks; i += 1) buckets.push({ label: format(addDays(firstWeek, i * 7), "MMM d"), amount: 0, count: 0 });
  const undated = { amount: 0, count: 0 };
  for (const row of open) {
    if (!row.due_date) {
      undated.amount += amountOf(row);
      undated.count += 1;
      continue;
    }
    const due = toDate(row.due_date);
    if (Number.isNaN(due.getTime())) continue;
    if (due < startOfDay(now)) {
      buckets[0].amount += amountOf(row);
      buckets[0].count += 1;
      continue;
    }
    const index = Math.floor((startOfDay(due).getTime() - firstWeek.getTime()) / (7 * 86_400_000));
    if (index >= 0 && index < weeks) {
      buckets[index + 1].amount += amountOf(row);
      buckets[index + 1].count += 1;
    }
  }
  const total = buckets.reduce((sum, b) => sum + b.amount, 0) + undated.amount;
  return { buckets, undated, total };
}

export interface SpendingSlice {
  category: string;
  amount: number;
  share: number;
}

/** What was spent in the last `days` days, by category, largest first. A missing category is "other". */
export function spendingByCategory(expenses: OverviewExpense[], currency: string, days = 30, now = new Date()): SpendingSlice[] {
  const start = startOfDay(subDays(now, days - 1));
  const totals = new Map<string, number>();
  for (const row of expenses) {
    if (currencyOf(row.currency) !== currency) continue;
    const d = toDate(row.date);
    if (Number.isNaN(d.getTime()) || d < start || d > endOfDay(now)) continue;
    const key = row.category?.trim().toLowerCase() || "other";
    totals.set(key, (totals.get(key) ?? 0) + Number(row.amount ?? 0));
  }
  const total = Array.from(totals.values()).reduce((a, b) => a + b, 0);
  return Array.from(totals, ([category, amount]) => ({ category, amount, share: total ? amount / total : 0 })).sort((a, b) => b.amount - a.amount);
}

/** The same range one period earlier, bucket for bucket, for the dashed "before" line under the current one. */
export const previousFlowSeries = (invoices: OverviewInvoice[], expenses: OverviewExpense[], currency: string, range: FlowRange, now = new Date()): FlowPoint[] =>
  buildFlowSeries(invoices, expenses, currency, range, subDays(now, daysOf(range)));
