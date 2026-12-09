import { Link, Navigate } from "react-router-dom";
import { SEO } from "@/components/SEO";
import { FeaturePageHeader } from "@/components/features/FeaturePageHeader";
import { StudioFeatureShell } from "@/components/studio-reference/StudioFeatureShell";
import { KretopiaLoader } from "@/components/brand/KretopiaLoader";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { useAuth } from "@/hooks/useAuth";
import { useFeatureFlag } from "@/lib/featureFlags";
import { useMyStatus } from "@/hooks/useFoundingCircle";
import { formatDaysLeft, memberNumber } from "@/lib/foundingCircle/candidate";
import { InvitationClock } from "@/components/founding-circle/InvitationClock";
import { INVITATION, MISSION_LABEL, STATUS_COPY } from "@/content/foundingCircle";

const day = (iso: string | null) => (iso ? new Date(iso).toISOString().slice(0, 10) : "");

/** Read-only. The candidate sees their own clocks and what the review team decided for each mission, in the words the reviewer wrote for them. */
export default function FoundingCircleStatus() {
  const enabled = useFeatureFlag("FEATURE_FOUNDING_CIRCLE");
  const { user, loading } = useAuth();
  const mine = useMyStatus(user?.id, enabled);
  if (!enabled) return <Navigate to="/" replace />;
  const c = mine.data?.candidate ?? null;

  let body: React.ReactNode;
  if (loading || (user && mine.isLoading)) body = <KretopiaLoader label="Loading" />;
  else if (!user) body = <p className="text-sm text-muted-foreground">Sign in to see your status. <Link className="underline" to="/auth?redirect=/founding-circle/status">Sign in</Link></p>;
  else if (mine.error) body = <p role="alert" className="text-sm text-destructive">{mine.error.message}</p>;
  else if (!c) body = <p className="text-sm text-muted-foreground">You have not applied. <Link className="underline" to="/founding-circle">Explore the programme</Link></p>;
  else {
    const copy = STATUS_COPY[c.state];
    const live = c.state === "accepted" || c.state === "in_challenge" || c.state === "in_review";
    body = (
      <div className="space-y-5">
        <section className="space-y-2 rounded-2xl border border-border bg-card p-4" aria-label="Status">
          <div className="flex flex-wrap items-center gap-2">
            <h2 className="text-lg font-semibold text-foreground">{copy.heading}</h2>
            <Badge variant="outline">{c.cohort}</Badge>
          </div>
          <p className="text-sm text-muted-foreground">{copy.body}</p>
          {c.state === "awarded" && c.member_no != null && <p className="text-sm font-medium text-foreground">Your member number: {memberNumber(c.member_no)}</p>}
          {c.in_review_paused && <p className="text-sm text-muted-foreground">Your review is paused for now. The team will be in touch.</p>}
          {c.what_is_missing && <p className="text-sm text-foreground">What is missing: {c.what_is_missing}</p>}
          {(c.state === "accepted" || c.state === "in_challenge") && c.challenge_seconds_left != null && (
            <p className="text-sm text-foreground">{formatDaysLeft(c.challenge_seconds_left)}{c.deadline_at ? ` (until ${day(c.deadline_at)} UTC)` : ""}</p>
          )}
          {c.state === "in_review" && c.review_due_at && <p className="text-sm text-muted-foreground">Review due by {day(c.review_due_at)}.</p>}
        </section>

        {c.state === "invited" && c.accept_seconds_left != null && (
          <div className="space-y-3">
            <InvitationClock serverSeconds={c.accept_seconds_left} label={INVITATION.clockLabel} />
            <Button asChild className="min-h-11"><Link to="/founding-circle/invitation">{INVITATION.accept}</Link></Button>
          </div>
        )}

        {live && (
          <section aria-label="Missions" className="space-y-2">
            <h2 className="text-base font-semibold text-foreground">Your missions</h2>
            <ul className="space-y-2">
              {c.missions.map((m) => (
                <li key={m.id} className="rounded-xl border border-border bg-card p-3">
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <span className="text-sm font-medium text-foreground">{MISSION_LABEL[m.id] ?? m.id} <span className="text-xs font-normal text-muted-foreground">· {m.kind === "core" ? "core" : "impact"}</span></span>
                    <Badge variant={m.decision === "approved" ? "default" : m.decision === "rejected" ? "destructive" : "outline"}>{m.decision === "approved" ? "Approved" : m.decision === "rejected" ? "Needs more" : "Not reviewed yet"}</Badge>
                  </div>
                  {m.decision === "rejected" && m.missing && <p className="mt-1 text-sm text-muted-foreground">{m.missing}</p>}
                  <p className="mt-1 text-xs text-muted-foreground">{m.evidence_count} recorded item{m.evidence_count === 1 ? "" : "s"}</p>
                </li>
              ))}
            </ul>
          </section>
        )}
      </div>
    );
  }

  return (
    <div className="min-h-screen bg-background">
      <SEO title="Your Founding Circle status | Kretopia" description="Your own Founding Circle status." noindex />
      <FeaturePageHeader eyebrow="Founding Circle" title="Your status." subtitle="Only you can see this page." compact />
      <StudioFeatureShell as="main">{body}</StudioFeatureShell>
    </div>
  );
}
