import { ROUTES } from "@/lib/routes";
import { useEffect, useState } from "react";
import { Link, useLocation, useParams, useNavigate, useSearchParams } from "react-router-dom";
import { supabase } from "@/integrations/supabase/client";
import { useToast } from "@/hooks/use-toast";
import { Users, Sparkles } from "lucide-react";
import { KretopiaSpinner } from "@/components/brand/KretopiaLoader";
import { useAuth } from "@/hooks/useAuth";
import { SEO } from "@/components/SEO";
import { escapePostgrestValue } from "@/lib/postgrestFilter";
import { acceptInvitation } from "@/lib/acceptInvitation";
import { mintGuestInviteToken } from "@/lib/guestInviteToken";
import { Button } from "@/components/ui/button";
import { GuestEntryChoice } from "@/components/auth/GuestEntryChoice";
import { useEntryChoice } from "@/hooks/useEntryChoice";
import { signInHref } from "@/lib/entryChoice";

const SUPABASE_URL = import.meta.env.VITE_SUPABASE_URL;

interface ProjectPreview {
  title: string;
  workspace_type: string | null;
  mood: string | null;
  inviter_name: string | null;
  collaborator_count: number;
}

const AcceptInvite = () => {
  const { projectId } = useParams();
  const [searchParams] = useSearchParams();
  const navigate = useNavigate();
  const { toast } = useToast();
  const { user, loading } = useAuth();
  const location = useLocation();
  // An invitation that can be previewed as a guest opens on the sign-in-or-guest choice for someone who is not signed in.
  const entry = useEntryChoice(`invite:${projectId ?? ""}`);
  const [guestUnavailable, setGuestUnavailable] = useState(false);
  const [processing, setProcessing] = useState(true);
  const [preview, setPreview] = useState<ProjectPreview | null>(null);
  const email = searchParams.get("email");
  // The invitation email carries a secret (`t`) that the server requires for the signed-out preview.
  const inviteSecret = searchParams.get("t");

  // Fetch lightweight project preview for OG tags + on-screen share card
  useEffect(() => {
    if (!projectId) return;
    let cancelled = false;
    (async () => {
      try {
        const { data: project } = await supabase
          .from("projects")
          .select("title, workspace_type, mood, created_by")
          .eq("id", projectId)
          .maybeSingle();
        if (!project || cancelled) return;

        const [inviterRes, countRes] = await Promise.all([
          project.created_by
            ? supabase.from("public_profiles_safe").select("full_name").eq("user_id", project.created_by).maybeSingle()
            : Promise.resolve({ data: null } as any),
          supabase
            .from("project_collaborators")
            .select("id", { count: "exact", head: true })
            .eq("project_id", projectId)
            .eq("status", "accepted"),
        ]);
        if (cancelled) return;
        setPreview({
          title: project.title || "Untitled project",
          workspace_type: project.workspace_type,
          mood: project.mood,
          inviter_name: (inviterRes as any)?.data?.full_name || null,
          collaborator_count: (countRes as any)?.count || 0,
        });
      } catch (err) {
        console.warn("preview fetch failed", err);
      }
    })();
    return () => { cancelled = true; };
  }, [projectId]);

  useEffect(() => {
    // Wait for auth to load
    if (loading) return;

    const processInvitation = async () => {
      try {
        // If not authenticated: once the person has chosen to continue as a guest, mint/look-up a guest
        // preview token so they can open the workspace immediately without signing up.
        if (!user) {
          if (email && projectId) {
            if (!entry.isGuest) return; // the sign-in-or-guest choice is on screen
            const token = await mintGuestInviteToken(supabase, projectId, email, inviteSecret);
            if (token) {
              navigate(`/guest/${encodeURIComponent(token)}`, { replace: true });
              return;
            }
            setGuestUnavailable(true); // explained on screen, with a way to sign in
            return;
          }
          const qs = email ? `?email=${encodeURIComponent(email)}` : '';
          const currentUrl = `/accept-invite/${projectId}${qs}`;
          navigate(`/auth?redirect=${encodeURIComponent(currentUrl)}`);
          return;
        }

        // Legacy placeholder format (kept for backward compatibility with old notifications)
        const isLegacyUserInvite = email?.startsWith('user-') && email?.endsWith('@platform.invite');
        const legacyInvitedUserId = isLegacyUserInvite
          ? email!.replace('user-', '').replace('@platform.invite', '')
          : null;

        if (legacyInvitedUserId && user.id !== legacyInvitedUserId) {
          toast({
            title: "Wrong account",
            description: "Please log in with the account that received the invitation.",
            variant: "destructive",
          });
          navigate(ROUTES.stages);
          return;
        }

        // Claim on the server first. An invitation sent to an email address has no
        // user_id, so the browser can neither read nor update it (row-level security):
        // the lookup below reported "not found" for it, or a success that changed nothing.
        const claim = await acceptInvitation(supabase, projectId!);
        if (claim.ok) {
          toast(
            claim.status === "accepted"
              ? { title: "Welcome to the project!", description: "You've successfully joined the project team." }
              : { title: "Already a member", description: "You're already part of this project." },
          );
          navigate(`${ROUTES.studio}/${projectId}`);
          return;
        }
        // ("code" in claim: this project's tsconfig isn't strict, so `ok` alone doesn't narrow the union)
        if ("code" in claim && claim.code === "email_not_confirmed") {
          toast({ title: "Confirm your email first", description: claim.message, variant: "destructive" });
          navigate(ROUTES.stages);
          return;
        }
        // Otherwise (no invitation for this account, or the service isn't reachable yet)
        // fall through to the direct lookup below, which still handles in-app invites.

        // Look up the invitation. Prefer matching by user_id (new flow); fall back to email.
        let invitationQuery = supabase
          .from('project_collaborators')
          .select('*')
          .eq('project_id', projectId);

        if (email && !isLegacyUserInvite) {
          // Email-based invite: match by either user_id or email
          invitationQuery = invitationQuery.or(`user_id.eq.${user.id},email.eq.${escapePostgrestValue(email.toLowerCase())}`);
        } else {
          // In-app invite (no email param OR legacy placeholder): match by user_id
          invitationQuery = invitationQuery.eq('user_id', user.id);
        }

        // Duplicate rows for one person used to make .maybeSingle() throw, so the
        // invitee landed on /circle with an error. Take the live one: an open
        // invitation first, then an accepted membership.
        const { data: invitationRows, error: inviteError } = await invitationQuery
          .order("created_at", { ascending: false })
          .limit(10);

        if (inviteError) throw inviteError;
        const invitation =
          invitationRows?.find((r) => r.status === "pending") ??
          invitationRows?.find((r) => r.status === "accepted") ??
          invitationRows?.[0] ??
          null;

        if (invitation) {
          if (invitation.status === 'pending') {
            const { data: accepted, error: updateError } = await supabase
              .from('project_collaborators')
              .update({
                status: 'accepted',
                user_id: user.id,
                accepted_at: new Date().toISOString(),
              })
              .eq('id', invitation.id)
              .select('id');

            if (updateError) throw updateError;
            // A row-level-security block updates zero rows without raising an error;
            // don't announce "Welcome" when nothing actually changed.
            if (!accepted || accepted.length === 0) {
              throw new Error("We couldn't confirm this invitation yet. Ask the person who invited you to send it again.");
            }

            // Notify the inviter (owner) that the email invite was accepted
            if (invitation.invited_by && invitation.invited_by !== user.id) {
              const [{ data: projectRow }, { data: joiner }] = await Promise.all([
                supabase.from("projects").select("title").eq("id", projectId).maybeSingle(),
                supabase.from("profiles").select("full_name").eq("user_id", user.id).maybeSingle(),
              ]);
              await supabase.from("notifications").insert({
                user_id: invitation.invited_by,
                type: "project_invite_accepted",
                title: "Invite accepted",
                message: `${joiner?.full_name || "Your invitee"} joined "${projectRow?.title || "your Studio"}".`,
                action_url: `${ROUTES.studio}/${projectId}`,
                metadata: { project_id: projectId, joined_user_id: user.id },
              } as any).then(() => {}, () => {});
            }

            toast({
              title: "Welcome to the project!",
              description: "You've successfully joined the project team.",
            });
          } else {
            toast({
              title: "Already a member",
              description: "You're already part of this project.",
            });
          }
        } else {
          // Check if user already has access
          const { data: existingAccess } = await supabase
            .from('project_collaborators')
            .select('id')
            .eq('project_id', projectId)
            .eq('user_id', user.id)
            .eq('status', 'accepted')
            .maybeSingle();

          if (!existingAccess) {
            toast({
              title: "Invitation not found",
              description: "This invitation may have expired or been used already.",
              variant: "destructive",
            });
          }
        }

        // Redirect to project
        navigate(`${ROUTES.studio}/${projectId}`);
      } catch (error: any) {
        console.error("Error processing invitation:", error);
        toast({
          title: "Error",
          description: error.message || "Failed to process invitation",
          variant: "destructive",
        });
        navigate(ROUTES.stages);
      } finally {
        setProcessing(false);
      }
    };

    if (projectId) {
      processInvitation();
    } else {
      toast({
        title: "Invalid invitation",
        description: "Missing required information",
        variant: "destructive",
      });
      navigate(ROUTES.stages);
    }
  }, [user, loading, projectId, email, inviteSecret, navigate, toast, entry.isGuest]);

  const returnPath = `${location.pathname}${location.search}`;
  if (email && projectId && entry.needsChoice) {
    return (
      <GuestEntryChoice
        title={preview?.inviter_name ? `${preview.inviter_name} invited you to collaborate` : "You're invited to collaborate"}
        context={preview?.title}
        signInTo={returnPath}
        signInHint="Open the project with your account."
        guestHint="Preview the project without an account."
        onContinueAsGuest={entry.continueAsGuest}
      />
    );
  }

  const ogImage = projectId
    ? `${SUPABASE_URL}/functions/v1/project-og-image?project_id=${projectId}`
    : undefined;
  const seoTitle = preview
    ? `${preview.inviter_name ? preview.inviter_name + " invited you to " : "You're invited to "}${preview.title} · Studios`
    : "You're invited to collaborate · Studios";
  const seoDesc = preview
    ? `Join ${preview.title} on Kretopia — collaborate on briefs, tasks, files, and payments in one creative workspace.`
    : "Open your invite to join the project workspace on Kretopia.";

  return (
    <>
      <SEO title={seoTitle} description={seoDesc} image={ogImage} type="website" />
      <div className="flex min-h-screen items-center justify-center p-4 bg-gradient-to-br from-background via-background to-primary/5">
        <div className="w-full max-w-md">
          {/* Share-card preview */}
          {preview ? (
            <div className="rounded-2xl border border-border bg-card overflow-hidden shadow-xl mb-6">
              <div className="aspect-[1200/630] bg-gradient-to-br from-primary/30 via-primary/15 to-accent/20 relative flex flex-col justify-between p-5">
                <div className="flex items-center justify-between">
                  <div>
                    <p className="text-xs font-bold text-foreground">Kretopia</p>
                    <p className="text-[10px] font-semibold text-primary">
                      Studios · {preview.workspace_type ? preview.workspace_type.replace("_", " ") : "Project"}
                    </p>
                  </div>
                  <div className="rounded-full bg-primary/90 text-primary-foreground text-[10px] font-bold px-3 py-1.5">
                    Join Studio →
                  </div>
                </div>
                <div>
                  <p className="text-[10px] tracking-widest font-semibold text-muted-foreground mb-1">
                    YOU'RE INVITED TO COLLABORATE
                  </p>
                  <h2 className="text-xl font-extrabold text-foreground leading-tight line-clamp-3">
                    {preview.title}
                  </h2>
                </div>
              </div>
              <div className="p-4 space-y-1.5">
                {preview.inviter_name && (
                  <p className="text-sm font-medium flex items-center gap-2">
                    <Sparkles className="h-3.5 w-3.5 text-primary" />
                    Invited by <span className="font-semibold">{preview.inviter_name}</span>
                  </p>
                )}
                {preview.collaborator_count > 0 && (
                  <p className="text-xs text-muted-foreground flex items-center gap-2">
                    <Users className="h-3 w-3" />
                    {preview.collaborator_count} {preview.collaborator_count === 1 ? "collaborator" : "collaborators"} on the project
                  </p>
                )}
              </div>
            </div>
          ) : null}

          {guestUnavailable ? (
            <div className="text-center space-y-3">
              <h2 className="text-lg font-bold">We couldn't open a guest preview</h2>
              <p className="text-sm text-muted-foreground">
                This invitation may have expired or already been used. Sign in to open it with your account.
              </p>
              <Button asChild>
                <Link to={signInHref(returnPath)}>Sign in</Link>
              </Button>
            </div>
          ) : (
            <div className="text-center">
              <KretopiaSpinner className="h-8 w-8 mx-auto mb-3 text-primary" />
              <h2 className="text-lg font-bold mb-1">Setting up your access…</h2>
              <p className="text-sm text-muted-foreground">Hang tight, we're opening the workspace.</p>
            </div>
          )}
        </div>
      </div>
    </>
  );
};

export default AcceptInvite;
