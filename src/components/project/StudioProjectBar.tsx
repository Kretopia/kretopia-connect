import { useState, type ReactNode } from "react";
import { ChevronDown, PanelLeft } from "lucide-react";

import { Sheet, SheetContent, SheetDescription, SheetHeader, SheetTitle, SheetTrigger } from "@/components/ui/sheet";
import { type DealType, type WorkspaceType } from "@/lib/workspaceConfigs";
import { StudioSidebar, studioSectionLabel, studioViewOf } from "./StudioSidebar";

// The navigation rules live with the sidebar now; they are re-exported here for the callers and tests that read them from the bar.
export { moreTabsOf, studioViewOf } from "./StudioSidebar";

interface StudioProjectBarProps {
  /** The Studios switcher (the project list). */
  leading: ReactNode;
  /** Title, status chip, collaborators' avatars and the call controls (SimpleProjectHeader, compact). */
  identity: ReactNode;
  /** The project's own menu (settings, exit). */
  trailing: ReactNode;
  /** The one primary action: Invite (owner only). */
  invite?: ReactNode;
  activeTab: string;
  onTabChange: (tab: string) => void;
  workspaceType?: WorkspaceType | null;
  dealType?: DealType | null;
  taskCount?: number;
  messageCount?: number;
}

/**
 * The one header of a Studio project: who and what (the Studios switcher, the title, status, the crew, calls), the one primary action
 * (Invite) and the project's own menu. Navigation is no longer here: it is the sidebar on the left (StudioSidebar), which on a phone
 * opens from the single "where am I" button under the title. One row on a desktop, so the work starts higher on the page.
 */
export function StudioProjectBar({ leading, identity, trailing, invite, activeTab, onTabChange, workspaceType, dealType, taskCount, messageCount }: StudioProjectBarProps) {
  const ws = (workspaceType ?? "general") as WorkspaceType;
  const deal = (dealType ?? "paid") as DealType;
  const [open, setOpen] = useState(false);
  const section = studioSectionLabel(activeTab, ws, deal);
  const view = studioViewOf(activeTab) === "together" ? "Together" : "Build";

  return (
    <header className="relative z-30 shrink-0 border-b border-border bg-background">
      <div className="flex min-h-14 items-center gap-2 px-3 sm:px-4">
        {leading}
        {identity}
        {invite ? <div className="hidden shrink-0 md:block">{invite}</div> : null}
        {trailing}
      </div>

      {/* Phone: one button that says where you are and opens every section. The sidebar itself is on screen from `md` up. */}
      <div className="flex items-center gap-2 px-3 pb-2 md:hidden">
        <Sheet open={open} onOpenChange={setOpen}>
          <SheetTrigger asChild>
            <button
              type="button"
              aria-label={`Studio sections. Now in ${section}`}
              className="inline-flex h-11 min-w-0 flex-1 items-center gap-2 rounded-xl border border-border bg-card px-3 text-left text-sm font-semibold text-foreground transition-colors hover:bg-muted focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
            >
              <PanelLeft className="h-4 w-4 shrink-0 text-muted-foreground" aria-hidden />
              <span className="min-w-0 flex-1 truncate">{section}</span>
              <span className="shrink-0 text-[11px] font-medium text-muted-foreground">{view}</span>
              <ChevronDown className="h-4 w-4 shrink-0 text-muted-foreground" aria-hidden />
            </button>
          </SheetTrigger>
          <SheetContent side="left" className="flex w-[min(20rem,86vw)] flex-col gap-0 p-0">
            <SheetHeader className="border-b border-border px-4 py-3 text-left">
              <SheetTitle className="text-base">Studio sections</SheetTitle>
              <SheetDescription className="text-xs">Build is the work. Together is the people.</SheetDescription>
            </SheetHeader>
            <StudioSidebar
              variant="drawer"
              className="min-h-0 flex-1"
              activeTab={activeTab}
              onTabChange={(tab) => { onTabChange(tab); setOpen(false); }}
              workspaceType={ws}
              dealType={deal}
              taskCount={taskCount}
              messageCount={messageCount}
            />
          </SheetContent>
        </Sheet>
        {invite ? <div className="shrink-0">{invite}</div> : null}
      </div>
    </header>
  );
}

export default StudioProjectBar;
