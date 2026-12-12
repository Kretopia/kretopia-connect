import { format } from "date-fns";
import { Link } from "react-router-dom";
import { Button } from "@/components/ui/button";
import { KretopiaLoader } from "@/components/brand/KretopiaLoader";
import { FeaturePanel } from "@/components/features/kit/FeaturePanel";
import { KREPAY_CTA, KREPAY_CTA_QUIET } from "@/lib/krePayCta";
import { routePath } from "@/lib/routes";
import { bpsToPercent, formatMinor } from "@/lib/managerV2";
import { useMyManagedJobs, useRespondJob, type MyJobProposal } from "./useManagerV2";

/** The talent's side of a managed job: the exact split first, then Accept or Decline. Accepting is what creates the project; declining creates nothing. */
export function MyJobProposals({ userId }: { userId: string }) {
  const jobs = useMyManagedJobs(userId);
  const respond = useRespondJob();
  if (jobs.isLoading) return <div className="py-6"><KretopiaLoader label="Loading job proposals" /></div>;
  if (jobs.isError) {
    return (
      <FeaturePanel title="Job proposals">
        <p role="alert" className="text-sm text-muted-foreground">We couldn't load your job proposals. Nothing was changed.</p>
        <Button className={`${KREPAY_CTA} mt-3`} onClick={() => void jobs.refetch()}>Try again</Button>
      </FeaturePanel>
    );
  }
  const all = jobs.data ?? [];
  const open = all.filter((j) => j.status === "proposed");
  const closed = all.filter((j) => j.status !== "proposed");
  if (all.length === 0) return null;
  const fmt = (n: number, c: string) => formatMinor(n, c) ?? `${n} ${c}`;

  const card = (j: MyJobProposal) => (
    <li key={j.id} className="rounded-2xl border border-border/70 bg-background/50 p-3" data-testid="job-proposal">
      <p className="text-sm font-semibold">{j.title}</p>
      <p className="text-xs text-muted-foreground">From {j.organization || j.manager_name || "your agency"} · {format(new Date(j.created_at), "d MMM yyyy")}{j.deadline ? ` · due ${format(new Date(j.deadline), "d MMM yyyy")}` : ""}</p>
      {j.brief && <p className="mt-2 whitespace-pre-line text-sm text-muted-foreground">{j.brief}</p>}
      <dl className="mt-2 grid grid-cols-[1fr_auto] gap-x-4 gap-y-1 text-sm">
        <dt className="text-muted-foreground">Your rate for this job</dt><dd className="tabular-nums">{fmt(j.amount_minor, j.currency)}</dd>
        <dt>You receive</dt><dd className="font-semibold tabular-nums">{fmt(j.talent_minor, j.currency)}</dd>
        <dt>Agency commission ({bpsToPercent(j.commission_bps)})</dt><dd className="font-semibold tabular-nums">{fmt(j.manager_minor, j.currency)}</dd>
        {j.client_extra_minor > 0 && (<><dt className="text-muted-foreground">Added to the client's price</dt><dd className="tabular-nums">{fmt(j.client_extra_minor, j.currency)}</dd></>)}
      </dl>
      <p className="mt-2 text-[11px] text-muted-foreground">Terms v{j.terms_version}, fixed for this job. A calculation, not a payment: Kretopia holds and pays out nothing because of it.</p>
      {j.status === "proposed" ? (
        <div className="mt-3 flex flex-wrap gap-2">
          <Button className={KREPAY_CTA} disabled={respond.isPending} onClick={() => respond.mutate({ p_job: j.id, p_accept: true })}>Accept this job</Button>
          <Button variant="outline" className={KREPAY_CTA_QUIET} disabled={respond.isPending} onClick={() => respond.mutate({ p_job: j.id, p_accept: false })}>Decline</Button>
        </div>
      ) : (
        <p className="mt-2 text-xs font-medium" data-testid={`my-job-status-${j.status}`}>
          {j.status === "accepted" ? "You accepted this job. " : j.status === "declined" ? "You declined this job." : "The agency withdrew this proposal."}
          {j.status === "accepted" && j.project_id && <Link to={routePath.studioProject(j.project_id)} className="underline underline-offset-2">Open the project</Link>}
        </p>
      )}
    </li>
  );

  return (
    <FeaturePanel title="Job proposals" description="Each shows your exact split before you answer. Accepting creates the project in your Studio; declining creates nothing.">
      {open.length > 0 && <ul className="space-y-3">{open.map(card)}</ul>}
      {closed.length > 0 && (
        <details className={open.length > 0 ? "mt-4" : ""}>
          <summary className="min-h-12 cursor-pointer py-3 text-sm font-medium">Earlier proposals ({closed.length})</summary>
          <ul className="mt-2 space-y-3">{closed.map(card)}</ul>
        </details>
      )}
    </FeaturePanel>
  );
}
