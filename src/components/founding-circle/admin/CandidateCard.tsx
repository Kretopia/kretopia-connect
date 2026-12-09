import { useState } from "react";
import { Link } from "react-router-dom";
import { useQuery } from "@tanstack/react-query";
import { Button } from "@/components/ui/button";
import { Badge } from "@/components/ui/badge";
import { Collapsible, CollapsibleContent, CollapsibleTrigger } from "@/components/ui/collapsible";
import { KretopiaSpinner } from "@/components/brand/KretopiaLoader";
import { ReferralsPanel, type ReferralAction } from "./ReferralsPanel";
import { INVITATION_DRAFT } from "@/content/foundingCircle";
import {
  EVIDENCE_STATUS_LABEL, STATE_LABEL, clockLabel, commitmentBlocks, flagLabel, isWarningFlag, missionLabel, missionsFor, nextReminder, reminderDates, sourceHref,
  type AuditEntry, type ConsoleCandidate, type ConsoleOverview, type ConsoleStaff, type ReferralList,
} from "@/lib/foundingCircle/console";

export type CardAction =
  | { kind: "transition"; to: string; needsReason: boolean }
  | { kind: "award" }
  | { kind: "revoke" }
  | { kind: "hold"; hold: boolean }
  | { kind: "exception" }
  | { kind: "mission"; mission: string; decision: "approve" | "reject" }
  | { kind: "sync" }
  | { kind: "manual_evidence" }
  | { kind: "evidence_review"; evidenceId: string; status: "rejected" | "externally_confirmed" | "evidence_linked" }
  | { kind: "assign"; reviewer: string | null; backup: string | null; appeal: string | null }
  | { kind: "referral"; action: ReferralAction }
  | { kind: "draft_invitation" };

const MOVES: Record<string, { to: string; label: string; needsReason: boolean }[]> = {
  applied: [{ to: "invited", label: "Invite", needsReason: false }, { to: "waitlisted", label: "Waitlist", needsReason: false }, { to: "declined", label: "Decline", needsReason: true }],
  waitlisted: [{ to: "invited", label: "Invite", needsReason: false }, { to: "declined", label: "Decline", needsReason: true }],
  invited: [{ to: "declined", label: "Decline", needsReason: true }],
  accepted: [{ to: "in_challenge", label: "Start challenge", needsReason: false }, { to: "in_review", label: "Move to review", needsReason: false }, { to: "declined", label: "Decline", needsReason: true }],
  in_challenge: [{ to: "in_review", label: "Move to review", needsReason: false }, { to: "declined", label: "Decline", needsReason: true }],
  in_review: [{ to: "in_challenge", label: "Send back to challenge", needsReason: true }, { to: "declined", label: "Decline", needsReason: true }],
};

const STATUS_LABEL = EVIDENCE_STATUS_LABEL;
const fmt = (iso: string | null) => (iso ? new Date(iso).toISOString().slice(0, 16).replace("T", " ") + " UTC" : "—");

function RoleSelect({ id, label, value, options, onChange, disabled }: { id: string; label: string; value: string | null; options: ConsoleStaff[]; onChange: (v: string | null) => void; disabled: boolean }) {
  return (
    <div className="space-y-1">
      <label htmlFor={id} className="text-xs text-muted-foreground">{label}</label>
      <select id={id} value={value ?? ""} disabled={disabled} onChange={(e) => onChange(e.target.value || null)} className="h-10 min-h-11 w-full rounded-md border border-input bg-background px-2 text-sm sm:min-h-10">
        <option value="">Not assigned</option>
        {options.map((s) => <option key={s.user_id} value={s.user_id}>@{s.username ?? s.user_id.slice(0, 8)}</option>)}
      </select>
    </div>
  );
}

export function CandidateCard({ c, o, now, busy, isAdmin, loadAudit, loadApplication, loadReferrals, onAction }: {
  c: ConsoleCandidate; o: ConsoleOverview; now: Date; busy: boolean; isAdmin: boolean;
  loadAudit: (id: string) => Promise<AuditEntry[]>;
  loadApplication: (id: string) => Promise<{ application: Record<string, string>; consent_version: string; consent_at: string }>;
  loadReferrals: (id: string) => Promise<ReferralList>; onAction: (c: ConsoleCandidate, a: CardAction) => void;
}) {
  const [open, setOpen] = useState(false);
  const rules = o.rules.find((r) => r.version === c.rules_version)?.config;
  const missions = missionsFor(rules);
  const decisionOf = (id: string) => c.decisions.find((d) => d.mission_id === id);
  const live = ["accepted", "in_challenge", "in_review"].includes(c.state);
  const reminders = reminderDates(c.accepted_at, rules?.reminder_days ?? []);
  const next = nextReminder(c.accepted_at, rules?.reminder_days ?? [], now);
  const audit = useQuery({ queryKey: ["founding-circle", "audit", c.id, c.last_activity], queryFn: () => loadAudit(c.id), enabled: open });
  const app = useQuery({ queryKey: ["founding-circle", "application", c.id], queryFn: () => loadApplication(c.id), enabled: open });
  const clock = clockLabel(c, now);
  const blocks = commitmentBlocks(c, rules);
  const byRole = (r: ConsoleStaff["role"]) => o.staff.filter((s) => s.role === r && s.active);
  const assign = (patch: Partial<{ reviewer: string | null; backup: string | null; appeal: string | null }>) =>
    onAction(c, { kind: "assign", reviewer: c.reviewer_id, backup: c.backup_reviewer_id, appeal: c.appeal_contact_id, ...patch });

  return (
    <li className="space-y-3 rounded-2xl border border-border bg-card p-4" data-testid={`fc-candidate-${c.id}`}>
      <div className="flex flex-wrap items-start justify-between gap-2">
        <div className="min-w-0">
          <p className="truncate text-sm font-semibold text-foreground">{c.name || (c.username ? `@${c.username}` : "Account removed")}</p>
          <p className="text-xs text-muted-foreground">{c.username ? `@${c.username} · ` : ""}applied {fmt(c.applied_at)} · rules {c.rules_version}{c.member_no ? ` · Founding Circle #${String(c.member_no).padStart(3, "0")}` : ""}</p>
        </div>
        <div className="flex flex-wrap items-center gap-1.5">
          <Badge variant="outline">{STATE_LABEL[c.state]}</Badge>
          {clock && <Badge variant="secondary">{clock}</Badge>}
          {c.review_hold && <Badge variant="destructive">On hold</Badge>}
        </div>
      </div>
      {c.review_hold && c.review_hold_reason && <p className="text-xs text-muted-foreground">Hold reason: {c.review_hold_reason}</p>}
      {c.decision_reason && <p className="text-xs text-muted-foreground">Decision reason: {c.decision_reason}</p>}

      {live && missions.length > 0 && (
        <section aria-label="Missions" className="space-y-2">
          <h3 className="text-xs font-semibold uppercase tracking-wide text-muted-foreground">Missions</h3>
          <ul className="space-y-1.5">
            {missions.map((m) => {
              const d = decisionOf(m.id);
              const ev = c.evidence.filter((e) => e.mission_id === m.id);
              return (
                <li key={m.id} className="rounded-xl border border-border p-2.5">
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <span className="text-sm text-foreground">{missionLabel(m.id)} <span className="text-xs text-muted-foreground">· {m.kind === "core" ? "core" : "impact"} · {ev.length} evidence item{ev.length === 1 ? "" : "s"}</span></span>
                    <span className="flex items-center gap-1.5">
                      <Badge variant={d?.status === "approved" ? "default" : d?.status === "rejected" ? "destructive" : "outline"}>{d ? (d.status === "approved" ? "Approved" : "Rejected") : "Not decided"}</Badge>
                      <Button size="sm" variant="outline" className="min-h-11 sm:min-h-0" disabled={busy} onClick={() => onAction(c, { kind: "mission", mission: m.id, decision: "approve" })} aria-label={`Approve ${missionLabel(m.id)}`}>Approve</Button>
                      <Button size="sm" variant="ghost" className="min-h-11 sm:min-h-0" disabled={busy} onClick={() => onAction(c, { kind: "mission", mission: m.id, decision: "reject" })} aria-label={`Reject ${missionLabel(m.id)}`}>Reject</Button>
                    </span>
                  </div>
                  {d?.status === "rejected" && d.missing_items && <p className="mt-1 text-xs text-muted-foreground">Missing: {d.missing_items}</p>}
                  {ev.length > 0 && (
                    <ul className="mt-1.5 space-y-1">
                      {ev.map((e) => {
                        const link = sourceHref(e.source_table, e.source_id);
                        return (
                          <li key={e.id} className="text-xs text-muted-foreground">
                            <span className={e.evidence_status === "rejected" ? "line-through" : ""}>{e.event_type} · {STATUS_LABEL[e.evidence_status]} · {fmt(e.occurred_at)}</span>
                            {e.related_party && " · related party"}
                            {" · "}
                            {link ? (link.external ? <a className="underline" href={link.href} target="_blank" rel="noopener noreferrer">source</a> : <Link className="underline" to={link.href}>source</Link>) : <span>{e.source_table ?? "entered by hand"} {e.source_id && !/^https?:/.test(e.source_id) ? e.source_id.slice(0, 8) : ""}</span>}
                            {e.review_reason && <span> · {e.review_reason.replace(/_/g, " ")}</span>}
                            {e.flags.length > 0 && <span className={e.flags.some(isWarningFlag) ? "block text-destructive" : "block"}>Check: {e.flags.map(flagLabel).join("; ")}</span>}
                            {live && (
                              <span className="ml-1 inline-flex gap-1">
                                {e.evidence_status !== "rejected" && <Button size="sm" variant="ghost" className="h-auto min-h-11 px-1.5 py-0 text-xs sm:min-h-0" disabled={busy} onClick={() => onAction(c, { kind: "evidence_review", evidenceId: e.id, status: "rejected" })} aria-label={`Reject evidence ${e.event_type}`}>Reject</Button>}
                                {e.evidence_status !== "externally_confirmed" && <Button size="sm" variant="ghost" className="h-auto min-h-11 px-1.5 py-0 text-xs sm:min-h-0" disabled={busy} onClick={() => onAction(c, { kind: "evidence_review", evidenceId: e.id, status: "externally_confirmed" })} aria-label={`Confirm evidence ${e.event_type}`}>Confirm</Button>}
                              </span>
                            )}
                          </li>
                        );
                      })}
                    </ul>
                  )}
                </li>
              );
            })}
          </ul>
          <p className={`text-xs ${c.readiness.ready ? "text-foreground" : "text-muted-foreground"}`}>
            {c.readiness.ready ? "Ready to award: every required mission is approved." : `Not ready to award: ${c.readiness.missing.join("; ")}.`}
          </p>
        </section>
      )}

      {live && blocks.length > 0 && (
        <p className="text-xs text-muted-foreground" aria-label="Commitment blocks">
          Commitment: {blocks.map((b) => `block ${b.block} ${b.covered ? "has an action" : "has none yet"}`).join(", ")}.
        </p>
      )}
      {live && c.accepted_at && reminders.length > 0 && (
        <p className="text-xs text-muted-foreground">
          Reminders by hand: {reminders.map((r) => `day ${r.day} (${r.at.toISOString().slice(0, 10)})`).join(", ")}.{next ? ` Next: day ${next.day}.` : " All reminder days have passed."}
        </p>
      )}
      {c.exceptions.length > 0 && (
        <p className="text-xs text-muted-foreground">Exceptions: {c.exceptions.map((x) => `${x.kind} ${x.decision}${x.days_extended ? ` (+${x.days_extended} d)` : ""}${x.logged_before_deadline ? "" : " (after deadline)"}`).join("; ")}.</p>
      )}

      <div className="flex flex-wrap gap-2">
        {(MOVES[c.state] ?? []).map((m) => (
          <Button key={m.to} size="sm" variant={m.to === "declined" ? "ghost" : "outline"} className="min-h-11 sm:min-h-0" disabled={busy} onClick={() => onAction(c, { kind: "transition", to: m.to, needsReason: m.needsReason })}>{m.label}</Button>
        ))}
        {c.state === "in_review" && <Button size="sm" className="min-h-11 sm:min-h-0" disabled={busy || !c.readiness.ready || c.review_hold} onClick={() => onAction(c, { kind: "award" })}>Award membership</Button>}
        {c.state === "in_review" && <Button size="sm" variant="outline" className="min-h-11 sm:min-h-0" disabled={busy} onClick={() => onAction(c, { kind: "hold", hold: !c.review_hold })}>{c.review_hold ? "Clear hold" : "Put on hold"}</Button>}
        {live && c.state !== "in_review" && <Button size="sm" variant="outline" className="min-h-11 sm:min-h-0" disabled={busy} onClick={() => onAction(c, { kind: "exception" })}>Log exception</Button>}
        {c.state === "in_review" && <Button size="sm" variant="ghost" className="min-h-11 sm:min-h-0" disabled={busy} onClick={() => onAction(c, { kind: "exception" })}>Log exception</Button>}
        {live && <Button size="sm" variant="outline" className="min-h-11 sm:min-h-0" disabled={busy} onClick={() => onAction(c, { kind: "sync" })}>Refresh evidence</Button>}
        {live && <Button size="sm" variant="outline" className="min-h-11 sm:min-h-0" disabled={busy} onClick={() => onAction(c, { kind: "manual_evidence" })}>Add evidence</Button>}
        {c.state === "invited" && <Button size="sm" variant="outline" className="min-h-11 sm:min-h-0" disabled={busy} onClick={() => onAction(c, { kind: "draft_invitation" })}>{INVITATION_DRAFT.button}</Button>}
        {c.state === "awarded" && <Button size="sm" variant="ghost" className="min-h-11 sm:min-h-0" disabled={busy} onClick={() => onAction(c, { kind: "revoke" })}>Revoke</Button>}
      </div>

      <Collapsible open={open} onOpenChange={setOpen}>
        <CollapsibleTrigger asChild>
          <Button size="sm" variant="ghost" className="min-h-11 sm:min-h-0" aria-expanded={open}>{open ? "Hide reviewers and history" : "Reviewers and history"}</Button>
        </CollapsibleTrigger>
        <CollapsibleContent className="space-y-3 pt-2">
          {isAdmin ? (
            <div className="grid gap-2 sm:grid-cols-3">
              <RoleSelect id={`rv-${c.id}`} label="Reviewer" value={c.reviewer_id} options={byRole("reviewer")} disabled={busy} onChange={(v) => assign({ reviewer: v })} />
              <RoleSelect id={`bk-${c.id}`} label="Backup" value={c.backup_reviewer_id} options={byRole("backup")} disabled={busy} onChange={(v) => assign({ backup: v })} />
              <RoleSelect id={`ap-${c.id}`} label="Appeal contact" value={c.appeal_contact_id} options={byRole("appeal_contact")} disabled={busy} onChange={(v) => assign({ appeal: v })} />
            </div>
          ) : <p className="text-xs text-muted-foreground">Only an administrator assigns reviewers.</p>}
          {app.data && (
            <dl className="grid gap-x-4 gap-y-1 text-xs sm:grid-cols-2" aria-label="Application">
              {([["discipline", "Does"], ["based_in", "Based in"], ["availability", "Time"], ["work_link", "Work"], ["why", "Why"]] as const).map(([k, label]) =>
                app.data.application[k] ? <div key={k}><dt className="inline text-muted-foreground">{label}: </dt><dd className="inline text-foreground">{k === "work_link" && /^https:\/\//.test(app.data.application[k]) ? <a className="underline" href={app.data.application[k]} target="_blank" rel="noopener noreferrer">{app.data.application[k]}</a> : app.data.application[k].replace(/_/g, " ")}</dd></div> : null)}
              <div className="text-muted-foreground">Consent: {app.data.consent_version}, {fmt(app.data.consent_at)}</div>
            </dl>
          )}
          <ReferralsPanel candidateId={c.id} lastActivity={c.last_activity} live={live} busy={busy} load={loadReferrals} onAction={(a) => onAction(c, { kind: "referral", action: a })} />
          {audit.isLoading && <KretopiaSpinner />}
          {audit.error && <p role="alert" className="text-sm text-destructive">The history could not be loaded.</p>}
          {audit.data && (
            <ol className="space-y-1 text-xs text-muted-foreground" aria-label="History">
              {audit.data.map((a) => (
                <li key={a.id}>{fmt(a.at)} · {a.action.replace(/_/g, " ")}{a.from_state && a.to_state && a.from_state !== a.to_state ? ` (${a.from_state} to ${a.to_state})` : ""}{a.actor_username ? ` · @${a.actor_username}` : ` · ${a.actor_kind}`}{a.reason ? ` · ${a.reason}` : ""}</li>
              ))}
            </ol>
          )}
        </CollapsibleContent>
      </Collapsible>
    </li>
  );
}
