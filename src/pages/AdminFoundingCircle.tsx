import { useMemo, useState } from "react";
import { Navigate } from "react-router-dom";
import { SEO } from "@/components/SEO";
import { useToast } from "@/hooks/use-toast";
import { useFeatureFlag } from "@/lib/featureFlags";
import { useFoundingCircleConsole } from "@/hooks/useFoundingCircleConsole";
import { FeaturePageHeader } from "@/components/features/FeaturePageHeader";
import { StudioFeatureShell } from "@/components/studio-reference/StudioFeatureShell";
import { KretopiaLoader } from "@/components/brand/KretopiaLoader";
import { Button } from "@/components/ui/button";
import { Badge } from "@/components/ui/badge";
import { CandidateCard, type CardAction } from "@/components/founding-circle/admin/CandidateCard";
import { ExceptionDialog, ManualEvidenceDialog, ReasonDialog, ReferralDialog, type ExceptionInput, type ManualEvidenceInput, type ReferralInput } from "@/components/founding-circle/admin/ConsoleDialogs";
import { StaffPanel } from "@/components/founding-circle/admin/StaffPanel";
import { EmailPrepPanel } from "@/components/founding-circle/admin/EmailPrepPanel";
import { InvitationDraftDialog } from "@/components/founding-circle/admin/InvitationDraftDialog";
import { renderInvitationDraft } from "@/lib/foundingCircle/invitationDraft";
import { getAuthOrigin } from "@/lib/authRedirect";
import { NUMBERS } from "@/content/foundingCircle";
import { STATE_LABEL, STATE_ORDER, candidatesToCsv, missionLabel, missionsFor, type CandidateState, type ConsoleCandidate } from "@/lib/foundingCircle/console";

type Pending =
  | { c: ConsoleCandidate; kind: "transition"; to: string }
  | { c: ConsoleCandidate; kind: "revoke" }
  | { c: ConsoleCandidate; kind: "hold" }
  | { c: ConsoleCandidate; kind: "mission"; mission: string }
  | { c: ConsoleCandidate; kind: "exception" }
  | { c: ConsoleCandidate; kind: "manual" }
  | { c: ConsoleCandidate; kind: "referral" }
  | { c: ConsoleCandidate; kind: "draft" }
  | { c: ConsoleCandidate; kind: "referral_reject"; referralId: string }
  | { c: ConsoleCandidate; kind: "evidence"; evidenceId: string; status: "rejected" | "externally_confirmed" | "evidence_linked" };

const COPY: Record<string, { title: string; description: string; label: string; confirm: string }> = {
  transition: { title: "Record the reason", description: "The reason is kept in the audit log and shown to nobody else.", label: "Reason", confirm: "Confirm" },
  revoke: { title: "Revoke membership", description: "The number is retired for good and is not reissued. The reason is kept in the audit log.", label: "Reason", confirm: "Revoke" },
  hold: { title: "Put the review on hold", description: "While a review is on hold it cannot expire and cannot be awarded.", label: "Reason for the hold", confirm: "Put on hold" },
  evidence: { title: "Review this evidence", description: "Your reason is kept with the evidence and in the audit log. The record it points at is never changed.", label: "Reason", confirm: "Save review" },
  referral_reject: { title: "Reject this referral", description: "Say why: a duplicate, a self-referral, mass outreach, or simply not genuine. Any evidence it made is taken back.", label: "Reason", confirm: "Reject referral" },
  mission: { title: "Reject this mission", description: "List what is missing, so the candidate knows what to add.", label: "What is missing", confirm: "Reject mission" },
};

export default function AdminFoundingCircle() {
  const enabled = useFeatureFlag("FEATURE_FOUNDING_CIRCLE_ADMIN");
  if (!enabled) return <Navigate to="/" replace />;
  return <Console />;
}

function Shell({ children, subtitle }: { children: React.ReactNode; subtitle: string }) {
  return (
    <div className="min-h-screen bg-background">
      <SEO title="Founding Circle review | Kretopia" description="Review team only." noindex />
      <FeaturePageHeader eyebrow="Admin" title="Founding Circle." subtitle={subtitle} compact />
      <StudioFeatureShell>{children}</StudioFeatureShell>
    </div>
  );
}

function Console() {
  const { toast } = useToast();
  const { overview, run, audit, application, referrals, emailDryRun, busy, notStaff } = useFoundingCircleConsole();
  const [filter, setFilter] = useState<CandidateState | "live" | "all">("live");
  const [pending, setPending] = useState<Pending | null>(null);
  const [dialogError, setDialogError] = useState<string | null>(null);
  const [panelError, setPanelError] = useState<string | null>(null);
  const o = overview.data;
  const now = useMemo(() => (o ? new Date(o.server_now) : new Date()), [o]);

  if (overview.isLoading) return <Shell subtitle="Loading the review console."><KretopiaLoader label="Loading" /></Shell>;
  if (notStaff) return <Shell subtitle="This page is for the Founding Circle review team."><p className="text-sm text-muted-foreground">You are not on the review team. An administrator can add you.</p></Shell>;
  if (overview.error || !o) return <Shell subtitle="The console could not be loaded."><p role="alert" className="text-sm text-destructive">{overview.error?.message ?? "Nothing was changed."}</p><Button className="mt-3 min-h-11" onClick={() => void overview.refetch()}>Try again</Button></Shell>;

  const counts = STATE_ORDER.map((s) => [s, o.candidates.filter((c) => c.state === s).length] as const).filter(([, n]) => n > 0);
  const liveStates: CandidateState[] = ["applied", "waitlisted", "invited", "accepted", "in_challenge", "in_review"];
  const shown = o.candidates.filter((c) => (filter === "all" ? true : filter === "live" ? liveStates.includes(c.state) : c.state === filter));

  const done = (title: string) => toast({ title });
  const attempt = async (fn: string, args: Record<string, unknown>, title: string, fromDialog = false) => {
    try {
      await run(fn, args);
      done(title);
      setPending(null); setDialogError(null); setPanelError(null);
      return true;
    } catch (e) {
      const msg = e instanceof Error ? e.message : "Nothing was changed.";
      if (fromDialog) setDialogError(msg); else { setPanelError(msg); toast({ title: "Not done", description: msg, variant: "destructive" }); }
      return false;
    }
  };

  const onAction = (c: ConsoleCandidate, a: CardAction) => {
    setDialogError(null); setPanelError(null);
    switch (a.kind) {
      case "transition":
        if (a.needsReason) setPending({ c, kind: "transition", to: a.to });
        else void attempt("fc_staff_transition", { p_candidate: c.id, p_to: a.to, p_reason: null }, `Moved to ${STATE_LABEL[a.to as CandidateState] ?? a.to}`);
        break;
      case "award": void attempt("fc_award", { p_candidate: c.id }, "Membership awarded"); break;
      case "revoke": setPending({ c, kind: "revoke" }); break;
      case "hold": if (a.hold) setPending({ c, kind: "hold" }); else void attempt("fc_set_hold", { p_candidate: c.id, p_hold: false, p_reason: null }, "Hold cleared"); break;
      case "exception": setPending({ c, kind: "exception" }); break;
      case "sync": void attempt("fc_sync_evidence", { p_candidate: c.id }, "Evidence refreshed"); break;
      case "manual_evidence": setPending({ c, kind: "manual" }); break;
      case "evidence_review": setPending({ c, kind: "evidence", evidenceId: a.evidenceId, status: a.status }); break;
      case "mission":
        if (a.decision === "reject") setPending({ c, kind: "mission", mission: a.mission });
        else void attempt("fc_decide_mission", { p_candidate: c.id, p_mission: a.mission, p_decision: "approve", p_missing: null }, "Mission approved");
        break;
      case "draft_invitation": setPending({ c, kind: "draft" }); break;
      case "referral":
        if (a.action.kind === "record") setPending({ c, kind: "referral" });
        else if (a.action.kind === "reject") setPending({ c, kind: "referral_reject", referralId: a.action.referralId });
        else void attempt("fc_qualify_referral", { p_referral: a.action.referralId }, "Referral qualified");
        break;
      case "assign": void attempt("fc_assign_reviewers", { p_candidate: c.id, p_reviewer: a.reviewer, p_backup: a.backup, p_appeal: a.appeal }, "Reviewers updated"); break;
    }
  };

  const confirmReason = (reason: string) => {
    if (!pending) return;
    const id = pending.c.id;
    if (pending.kind === "transition") void attempt("fc_staff_transition", { p_candidate: id, p_to: pending.to, p_reason: reason }, `Moved to ${STATE_LABEL[pending.to as CandidateState] ?? pending.to}`, true);
    if (pending.kind === "revoke") void attempt("fc_revoke", { p_candidate: id, p_reason: reason }, "Membership revoked", true);
    if (pending.kind === "hold") void attempt("fc_set_hold", { p_candidate: id, p_hold: true, p_reason: reason }, "Review on hold", true);
    if (pending.kind === "evidence") void attempt("fc_review_evidence", { p_evidence: pending.evidenceId, p_status: pending.status, p_reason: reason }, pending.status === "rejected" ? "Evidence rejected" : "Evidence confirmed", true);
    if (pending.kind === "referral_reject") void attempt("fc_reject_referral", { p_referral: pending.referralId, p_reason: reason }, "Referral rejected", true);
    if (pending.kind === "mission") void attempt("fc_decide_mission", { p_candidate: id, p_mission: pending.mission, p_decision: "reject", p_missing: reason }, "Mission rejected", true);
  };
  const confirmException = (v: ExceptionInput) => {
    if (!pending) return;
    void attempt("fc_log_exception", { p_candidate: pending.c.id, p_kind: v.kind, p_reason: v.reason, p_decision: v.decision, p_days: v.days, p_mission: null, p_agreed_in_writing: v.agreedInWriting }, "Exception logged", true);
  };

  const confirmManual = (v: ManualEvidenceInput) => {
    if (!pending) return;
    void attempt("fc_record_manual_evidence", { p_candidate: pending.c.id, p_mission: v.mission, p_event_type: v.eventType, p_status: v.status, p_note: v.note, p_source: v.source || null, p_related_party: v.relatedParty }, "Evidence added", true);
  };

  const confirmReferral = (v: ReferralInput) => {
    if (!pending) return;
    void attempt("fc_record_referral", { p_referrer: pending.c.id, p_username: v.username, p_note: v.note }, "Referral recorded", true);
  };

  const exportCsv = () => {
    const blob = new Blob([candidatesToCsv(o, new Date())], { type: "text/csv;charset=utf-8" });
    const url = URL.createObjectURL(blob);
    const a = document.createElement("a");
    a.href = url; a.download = `founding-circle-clocks-${new Date().toISOString().slice(0, 10)}.csv`; a.click();
    URL.revokeObjectURL(url);
  };

  const reasonCopy = pending && pending.kind !== "exception" && pending.kind !== "manual" && pending.kind !== "referral" && pending.kind !== "draft" ? COPY[pending.kind] : null;
  const manualMissions = pending?.kind === "manual" ? missionsFor(o.rules.find((r) => r.version === pending.c.rules_version)?.config).map((m) => ({ id: m.id, label: missionLabel(m.id) })) : [];

  return (
    <Shell subtitle="Review candidates against the missions, keep every clock honest, and decide. Nothing here emails anyone.">
      <div className="space-y-6">
        <section className="space-y-3 rounded-2xl border border-border bg-card p-4" aria-label="Overview">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <h2 className="text-sm font-semibold text-foreground">Overview</h2>
            <div className="flex flex-wrap gap-2">
              <Button size="sm" variant="outline" className="min-h-11 sm:min-h-0" disabled={busy} onClick={() => void attempt("fc_sync_all_evidence", {}, "Evidence refreshed for everyone in play")}>Refresh all evidence</Button>
              <Button size="sm" variant="outline" className="min-h-11 sm:min-h-0" onClick={exportCsv}>Export reminder dates (CSV)</Button>
            </div>
          </div>
          <p className="text-sm text-muted-foreground">
            {o.capacity ? `${o.capacity.issued} of ${o.capacity.cap} numbers issued. ` : ""}
            {o.cohorts.map((k) => `${k.name}: ${k.status}, ${k.held} of ${k.size_cap} places held`).join(" · ")}
          </p>
          <p className="text-xs text-muted-foreground">Rules: {o.rules.map((r) => `${r.version} (${r.status})`).join(", ")}. {o.rules.every((r) => r.status !== "APPROVED") ? "No rules version is approved, so nobody can apply yet." : ""}</p>
          <div className="flex flex-wrap gap-1.5" role="group" aria-label="Filter by state">
            {([["live", "In play"], ["all", "Everyone"]] as const).map(([id, label]) => <Button key={id} size="sm" variant={filter === id ? "default" : "outline"} aria-pressed={filter === id} className="min-h-11 sm:min-h-0" onClick={() => setFilter(id)}>{label}</Button>)}
            {counts.map(([s, n]) => <Button key={s} size="sm" variant={filter === s ? "default" : "outline"} aria-pressed={filter === s} className="min-h-11 sm:min-h-0" onClick={() => setFilter(s)}>{STATE_LABEL[s]} <Badge variant="secondary" className="ml-1.5">{n}</Badge></Button>)}
          </div>
        </section>

        {panelError && <p role="alert" className="text-sm text-destructive">{panelError}</p>}

        <section aria-label="Candidates" className="space-y-3">
          {shown.length === 0 ? <p className="text-sm text-muted-foreground">No candidates in this view.</p> : (
            <ul className="space-y-3">
              {shown.map((c) => <CandidateCard key={c.id} c={c} o={o} now={now} busy={busy} isAdmin={o.me.is_admin} loadAudit={audit} loadApplication={application} loadReferrals={referrals} onAction={onAction} />)}
            </ul>
          )}
        </section>

        {o.me.is_admin && <EmailPrepPanel run={emailDryRun} />}

        <StaffPanel staff={o.staff} isAdmin={o.me.is_admin} busy={busy}
          onSet={(u, r, a) => void attempt("fc_set_staff", { p_username: u, p_role: r, p_active: a }, a ? "Team updated" : "Deactivated")} />
      </div>

      {reasonCopy && <ReasonDialog open title={reasonCopy.title} description={reasonCopy.description} label={reasonCopy.label} confirmLabel={reasonCopy.confirm} busy={busy} error={dialogError} onCancel={() => { setPending(null); setDialogError(null); }} onConfirm={confirmReason} />}
      {pending?.kind === "manual" && <ManualEvidenceDialog open missions={manualMissions} busy={busy} error={dialogError} onCancel={() => { setPending(null); setDialogError(null); }} onConfirm={confirmManual} />}
      {pending?.kind === "draft" && (() => {
        const rules = o.rules.find((r) => r.version === pending.c.rules_version)?.config;
        const d = renderInvitationDraft({ name: pending.c.name, hours: rules?.accept_window_hours ?? NUMBERS.acceptWindowHours, days: rules?.challenge_days ?? NUMBERS.challengeDays, acceptBy: pending.c.accept_by, link: `${getAuthOrigin()}/founding-circle/invitation` });
        return <InvitationDraftDialog open who={pending.c.name || (pending.c.username ? `@${pending.c.username}` : "this person")} subject={d.subject} body={d.body} onClose={() => setPending(null)} />;
      })()}
      {pending?.kind === "referral" && <ReferralDialog open busy={busy} error={dialogError} onCancel={() => { setPending(null); setDialogError(null); }} onConfirm={confirmReferral} />}
      {pending?.kind === "exception" && <ExceptionDialog open busy={busy} error={dialogError} onCancel={() => { setPending(null); setDialogError(null); }} onConfirm={confirmException} />}
    </Shell>
  );
}
