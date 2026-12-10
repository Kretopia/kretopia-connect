import { addDays, format, startOfDay, subDays } from "date-fns";
import { changeFraction, type RankRow } from "@/lib/scoutAnalytics";

/**
 * Everything Talent Manager shows is counted here from rows that exist: the talents who joined through the manager's link
 * (`referred_at`) and the commissions booked on them (`created_at`). Nothing is scored, forecast or invented; a figure with
 * nothing behind it is a zero.
 */

export { changeFraction };

export type TalentRange = "7d" | "30d" | "90d";
export const TALENT_RANGES: TalentRange[] = ["7d", "30d", "90d"];
export const talentRangeDays = (range: TalentRange) => Number.parseInt(range, 10);

export interface Referral {
  id: string;
  talent_user_id: string;
  referred_at: string;
  status: string;
}

export interface Commission {
  id: string;
  talent_user_id?: string;
  gross_amount: number;
  commission_amount: number;
  commission_rate: number;
  source_type: string;
  status: string;
  currency: string;
  created_at: string;
}

export interface GrowthPoint {
  label: string;
  /** Talents who joined (or commission earned) that day. */
  value: number;
  /** Running total from the start of the range. */
  cumulative: number;
}

const DAY_MS = 86_400_000;

const when = (iso: string) => {
  const t = Date.parse(iso);
  return Number.isFinite(t) ? t : null;
};

function bucket<T>(rows: T[], at: (r: T) => string, amount: (r: T) => number, days: number, now: Date): GrowthPoint[] {
  const start = startOfDay(subDays(now, days - 1));
  const sums = new Array<number>(days).fill(0);
  for (const r of rows) {
    const t = when(at(r));
    if (t === null) continue;
    const i = Math.floor((startOfDay(new Date(t)).getTime() - start.getTime()) / DAY_MS);
    if (i >= 0 && i < days) sums[i] += amount(r);
  }
  let cumulative = 0;
  return sums.map((value, i) => {
    cumulative += value;
    return { label: format(addDays(start, i), days > 14 ? "MMM d" : "EEE d"), value, cumulative };
  });
}

/** Talents who joined per day over the last `days` days (today included), with a running total. */
export const rosterSeries = (referrals: Pick<Referral, "referred_at">[], days: number, now = new Date()) =>
  bucket(referrals, (r) => r.referred_at, () => 1, days, now);

/** The same window one period earlier, bucket for bucket. */
export const previousRosterSeries = (referrals: Pick<Referral, "referred_at">[], days: number, now = new Date()) => rosterSeries(referrals, days, subDays(now, days));

/** Commission earned per day, in one currency (amounts in another never mix into it). */
export const commissionSeries = (commissions: Commission[], currency: string, days: number, now = new Date()) =>
  bucket(commissions.filter((c) => c.currency === currency), (c) => c.created_at, (c) => c.commission_amount, days, now);

export const previousCommissionSeries = (commissions: Commission[], currency: string, days: number, now = new Date()) => commissionSeries(commissions, currency, days, subDays(now, days));

export const countJoined = (referrals: Pick<Referral, "referred_at">[], days: number, offsetDays = 0, now = new Date()) => {
  const end = addDays(startOfDay(subDays(now, offsetDays)), 1).getTime();
  const start = startOfDay(subDays(now, offsetDays + days - 1)).getTime();
  return referrals.filter((r) => {
    const t = when(r.referred_at);
    return t !== null && t >= start && t < end;
  }).length;
};

/** The currency most commissions are booked in (USD when there are none): the one the figures are shown in. */
export function primaryCurrency(commissions: Pick<Commission, "currency">[]): string {
  const counts = new Map<string, number>();
  for (const c of commissions) {
    const code = (c.currency || "USD").toUpperCase();
    counts.set(code, (counts.get(code) ?? 0) + 1);
  }
  let best = "USD";
  let max = 0;
  for (const [code, n] of counts) if (n > max) { best = code; max = n; }
  return best;
}

export interface CommissionTotals {
  currency: string;
  paid: number;
  pending: number;
  /** Commissions booked in another currency than `currency`: counted, never added in. */
  otherCurrency: number;
  count: number;
}

export function commissionTotals(commissions: Commission[]): CommissionTotals {
  const currency = primaryCurrency(commissions);
  let paid = 0;
  let pending = 0;
  let otherCurrency = 0;
  for (const c of commissions) {
    if ((c.currency || "USD").toUpperCase() !== currency) { otherCurrency += 1; continue; }
    if (c.status === "paid") paid += c.commission_amount;
    else if (c.status === "pending") pending += c.commission_amount;
  }
  return { currency, paid, pending, otherCurrency, count: commissions.length };
}

export const activeTalents = (referrals: Pick<Referral, "status">[]) => referrals.filter((r) => r.status === "active").length;

const rank = (counts: Map<string, { label: string; count: number }>, top = 6): RankRow[] => {
  const rows = Array.from(counts, ([id, v]) => ({ id, ...v })).sort((a, b) => b.count - a.count || a.label.localeCompare(b.label));
  const total = rows.reduce((s, r) => s + r.count, 0);
  return rows.slice(0, top).map((r) => ({ ...r, share: total ? r.count / total : 0 }));
};

const titleCase = (s: string) => s.replace(/[_-]+/g, " ").replace(/^\w/, (c) => c.toUpperCase());

/** Talents by the status the row carries. */
export function byStatus(referrals: Pick<Referral, "status">[]): RankRow[] {
  const m = new Map<string, { label: string; count: number }>();
  for (const r of referrals) {
    const k = r.status || "unknown";
    m.set(k, { label: titleCase(k), count: (m.get(k)?.count ?? 0) + 1 });
  }
  return rank(m);
}

/** Commissions by what they came from (a booking, a milestone, ...). */
export function bySourceType(commissions: Pick<Commission, "source_type">[]): RankRow[] {
  const m = new Map<string, { label: string; count: number }>();
  for (const c of commissions) {
    const k = c.source_type || "other";
    m.set(k, { label: titleCase(k), count: (m.get(k)?.count ?? 0) + 1 });
  }
  return rank(m);
}

export interface TalentEarning {
  talentId: string;
  /** Commission booked on this talent, in the primary currency, any status. */
  amount: number;
  bookings: number;
}

/** Commission booked per talent, largest first. A commission with no talent on it is left out. */
export function earningsByTalent(commissions: Commission[], currency: string): TalentEarning[] {
  const m = new Map<string, TalentEarning>();
  for (const c of commissions) {
    if (!c.talent_user_id || (c.currency || "USD").toUpperCase() !== currency) continue;
    const row = m.get(c.talent_user_id) ?? { talentId: c.talent_user_id, amount: 0, bookings: 0 };
    row.amount += c.commission_amount;
    row.bookings += 1;
    m.set(c.talent_user_id, row);
  }
  return Array.from(m.values()).sort((a, b) => b.amount - a.amount || b.bookings - a.bookings);
}
