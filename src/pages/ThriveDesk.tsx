import { useState, useEffect, useLayoutEffect } from "react";
import { toast } from "sonner";
import { CreativeLoader } from "@/components/ui/creative-loader";
import { useParams, useSearchParams } from "react-router-dom";
import { X, ChevronDown, PanelRightOpen, FolderKanban } from "lucide-react";
import { ProjectSettingsMenu } from "@/components/project/ProjectSettingsMenu";
import { SimpleProjectHeader } from "@/components/project/SimpleProjectHeader";
import { WorkspaceSidebar } from "@/components/project/WorkspaceSidebar";
import { WorkspaceQuickPanel } from "@/components/project/WorkspaceQuickPanel";
import { StudioProjectBar } from "@/components/project/StudioProjectBar";
import { InviteCollaboratorDialog } from "@/components/project/InviteCollaboratorDialog";
import { Popover, PopoverTrigger, PopoverContent } from "@/components/ui/popover";
import { KretoMark } from "@/components/brand/KretoMark";
import { ConfirmCreditBanner } from "@/components/project/ConfirmCreditBanner";
import { AgentModeBanner } from "@/components/project/AgentModeBanner";
import { ProjectInviteAcceptBanner } from "@/components/project/ProjectInviteAcceptBanner";
import { StudioCreatedAcknowledgement } from "@/components/project/studio/StudioCreatedAcknowledgement";
import { DeskTabContent } from "@/components/project/DeskTabContent";
import { useAgentRole } from "@/hooks/useAgentRole";

import { MobileProjectHub } from "@/components/project/mobile/MobileProjectHub";
import { StudioRoom } from "@/components/project/studio/StudioRoom";
import { StudioProgressDock } from "@/components/project/studio/StudioProgressDock";
import { StudioQuickStart } from "@/components/project/studio/StudioQuickStart";
import { ProjectCompleteDialog } from "@/components/project/studio/ProjectCompleteDialog";
import { DeskCommandPalette } from "@/components/desk/DeskCommandPalette";
import { VoiceCommandSheet } from "@/components/desk/VoiceCommandSheet";
import { ArrowLeft } from "lucide-react";
import { KretopiaSpinner } from "@/components/brand/KretopiaLoader";
import { useProjectData } from "@/hooks/useProjectData";
import { useProjectFlow, PROJECT_FLOW_STAGES, STUDIO_PHASES, stageToPhase, type ProjectFlowStageId } from "@/hooks/useProjectFlow";
import { useProjectFlowExtras } from "@/hooks/useProjectFlowExtras";
import { milestoneReturnNotice } from "@/lib/checkoutReturn";
import { notifyPhaseAdvanced } from "@/lib/notifyPhaseAdvanced";
import { parseDeepLinkTab } from "@/lib/studioNotifications";
import { supabase } from "@/integrations/supabase/client";
import { Button } from "@/components/ui/button";

const ThriveDesk = () => {
  const { projectId } = useParams();

  // The app scrolls inside its own container (see AppContent), which keeps its offset from the page the person came
  // from. Without this the Studio opened already scrolled and its header (switcher, call, invite) was out of view.
  useLayoutEffect(() => {
    const scroller = document.getElementById("main-content")?.parentElement;
    scroller?.scrollTo({ top: 0, left: 0 });
    window.scrollTo({ top: 0, left: 0 });
  }, [projectId]);
  const [searchParams, setSearchParams] = useSearchParams();
  const {
    loading, project, collaborators, files, messages, tasks, milestones,
    projects, userRole, isPro, user, fetchProjectData, fetchProjects,
  } = useProjectData(projectId);

  const [activeTab, setActiveTab] = useState("today");
  // Project switcher — was a permanently-mounted left sidebar (own open/
  // close state per breakpoint, a localStorage-persisted collapse flag, a
  // mobile overlay) now a single on-demand Popover anchored in the top
  // header, per the Studio simplification pass. One boolean instead of
  // three, and the switcher no longer occupies a permanent column of
  // width on every screen just to be available if needed.
  const [switcherOpen, setSwitcherOpen] = useState(false);
  const [quickPanelOpen, setQuickPanelOpen] = useState(true);
  const [paletteOpen, setPaletteOpen] = useState(false);
  const [voiceCmdOpen, setVoiceCmdOpen] = useState(false);
  const [completeDialogOpen, setCompleteDialogOpen] = useState(false);
  // Studio Room is the default for "today" tab on BOTH mobile and desktop now
  const isStudioRoom = activeTab === "today";

  const agentRole = useAgentRole(project, user?.id || "");

  const flowExtras = useProjectFlowExtras(projectId, project?.updated_at);
  const flow = useProjectFlow({
    messageCount: messages.length,
    noteCount: flowExtras.noteCount,
    taskCount: tasks.length,
    taskDoneCount: tasks.filter((t) => t.status === "done").length,
    fileCount: files.length,
    approvalApprovedCount: flowExtras.approvalApprovedCount,
    approvalPendingCount: flowExtras.approvalPendingCount,
    contractCount: flowExtras.contractCount,
    contractSignedCount: flowExtras.contractSignedCount,
    invoiceCount: flowExtras.invoiceCount,
    invoicePaidCount: flowExtras.invoicePaidCount,
    milestoneCount: milestones.length,
    projectStatus: project?.status,
    pinnedStage: project?.pinned_stage,
  });

  useEffect(() => {
    const handler = (e: Event) => {
      const detail = (e as CustomEvent<string>).detail;
      if (typeof detail === "string") setActiveTab(detail);
    };
    window.addEventListener("thrivedesk:set-tab", handler);
    return () => window.removeEventListener("thrivedesk:set-tab", handler);
  }, []);

  // Deep links from notifications (/desk/:id?tab=messages|tasks|brief|...).
  // These links were already being sent but the page never read ?tab=, so
  // every one of them landed on Today. Only the tabs in DEEP_LINK_TABS are
  // honoured; the param is dropped once applied so Back/refresh stay clean.
  useEffect(() => {
    const tab = parseDeepLinkTab(searchParams.get("tab"));
    if (!project || !tab) return;
    setActiveTab(tab);
    const next = new URLSearchParams(searchParams);
    next.delete("tab");
    setSearchParams(next, { replace: true });
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [project?.id, searchParams]);

  useEffect(() => {
    if (!project || searchParams.get("section") !== "sponsors") return;
    setActiveTab("today");
    window.dispatchEvent(new CustomEvent("thrivedesk:set-tab", { detail: "today" }));
    window.setTimeout(() => {
      document.getElementById("studio-sponsors")?.scrollIntoView({ behavior: "smooth", block: "start" });
    }, 300);
  }, [project, searchParams]);

  // Returning from a Stripe Checkout redirect (create-milestone-payment's
  // success_url/cancel_url). The milestone itself updates via the realtime
  // subscription in useProjectData once the webhook lands -- this is just
  // giving the user immediate, honest feedback instead of silently dropping
  // them back on the page with an ignored ?payment= param.
  useEffect(() => {
    const paymentStatus = searchParams.get("payment");
    if (!paymentStatus) return;

    // A browser redirect is not a payment: say we are back from checkout, never "received".
    const notice = milestoneReturnNotice(paymentStatus);
    if (notice) toast(notice.title, { description: notice.description });
    if (paymentStatus === "success") setActiveTab("finance");

    const next = new URLSearchParams(searchParams);
    next.delete("payment");
    next.delete("milestone");
    next.delete("escrow");
    setSearchParams(next, { replace: true });
    // Intentionally run once on mount -- this reads the redirect params from
    // Stripe, not something that should re-fire as searchParams change later.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  // Broadcast tab changes so global UI (e.g. Copilot FAB) can react.
  useEffect(() => {
    window.dispatchEvent(
      new CustomEvent("thrivedesk:tab-changed", { detail: activeTab }),
    );
  }, [activeTab]);

  // Navigate to a tab and optionally broadcast an "intent" so the target tab
  // can pre-fill (e.g. open create dialog). Listeners are added in target components.
  const goToTabWithIntent = (tab: string, intent?: string) => {
    setActiveTab(tab);
    if (intent) {
      // Defer so the tab mounts first
      setTimeout(() => {
        window.dispatchEvent(new CustomEvent("thrivedesk:intent", { detail: { tab, intent } }));
      }, 50);
    }
  };

  const handlePinStage = async (stageId: ProjectFlowStageId | null) => {
    if (!projectId) return;
    const { error } = await supabase
      .from("projects")
      .update({ pinned_stage: stageId })
      .eq("id", projectId);
    if (error) {
      toast.error("Couldn't update stage");
      return;
    }
    toast.success(stageId ? "Stage pinned" : "Stage unpinned");
    fetchProjectData();
  };

  // Explicit step validation — advancing the phase rail is a deliberate
  // click, not just derived from activity. Reuses the existing
  // pinned_stage override (handlePinStage) so "validate" and "pin" are the
  // same underlying mechanism instead of two competing ones. Lives here
  // (not in StudioRoom) so the rail — and this handler — stay available
  // on every tab, not just "today". Also navigates straight into the
  // newly-unlocked phase's tab, instead of just relabeling the marker and
  // leaving the person wherever they already were.
  const handleValidateStep = () => {
    const currentIdx = PROJECT_FLOW_STAGES.findIndex((s) => s.id === flow.currentStageId);
    if (currentIdx < 0 || currentIdx >= PROJECT_FLOW_STAGES.length - 1) return;
    // Advance to the first stage that belongs to a *different* phase, so the
    // phase rail actually moves (Build = tasks+work, Wrap = review+agreement+payment).
    const currentPhase = stageToPhase(flow.currentStageId);
    const nextStage =
      PROJECT_FLOW_STAGES.slice(currentIdx + 1).find((s) => stageToPhase(s.id) !== currentPhase) ??
      PROJECT_FLOW_STAGES[currentIdx + 1];
    const nextPhaseLabel = STUDIO_PHASES.find((p) => p.id === stageToPhase(nextStage.id))?.label ?? nextStage.label;

    handlePinStage(nextStage.id);
    toast.success(`${nextPhaseLabel} unlocked`, { description: `${project?.title} moved into ${nextPhaseLabel}.` });
    goToTabWithIntent(nextStage.tab);

    notifyPhaseAdvanced({
      projectId: projectId!,
      projectTitle: project?.title ?? "",
      phaseLabel: nextPhaseLabel,
      collaboratorIds: collaborators.map((c: any) => c.id),
      actorId: user?.id || "",
    }).catch(() => { /* non-blocking */ });

    if (nextStage.id === "complete") setCompleteDialogOpen(true);
  };

  if (loading) {
    return (
      <div className="min-h-screen bg-background pb-[calc(6.5rem+env(safe-area-inset-bottom))] lg:pb-0">
        {/* Header skeleton */}
        <div className="px-4 pt-4 pb-3 border-b border-border/40 space-y-2">
          <div className="h-3 w-24 rounded bg-muted animate-pulse" />
          <div className="h-7 w-3/4 rounded bg-muted animate-pulse" />
          <div className="h-4 w-1/2 rounded bg-muted/70 animate-pulse" />
        </div>
        {/* Tab strip skeleton */}
        <div className="px-4 py-3 flex gap-2 overflow-hidden border-b border-border/30">
          {[0, 1, 2, 3, 4].map((i) => (
            <div
              key={i}
              className="h-8 w-20 rounded-full bg-muted animate-pulse shrink-0"
              style={{ animationDelay: `${i * 60}ms` }}
            />
          ))}
        </div>
        {/* Body skeleton */}
        <div className="px-4 py-4 space-y-3">
          {[0, 1, 2].map((i) => (
            <div
              key={i}
              className="h-28 rounded-2xl bg-muted animate-pulse"
              style={{ animationDelay: `${i * 90}ms` }}
            />
          ))}
        </div>
      </div>
    );
  }

  if (!project) {
    return (
      <div className="min-h-screen flex items-center justify-center px-4">
        <div className="text-center max-w-sm">
          <div className="w-16 h-16 rounded-2xl bg-primary/10 flex items-center justify-center mx-auto mb-4">
            <FolderKanban className="h-8 w-8 text-primary" />
          </div>
          <h2 className="text-lg font-bold mb-1">Studio not found</h2>
          <p className="text-sm text-muted-foreground mb-4">
            This studio may have been removed or you don't have access.
          </p>
          <Button onClick={() => window.history.back()} variant="outline">
            Go Back
          </Button>
        </div>
      </div>
    );
  }

  return (
    <div className="flex flex-col overflow-hidden bg-background h-[calc(100dvh-4rem)] pb-[calc(8.5rem+env(safe-area-inset-bottom))] touch-pan-y lg:h-[100dvh] lg:pb-16">
      {/* Main Content Area */}
      <div className="flex-1 flex flex-col min-w-0 min-h-0">
        {/* One header for the whole Studio: the Studios switcher, the project's identity (title, status, the crew, calls), the Build /
            Together switch, a Tools menu with every other tab, and the one primary action, Invite. The global features stay in the main top
            bar. Where the project stands lives in the progress dock at the bottom of the room (StudioProgressDock). */}
        <StudioProjectBar
          leading={
            <Popover open={switcherOpen} onOpenChange={setSwitcherOpen}>
              <PopoverTrigger asChild>
                <Button variant="ghost" className="h-11 shrink-0 gap-1.5 pl-1.5 pr-2.5" aria-label="Switch Project">
                  <KretoMark size="xs" variant="compact" />
                  <span className="hidden sm:inline text-sm font-semibold">Studios</span>
                  <ChevronDown className="h-3.5 w-3.5 opacity-60" />
                </Button>
              </PopoverTrigger>
              <PopoverContent align="start" className="w-80 p-0 overflow-hidden">
                <WorkspaceSidebar
                  projects={projects}
                  activeProjectId={projectId}
                  onClose={() => setSwitcherOpen(false)}
                  onProjectCreated={fetchProjects}
                />
              </PopoverContent>
            </Popover>
          }
          identity={
            <SimpleProjectHeader
              project={project}
              collaborators={collaborators}
              onCollaboratorsChanged={fetchProjectData}
              tasks={tasks}
              milestones={milestones}
              showInvite={false}
              compact
            />
          }
          trailing={
            <ProjectSettingsMenu
              project={project}
              collaborators={collaborators}
              currentUserId={user?.id || ""}
              isPro={isPro}
              onProjectUpdated={fetchProjectData}
              onNavigateToTab={setActiveTab}
            />
          }
          invite={user?.id === project.created_by ? <InviteCollaboratorDialog projectId={project.id} onInvite={fetchProjectData} /> : undefined}
          activeTab={activeTab}
          onTabChange={setActiveTab}
          workspaceType={project?.workspace_type ?? "general"}
          dealType={project?.deal_type ?? "paid"}
          taskCount={tasks.filter((t) => t.status !== "done").length}
          messageCount={messages.length}
        />

        {/* Kreto's one-time "Studio is ready" acknowledgement — only when
            New Room's real navigate() call included the confirmation flag
            (KRETO_NEW_ROOM_INTEGRATION_REPORT.md); a no-op on every other
            visit to this route, including a refresh of this same one. */}
        <StudioCreatedAcknowledgement />

        {/* Agent Mode Banner — visible when agent_mode is true */}
        <AgentModeBanner agentRole={agentRole} />

        {/* Pending invite — accept inline */}
        <ProjectInviteAcceptBanner projectId={projectId!} onAccepted={fetchProjectData} />

        {/* Credit Confirmation Banner — only when project opted-in to credits */}
        {(project as any)?.track_as_credit && (
          <ConfirmCreditBanner
            projectId={projectId!}
            projectTitle={project.title}
            onConfirmed={fetchProjectData}
          />
        )}

        {/* An empty project starts with three taps (describe it, invite the crew, add the first task); it goes away with the first real content. */}
        {isStudioRoom && tasks.length === 0 && files.length === 0 && messages.length === 0 && collaborators.length <= 1 ? (
          <div className="shrink-0 px-3 pt-3 sm:px-4">
            <StudioQuickStart projectId={projectId!} onGoToTab={goToTabWithIntent} />
          </div>
        ) : null}

        {/* Content + Quick Panel */}
        <div className="flex-1 flex min-h-0 overflow-hidden">
          {isStudioRoom ? (
            <StudioRoom
              project={project}
              tasks={tasks}
              files={files}
              collaborators={collaborators as any}
              currentUserId={user?.id || ""}
              onUpdated={fetchProjectData}
              onNavigateToTab={goToTabWithIntent}
              flow={flow}
            />
          ) : (
            <DeskTabContent
              activeTab={activeTab}
              projectId={projectId!}
              project={project}
              messages={messages}
              tasks={tasks}
              files={files}
              milestones={milestones}
              collaborators={collaborators}
              currentUserId={user?.id || ""}
              userRole={userRole}
              isPro={isPro}
              agentRole={agentRole}
              onUpdate={fetchProjectData}
            />
          )}

          {/* Quick Panel Toggle - Desktop only, hidden in Studio */}
          {!isStudioRoom && !quickPanelOpen && (
            <div className="hidden xl:flex items-start pt-3 pr-2 shrink-0">
              <Button variant="ghost" size="icon" className="h-8 w-8" onClick={() => setQuickPanelOpen(true)}>
                <PanelRightOpen className="h-4 w-4" />
              </Button>
            </div>
          )}

          {/* Right Quick Panel - Desktop only, hidden in Studio */}
          {!isStudioRoom && quickPanelOpen && (
            <div className="hidden xl:block w-80 border-l border-border bg-card/30 overflow-y-auto shrink-0">
              <div className="flex items-center justify-between px-4 pt-3 pb-1">
                <span className="text-xs font-semibold text-muted-foreground uppercase tracking-wider">Quick Panel</span>
                <Button variant="ghost" size="icon" className="h-7 w-7" onClick={() => setQuickPanelOpen(false)}>
                  <X className="h-4 w-4" />
                </Button>
              </div>
              <WorkspaceQuickPanel
                tasks={tasks}
                files={files}
                collaborators={collaborators}
                projectId={projectId!}
                onTasksChanged={fetchProjectData}
                currentUserId={user?.id || ""}
                onNavigateToTab={setActiveTab}
              />
            </div>
          )}
        </div>
      </div>

      {/* Where the Studio stands, as a discreet dock at the bottom of the room: the step and its %, a track of dots, and per step what
          is left plus one action (and the explicit "Move to…" once the step's own requirement is met). */}
      <StudioProgressDock
        flow={flow}
        onGoToTab={goToTabWithIntent}
        onValidateStep={handleValidateStep}
        onPinStage={handlePinStage}
      />

      {/* Kreto is mounted globally via ThriveAgentFab — no per-page launcher needed. */}

      {/* Global ⌘K palette + voice command — available across the workspace */}
      <DeskCommandPalette
        open={paletteOpen}
        onOpenChange={setPaletteOpen}
        onVoiceCommand={() => setVoiceCmdOpen(true)}
      />
      <VoiceCommandSheet open={voiceCmdOpen} onOpenChange={setVoiceCmdOpen} />
      <ProjectCompleteDialog
        open={completeDialogOpen}
        onOpenChange={setCompleteDialogOpen}
        projectTitle={project.title}
      />
    </div>
  );
};

export default ThriveDesk;
