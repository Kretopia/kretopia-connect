import { useEffect, useState } from "react";
import { Camera, ChevronDown, ChevronsLeft, ChevronsRight, MoreHorizontal, Users, type LucideIcon } from "lucide-react";

import { getTabLabel, resolveTabs, TAB_META, type DealType, type DeskTabKey, type WorkspaceType } from "@/lib/workspaceConfigs";
import { cn } from "@/lib/utils";

/** The tabs that are about the crew; everything else is the work. */
const TOGETHER_TABS: readonly string[] = ["messages", "schedule", "crew", "call_sheet", "run_of_show", "roll_call"];

/** The sections of a Studio, in the order a project moves through them. Each one is an existing tab; Crew gathers the people sections. */
const VIEW_SECTIONS = {
  build: [{ id: "today", label: "Overview" }, { id: "brief", label: "Brief" }, { id: "tasks", label: "Tasks" }, { id: "files", label: "Files" }, { id: "approvals", label: "Approvals" }, { id: "snapshot", label: "Snapshot" }],
  together: [{ id: "messages", label: "Chat" }, { id: "schedule", label: "Schedule" }, { id: "crew", label: "Crew" }],
} as const;

/** Every tab the two groups already show; "More tools" holds only the rest, so nothing appears twice. */
const SECTION_IDS: ReadonlySet<string> = new Set(["crew", ...VIEW_SECTIONS.build.map((x) => x.id), ...VIEW_SECTIONS.together.map((x) => x.id)]);
/** The tabs that only "More tools" holds: every tab of this workspace the two groups do not already show. */
export const moreTabsOf = (ws: WorkspaceType, deal: DealType): DeskTabKey[] => resolveTabs(ws, deal).filter((id) => !SECTION_IDS.has(id));
export const studioViewOf = (tab: string): "build" | "together" => (TOGETHER_TABS.includes(tab) ? "together" : "build");

/** Sections that are not workspace tabs of their own have no entry in TAB_META. */
const EXTRA_ICON: Record<string, LucideIcon> = { crew: Users, snapshot: Camera };
const iconOf = (id: string): LucideIcon => (TAB_META as Record<string, { icon: LucideIcon } | undefined>)[id]?.icon ?? EXTRA_ICON[id] ?? MoreHorizontal;

export interface StudioNavItem { id: string; label: string; icon: LucideIcon }
export interface StudioNavGroup { id: "build" | "together" | "more"; label: string; hint: string; items: StudioNavItem[] }

/** The whole navigation of one Studio: the work, the people, and every other tool of this kind of project. One list, one place. */
export function studioNavGroups(ws: WorkspaceType, deal: DealType): StudioNavGroup[] {
  const item = (s: { id: string; label: string }): StudioNavItem => ({ id: s.id, label: s.id === "tasks" ? getTabLabel("tasks", ws) : s.label, icon: iconOf(s.id) });
  const more = moreTabsOf(ws, deal).filter((id) => TAB_META[id]).map((id) => ({ id, label: getTabLabel(id, ws), icon: TAB_META[id].icon }));
  return [
    { id: "build", label: "Build", hint: "The work", items: VIEW_SECTIONS.build.map(item) },
    { id: "together", label: "Together", hint: "The people", items: VIEW_SECTIONS.together.map(item) },
    ...(more.length ? [{ id: "more" as const, label: "More tools", hint: "Everything else", items: more }] : []),
  ];
}

/** The label of whichever section is open, for the phone's one-line switcher. */
export function studioSectionLabel(tab: string, ws: WorkspaceType, deal: DealType): string {
  for (const g of studioNavGroups(ws, deal)) for (const i of g.items) if (i.id === tab) return i.label;
  return "Overview";
}

const STORAGE_KEY = "kretopia:studio-sidebar";

export interface StudioSidebarProps {
  activeTab: string;
  onTabChange: (tab: string) => void;
  workspaceType?: WorkspaceType | null;
  dealType?: DealType | null;
  taskCount?: number;
  messageCount?: number;
  /** "rail" is the desktop sidebar (it collapses to icons); "drawer" is the same list, always open, inside the phone's sheet. */
  variant?: "rail" | "drawer";
  className?: string;
}

/**
 * The Studio's navigation, on the left: Build (the work), Together (the people) and More tools, as one list.
 *
 * It replaces the header's Build / Together switch, its row of section pills and its More menu. Those were three controls for one
 * job, and reaching Chat took two taps (Together, then Chat); every section is now one tap from anywhere. The section that is open
 * has a solid surface and bold ink: no underline, no gradient. Collapsed, the rail keeps the icons, each with its name for a pointer
 * and for assistive technology, and remembers the choice on this device.
 *
 * Nothing about what a section does changes: each item sets the same tab id the header used to set.
 */
export function StudioSidebar({ activeTab, onTabChange, workspaceType, dealType, taskCount, messageCount, variant = "rail", className }: StudioSidebarProps) {
  const ws = (workspaceType ?? "general") as WorkspaceType;
  const deal = (dealType ?? "paid") as DealType;
  const groups = studioNavGroups(ws, deal);
  const rail = variant === "rail";

  const [collapsedPref, setCollapsed] = useState<boolean>(() => {
    try {
      return typeof window !== "undefined" && window.localStorage.getItem(STORAGE_KEY) === "collapsed";
    } catch {
      return false;
    }
  });
  const collapsed = rail && collapsedPref;
  const toggle = () => {
    setCollapsed((was) => {
      const next = !was;
      try {
        window.localStorage.setItem(STORAGE_KEY, next ? "collapsed" : "open");
      } catch {
        /* private mode: the choice lasts for this visit */
      }
      return next;
    });
  };

  const inMore = groups.find((g) => g.id === "more")?.items.some((i) => i.id === activeTab) ?? false;
  const [moreOpen, setMoreOpen] = useState(inMore);
  useEffect(() => {
    if (inMore) setMoreOpen(true);
  }, [inMore]);

  const count = (id: string) => (id === "tasks" ? taskCount : id === "messages" ? messageCount : undefined);

  const link = (item: StudioNavItem) => {
    const on = activeTab === item.id;
    const n = count(item.id);
    const Icon = item.icon;
    return (
      <li key={item.id}>
        <button
          type="button"
          aria-current={on ? "page" : undefined}
          aria-label={collapsed ? item.label : undefined}
          title={collapsed ? item.label : undefined}
          onClick={() => onTabChange(item.id)}
          className={cn(
            "group relative flex h-11 w-full items-center gap-2.5 rounded-lg text-[13px] transition-colors duration-150 md:h-10",
            "focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring",
            collapsed ? "justify-center px-0" : "px-2.5 text-left",
            on ? "bg-muted font-semibold text-foreground" : "font-medium text-muted-foreground hover:bg-muted/60 hover:text-foreground",
          )}
        >
          <Icon className="h-4 w-4 shrink-0" aria-hidden />
          {collapsed ? null : <span className="min-w-0 flex-1 truncate">{item.label}</span>}
          {n !== undefined && n > 0 ? (
            collapsed
              ? <span aria-hidden className="absolute right-2 top-2 h-1.5 w-1.5 rounded-full bg-foreground" />
              : <span className="flex h-[18px] min-w-[18px] items-center justify-center rounded-full border border-border bg-background px-1 text-[10px] font-bold tabular-nums text-foreground">{n > 99 ? "99+" : n}</span>
          ) : null}
        </button>
      </li>
    );
  };

  return (
    <aside
      data-collapsed={collapsed ? "true" : "false"}
      className={cn(
        "flex min-h-0 shrink-0 flex-col",
        rail && "border-r border-border bg-card/50 transition-[width] duration-200 ease-out motion-reduce:transition-none",
        rail && (collapsed ? "w-14" : "w-56"),
        className,
      )}
    >
      <nav aria-label="Studio sections" className={cn("min-h-0 flex-1 overflow-y-auto overscroll-contain py-3", collapsed ? "px-2" : "px-2.5")}>
        {groups.map((group, index) => {
          const isMore = group.id === "more";
          const open = !isMore || moreOpen;
          return (
            <section key={group.id} aria-label={group.label} className={cn(index > 0 && (collapsed ? "mt-2 border-t border-border pt-2" : "mt-4"))}>
              {collapsed ? null : isMore ? (
                <button
                  type="button"
                  aria-expanded={moreOpen}
                  onClick={() => setMoreOpen((o) => !o)}
                  className="mb-1 flex h-8 w-full items-center justify-between rounded-md px-2.5 text-[10px] font-bold uppercase tracking-[0.16em] text-muted-foreground transition-colors hover:text-foreground focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
                >
                  {group.label}
                  <ChevronDown className={cn("h-3.5 w-3.5 transition-transform duration-200", moreOpen && "rotate-180")} aria-hidden />
                </button>
              ) : (
                <p className="mb-1 flex items-baseline justify-between px-2.5 text-[10px] font-bold uppercase tracking-[0.16em] text-muted-foreground">
                  {group.label}<span className="font-medium normal-case tracking-normal text-muted-foreground/70">{group.hint}</span>
                </p>
              )}
              {collapsed && isMore ? (
                <button
                  type="button"
                  aria-label="More tools"
                  title="More tools"
                  aria-current={inMore ? "page" : undefined}
                  onClick={() => { toggle(); setMoreOpen(true); }}
                  className={cn("flex h-10 w-full items-center justify-center rounded-lg transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring", inMore ? "bg-muted text-foreground" : "text-muted-foreground hover:bg-muted/60 hover:text-foreground")}
                >
                  <MoreHorizontal className="h-4 w-4" aria-hidden />
                </button>
              ) : open ? (
                <ul className="space-y-0.5">{group.items.map(link)}</ul>
              ) : null}
            </section>
          );
        })}
      </nav>
      {rail ? (
        <div className={cn("border-t border-border py-2", collapsed ? "px-2" : "px-2.5")}>
          <button
            type="button"
            onClick={toggle}
            aria-expanded={!collapsed}
            aria-label={collapsed ? "Expand the Studio sidebar" : "Collapse the Studio sidebar"}
            title={collapsed ? "Expand" : "Collapse"}
            className={cn(
              "flex h-10 w-full items-center gap-2.5 rounded-lg text-[13px] font-medium text-muted-foreground transition-colors hover:bg-muted/60 hover:text-foreground focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring",
              collapsed ? "justify-center" : "px-2.5",
            )}
          >
            {collapsed ? <ChevronsRight className="h-4 w-4" aria-hidden /> : <><ChevronsLeft className="h-4 w-4" aria-hidden /><span>Collapse</span></>}
          </button>
        </div>
      ) : null}
    </aside>
  );
}

export default StudioSidebar;
