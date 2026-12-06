import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { toast } from "sonner";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card } from "@/components/ui/card";
import { KretopiaLoader, KretopiaSpinner } from "@/components/brand/KretopiaLoader";
import { describeStudioError, fetchPlan, startTrial, type PlanStatus } from "@/lib/booking/bookingStudioApi";

const NAME: Record<PlanStatus["plan"], string> = { free: "Free", trial: "30-day trial", pro: "Full plan" };

function Meter({ label, used, limit }: { label: string; used: number; limit: number | null }) {
  const full = limit !== null && used >= limit;
  return (
    <div className="space-y-1">
      <div className="flex items-baseline justify-between gap-2 text-sm"><span className="text-foreground">{label}</span><span className={full ? "font-medium text-destructive" : "text-muted-foreground"}>{limit === null ? `${used} · no limit` : `${used} of ${limit}`}</span></div>
      {limit !== null && limit > 0 && <div className="h-1.5 overflow-hidden rounded-full bg-secondary" aria-hidden="true"><div className="h-full rounded-full bg-foreground" style={{ width: `${Math.min(100, Math.round((used / limit) * 100))}%` }} /></div>}
    </div>
  );
}

/** What the workspace includes and what it has used. The trial needs no card and no payment; nothing here charges anyone. */
export function StudioPlan({ ownerId }: { ownerId: string }) {
  const queryClient = useQueryClient();
  const key = ["booking-studio", "plan", ownerId];
  const plan = useQuery({ queryKey: key, queryFn: () => fetchPlan(ownerId) });
  const start = useMutation({
    mutationFn: () => startTrial(ownerId),
    onSuccess: () => { toast.success("Your 30-day trial has started."); void queryClient.invalidateQueries({ queryKey: key }); },
    onError: (e) => toast.error(describeStudioError(e)),
  });
  if (plan.isPending) return <KretopiaLoader label="Loading your plan" />;
  if (plan.isError) return <p role="alert" className="text-sm text-destructive">We couldn't load your plan. <button type="button" className="underline" onClick={() => void plan.refetch()}>Try again</button></p>;
  const p = plan.data;
  return (
    <Card className="space-y-4 p-4">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <h2 className="text-base font-semibold text-foreground">Your plan</h2>
        <Badge variant="outline">{NAME[p.plan]}</Badge>
      </div>
      {p.plan === "trial" && <p role="status" className="text-sm text-foreground">{p.trial_days_left === 1 ? "1 day" : `${p.trial_days_left ?? 0} days`} left in your trial. Everything is unlocked until then.</p>}
      <div className="space-y-3">
        <Meter label="Published services" used={p.usage.published_services} limit={p.limits.published_services} />
        <Meter label="New bookings this month" used={p.usage.new_projects_this_month} limit={p.limits.new_projects_per_month} />
      </div>
      {p.plan === "free" && (
        <div className="space-y-2 border-t border-border pt-3">
          <p className="text-sm text-foreground">The free plan keeps your page live. Start a 30-day trial to take as many bookings as you need. No card, no payment.</p>
          {p.trial_available
            ? <Button type="button" variant="hero" className="min-h-11" disabled={start.isPending} onClick={() => start.mutate()}>{start.isPending ? <><KretopiaSpinner className="h-4 w-4" /> Starting…</> : "Start 30-day trial"}</Button>
            : <p className="text-sm text-muted-foreground">Your 30-day trial has already been used. Paid plans aren't open yet, so there is nothing to buy right now.</p>}
        </div>
      )}
      {p.plan === "trial" && <p className="text-xs text-muted-foreground">When the trial ends you return to the free plan. Nothing you published is taken down, and nothing is charged.</p>}
    </Card>
  );
}
