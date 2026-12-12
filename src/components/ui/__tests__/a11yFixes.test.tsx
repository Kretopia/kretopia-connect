import { render, screen } from "@testing-library/react";
import { LayoutGrid } from "lucide-react";
import { describe, expect, it } from "vitest";

import { FeatureSectionNav } from "@/components/features/FeatureSectionNav";
import { ScoutFieldCarousel } from "@/components/scout/ScoutFieldCarousel";
import { Progress } from "@/components/ui/progress";

describe("accessibility fixes found by an axe pass", () => {
  it("section switchers do not point aria-controls at a panel that does not exist", () => {
    render(<FeatureSectionNav label="Sections" value="a" onChange={() => {}} items={[{ id: "a", label: "A", icon: LayoutGrid }, { id: "b", label: "B", icon: LayoutGrid }]} />);
    for (const tab of screen.getAllByRole("tab")) expect(tab).not.toHaveAttribute("aria-controls");
    expect(screen.getByRole("tab", { name: "A" })).toHaveAttribute("aria-selected", "true");
  });

  it("a Progress bar reports its value to assistive technology", () => {
    render(<Progress value={50} aria-label="Step 1 of 2" />);
    const bar = screen.getByRole("progressbar", { name: "Step 1 of 2" });
    expect(bar).toHaveAttribute("aria-valuenow", "50");
  });

  it("a rail is a named list, so its cards are list items inside a list", () => {
    render(<ScoutFieldCarousel label="Photography"><li>One</li><li>Two</li></ScoutFieldCarousel>);
    const list = screen.getByRole("list", { name: "Photography" });
    expect(list.querySelectorAll(":scope > li")).toHaveLength(2);
  });
});
