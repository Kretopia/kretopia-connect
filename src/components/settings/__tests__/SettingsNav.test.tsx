import { describe, expect, it, vi } from "vitest";
import { fireEvent, render, screen } from "@testing-library/react";
import { Palette, User } from "lucide-react";

import { SettingsNav } from "../SettingsNav";
import { SettingsShell } from "../SettingsShell";

const domains = [
  { id: "account", label: "Account", icon: User },
  { id: "preferences", label: "Preferences", icon: Palette },
];

describe("SettingsNav", () => {
  it("is a branded card: the official K mark and a gradient Settings title over one card per section", () => {
    const { container } = render(<SettingsNav domains={domains} active="account" onSelect={vi.fn()} />);
    const nav = screen.getByRole("navigation", { name: "Settings sections" });
    expect(nav.className).toMatch(/rounded-3xl/);
    expect(nav.className).toMatch(/bg-card/);
    expect(screen.getByText("Settings").className).toContain("k-gradient-text");
    // the K mark is the official asset and decorative here (the title carries the name)
    expect(container.querySelector("[aria-hidden='true'] img")).toBeTruthy();
  });

  it("marks the active card (outline + current page) and keeps the others quiet", () => {
    render(<SettingsNav domains={domains} active="account" onSelect={vi.fn()} />);
    const active = screen.getByRole("button", { name: "Account" });
    expect(active).toHaveAttribute("aria-current", "page");
    expect(active.className).toContain("var(--k-text-gradient)");
    const other = screen.getByRole("button", { name: "Preferences" });
    expect(other).not.toHaveAttribute("aria-current");
    expect(other.className).not.toContain("var(--k-text-gradient)");
  });

  it("lines every card up: equal tracks on a phone, one sticky column from md, nothing scrolls sideways", () => {
    render(<SettingsNav domains={domains} active="account" onSelect={vi.fn()} />);
    const nav = screen.getByRole("navigation", { name: "Settings sections" });
    const list = nav.querySelector("ul") as HTMLElement;
    expect(list.className).toContain("grid-cols-2");
    expect(list.className).toContain("md:grid-cols-1");
    expect(nav.className).toContain("md:sticky");
    expect(nav.className).not.toContain("overflow-x-auto");
    const buttons = screen.getAllByRole("button");
    // the same tracks on every card => icon, label and chevron columns align down the sidebar
    const tracks = new Set(buttons.map((b) => b.className.match(/grid-cols-\[[^\]]+\]/g)?.join(" ")));
    expect(tracks.size).toBe(1);
    const heights = new Set(buttons.map((b) => b.className.match(/min-h-\d+/g)?.join(" ")));
    expect(heights.size).toBe(1);
  });

  it("keeps touch targets at least 48 px (min-h-14 = 56 px) on a phone", () => {
    render(<SettingsNav domains={domains} active="account" onSelect={vi.fn()} />);
    for (const button of screen.getAllByRole("button")) expect(button.className).toContain("min-h-14");
  });

  it("shows a hint line and a chevron only from md up, and only when a hint exists", () => {
    render(<SettingsNav domains={[{ ...domains[0], hint: "Type, security" }, domains[1]]} active="account" onSelect={vi.fn()} />);
    const hint = screen.getByText("Type, security");
    expect(hint.className).toContain("hidden");
    expect(hint.className).toContain("md:block");
    expect(screen.queryByText("Preferences")?.parentElement?.querySelectorAll("span.hidden").length).toBe(0);
    // the name stays the section's name; the hint is its description
    expect(screen.getByRole("button", { name: "Account" })).toHaveAccessibleDescription("Type, security");
  });

  it("selects a section on click", () => {
    const onSelect = vi.fn();
    render(<SettingsNav domains={domains} active="account" onSelect={onSelect} />);
    fireEvent.click(screen.getByRole("button", { name: "Preferences" }));
    expect(onSelect).toHaveBeenCalledWith("preferences");
  });
});

describe("SettingsShell cards", () => {
  it("puts every card on one inset hairline surface, on the page and in the drawer", () => {
    for (const embedded of [false, true]) {
      const { container, unmount } = render(
        <SettingsShell domains={domains} active="account" onSelect={vi.fn()} embedded={embedded}>
          <section>Card</section>
        </SettingsShell>,
      );
      const column = screen.getByText("Card").parentElement as HTMLElement;
      expect(column.className).toContain("[&>*]:rounded-2xl");
      expect(column.className).toContain("[&>*]:bg-background/40");
      expect(column.className).toContain("[&_h3]:text-lg");
      expect(column.className).toContain("max-sm:[&_.p-6]:px-4");
      expect(container).toBeTruthy();
      unmount();
    }
  });
});
