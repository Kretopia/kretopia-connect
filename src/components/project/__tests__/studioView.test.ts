import { describe, expect, it } from "vitest";
import { parseDeepLinkTab } from "@/lib/studioNotifications";
import { moreTabsOf, studioViewOf } from "../StudioProjectBar";
import { studioNavGroups, studioSectionLabel } from "../StudioSidebar";

describe("the two Studio views", () => {
  it("puts the crew's tabs under Together and everything else under Build", () => {
    for (const t of ["messages", "schedule", "crew", "call_sheet", "run_of_show", "roll_call"]) expect(studioViewOf(t)).toBe("together");
    for (const t of ["today", "brief", "tasks", "files", "approvals", "snapshot", "finance", "contracts", "notes", "assets"]) expect(studioViewOf(t)).toBe("build");
  });

  it("keeps every deep link: the existing tabs still resolve, and the new Crew tab can be linked to", () => {
    for (const t of ["messages", "tasks", "files", "schedule", "brief", "crew", "snapshot"]) expect(parseDeepLinkTab(t)).toBe(t);
    expect(parseDeepLinkTab("nonsense")).toBeNull();
  });

  it("keeps the More menu to what the two views do not already show", () => {
    const shown = ["today", "brief", "tasks", "files", "approvals", "snapshot", "messages", "schedule", "crew"];
    for (const ws of ["general", "music_project", "event_production"] as const) {
      const more = moreTabsOf(ws, "paid");
      for (const id of shown) expect(more).not.toContain(id);
      expect(new Set(more).size).toBe(more.length);
    }
  });

  it("lists every section once in the sidebar: the work, the people, then the rest", () => {
    for (const ws of ["general", "music_project", "event_production"] as const) {
      const groups = studioNavGroups(ws, "paid");
      expect(groups.slice(0, 2).map((g) => g.id)).toEqual(["build", "together"]);
      expect(groups[0].items.map((i) => i.id)).toEqual(["today", "brief", "tasks", "files", "approvals", "snapshot"]);
      expect(groups[1].items.map((i) => i.id)).toEqual(["messages", "schedule", "crew"]);
      const ids = groups.flatMap((g) => g.items.map((i) => i.id));
      expect(new Set(ids).size).toBe(ids.length);
    }
    expect(studioSectionLabel("messages", "general", "paid")).toBe("Chat");
    expect(studioSectionLabel("today", "general", "paid")).toBe("Overview");
  });
});
