import { ROUTES } from "@/lib/routes";
import { useState, useEffect } from "react";
import { Button } from "@/components/ui/button";
import { Avatar, AvatarFallback, AvatarImage } from "@/components/ui/avatar";
import { Badge } from "@/components/ui/badge";
import { supabase } from "@/integrations/supabase/client";
import { useToast } from "@/hooks/use-toast";
import { useAuth } from "@/hooks/useAuth";
import { UserCheck, UserX, Clock, Inbox, ChevronLeft, ChevronRight, ChevronDown } from "lucide-react";
import { KretopiaSpinner } from "@/components/brand/KretopiaLoader";
import { formatDistanceToNow } from "date-fns";
import { useNavigate } from "react-router-dom";
import { loadInviteBriefs } from "@/lib/inviteBriefs";
import type { CollabBrief } from "@/lib/collabBrief";

/** The request's brief, as the recipient reads it: what the project is, then why this collaboration. */
function BriefText({ brief, className, id }: { brief: CollabBrief; className?: string; id?: string }) {
  return (
    <div id={id} className={className} data-testid="invitation-brief">
      <p className="text-[11px] font-semibold uppercase tracking-wide text-muted-foreground">The project</p>
      <p className="mb-2 text-sm text-foreground">{brief.summary}</p>
      <p className="text-[11px] font-semibold uppercase tracking-wide text-muted-foreground">Why this collaboration</p>
      <p className="text-sm text-foreground">{brief.reason}</p>
    </div>
  );
}

export const MyPendingInvitations = ({ compact = false }: { compact?: boolean }) => {
  const [invitations, setInvitations] = useState<any[]>([]);
  const [loading, setLoading] = useState(true);
  const [processingId, setProcessingId] = useState<string | null>(null);
  const [currentIndex, setCurrentIndex] = useState(0);
  const [briefOpen, setBriefOpen] = useState(false);
  const { toast } = useToast();
  const { user } = useAuth();
  const navigate = useNavigate();

  useEffect(() => {
    if (user) {
      fetchMyInvitations();
      
      // Real-time subscription
      const channel = supabase
        .channel(`my-invitations-${Math.random().toString(36).slice(2)}`)
        .on('postgres_changes', {
          event: '*',
          schema: 'public',
          table: 'project_collaborators',
          filter: `user_id=eq.${user.id}`
        }, () => {
          fetchMyInvitations();
        })
        .subscribe();

      return () => {
        supabase.removeChannel(channel);
      };
    }
  }, [user]);

  const fetchMyInvitations = async () => {
    if (!user) return;
    
    try {
      const { data, error } = await supabase
        .from('project_collaborators')
        .select(`
          *,
          projects!inner(id, title, description)
        `)
        .eq('user_id', user.id)
        .eq('status', 'pending')
        .order('invited_at', { ascending: false });

      if (error) throw error;

      // Fetch inviter profiles separately
      const enrichedData = await Promise.all(
        (data || []).map(async (inv) => {
          const { data: inviterProfile } = await supabase
            .from('profiles')
            .select('full_name, avatar_url')
            .eq('user_id', inv.invited_by)
            .single();
          
          return {
            ...inv,
            inviter: inviterProfile
          };
        })
      );

      // The brief that came with each request (older requests have none).
      const briefs = await loadInviteBriefs(user.id, enrichedData.map((inv) => inv.project_id));
      setInvitations(enrichedData.map((inv) => ({ ...inv, brief: briefs.get(inv.project_id) ?? null })));
    } catch (error: any) {
      console.error('Error fetching my invitations:', error);
    } finally {
      setLoading(false);
    }
  };

  const handleAccept = async (invitationId: string, projectId: string) => {
    setProcessingId(invitationId);
    try {
      const { error } = await supabase
        .from('project_collaborators')
        .update({ 
          status: 'accepted',
          accepted_at: new Date().toISOString()
        })
        .eq('id', invitationId);

      if (error) throw error;

      toast({
        title: "Invitation accepted!",
        description: "You've joined the project",
      });
      setInvitations((previous) => previous.filter((invitation) => invitation.id !== invitationId));
      setCurrentIndex((index) => Math.min(index, invitations.length - 2 < 0 ? 0 : invitations.length - 2));
      
      // In Studio, keep the user in the queue so the next invitation can be reviewed.
      if (!compact) navigate(`${ROUTES.studio}/${projectId}`);
    } catch (error: any) {
      toast({
        title: "Error",
        description: error.message,
        variant: "destructive",
      });
    } finally {
      setProcessingId(null);
    }
  };

  const handleDecline = async (invitationId: string) => {
    setProcessingId(invitationId);
    try {
      const { error } = await supabase
        .from('project_collaborators')
        .update({ status: 'rejected' })
        .eq('id', invitationId);

      if (error) throw error;

      toast({
        title: "Invitation declined",
        description: "You've declined the project invitation",
      });
      
      setInvitations((previous) => previous.filter((invitation) => invitation.id !== invitationId));
      setCurrentIndex((index) => Math.min(index, invitations.length - 2 < 0 ? 0 : invitations.length - 2));
    } catch (error: any) {
      toast({
        title: "Error",
        description: error.message,
        variant: "destructive",
      });
    } finally {
      setProcessingId(null);
    }
  };

  if (loading) {
    return null;
  }

  if (invitations.length === 0) {
    return null;
  }

  if (compact) {
    const index = Math.min(currentIndex, invitations.length - 1);
    const invitation = invitations[index];
    return (
      <div className="min-w-0" aria-label="Project Invitations">
      <div className="flex min-w-0 items-center gap-2 py-2 text-sm">
        <Inbox className="h-4 w-4 shrink-0 text-primary" aria-hidden />
        <span className="shrink-0 font-semibold">Invitations <span className="text-primary tabular-nums">{invitations.length}</span></span>
        <span className="min-w-0 flex-1 truncate text-muted-foreground" title={`${invitation.projects?.title || "Project"} · ${invitation.inviter?.full_name || "Someone"}`}>
          <span className="font-medium text-foreground">{invitation.projects?.title || "Project"}</span> · {invitation.inviter?.full_name || "Someone"}
        </span>
        {invitations.length > 1 && (
          <div className="flex shrink-0 items-center gap-0.5">
            <Button variant="ghost" size="icon" className="h-7 w-7" aria-label="Previous invitation" disabled={index === 0} onClick={() => { setBriefOpen(false); setCurrentIndex(index - 1); }}><ChevronLeft className="h-4 w-4" /></Button>
            <span className="text-xs tabular-nums text-muted-foreground">{index + 1}/{invitations.length}</span>
            <Button variant="ghost" size="icon" className="h-7 w-7" aria-label="Next invitation" disabled={index === invitations.length - 1} onClick={() => { setBriefOpen(false); setCurrentIndex(index + 1); }}><ChevronRight className="h-4 w-4" /></Button>
          </div>
        )}
        {invitation.brief ? (
          <Button variant="ghost" size="sm" className="h-7 shrink-0 gap-1 px-2" aria-expanded={briefOpen} aria-controls="invitation-brief-panel" onClick={() => setBriefOpen((open) => !open)}>
            Brief<ChevronDown className={`h-3.5 w-3.5 transition-transform ${briefOpen ? "rotate-180" : ""}`} aria-hidden />
          </Button>
        ) : null}
        <Button variant="outline" size="sm" className="h-7 shrink-0 px-2" disabled={processingId === invitation.id} onClick={() => handleDecline(invitation.id)} aria-label={`Decline invitation to ${invitation.projects?.title || "project"}`}><UserX className="h-3.5 w-3.5" /></Button>
        <Button size="sm" className="h-7 shrink-0 gap-1 px-2" disabled={processingId === invitation.id} onClick={() => handleAccept(invitation.id, invitation.project_id)}><UserCheck className="h-3.5 w-3.5" /><span className="hidden sm:inline">Accept</span><span className="sr-only sm:hidden">Accept invitation</span></Button>
      </div>
      {invitation.brief && briefOpen ? <BriefText id="invitation-brief-panel" brief={invitation.brief} className="mb-2 rounded-lg border border-border bg-muted/40 p-3" /> : null}
      </div>
    );
  }

  return (
    <div className="rounded-2xl glass-surface p-4 space-y-3">
      <div className="flex items-center gap-2">
        <Inbox className="h-5 w-5 text-[hsl(var(--color-accent))]" />
        <h3 className="text-lg font-semibold">Project Invitations</h3>
        <Badge className="ml-auto">{invitations.length}</Badge>
      </div>
      <div className="space-y-3">
        {invitations.map((invitation) => (
          <div
            key={invitation.id}
            className="flex flex-col gap-3 p-4 rounded-lg border border-white/10 bg-white/[0.02]"
          >
            <div className="flex items-start gap-3">
              <Avatar className="h-10 w-10 flex-shrink-0">
                <AvatarImage src={invitation.inviter?.avatar_url} />
                <AvatarFallback>
                  {invitation.inviter?.full_name?.[0] || '?'}
                </AvatarFallback>
              </Avatar>
              
              <div className="flex-1 min-w-0 space-y-1">
                <p className="font-medium text-sm">
                  {invitation.inviter?.full_name || 'Someone'} invited you to collaborate
                </p>
                <p className="text-sm font-semibold text-primary truncate">
                  {invitation.projects?.title}
                </p>
                {invitation.agent_role && (
                  <Badge variant="secondary" className="text-xs capitalize">
                    Role: {invitation.agent_role === 'member' ? 'Collaborator' : invitation.agent_role}
                  </Badge>
                )}
                {invitation.brief ? (
                  <BriefText brief={invitation.brief} className="mt-1 rounded-lg border border-border bg-muted/40 p-3" />
                ) : invitation.projects?.description ? (
                  <p className="text-xs text-muted-foreground line-clamp-2">
                    {invitation.projects.description}
                  </p>
                ) : null}
                <p className="text-xs text-muted-foreground flex items-center gap-1">
                  <Clock className="h-3 w-3" />
                  {formatDistanceToNow(new Date(invitation.invited_at), { addSuffix: true })}
                </p>
              </div>
            </div>
            
            <div className="flex gap-2">
              <Button
                size="sm"
                onClick={() => handleAccept(invitation.id, invitation.project_id)}
                disabled={processingId === invitation.id}
                className="flex-1"
              >
                {processingId === invitation.id ? (
                  <KretopiaSpinner className="h-4 w-4" />
                ) : (
                  <>
                    <UserCheck className="h-4 w-4 mr-1" />
                    Accept
                  </>
                )}
              </Button>
              <Button
                size="sm"
                variant="outline"
                onClick={() => handleDecline(invitation.id)}
                disabled={processingId === invitation.id}
                className="flex-1"
              >
                <UserX className="h-4 w-4 mr-1" />
                Decline
              </Button>
            </div>
          </div>
        ))}
      </div>
    </div>
  );
};