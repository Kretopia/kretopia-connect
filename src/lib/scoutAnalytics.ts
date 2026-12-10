import { addDays, format, startOfDay, subDays } from "date-fns";
import { categoryOf, classifyCategory } from "@/lib/opportunityTaxonomy";
import type { ScoutActionRow, ScoutedGig } from "@/components/scout/scout.types";

/**
 * Everything Scout's charts show is counted here from rows that exist: the gigs Scout found (`scouted_at`) and the actions this
 * person took on them. Nothing is scored, predicted or invented, and a figure with nothing behind it is a zero, not a guess.
 */

export type ScoutRange = "7d" | "30d" | "90d";
export const SCOUT_RANGES: ScoutRange[] = ["7d", "30d", "90d"];
export const rangeDays = (range: ScoutRange) => Number.parseInt(range, 10);

export interface FoundPoint {
  label: string;
  /** Gigs Scout found that day. */
  found: number;
  /** Running total from the start of the range. */
  cumulative: number;
}

type FoundGig = Pick<ScoutedGig, "scouted_at">;

const when = (iso: string) => {
  const t = Date.parse(iso);
  return Number.isFinite(t) ? t : null;
};

/** Gigs found per day over the last `days` days (today included), with a running total. */
export function foundSeries(gigs: FoundGig[], days: number, now = new Date()): FoundPoint[] {
  const start = startOfDay(subDays(now, days - 1));
  const counts = new Array<number>(days).fill(0);
  for (const g of gigs) {
    const t = when(g.scouted_at);
    if (t === null) continue;
    const i = Math.floor((startOfDay(new Date(t)).getTime() - start.getTime()) / 86_400_000);
    if (i >= 0 && i < days) counts[i] += 1;
  }
  let cumulative = 0;
  return counts.map((found, i) => {
    cumulative += found;
    return { label: format(addDays(start, i), days > 14 ? "MMM d" : "EEE d"), found, cumulative };
  });
}

/** The same window one period earlier, bucket for bucket. */
export const previousFoundSeries = (gigs: FoundGig[], days: number, now = new Date()) => foundSeries(gigs, days, subDays(now, days));

export const countFound = (gigs: FoundGig[], days: number, offsetDays = 0, now = new Date()) => {
  const end = addDays(startOfDay(subDays(now, offsetDays)), 1).getTime();
  const start = startOfDay(subDays(now, offsetDays + days - 1)).getTime();
  return gigs.filter((g) => {
    const t = when(g.scouted_at);
    return t !== null && t >= start && t < end;
  }).length;
};

/** Change against the period just before, as a fraction, or null when there was nothing before to compare to. */
export const changeFraction = (current: number, previous: number): number | null => (previous === 0 ? null : (current - previous) / Math.abs(previous));

export interface FunnelStep {
  key: "listed" | "saved" | "started" | "applied" | "won";
  label: string;
  count: number;
}

const idsWhere = (actions: ScoutActionRow[], test: (a: ScoutActionRow) => boolean) => new Set(actions.filter(test).map((a) => a.scouted_gig_id));

/**
 * Listed, saved, started, applied, won: how many distinct gigs reached each step. A gig counts at every step it has reached, so the
 * bars never grow from left to right unless the rows say so.
 */
export function funnel(gigs: Pick<ScoutedGig, "id">[], actions: ScoutActionRow[]): FunnelStep[] {
  const listed = new Set(gigs.map((g) => g.id));
  const inList = (ids: Set<string>) => Array.from(ids).filter((id) => listed.has(id)).length;
  const saved = idsWhere(actions, (a) => a.action === "saved");
  const started = idsWhere(actions, (a) => a.action === "apply_clicked" || a.action === "drafted" || a.action === "applied");
  const applied = idsWhere(actions, (a) => a.action === "applied");
  const won = idsWhere(actions, (a) => a.action === "applied" && a.outcome === "won");
  return [
    { key: "listed", label: "On your list", count: listed.size },
    { key: "saved", label: "Saved", count: inList(saved) },
    { key: "started", label: "Started", count: inList(started) },
    { key: "applied", label: "Applied", count: inList(applied) },
    { key: "won", label: "Won", count: inList(won) },
  ];
}

export interface RankRow {
  id: string;
  label: string;
  count: number;
  share: number;
}

function rank(counts: Map<string, { label: string; count: number }>, top = 6): RankRow[] {
  const rows = Array.from(counts, ([id, v]) => ({ id, ...v })).sort((a, b) => b.count - a.count || a.label.localeCompare(b.label));
  const total = rows.reduce((s, r) => s + r.count, 0);
  const head = rows.slice(0, top);
  const rest = rows.slice(top);
  if (rest.length) head.push({ id: "__rest", label: "Other", count: rest.reduce((s, r) => s + r.count, 0) });
  return head.map((r) => ({ ...r, share: total ? r.count / total : 0 }));
}

/** Gigs by the family their title names (the same taxonomy Scout's filters use). */
export function byField(gigs: Pick<ScoutedGig, "title" | "description">[]): RankRow[] {
  const counts = new Map<string, { label: string; count: number }>();
  for (const g of gigs) {
    const id = classifyCategory(g.title, g.description);
    const cur = counts.get(id) ?? { label: categoryOf(id).label, count: 0 };
    cur.count += 1;
    counts.set(id, cur);
  }
  return rank(counts);
}

/** Gigs by the board they came from. */
export function bySource(gigs: Pick<ScoutedGig, "source" | "source_name">[]): RankRow[] {
  const counts = new Map<string, { label: string; count: number }>();
  for (const g of gigs) {
    const label = g.source_name?.trim() || g.source || "Other";
    const cur = counts.get(label) ?? { label, count: 0 };
    cur.count += 1;
    counts.set(label, cur);
  }
  return rank(counts);
}

/** Applications still waiting on the person: started and not marked applied, and applied with no outcome recorded. */
export function inProgress(actions: ScoutActionRow[]): { started: number; awaiting: number } {
  const applied = idsWhere(actions, (a) => a.action === "applied");
  const started = idsWhere(actions, (a) => a.action === "apply_clicked" || a.action === "drafted");
  for (const id of applied) started.delete(id);
  const awaiting = idsWhere(actions, (a) => a.action === "applied" && (a.outcome == null || a.outcome === "pending"));
  return { started: started.size, awaiting: awaiting.size };
}
