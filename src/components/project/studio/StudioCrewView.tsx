import { PeopleSection } from "./PeopleSection";
import { CallHistorySection } from "./CallHistorySection";
import { TodayActivityFeed } from "@/components/project/today/TodayActivityFeed";
import { WidgetErrorBoundary } from "./WidgetErrorBoundary";

interface StudioCrewViewProps {
  project: { id: string; created_by: string };
  collaborators: Array<{ id: string; full_name: string; avatar_url: string | null; role: string | null }>;
  currentUserId: string;
  messages: any[];
  files: any[];
  tasks: any[];
  milestones: any[];
  onUpdated: () => void;
  onOpenChat: () => void;
}

/**
 * Together › Crew: the people side of a project in one place, from sections that already exist: who is in the project and in what role,
 * invitations and the free project-only guest link (PeopleSection), the calls so far, and the activity feed. Nothing new is stored.
 */
export default function StudioCrewView({ project, collaborators, currentUserId, messages, files, tasks, milestones, onUpdated, onOpenChat }: StudioCrewViewProps) {
  return (
    <div className="mx-auto w-full max-w-3xl space-y-4">
      <WidgetErrorBoundary name="The crew">
        <PeopleSection
          collaborators={collaborators}
          ownerUserId={project.created_by}
          currentUserId={currentUserId}
          isOwner={currentUserId === project.created_by}
          projectId={project.id}
          onUpdated={onUpdated}
        />
      </WidgetErrorBoundary>
      <WidgetErrorBoundary name="Call history">
        <CallHistorySection projectId={project.id} />
      </WidgetErrorBoundary>
      <WidgetErrorBoundary name="Activity">
        <TodayActivityFeed
          messages={messages}
          files={files}
          tasks={tasks}
          milestones={milestones}
          collaborators={collaborators}
          currentUserId={currentUserId}
          onOpenChat={onOpenChat}
        />
      </WidgetErrorBoundary>
    </div>
  );
}
