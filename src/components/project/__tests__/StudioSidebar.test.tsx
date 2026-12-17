import { fireEvent, render, screen, within } from "@testing-library/react";
import { beforeEach, describe, expect, it, vi } from "vitest";

import { StudioSidebar } from "../StudioSidebar";

const setup = (activeTab = "today") => {
  const onTabChange = vi.fn();
  const view = render(<StudioSidebar activeTab={activeTab} onTabChange={onTabChange} workspaceType="general" dealType="paid" taskCount={3} messageCount={0} />);
  return { onTabChange, ...view };
};

describe("the Studio sidebar", () => {
  beforeEach(() => window.localStorage.clear());

  it("opens any section in one click, with the same tab ids the header used", () => {
    const { onTabChange } = setup();
    const nav = screen.getByRole("navigation", { name: "Studio sections" });
    fireEvent.click(within(nav).getByRole("button", { name: /^Chat$/ }));
    fireEvent.click(within(nav).getByRole("button", { name: /^Brief$/ }));
    expect(onTabChange.mock.calls.map((c) => c[0])).toEqual(["messages", "brief"]);
  });

  it("marks the open section with a solid surface and aria-current, not an underline", () => {
    setup("tasks");
    const current = screen.getByRole("button", { current: "page" });
    expect(current).toHaveTextContent("Tasks");
    expect(current.className).toContain("bg-muted");
    expect(current.querySelector("[class*='h-0.5']")).toBeNull();
    expect(screen.getAllByRole("button", { current: "page" })).toHaveLength(1);
    expect(current).toHaveTextContent("3");
  });

  it("collapses to icons that keep their names, expands again, and remembers the choice", () => {
    const first = setup();
    fireEvent.click(screen.getByRole("button", { name: "Collapse the Studio sidebar" }));
    expect(first.container.querySelector("aside")).toHaveAttribute("data-collapsed", "true");
    expect(screen.getByRole("button", { name: "Overview" })).toHaveAttribute("title", "Overview");
    expect(window.localStorage.getItem("kretopia:studio-sidebar")).toBe("collapsed");
    first.unmount();

    const again = setup();
    expect(again.container.querySelector("aside")).toHaveAttribute("data-collapsed", "true");
    fireEvent.click(screen.getByRole("button", { name: "Expand the Studio sidebar" }));
    expect(again.container.querySelector("aside")).toHaveAttribute("data-collapsed", "false");
    expect(screen.getByRole("button", { name: "Collapse the Studio sidebar" })).toHaveAttribute("aria-expanded", "true");
  });

  it("keeps every other tool one disclosure away, open when the section in view is one of them", () => {
    setup();
    const more = screen.getByRole("button", { name: /More tools/ });
    expect(more).toHaveAttribute("aria-expanded", "false");
    fireEvent.click(more);
    expect(more).toHaveAttribute("aria-expanded", "true");
    expect(screen.getByRole("button", { name: /^Finance$/ })).toBeInTheDocument();
  });
});
