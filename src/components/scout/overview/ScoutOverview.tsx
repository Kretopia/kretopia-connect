import { useMemo, useState } from "react";
import { useNow } from "@/hooks/useNow";
import { byField, bySource, countFound, changeFraction, foundSeries, funnel, inProgress, previousFoundSeries, rangeDays, type ScoutRange } from "@/lib/scoutAnalytics";
import { useScoutScan } from "../scoutScanContext";
import type { ScoutTab } from "../scout.types";
import { ScoutTicker, tickerCells } from "./ScoutTicker";
import { ScoutFoundChart } from "./ScoutFoundChart";
import { ScoutInsights } from "./ScoutInsights";

const DAY_MS = 86_400_000;

/** Everything Scout counts, read once from the scan state the page already shares. */
function useScoutNumbers() {
  const { gigs, actions, loading, actionsReady } = useScoutScan();
  const nowMs = useNow(60_000);
  return useMemo(() => {
    const now = new Date(nowMs);
    const fresh = gigs.filter((g) => {
      const t = Date.parse(g.scouted_at);
      return Number.isFinite(t) && t <= nowMs && nowMs - t <= DAY_MS;
    }).length;
    const closing = gigs.filter((g) => {
      const due = g.deadline ? Date.parse(g.deadline) : NaN;
      return Number.isFinite(due) && due >= nowMs && due - nowMs <= 7 * DAY_MS;
    }).length;
    const steps = funnel(gigs, actions);
    const live = inProgress(actions);
    return {
      loading: loading || !actionsReady,
      gigs,
      now,
      fresh,
      closing,
      steps,
      active: live.started + live.awaiting,
      weekChange: changeFraction(countFound(gigs, 7, 0, now), countFound(gigs, 7, 7, now)),
      perDay: foundSeries(gigs, 14, now).map((p) => p.found),
      freshPerDay: foundSeries(gigs, 7, now).map((p) => p.found),
      fields: byField(gigs),
      sources: bySource(gigs),
    };
  }, [gigs, actions, loading, actionsReady, nowMs]);
}

/** The ticker and the opportunity-flow chart: Scout's numbers, right under the hero. */
export function ScoutMarket({ onSelectTab }: { onSelectTab: (tab: ScoutTab) => void }) {
  const n = useScoutNumbers();
  const [range, setRange] = useState<ScoutRange>("30d");
  const days = rangeDays(range);
  const series = useMemo(() => foundSeries(n.gigs, days, n.now), [n.gigs, n.now, days]);
  const previous = useMemo(() => previousFoundSeries(n.gigs, days, n.now), [n.gigs, n.now, days]);
  const cells = tickerCells({ listed: n.gigs.length, fresh: n.fresh, saved: n.steps[1].count, active: n.active, closing: n.closing, weekChange: n.weekChange, perDay: n.perDay, freshPerDay: n.freshPerDay });
  return (
    <div className="space-y-4">
      <ScoutTicker cells={cells} loading={n.loading} onSelect={onSelectTab} />
      <ScoutFoundChart range={range} onRangeChange={setRange} series={series} previous={previous} />
    </div>
  );
}

/** Pipeline, fields and sources of the list, in one panel. */
export function ScoutInsightsSection() {
  const n = useScoutNumbers();
  if (n.loading || n.gigs.length === 0) return null;
  return <ScoutInsights steps={n.steps} fields={n.fields} sources={n.sources} />;
}
