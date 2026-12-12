import { useMemo, useState } from "react";
import { format } from "date-fns";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Textarea } from "@/components/ui/textarea";
import { KretopiaLoader, KretopiaSpinner } from "@/components/brand/KretopiaLoader";
import { FeaturePanel } from "@/components/features/kit/FeaturePanel";
import { KREPAY_CTA, KREPAY_CTA_QUIET } from "@/lib/krePayCta";
import { bpsToPercent, formatMinor, parseMajorToMinor, splitExample, type Bearer } from "@/lib/managerV2";
import { useTalentProfiles } from "../useTalentManager";
import { useManagerClients, useManagerJobs, useProposeJob, useRepresentations, useWithdrawJob, type JobStatus, type RepresentationRow } from "./useManagerV2";

const STATUS: Record<JobStatus, string> = { proposed: "Waiting for the talent", accepted: "Accepted: project created", declined: "Declined", withdrawn: "Withdrawn" };
const SELECT = "mt-1 min-h-12 w-full rounded-md border border-input bg-background px-3 text-sm";

function acceptedTerms(r: RepresentationRow) {
  return [...r.representation_terms].filter((t) => t.accepted_at).sort((a, b) => b.version - a.version)[0] ?? null;
}

/**
 * Propose a job for one represented talent and one of your own clients. Nothing is created until the talent accepts: the talent sees the exact split,
 * computed from the terms in force today, and only their acceptance creates the Studio project. This screen never charges, holds or pays anything.
 */
export function JobsTab({ managerId }: { managerId: string }) {
  const reps = useRepresentations(managerId);
  const clients = useManagerClients(managerId);
  const jobs = useManagerJobs(managerId);
  const withdraw = useWithdrawJob();
  const active = useMemo(() => (reps.data ?? []).filter((r) => r.status === "active" && acceptedTerms(r)), [reps.data]);
  const profiles = useTalentProfiles((reps.data ?? []).map((r) => r.talent_user_id)).data ?? {};
  const nameOf = (id: string) => profiles[id]?.full_name || "Talent";

  const [repId, setRepId] = useState("");
  const [clientId, setClientId] = useState("");
  const [title, setTitle] = useState("");
  const [brief, setBrief] = useState("");
  const [currencyInput, setCurrencyInput] = useState("");
  const [amount, setAmount] = useState("");
  const [deadline, setDeadline] = useState("");
  const propose = useProposeJob(() => { setTitle(""); setBrief(""); setAmount(""); setDeadline(""); });

  const rep = active.find((r) => r.id === repId) ?? null;
  const client = (clients.data ?? []).find((c) => c.id === clientId) ?? null;
  const currency = (client?.currency || currencyInput).trim().toUpperCase();
  const currencyOk = /^[A-Z]{3}$/.test(currency);
  const minor = currencyOk ? parseMajorToMinor(amount, currency) : null;
  const terms = rep ? acceptedTerms(rep) : null;
  const split = minor !== null && terms ? splitExample(minor, { commissionBps: terms.commission_bps, bearer: terms.bearer }) : null;
  const fmt = (n: number) => formatMinor(n, currency) ?? String(n);
  const canSend = !!rep && !!client && title.trim().length > 0 && title.length <= 120 && currencyOk && minor !== null && !propose.isPending;

  if (reps.isLoading || clients.isLoading || jobs.isLoading) return <div className="py-10"><KretopiaLoader label="Loading your jobs" /></div>;
  if (reps.isError || clients.isError || jobs.isError) {
    return (
      <FeaturePanel title="Jobs aren't available yet">
        <p role="alert" className="text-sm text-muted-foreground">We couldn't load this section. Nothing was changed. If this keeps happening, the feature may not be switched on for your account yet.</p>
        <Button className={`${KREPAY_CTA} mt-3`} onClick={() => { void reps.refetch(); void clients.refetch(); void jobs.refetch(); }}>Try again</Button>
      </FeaturePanel>
    );
  }
  const noTalent = active.length === 0;
  const noClient = (clients.data ?? []).length === 0;

  return (
    <div className="space-y-4">
      <FeaturePanel title="Propose a job" description="For one of your talents and one of your clients. The talent sees the exact split and decides. Nothing is created until they accept.">
        {noTalent || noClient ? (
          <p className="text-sm text-muted-foreground" role="status">
            {noTalent && "You need a talent who accepted your terms (Representation tab). "}
            {noClient && "You need a client (Clients tab). "}
            A paused or ended representation can't take new jobs.
          </p>
        ) : (
          <form
            className="grid gap-3 sm:grid-cols-2"
            onSubmit={(e) => {
              e.preventDefault();
              if (!canSend || !rep || !client || minor === null) return;
              propose.mutate({ p_representation: rep.id, p_client: client.id, p_title: title.trim(), p_brief: brief.trim() || null, p_amount_minor: minor, p_currency: currency, p_deadline: deadline || null });
            }}
          >
            <div>
              <Label htmlFor="mv2-j-talent">Talent</Label>
              <select id="mv2-j-talent" className={SELECT} value={repId} onChange={(e) => setRepId(e.target.value)} required>
                <option value="">Choose a talent</option>
                {active.map((r) => <option key={r.id} value={r.id}>{nameOf(r.talent_user_id)}</option>)}
              </select>
            </div>
            <div>
              <Label htmlFor="mv2-j-client">Client</Label>
              <select id="mv2-j-client" className={SELECT} value={clientId} onChange={(e) => setClientId(e.target.value)} required>
                <option value="">Choose a client</option>
                {(clients.data ?? []).map((c) => <option key={c.id} value={c.id}>{c.name}{c.company ? ` · ${c.company}` : ""}</option>)}
              </select>
            </div>
            <div className="sm:col-span-2">
              <Label htmlFor="mv2-j-title">Job title</Label>
              <Input id="mv2-j-title" value={title} onChange={(e) => setTitle(e.target.value)} maxLength={120} className="min-h-12" required />
            </div>
            <div className="sm:col-span-2">
              <Label htmlFor="mv2-j-brief">Brief (optional)</Label>
              <Textarea id="mv2-j-brief" value={brief} onChange={(e) => setBrief(e.target.value)} maxLength={2000} rows={3} />
            </div>
            <div>
              <Label htmlFor="mv2-j-amount">Talent's rate for this job</Label>
              <Input id="mv2-j-amount" inputMode="decimal" value={amount} onChange={(e) => setAmount(e.target.value)} aria-invalid={amount !== "" && minor === null} aria-describedby="mv2-j-amount-help" className="min-h-12" required />
              <p id="mv2-j-amount-help" className={amount !== "" && minor === null ? "mt-1 text-xs text-destructive" : "mt-1 text-xs text-muted-foreground"} role={amount !== "" && minor === null ? "alert" : undefined}>
                {amount !== "" && minor === null ? "Enter an amount above zero, without thousands separators and with no more decimals than the currency has." : "Before the agency commission, in the job's currency."}
              </p>
            </div>
            <div>
              <Label htmlFor="mv2-j-cur">Currency</Label>
              {client?.currency
                ? <Input id="mv2-j-cur" value={client.currency} readOnly className="min-h-12 uppercase" aria-describedby="mv2-j-cur-help" />
                : <Input id="mv2-j-cur" value={currencyInput} onChange={(e) => setCurrencyInput(e.target.value)} maxLength={3} placeholder="EUR" aria-invalid={currencyInput !== "" && !currencyOk} aria-describedby="mv2-j-cur-help" className="min-h-12 uppercase" required />}
              <p id="mv2-j-cur-help" className="mt-1 text-xs text-muted-foreground">{client?.currency ? "Set by this client." : "3 letters, such as EUR or USD."}</p>
            </div>
            <div>
              <Label htmlFor="mv2-j-deadline">Deadline (optional)</Label>
              <Input id="mv2-j-deadline" type="date" value={deadline} onChange={(e) => setDeadline(e.target.value)} className="min-h-12" />
            </div>
            {terms && (
              <div className="sm:col-span-2 rounded-2xl border border-border/70 bg-background/50 p-3 text-sm" data-testid="job-split">
                <p className="text-[11px] font-semibold uppercase tracking-wider text-muted-foreground">What the talent will see</p>
                <p className="mt-1 text-xs text-muted-foreground">
                  Terms v{terms.version}: {bpsToPercent(terms.commission_bps)}, {(terms.bearer as Bearer) === "talent" ? "deducted from the talent's share" : "added to the client's price"}. They stay fixed for this job even if terms change later.
                </p>
                {split ? (
                  <dl className="mt-2 grid grid-cols-[1fr_auto] gap-x-4 gap-y-1">
                    <dt>Talent receives</dt><dd className="font-semibold tabular-nums">{fmt(split.talentMinor)}</dd>
                    <dt>Agency commission</dt><dd className="font-semibold tabular-nums">{fmt(split.managerMinor)}</dd>
                    {split.clientExtraMinor > 0 && (<><dt className="text-muted-foreground">Added to the client's price</dt><dd className="tabular-nums">{fmt(split.clientExtraMinor)}</dd></>)}
                  </dl>
                ) : <p className="mt-2 text-xs text-muted-foreground">Enter the rate to see the split.</p>}
                <p className="mt-2 text-[11px] text-muted-foreground">A calculation, not a payment: Kretopia holds and pays out nothing because of it. The client's name appears on the project once the talent accepts.</p>
              </div>
            )}
            <div className="sm:col-span-2"><Button type="submit" className={KREPAY_CTA} disabled={!canSend}>{propose.isPending && <KretopiaSpinner />}Send proposal</Button></div>
          </form>
        )}
      </FeaturePanel>

      <FeaturePanel title="Your proposals">
        {(jobs.data ?? []).length === 0 ? (
          <p className="text-sm text-muted-foreground">No proposal yet.</p>
        ) : (
          <ul className="divide-y divide-border/60">
            {(jobs.data ?? []).map((j) => (
              <li key={j.id} className="flex min-h-14 flex-wrap items-center justify-between gap-3 py-2">
                <span className="min-w-0">
                  <span className="block truncate text-sm font-semibold">{j.title}</span>
                  <span className="block truncate text-xs text-muted-foreground">
                    {nameOf(j.talent_user_id)} · {formatMinor(j.amount_minor, j.currency) ?? `${j.amount_minor} ${j.currency}`} · {format(new Date(j.created_at), "d MMM yyyy")}
                  </span>
                </span>
                <span className="flex items-center gap-2">
                  <span className="rounded-full border border-border/70 px-2.5 py-1 text-xs" data-testid={`job-status-${j.status}`}>{STATUS[j.status]}</span>
                  {j.status === "proposed" && <Button type="button" variant="outline" className={KREPAY_CTA_QUIET} disabled={withdraw.isPending} onClick={() => withdraw.mutate({ p_job: j.id })}>Withdraw</Button>}
                </span>
              </li>
            ))}
          </ul>
        )}
      </FeaturePanel>
    </div>
  );
}
