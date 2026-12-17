import { ROUTES } from "@/lib/routes";
import { useEffect, useMemo, useState } from "react";
import { Dialog, DialogContent, DialogDescription, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { Button } from "@/components/ui/button";
import { Label } from "@/components/ui/label";
import { ScrollArea } from "@/components/ui/scroll-area";
import { Briefcase, Sparkles, Handshake, FolderKanban, Check } from "lucide-react";
import { KretopiaSpinner } from "@/components/brand/KretopiaLoader";
import { cn } from "@/lib/utils";
import { supabase } from "@/integrations/supabase/client";
import { useAuth } from "@/hooks/useAuth";
import { useToast } from "@/hooks/use-toast";
import { storedRoleFor } from "@/lib/projectInvites";
import { CollabBriefFields } from "@/components/collab/CollabBriefFields";
import { briefText } from "@/lib/collabBrief";
import { noteUsed } from "@/lib/kretoDraftEvents";
import { EMPTY_BRIEF, composeBriefMessage, validateCollabBrief, type BriefValue } from "@/lib/collabBrief";
import { notifyUser } from "@/lib/notifyUser";

interface InviteToProjectDialogProps {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  recipientUserId: string;
  recipientName: string;
}

type InviteRole = "client" | "creative" | "collaborator";

const ROLE_OPTIONS: { value: InviteRole; label: string; description: string; icon: typeof Briefcase }[] = [
  { value: "creative", label: "Creative", description: "Doing the work", icon: Sparkles },
  { value: "client", label: "Client", description: "Paying / approving", icon: Briefcase },
  { value: "collaborator", label: "Collaborator", description: "Helping out", icon: Handshake },
];

export const InviteToProjectDialog = ({
  open,
  onOpenChange,
  recipientUserId,
  recipientName,
}: InviteToProjectDialogProps) => {
  const { user } = useAuth();
  const { toast } = useToast();
  const [projects, setProjects] = useState<any[]>([]);
  const [loading, setLoading] = useState(false);
  const [selectedProjectId, setSelectedProjectId] = useState<string | null>(null);
  const [selectedRole, setSelectedRole] = useState<InviteRole>("creative");
  const [sending, setSending] = useState(false);
  const [existingProjectIds, setExistingProjectIds] = useState<Set<string>>(new Set());
  // The brief the recipient will read: what the project is, and why this collaboration makes sense.
  const [brief, setBrief] = useState<BriefValue>(EMPTY_BRIEF);
  const [submitted, setSubmitted] = useState(false);

  useEffect(() => {
    if (!open || !user) return;
    let cancelled = false;
    setLoading(true);

    (async () => {
      try {
        const sb = supabase as any;
        const ownedRes: any = await sb
          .from("projects")
          .select("id, title, status, description, created_at")
          .eq("created_by", user.id)
          .order("created_at", { ascending: false });
        const collabRes: any = await sb
          .from("project_collaborators")
          .select("project_id")
          .eq("user_id", user.id)
          .eq("status", "accepted");

        const owned: any[] = ownedRes.data || [];
        const ownedIds = new Set<string>(owned.map((p) => p.id));
        const collabIds: string[] = (collabRes.data || [])
          .map((r: any) => r.project_id)
          .filter((id: string) => id && !ownedIds.has(id));

        let collabProjects: any[] = [];
        if (collabIds.length > 0) {
          const cp: any = await sb
            .from("projects")
            .select("id, title, status, description, created_at")
            .in("id", collabIds);
          collabProjects = cp.data || [];
        }
        const merged: any[] = [...owned, ...collabProjects];

        const projectIds = merged.map((p) => p.id);
        let existing = new Set<string>();
        if (projectIds.length > 0) {
          const { data: rows } = await sb
            .from("project_collaborators")
            .select("project_id, status")
            .eq("user_id", recipientUserId)
            .in("project_id", projectIds);
          existing = new Set(((rows || []) as any[]).map((r) => r.project_id));
        }

        if (!cancelled) {
          setProjects(merged);
          setExistingProjectIds(existing);
        }
      } catch (e) {
        console.error("Failed to load projects", e);
      } finally {
        if (!cancelled) setLoading(false);
      }
    })().catch((e) => console.error(e));

    return () => { cancelled = true; };
  }, [open, user?.id, recipientUserId]);

  const availableProjects = useMemo(
    () => projects.filter((p) => !existingProjectIds.has(p.id)),
    [projects, existingProjectIds]
  );

  // Choosing a project offers its own description as the first line of the brief, if the sender has not written one yet.
  const chooseProject = (project: { id: string; description?: string | null }) => {
    setSelectedProjectId(project.id);
    setBrief((current) => (current.summary.trim() ? current : { ...current, summary: (project.description ?? "").trim() }));
  };

  const handleSend = async () => {
    if (!user || !selectedProjectId) return;
    // Nothing is sent until the brief is real.
    const checkedBrief = validateCollabBrief(brief);
    if (!checkedBrief.ok) {
      setSubmitted(true);
      toast({
        title: "Add your brief first",
        description: `Say what the project is and why working with ${recipientName} makes sense.`,
        variant: "destructive",
      });
      return;
    }
    setSending(true);
    try {
      const project = projects.find((p) => p.id === selectedProjectId);

      const { data: profile } = await supabase
        .from("profiles")
        .select("full_name")
        .eq("user_id", user.id)
        .maybeSingle();

      const { error } = await supabase.from("project_collaborators").insert({
        project_id: selectedProjectId,
        user_id: recipientUserId,
        email: null,
        invited_by: user.id,
        role: storedRoleFor(selectedRole),
        agent_role: selectedRole,
        status: "pending",
      });

      if (error) throw error;

      // The request as the recipient reads it in their notifications and in their pending invitations: who is asking, then the brief.
      await notifyUser({
        userId: recipientUserId,
        title: "New Project Invitation",
        message: composeBriefMessage(`${profile?.full_name || "Someone"} invited you to collaborate on ${project?.title || "a project"}.`, checkedBrief.brief),
        type: "project_invite",
        category: "collaboration",
        priority: "high",
        link: `${ROUTES.studio}/${selectedProjectId}`,
        actionUrl: `${ROUTES.studio}/${selectedProjectId}`,
        actionText: "Review invitation",
      });
      noteUsed("collab_brief_draft", briefText(checkedBrief.brief));

      await supabase.functions
        .invoke("send-project-invitation", {
          body: {
            projectTitle: project?.title || "Untitled Project",
            projectId: selectedProjectId,
            inviterName: profile?.full_name || "A Kretopia user",
            inviteeUserId: recipientUserId,
            kind: "collaboration_request",
            brief: checkedBrief.brief,
          },
        })
        .catch((e) => console.warn("Invitation function failed (non-fatal)", e));

      toast({
        title: "Invite sent!",
        description: `Invitation to "${project?.title || "your project"}" sent. ${recipientName} must accept before joining as ${selectedRole}.`,
      });
      onOpenChange(false);
      setSelectedProjectId(null);
      setSelectedRole("creative");
      setBrief(EMPTY_BRIEF);
      setSubmitted(false);
    } catch (e: any) {
      toast({
        title: "Couldn't send invite",
        description: e.message || "Please try again.",
        variant: "destructive",
      });
    } finally {
      setSending(false);
    }
  };

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="max-h-[90vh] max-w-md overflow-y-auto">
        <DialogHeader>
          <DialogTitle>Invite {recipientName} to a project</DialogTitle>
          <DialogDescription>
            Propose a project and a role. The person or company must accept before joining; nothing is assigned automatically.
          </DialogDescription>
        </DialogHeader>

        <div className="space-y-4">
          <div className="space-y-2">
            <Label>Invite as</Label>
            <div className="grid grid-cols-3 gap-2">
              {ROLE_OPTIONS.map((opt) => {
                const Icon = opt.icon;
                const active = selectedRole === opt.value;
                return (
                  <button
                    key={opt.value}
                    type="button"
                    onClick={() => setSelectedRole(opt.value)}
                    className={cn(
                      "flex flex-col items-center gap-1 rounded-lg border px-2 py-3 text-center transition-colors",
                      active
                        ? "border-primary bg-primary/10"
                        : "border-border hover:bg-accent"
                    )}
                  >
                    <Icon className={cn("h-4 w-4", active ? "text-primary" : "text-muted-foreground")} />
                    <span className="text-xs font-medium">{opt.label}</span>
                    <span className="text-[10px] text-muted-foreground leading-tight">{opt.description}</span>
                  </button>
                );
              })}
            </div>
          </div>

          <div className="space-y-2">
            <Label>Project</Label>
            <ScrollArea className="h-[260px] rounded-md border">
              {loading ? (
                <div className="flex items-center justify-center py-12">
                  <KretopiaSpinner className="h-5 w-5 text-muted-foreground" />
                </div>
              ) : availableProjects.length === 0 ? (
                <div className="flex flex-col items-center justify-center py-10 text-center px-4">
                  <FolderKanban className="h-10 w-10 text-muted-foreground/50 mb-3" />
                  <p className="text-sm font-medium">No eligible projects</p>
                  <p className="text-xs text-muted-foreground mt-1">
                    {projects.length === 0
                      ? "Create a project first, then invite collaborators."
                      : `${recipientName} is already on all your projects.`}
                  </p>
                </div>
              ) : (
                <div className="p-2 space-y-1">
                  {availableProjects.map((p) => {
                    const active = selectedProjectId === p.id;
                    return (
                      <button
                        key={p.id}
                        type="button"
                        onClick={() => chooseProject(p)}
                        className={cn(
                          "w-full flex items-center gap-3 p-3 rounded-lg transition-colors text-left",
                          active ? "bg-primary/10 border border-primary" : "hover:bg-accent border border-transparent"
                        )}
                      >
                        <FolderKanban className={cn("h-4 w-4 flex-shrink-0", active ? "text-primary" : "text-muted-foreground")} />
                        <div className="flex-1 min-w-0">
                          <p className="text-sm font-medium truncate">{p.title || "Untitled"}</p>
                          {p.status && (
                            <p className="text-xs text-muted-foreground capitalize">{p.status}</p>
                          )}
                        </div>
                        {active && <Check className="h-4 w-4 text-primary flex-shrink-0" />}
                      </button>
                    );
                  })}
                </div>
              )}
            </ScrollArea>
          </div>

          {selectedProjectId ? (
            <CollabBriefFields
              value={brief}
              onChange={setBrief}
              recipient={{ name: recipientName }}
              project={(() => {
                const chosen = projects.find((p) => p.id === selectedProjectId);
                return chosen ? { title: chosen.title || "Untitled", description: chosen.description } : null;
              })()}
              showErrors={submitted}
              disabled={sending}
            />
          ) : null}

          <div className="flex gap-2 pt-2">
            <Button
              variant="outline"
              className="flex-1"
              onClick={() => onOpenChange(false)}
              disabled={sending}
            >
              Cancel
            </Button>
            <Button
              className="flex-1"
              onClick={handleSend}
              disabled={!selectedProjectId || sending}
            >
              {sending ? <KretopiaSpinner className="h-4 w-4" /> : "Send Invite"}
            </Button>
          </div>
        </div>
      </DialogContent>
    </Dialog>
  );
};
