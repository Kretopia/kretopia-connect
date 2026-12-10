import { useMemo, useState } from "react";
import { useNow } from "@/hooks/useNow";
import { formatCurrencyAmount } from "@/lib/currency";
import {
  activeTalents, byStatus, bySourceType, changeFraction, commissionSeries, commissionTotals, countJoined, earningsByTalent,
  previousCommissionSeries, previousRosterSeries, rosterSeries, talentRangeDays, type Commission, type Referral, type TalentRange,
} from "@/lib/talentManagerAnalytics";
import type { RankRow } from "@/lib/scoutAnalytics";
import { TalentTicker, tickerCells, type TalentTab } from "./TalentTicker";
import { TalentGrowthChart, type Metric } from "./TalentGrowthChart";
import { TalentInsights } from "./TalentInsights";
import type { TalentProfile } from "./useTalentManager";

export interface TalentNumbers {
  talents: number;
  active: number;
  totals: ReturnType<typeof commissionTotals>;
  formatAmount: (n: number) => string;
  earnings: ReturnType<typeof earningsByTalent>;
}

/** Everything the page counts, from the two lists it already holds. */
export function useTalentNumbers(referrals: Referral[], commissions: Commission[]): TalentNumbers {
  return useMemo(() => {
    const totals = commissionTotals(commissions);
    const formatAmount = (n: number) => formatCurrencyAmount(n, totals.currency) ?? `${totals.currency} ${n.toFixed(2)}`;
    return { talents: referrals.length, active: activeTalents(referrals), totals, formatAmount, earnings: earningsByTalent(commissions, totals.currency) };
  }, [referrals, commissions]);
}

interface MarketProps {
  referrals: Referral[];
  commissions: Commission[];
  numbers: TalentNumbers;
  loading: boolean;
  onSelectTab: (tab: TalentTab) => void;
}

/** The ticker and the growth chart: the manager's numbers, right under the hero. */
export function TalentMarket({ referrals, commissions, numbers, loading, onSelectTab }: MarketProps) {
  const [range, setRange] = useState<TalentRange>("30d");
  const [metric, setMetric] = useState<Metric>("talents");
  const days = talentRangeDays(range);
  const { totals, formatAmount } = numbers;
  const nowMs = useNow(60_000);
  const now = useMemo(() => new Date(nowMs), [nowMs]);

  const series = useMemo(() => (metric === "talents" ? rosterSeries(referrals, days, now) : commissionSeries(commissions, totals.currency, days, now)), [metric, referrals, commissions, totals.currency, days, now]);
  const previous = useMemo(() => (metric === "talents" ? previousRosterSeries(referrals, days, now) : previousCommissionSeries(commissions, totals.currency, days, now)), [metric, referrals, commissions, totals.currency, days, now]);
  const cells = useMemo(
    () => tickerCells({
      talents: numbers.talents,
      active: numbers.active,
      pending: formatAmount(totals.pending),
      paid: formatAmount(totals.paid),
      hasPending: totals.pending > 0,
      weekChange: changeFraction(countJoined(referrals, 7, 0, now), countJoined(referrals, 7, 7, now)),
      rosterPerDay: rosterSeries(referrals, 14, now).map((p) => p.value),
      earnedPerDay: commissionSeries(commissions, totals.currency, 14, now).map((p) => p.value),
      currencyNote: totals.otherCurrency > 0 ? `${totals.currency} only` : undefined,
    }),
    [numbers, referrals, commissions, totals, formatAmount, now],
  );

  return (
    <div className="space-y-4">
      <TalentTicker cells={cells} loading={loading} onSelect={onSelectTab} />
      <TalentGrowthChart
        range={range}
        onRangeChange={setRange}
        metric={metric}
        onMetricChange={setMetric}
        series={series}
        previous={previous}
        format={metric === "talents" ? (n) => String(Math.round(n)) : formatAmount}
      />
    </div>
  );
}

/** Top talents, status and sources of the roster, in one panel. */
export function TalentInsightsSection({ referrals, commissions, numbers, profiles }: { referrals: Referral[]; commissions: Commission[]; numbers: TalentNumbers; profiles: Record<string, TalentProfile> }) {
  const talents = useMemo<RankRow[]>(() => {
    const total = numbers.earnings.reduce((s, e) => s + e.amount, 0);
    return numbers.earnings.slice(0, 6).map((e) => ({ id: e.talentId, label: profiles[e.talentId]?.full_name || "Talent on Kretopia", count: e.amount, share: total ? e.amount / total : 0 }));
  }, [numbers.earnings, profiles]);
  if (referrals.length === 0 && commissions.length === 0) return null;
  return <TalentInsights talents={talents} status={byStatus(referrals)} sources={bySourceType(commissions)} formatAmount={numbers.formatAmount} />;
}
