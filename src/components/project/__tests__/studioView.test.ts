import { describe, expect, it } from "vitest";
import { parseDeepLinkTab } from "@/lib/studioNotifications";
import { studioViewOf } from "../StudioProjectBar";

describe("the two Studio views", () => {
  it("puts the crew's tabs under Together and everything else under Build", () => {
    for (const t of ["messages", "schedule", "crew", "call_sheet", "run_of_show", "roll_call"]) expect(studioViewOf(t)).toBe("together");
    for (const t of ["today", "brief", "tasks", "files", "approvals", "snapshot", "finance", "contracts", "notes", "assets"]) expect(studioViewOf(t)).toBe("build");
  });

  it("keeps every deep link: the existing tabs still resolve, and the new Crew tab can be linked to", () => {
    for (const t of ["messages", "tasks", "files", "schedule", "brief", "crew", "snapshot"]) expect(parseDeepLinkTab(t)).toBe(t);
    expect(parseDeepLinkTab("nonsense")).toBeNull();
  });
});
