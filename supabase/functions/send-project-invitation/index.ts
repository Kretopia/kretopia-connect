import { serve } from "https://deno.land/std@0.190.0/http/server.ts";
import { corsFor } from '../_shared/guard.ts';
import { createClient } from "https://esm.sh/@supabase/supabase-js@2";
import { ProjectAccessError, requireProjectAccess, type ProjectRole } from "../_shared/projectAccess.ts";
import { cleanRecipientEmail } from "../_shared/outboundText.ts";
import { BRIEF_MAX_CHARS, validateCollabBrief, type CollabBrief } from "../_shared/collabBrief.ts";
import { inviteBrief, inviteDeadline, inviteRole, plainLine, PROJECT_TYPE_LABELS } from "../_shared/projectBrief.ts";
import { hashInviteSecret, INVITE_PREVIEW_TOKEN_DAYS, newInviteSecret } from "../_shared/inviteSecret.ts";
import {
  PROJECT_INVITES_PER_ACTOR_PER_HOUR,
  PROJECT_INVITES_PER_RECIPIENT_PER_HOUR,
  PROJECT_INVITE_TEMPLATE,
  countActorSends,
  countRecipientSends,
  decideSendBudget,
  newSendId,
  recordActorSend,
  settleActorSend,
} from "../_shared/outboundBudget.ts";

const supabaseUrl = Deno.env.get("SUPABASE_URL")!;
const supabaseKey = Deno.env.get("SUPABASE_SERVICE_ROLE_KEY")!;


const APP_URL = "https://www.kretopia.com";

// Who may invite: the owner and accepted collaborators, creatives and clients.
// Not an accepted guest (a viewer-link visitor): a guest must not be able to
// mint sign-in links or bring new accounts into a project.
const INVITER_ROLES: ProjectRole[] = ["owner", "collaborator", "creative", "client"];
const UUID_RE = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

// The inviter's picture is loaded by the recipient's mail app: only hosts we know, never an address a member typed
// that could log who opened the mail.
const publicAvatar = (raw: unknown): string | null => {
  if (typeof raw !== "string") return null;
  try {
    const url = new URL(raw);
    if (url.protocol !== "https:") return null;
    const own = url.origin === new URL(supabaseUrl).origin && url.pathname.startsWith("/storage/v1/object/public/");
    return own || url.hostname === "lh3.googleusercontent.com" ? url.href : null;
  } catch {
    return null;
  }
};

interface InvitationRequest {
  email: string;
  projectId: string;
  inviteeUserId?: string; // Optional, for existing users
  /** "collaboration_request" is a request sent from someone's Passport: it must carry a written brief. */
  kind?: string;
  brief?: { summary?: unknown; reason?: unknown };
}

const handler = async (req: Request): Promise<Response> => {
  const corsHeaders = corsFor(req);
  if (req.method === "OPTIONS") {
    return new Response(null, { headers: corsHeaders });
  }

  try {
    // Caller must be authenticated and must actually have access to the
    // project they're inviting people into — previously anyone with any
    // Kretopia account could call this with an arbitrary projectId and
    // fully client-controlled projectTitle/inviterName, minting a real
    // magic sign-in link and sending a real branded email to any address.
    const authHeader = req.headers.get("Authorization");
    if (!authHeader?.startsWith("Bearer ")) {
      return new Response(JSON.stringify({ error: "Unauthorized" }), {
        status: 401,
        headers: { ...corsHeaders, "Content-Type": "application/json" },
      });
    }
    const anonKey = Deno.env.get("SUPABASE_ANON_KEY")!;
    const userClient = createClient(supabaseUrl, anonKey, { global: { headers: { Authorization: authHeader } } });
    const { data: { user } } = await userClient.auth.getUser();
    if (!user) {
      return new Response(JSON.stringify({ error: "Unauthorized" }), {
        status: 401,
        headers: { ...corsHeaders, "Content-Type": "application/json" },
      });
    }

    const { email: rawEmail, projectId, inviteeUserId, kind, brief: rawBrief }: InvitationRequest = await req.json();

    // A collaboration request from a Passport carries a real brief (what the project is, why this collaboration makes sense). The same
    // rules run in the browser; this is the check that holds when a request does not come from the app's form.
    let brief: CollabBrief | null = null;
    if (kind === "collaboration_request" || rawBrief !== undefined) {
      const checked = validateCollabBrief(rawBrief);
      if (!checked.ok) {
        return new Response(
          JSON.stringify({ error: "A written brief is required: what the project is and why this collaboration makes sense.", fields: checked.errors }),
          { status: 400, headers: { ...corsHeaders, "Content-Type": "application/json" } },
        );
      }
      brief = checked.brief;
    }

    // One plain address: it ends up in a mail header, a sign-in link request and
    // a stored label.
    const email = typeof rawEmail === "string" && rawEmail.trim() ? cleanRecipientEmail(rawEmail) : null;
    if (typeof rawEmail === "string" && rawEmail.trim() && !email) {
      return new Response(JSON.stringify({ error: "A valid email address is required" }), {
        status: 400,
        headers: { ...corsHeaders, "Content-Type": "application/json" },
      });
    }

    if (!projectId || typeof projectId !== "string" || !UUID_RE.test(projectId)) {
      throw new Error("Missing or invalid projectId");
    }
    if (!email && !inviteeUserId) {
      throw new Error("Either email or inviteeUserId must be provided");
    }

    const admin = createClient(supabaseUrl, supabaseKey, {
      auth: { persistSession: false },
    });

    // Look up the inviting user (creator) so we can attribute the guest token
    // — also the DB-verified source of truth for the project title, and the
    // same access boundary already enforced on project_collaborators INSERT
    // (owner or accepted collaborator), checked here before anything fires.
    const { data: project } = await admin
      .from("projects")
      .select("created_by, title, description, deadline, workspace_type")
      .eq("id", projectId)
      .maybeSingle();
    if (!project) {
      return new Response(JSON.stringify({ error: "Project not found" }), {
        status: 404,
        headers: { ...corsHeaders, "Content-Type": "application/json" },
      });
    }
    // Access from the canonical records, accepted members only (not a pending
    // invitee, not a guest): the SQL helper counted any accepted role.
    try {
      await requireProjectAccess(admin, projectId, user.id, { allowRoles: INVITER_ROLES });
    } catch (e) {
      const status = e instanceof ProjectAccessError ? e.status : 503;
      return new Response(
        JSON.stringify({ error: status === 503 ? "Could not verify project access" : "Forbidden" }),
        {
          status: status === 401 ? 401 : status === 503 ? 503 : 403,
          headers: { ...corsHeaders, "Content-Type": "application/json" },
        },
      );
    }

    // The address must already be a pending invitation on this project, written
    // under the project's own access rules; a free-form address is not mailed.
    let role = inviteRole({});
    if (email) {
      const { data: pendingRows, error: pendingLookupErr } = await admin
        .from("project_collaborators")
        .select("email, role, agent_role")
        .eq("project_id", projectId)
        .eq("status", "pending")
        .not("email", "is", null);
      if (pendingLookupErr) {
        return new Response(JSON.stringify({ error: "Could not verify the invitation" }), {
          status: 503,
          headers: { ...corsHeaders, "Content-Type": "application/json" },
        });
      }
      const invited = (pendingRows ?? []).find(
        (row: { email: string | null }) => (row.email ?? "").trim().toLowerCase() === email.toLowerCase(),
      );
      if (!invited) {
        return new Response(JSON.stringify({ error: "Add this person to the project before sending the invitation" }), {
          status: 403,
          headers: { ...corsHeaders, "Content-Type": "application/json" },
        });
      }
      role = inviteRole(invited);
    }

    // A budget before anything is created or sent: an invitation mints a
    // sign-in link and, for an unknown address, creates a passwordless account.
    // The count is read first; a count that failed is not zero.
    let sendId: string | null = null;
    if (email) {
      const [actorCount, recipientCount] = await Promise.all([
        countActorSends(admin, user.id, PROJECT_INVITE_TEMPLATE),
        countRecipientSends(admin, email, PROJECT_INVITE_TEMPLATE),
      ]);
      const budget = decideSendBudget({
        actorCount,
        recipientCount,
        actorLimit: PROJECT_INVITES_PER_ACTOR_PER_HOUR,
        recipientLimit: PROJECT_INVITES_PER_RECIPIENT_PER_HOUR,
      });
      if (!budget.ok) {
        return new Response(JSON.stringify({ error: budget.error }), {
          status: budget.status,
          headers: { ...corsHeaders, "Content-Type": "application/json" },
        });
      }
      sendId = newSendId(PROJECT_INVITE_TEMPLATE, user.id);
      await recordActorSend(admin, {
        template: PROJECT_INVITE_TEMPLATE,
        actorId: user.id,
        recipientEmail: email,
        status: "pending",
        messageId: sendId,
      });
    }

    const [{ data: callerProfile }, { data: members }] = await Promise.all([
      admin.from("profiles").select("full_name, avatar_url").eq("user_id", user.id).maybeSingle(),
      admin.from("project_collaborators").select("user_id, role").eq("project_id", projectId).eq("status", "accepted"),
    ]);
    const projectTitle = plainLine(project.title, 90) ?? "a Kretopia project";
    const inviterName = plainLine(callerProfile?.full_name, 60) ?? "A Kretopia member";
    // The owner, then each accepted person once; a guest only looks.
    const team = new Set([project.created_by, ...(members ?? [])
      .filter((row: { user_id: string | null; role: string | null }) => row.role !== "guest")
      .map((row: { user_id: string | null }) => row.user_id)].filter(Boolean));

    // Magic-link first: try to mint a one-tap sign-in link so the invitee lands
    // INSIDE the real Studio, already authenticated, with no password.
    // - Existing users → type: 'magiclink'
    // - New users     → type: 'invite' (creates a passwordless account)
    // Falls back to the public guest preview if neither can be issued.
    let magicLink: string | null = null;

    // A secret travels in the link and only its hash is stored on the pending invitation, so the
    // signed-out preview fallback cannot be opened with just a project id and an address. If it cannot
    // be stored the link goes out without one and the invitation keeps the older address-only check.
    let secretQuery = "";
    if (email) {
      try {
        const { data: pending, error: pendingErr } = await admin
          .from("project_collaborators")
          .select("id, email")
          .eq("project_id", projectId)
          .eq("status", "pending");
        if (pendingErr) throw pendingErr;
        const ids = (pending ?? [])
          .filter((row: { id: string; email: string | null }) => (row.email ?? "").toLowerCase() === email.toLowerCase())
          .map((row: { id: string }) => row.id);
        if (ids.length) {
          const secret = newInviteSecret();
          const { error: storeErr } = await admin
            .from("project_collaborators")
            .update({ invite_secret_hash: await hashInviteSecret(secret) })
            .in("id", ids);
          if (storeErr) throw storeErr;
          secretQuery = `&t=${encodeURIComponent(secret)}`;
        }
      } catch (e: any) {
        console.warn("invite secret not stored (non-fatal):", e?.message);
      }
    }

    // The permanent page of this invitation: where the sign-in link lands, and the second link for when that one has expired.
    const invitationUrl = `${APP_URL}/accept-invite/${projectId}?email=${encodeURIComponent(email || "")}${secretQuery}`;

    if (email) {
      const tryGenerate = async (type: "magiclink" | "invite") => {
        const { data, error } = await admin.auth.admin.generateLink({
          type,
          email: email.toLowerCase(),
          options: { redirectTo: invitationUrl },
        } as any);
        if (error) throw error;
        return data?.properties?.action_link ?? null;
      };
      try {
        magicLink = await tryGenerate("magiclink");
      } catch (e: any) {
        try {
          magicLink = await tryGenerate("invite");
        } catch (e2: any) {
          console.warn("magiclink+invite both failed (non-fatal):", e?.message, e2?.message);
        }
      }
    }

    // Read-only guest preview as a fallback (existing flow)
    let guestToken: string | null = null;
    if (!magicLink && email && project?.created_by) {
      const { data: existingTokens } = await admin
        .from("guest_studio_tokens")
        .select("token, expires_at")
        .eq("project_id", projectId)
        .eq("guest_email", email.toLowerCase())
        .is("revoked_at", null);
      const live = (existingTokens ?? []).find(
        (row: { token: string; expires_at: string | null }) => !row.expires_at || new Date(row.expires_at).getTime() > Date.now(),
      );

      if (live?.token) {
        guestToken = live.token;
      } else {
        const { data: minted } = await admin
          .from("guest_studio_tokens")
          .insert({
            project_id: projectId,
            created_by: project.created_by,
            guest_email: email.toLowerCase(),
            label: `Invite for ${email}`,
            expires_at: new Date(Date.now() + INVITE_PREVIEW_TOKEN_DAYS * 24 * 60 * 60 * 1000).toISOString(),
          })
          .select("token")
          .single();
        guestToken = minted?.token ?? null;
      }
    }

    // Magic link → real Studio (one-tap, authenticated)
    // Guest token → read-only preview
    // Existing user with no email → /accept-invite (auto-accept on sign-in)
    const studioUrl = magicLink
      ? magicLink
      : guestToken
      ? `${APP_URL}/guest/${encodeURIComponent(guestToken)}`
      : invitationUrl;

    console.log(`Sending project invitation: magic=${!!magicLink}, token=${!!guestToken}`);

    if (inviteeUserId) {
      console.log(`Skipping duplicate in-app notification for user ${inviteeUserId}`);
    }

    // The email goes through send-transactional-email, like every other Kretopia email: one sender identity, the unsubscribe list,
    // and a queue that retries. `emailSent` means the queue accepted it; delivery is logged under the "project-invitation" template.
    let emailSent = false;
    let emailError: string | null = null;

    if (!email) {
      emailError = "No email address on this invitation";
    } else {
      try {
        const { data: mail, error: mailErr } = await admin.functions.invoke("send-transactional-email", {
          body: {
            templateName: "project-invitation",
            recipientEmail: email,
            // One key per send: a resend carries a new link and must not be dropped as a duplicate.
            idempotencyKey: sendId ?? crypto.randomUUID(),
            templateData: {
              inviterName,
              inviterAvatar: publicAvatar(callerProfile?.avatar_url),
              projectTitle,
              role,
              // The brief written for this person when there is one, else the project's own description.
              brief: brief ? inviteBrief(brief.summary, project.title, BRIEF_MAX_CHARS) : inviteBrief(project.description, project.title),
              reason: brief ? inviteBrief(brief.reason, null, BRIEF_MAX_CHARS) : null,
              projectType: PROJECT_TYPE_LABELS[project.workspace_type ?? ""] ?? null,
              deadline: inviteDeadline(project.deadline),
              teamCount: team.size,
              studioUrl,
              signsIn: !!magicLink,
              fallbackUrl: invitationUrl,
            },
          },
        });
        if (mailErr) throw mailErr;
        // An address that unsubscribed answers 200 with success: false; nothing is sent to it.
        if (mail?.success === false) emailError = mail.reason || "not sent";
        else emailSent = true;
      } catch (e: any) {
        emailError = e?.message || "not sent";
      }
      if (emailError) console.warn("Invitation email not sent (non-fatal):", emailError);
    }
    if (sendId) await settleActorSend(admin, sendId, { sent: emailSent, error: emailError });

    return new Response(
      JSON.stringify({
        success: true,
        emailSent,
        emailError,
      }),
      { status: 200, headers: { "Content-Type": "application/json", ...corsHeaders } },
    );
  } catch (error: any) {
    console.error("send-project-invitation error:", error);
    return new Response(
      JSON.stringify({ error: error.message || "Failed to send invitation" }),
      { status: 500, headers: { "Content-Type": "application/json", ...corsHeaders } },
    );
  }
};

serve(handler);
