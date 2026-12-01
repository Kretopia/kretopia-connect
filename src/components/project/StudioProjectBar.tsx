import { type ReactNode } from "react";
import { ChevronDown, Hammer, MoreHorizontal, Users } from "lucide-react";

import { Button } from "@/components/ui/button";
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuLabel,
  DropdownMenuSeparator,
  DropdownMenuTrigger,
} from "@/components/ui/dropdown-menu";
import { getTabLabel, resolveTabs, TAB_META, type DealType, type DeskTabKey, type WorkspaceType } from "@/lib/workspaceConfigs";
import { cn } from "@/lib/utils";

/** The tabs that are about the crew; everything else is the work. */
const TOGETHER_TABS: readonly string[] = ["messages", "schedule", "crew", "call_sheet", "run_of_show", "roll_call"];

/** The sections of each of the two views, in the order a project moves through them. Each one is an existing tab; Crew gathers the people sections. */
const VIEW_SECTIONS = {
  build: [{ id: "today", label: "Overview" }, { id: "brief", label: "Brief" }, { id: "tasks", label: "Tasks" }, { id: "files", label: "Files" }, { id: "approvals", label: "Approvals" }, { id: "snapshot", label: "Snapshot" }],
  together: [{ id: "messages", label: "Chat" }, { id: "schedule", label: "Schedule" }, { id: "crew", label: "Crew" }],
} as const;
/** Every tab the two views already show; the More menu holds only the rest, so nothing appears twice. */
const SECTION_IDS: ReadonlySet<string> = new Set(["crew", ...VIEW_SECTIONS.build.map((x) => x.id), ...VIEW_SECTIONS.together.map((x) => x.id)]);
/** The tabs that only the More menu holds: every tab of this workspace the two views do not already show. */
export const moreTabsOf = (ws: WorkspaceType, deal: DealType): DeskTabKey[] => resolveTabs(ws, deal).filter((id) => !SECTION_IDS.has(id));
export const studioViewOf = (tab: string): "build" | "together" => (TOGETHER_TABS.includes(tab) ? "together" : "build");

/** The logo's easing. */
const EASE = "cubic-bezier(0.2, 0.65, 0.3, 0.95)";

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
 * The one header of a Studio project: who and what (title, status, the crew), a two-way switch between the work and the crew, the one
 * primary action (Invite) and a Tools menu holding every other tab, so nothing a project can do is out of reach. Global features live in
 * the main top bar only. Sticky, on the glass surface, with the logo's gradient as a hairline; the switch's indicator slides.
 */
export function StudioProjectBar({ leading, identity, trailing, invite, activeTab, onTabChange, workspaceType, dealType, taskCount, messageCount }: StudioProjectBarProps) {
  const view = studioViewOf(activeTab);
  const ws = (workspaceType ?? "general") as WorkspaceType;
  const tabs = moreTabsOf(ws, (dealType ?? "paid") as DealType);
  const count = (id: DeskTabKey) => (id === "tasks" ? taskCount : id === "messages" ? messageCount : undefined);

  const segment = (id: "build" | "together", label: string, Icon: typeof Hammer, to: string) => (
    <button
      type="button"
      role="tab"
      aria-selected={view === id}
      onClick={() => { if (view !== id) onTabChange(to); }}
      className={cn(
        "relative z-10 inline-flex h-10 min-w-0 flex-1 items-center justify-center gap-1.5 rounded-full px-2 text-sm font-semibold max-[359px]:[&>svg]:hidden sm:px-3 transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[hsl(var(--energy)/0.6)]",
        view === id ? "text-foreground" : "text-muted-foreground hover:text-foreground",
      )}
    >
      <Icon className="h-4 w-4 shrink-0" aria-hidden />
      <span className="truncate">{label}</span>
    </button>
  );

  return (
    <header className="relative z-30 shrink-0 border-b border-border/60 bg-background/80 backdrop-blur-xl">
            <div className="flex min-h-14 items-center gap-2 px-3 sm:px-4">
        {leading}
        {identity}
        {trailing}
      </div>
      <div className="flex flex-wrap items-center gap-x-2 gap-y-1 px-3 pb-2 sm:px-4">
        <div role="tablist" aria-label="Studio view" className="relative flex h-10 min-w-0 flex-1 rounded-full border border-border bg-muted/40 md:max-w-[16rem] md:flex-none md:basis-64">
          <span
            aria-hidden
            className="absolute inset-y-0 left-0 w-1/2 rounded-full border border-[hsl(var(--energy)/0.55)] bg-[hsl(var(--energy)/0.14)]"
            style={{
              transform: `translateX(${view === "build" ? "0%" : "100%"})`,
              transition: `transform 300ms ${EASE}`,
            }}
          />
          {segment("build", "Build", Hammer, "today")}
          {segment("together", "Together", Users, "messages")}
        </div>

        {tabs.length > 0 ? (
          <DropdownMenu>
            <DropdownMenuTrigger asChild>
              <Button variant="outline" className="order-2 h-10 shrink-0 gap-1.5 rounded-full px-3 text-sm max-sm:w-11 max-sm:px-0 md:order-3" aria-label="More of this Studio">
                <MoreHorizontal className="h-4 w-4 sm:hidden" aria-hidden />
                <span className="hidden sm:inline">More</span>
                <ChevronDown className="h-3.5 w-3.5 text-muted-foreground max-sm:hidden" aria-hidden />
              </Button>
            </DropdownMenuTrigger>
            <DropdownMenuContent align="end" className="max-h-[70vh] w-56 overflow-y-auto">
              <DropdownMenuLabel className="text-[10px] uppercase tracking-wider text-muted-foreground">More in this Studio</DropdownMenuLabel>
              <DropdownMenuSeparator />
              {tabs.map((id) => {
                const m = TAB_META[id];
                if (!m) return null;
                const ItemIcon = m.icon;
                const n = count(id);
                return (
                  <DropdownMenuItem key={id} onClick={() => onTabChange(id)} className={cn("min-h-11", activeTab === id && "bg-accent text-accent-foreground")}>
                    <ItemIcon className="mr-2 h-4 w-4 text-muted-foreground" aria-hidden />
                    <span className="flex-1">{getTabLabel(id, ws)}</span>
                    {n !== undefined && n > 0 ? (
                      <span className="ml-2 flex h-4 min-w-[18px] items-center justify-center rounded-full bg-primary px-1 text-[9px] font-bold text-primary-foreground">{n > 99 ? "99+" : n}</span>
                    ) : null}
                  </DropdownMenuItem>
                );
              })}
            </DropdownMenuContent>
          </DropdownMenu>
        ) : null}

        {invite ? <div className="order-3 shrink-0 md:order-4">{invite}</div> : null}
        {/* The sections of the active view: one tap each, scrolling sideways on a phone. */}
      <nav aria-label={view === "build" ? "Build sections" : "Together sections"} className="order-last flex w-full min-w-0 gap-1.5 overflow-x-auto [scrollbar-width:none] md:order-2 md:w-auto md:flex-1 [&::-webkit-scrollbar]:hidden">
        {VIEW_SECTIONS[view].map((sec) => {
          const on = activeTab === sec.id;
          const n = sec.id === "tasks" ? taskCount : sec.id === "messages" ? messageCount : undefined;
          return (
            <button
              key={sec.id}
              type="button"
              aria-current={on ? "page" : undefined}
              onClick={() => onTabChange(sec.id)}
              className={cn(
                "relative inline-flex h-10 shrink-0 items-center gap-1.5 rounded-full px-3.5 text-[13px] font-semibold transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[hsl(var(--energy)/0.6)]",
                on ? "bg-[hsl(var(--energy)/0.14)] text-foreground" : "text-muted-foreground hover:text-foreground",
              )}
            >
              {sec.label}
              {n !== undefined && n > 0 ? <span className="flex h-4 min-w-[16px] items-center justify-center rounded-full bg-primary px-1 text-[9px] font-bold text-primary-foreground">{n > 99 ? "99+" : n}</span> : null}
              {on ? <span aria-hidden className="absolute inset-x-3 -bottom-px h-0.5 rounded-full bg-[hsl(var(--energy))]" /> : null}
            </button>
          );
        })}
      </nav>
      </div>
    </header>
  );
}

export default StudioProjectBar;
