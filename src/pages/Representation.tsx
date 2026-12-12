import { useState } from "react";
import { Link, Navigate, useLocation, useNavigate, useParams } from "react-router-dom";
import { format } from "date-fns";
import { Button } from "@/components/ui/button";
import { AlertDialog, AlertDialogAction, AlertDialogCancel, AlertDialogContent, AlertDialogDescription, AlertDialogFooter, AlertDialogHeader, AlertDialogTitle } from "@/components/ui/alert-dialog";
import { KretopiaLoader, KretopiaSpinner } from "@/components/brand/KretopiaLoader";
import { SEO } from "@/components/SEO";
import { FeaturePageHeader } from "@/components/features/FeaturePageHeader";
import { StudioFeatureShell } from "@/components/studio-reference/StudioFeatureShell";
import { FeaturePanel } from "@/components/features/kit/FeaturePanel";
import { useAuth } from "@/hooks/useAuth";
import { useFeatureFlag } from "@/lib/featureFlags";
import { KREPAY_CTA, KREPAY_CTA_QUIET } from "@/lib/krePayCta";
import { bpsToPercent, describeManagerError } from "@/lib/managerV2";
import { MyJobProposals } from "@/components/talent-manager/v2/MyJobProposals";
import { TermsPreview } from "@/components/talent-manager/v2/TermsPreview";
import { CommissionTab } from "@/components/talent-manager/v2/CommissionTab";
import { useAcceptInvitation, useAcceptTerms, useDeclineInvitation, useEndRepresentation, useInvitationPreview, useMyRepresentation, usePauseRepresentation } from "@/components/talent-manager/v2/useManagerV2";

const WHY: Record<string, string> = {
  used: "This invitation was already used.",
  revoked: "The agency withdrew this invitation.",
  declined: "This invitation was declined.",
  expired: "This invitation has expired. Ask the agency for a new one.",
  not_found: "This invitation isn't available to you. Check the link, or ask the agency for a new one.",
};

/** The talent's side of Manager Mode v2: accept an invitation (with the exact split shown first) and manage the representation afterwards. */
export default function Representation() {
  const enabled = useFeatureFlag("FEATURE_MANAGER_V2");
  const { user } = useAuth();
  const { token } = useParams<{ token?: string }>();
  const { pathname } = useLocation();
  if (!enabled) return <Navigate to="/" replace />;
  if (!user) {
    // Keep the invitation: after sign-in or sign-up the person comes back to this exact page.
    try { sessionStorage.setItem("thrivein_post_auth_redirect", pathname); } catch { /* the redirect query below still carries it */ }
    return <Navigate to={`/auth?redirect=${encodeURIComponent(pathname)}`} replace />;
  }
  return (
    <div className="min-h-screen bg-background">
      <SEO title="Representation | Kretopia" description="Who represents you, on which terms." />
      <FeaturePageHeader scene="talent-search" eyebrow="Representation" title="Your" accentTitle="representation." subtitle="Who represents you, the exact terms, and your right to leave at any time." />
      <StudioFeatureShell wrapped={{ name: "Representation" }}>
        {token ? <AcceptInvitation token={token} userId={user.id} /> : <MyRepresentation userId={user.id} />}
      </StudioFeatureShell>
    </div>
  );
}

function AcceptInvitation({ token, userId }: { token: string; userId: string }) {
  const navigate = useNavigate();
  const preview = useInvitationPreview(token, userId);
  const accept = useAcceptInvitation(() => navigate("/representation", { replace: true }));
  const decline = useDeclineInvitation(() => navigate("/", { replace: true }));
  if (preview.isLoading) return <div className="py-16"><KretopiaLoader label="Opening the invitation" /></div>;
  if (preview.isError || !preview.data) {
    return (
      <FeaturePanel title="We couldn't open this invitation">
        <p role="alert" className="text-sm text-muted-foreground">{describeManagerError(preview.error, "Check your connection and try again. Nothing was changed.")}</p>
        <Button className={`${KREPAY_CTA} mt-3`} onClick={() => void preview.refetch()}>Try again</Button>
      </FeaturePanel>
    );
  }
  const p = preview.data;
  if (p.state !== "open" || p.commission_bps == null || p.bearer == null) {
    return (
      <FeaturePanel title="This invitation can't be accepted">
        <p className="text-sm text-muted-foreground" role="status">{WHY[p.state] ?? WHY.not_found}</p>
        <Button asChild variant="outline" className={`${KREPAY_CTA_QUIET} mt-3`}><Link to="/">Back to Kretopia</Link></Button>
      </FeaturePanel>
    );
  }
  const who = p.organization || p.manager_name || "An agency";
  return (
    <FeaturePanel title={`${who} invites you`} description={p.expires_at ? `Valid until ${format(new Date(p.expires_at), "d MMM yyyy, HH:mm")}.` : undefined}>
      <div className="space-y-4">
        <TermsPreview bps={p.commission_bps} bearer={p.bearer} title="What it means for you" />
        <ul className="list-disc space-y-1 pl-5 text-xs text-muted-foreground">
          <li>It applies only to jobs the agency creates for you after you accept. Nothing is retroactive.</li>
          <li>You see the exact split on each job before you accept that job.</li>
          <li>You can leave at any time from this page. Jobs already started keep the terms they started with.</li>
          <li>The commission is recorded as a line you can read and question. Kretopia does not hold or pay out this money.</li>
        </ul>
        <div className="flex flex-wrap gap-2">
          <Button className={KREPAY_CTA} disabled={accept.isPending} onClick={() => accept.mutate({ p_token: token })}>{accept.isPending && <KretopiaSpinner />}Accept {bpsToPercent(p.commission_bps)} terms</Button>
          <Button variant="outline" className={KREPAY_CTA_QUIET} disabled={decline.isPending} onClick={() => decline.mutate({ p_token: token })}>Decline</Button>
        </div>
      </div>
    </FeaturePanel>
  );
}

function MyRepresentation({ userId }: { userId: string }) {
  const mine = useMyRepresentation(userId);
  const acceptTerms = useAcceptTerms();
  const pause = usePauseRepresentation();
  const end = useEndRepresentation();
  const [leaving, setLeaving] = useState(false);
  if (mine.isLoading) return <div className="py-16"><KretopiaLoader label="Loading your representation" /></div>;
  if (mine.isError) {
    return (
      <FeaturePanel title="Couldn't load your representation">
        <p role="alert" className="text-sm text-muted-foreground">Nothing was changed. Check your connection, then try again.</p>
        <Button className={`${KREPAY_CTA} mt-3`} onClick={() => void mine.refetch()}>Try again</Button>
      </FeaturePanel>
    );
  }
  const r = mine.data;
  return (
    <div className="space-y-4">
      {!r ? (
        <FeaturePanel title="No agency represents you">
          <p className="text-sm text-muted-foreground">If an agency sends you an invitation link, you will see its terms here before you accept anything.</p>
        </FeaturePanel>
      ) : (
        <>
          <FeaturePanel title={r.organization || r.manager_name || "Your agency"} description={r.status === "paused" ? "Paused by you: no new managed jobs." : `Active${r.accepted_at ? ` since ${format(new Date(r.accepted_at), "d MMM yyyy")}` : ""}.`}>
            <div className="space-y-4">
              {r.commission_bps != null && r.bearer && <TermsPreview bps={r.commission_bps} bearer={r.bearer} title={`Current terms (v${r.version})`} />}
              {r.pending_terms_id && r.pending_commission_bps != null && r.pending_bearer && (
                <div className="rounded-2xl border border-primary/40 bg-primary/5 p-3" data-testid="pending-terms">
                  <p className="text-sm font-semibold">The agency proposes new terms</p>
                  <p className="mt-1 text-xs text-muted-foreground">They apply only if you accept, and only to jobs created afterwards. Until then the current terms stay in force.</p>
                  <div className="mt-2"><TermsPreview bps={r.pending_commission_bps} bearer={r.pending_bearer} title="Proposed terms" /></div>
                  <Button className={`${KREPAY_CTA} mt-2`} disabled={acceptTerms.isPending} onClick={() => acceptTerms.mutate({ p_terms: r.pending_terms_id! })}>Accept the new terms</Button>
                </div>
              )}
              <div className="flex flex-wrap gap-2">
                <Button variant="outline" className={KREPAY_CTA_QUIET} disabled={pause.isPending} onClick={() => pause.mutate({ p_representation: r.representation_id, p_paused: r.status !== "paused" })}>{r.status === "paused" ? "Resume" : "Pause new jobs"}</Button>
                <Button variant="outline" className={KREPAY_CTA_QUIET} onClick={() => setLeaving(true)}>Leave this agency</Button>
              </div>
            </div>
          </FeaturePanel>
          <AlertDialog open={leaving} onOpenChange={setLeaving}>
            <AlertDialogContent>
              <AlertDialogHeader>
                <AlertDialogTitle>Leave this agency?</AlertDialogTitle>
                <AlertDialogDescription>You stop being represented for new jobs, right away. Jobs already started keep the terms they started with, and the lines already recorded stay visible to you.</AlertDialogDescription>
              </AlertDialogHeader>
              <AlertDialogFooter>
                <AlertDialogCancel>Stay</AlertDialogCancel>
                <AlertDialogAction onClick={() => end.mutate({ p_representation: r.representation_id })}>Leave</AlertDialogAction>
              </AlertDialogFooter>
            </AlertDialogContent>
          </AlertDialog>
        </>
      )}
      <MyJobProposals userId={userId} />
      <CommissionTab userId={userId} viewer="talent" />
    </div>
  );
}
