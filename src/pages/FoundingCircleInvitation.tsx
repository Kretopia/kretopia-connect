import { Link, Navigate } from "react-router-dom";
import { SEO } from "@/components/SEO";
import { FeaturePageHeader } from "@/components/features/FeaturePageHeader";
import { StudioFeatureShell } from "@/components/studio-reference/StudioFeatureShell";
import { KretopiaLoader } from "@/components/brand/KretopiaLoader";
import { Button } from "@/components/ui/button";
import { useAuth } from "@/hooks/useAuth";
import { useFeatureFlag } from "@/lib/featureFlags";
import { useFoundingCircleActions, useMyStatus } from "@/hooks/useFoundingCircle";
import { InvitationClock } from "@/components/founding-circle/InvitationClock";
import { INVITATION, NUMBERS } from "@/content/foundingCircle";

/** The invitation: the 72-hour clock is visible the whole time, and accepting is one explicit press. */
export default function FoundingCircleInvitation() {
  const enabled = useFeatureFlag("FEATURE_FOUNDING_CIRCLE");
  const { user, loading } = useAuth();
  const mine = useMyStatus(user?.id, enabled);
  const { accept, refetch } = useFoundingCircleActions(user?.id);
  if (!enabled) return <Navigate to="/" replace />;

  const c = mine.data?.candidate ?? null;
  const expired = accept.data?.ok === false && accept.data.error === "invitation_expired";
  const hours = mine.data?.rules?.accept_window_hours ?? NUMBERS.acceptWindowHours;

  let body: React.ReactNode;
  if (loading || (user && mine.isLoading)) body = <KretopiaLoader label="Loading" />;
  else if (!user) body = <p className="text-sm text-muted-foreground">Sign in to see your invitation. <Link className="underline" to="/auth?redirect=/founding-circle/invitation">Sign in</Link></p>;
  else if (mine.error) body = <p role="alert" className="text-sm text-destructive">{mine.error.message}</p>;
  else if (expired || c?.state === "expired") body = <p role="status" className="text-sm text-foreground">{INVITATION.expired}</p>;
  else if (accept.data?.ok) body = <p role="status" className="text-sm text-foreground">Your place is accepted and your challenge has started. <Link className="underline" to="/founding-circle/status">See your missions</Link>.</p>;
  else if (c?.state === "invited" && c.accept_seconds_left != null) {
    body = (
      <div className="space-y-4">
        <InvitationClock serverSeconds={c.accept_seconds_left} label={INVITATION.clockLabel} onZero={refetch} />
        <p className="text-sm text-muted-foreground">You have {hours} hours from the invitation to accept. {INVITATION.acceptHelp}</p>
        {accept.error && <p role="alert" className="text-sm text-destructive">{accept.error.message}</p>}
        <Button className="min-h-11" disabled={accept.isPending || c.accept_seconds_left <= 0} onClick={() => accept.mutate(c.id)}>{INVITATION.accept}</Button>
      </div>
    );
  } else body = <p className="text-sm text-muted-foreground">{INVITATION.notInvited} <Link className="underline" to="/founding-circle/status">See your status</Link></p>;

  return (
    <div className="min-h-screen bg-background">
      <SEO title="Your invitation | Kretopia" description="Your Founding Circle invitation." noindex />
      <FeaturePageHeader eyebrow="Founding Circle" title={INVITATION.title} subtitle={`Accept within ${hours} hours to start your ${mine.data?.rules?.challenge_days ?? NUMBERS.challengeDays}-day challenge.`} compact />
      <StudioFeatureShell as="main">{body}</StudioFeatureShell>
    </div>
  );
}
