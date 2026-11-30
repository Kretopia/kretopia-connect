import { fireEvent, render, screen } from "@testing-library/react";
import { describe, expect, it, vi } from "vitest";

vi.mock("@/components/brand/KretoScene", () => ({ KretoScene: () => <span aria-hidden /> }));
vi.mock("@/hooks/useReducedMotion", () => ({ useReducedMotion: () => false }));
import { TierCarousel3D, TIER_SCENE } from "../TierCarousel3D";
import { getAllNetworkTiers } from "@/lib/referralEngine";

const tiers = getAllNetworkTiers().filter((t) => t.tier !== "none");

describe("TierCarousel3D", () => {
  it("presents the six ranks with their thresholds and real perks, each with a Kreto scene", () => {
    render(<TierCarousel3D tiers={tiers} currentTier="none" nextTier="spark" invites={0} />);
    expect(tiers.map((t) => t.label)).toEqual(["Spark", "Connector", "Catalyst", "Networker", "Mogul", "Icon"]);
    for (const t of tiers) {
      expect(screen.getByLabelText(`${t.label}, ${t.minReferrals} or more invites`, { exact: false })).toBeInTheDocument();
      expect(TIER_SCENE[t.tier as keyof typeof TIER_SCENE]).toBeTruthy();
    }
    expect(screen.getAllByText("+50 Status Points").length).toBeGreaterThan(0);
    expect(screen.getAllByText("Lifetime free Pro").length).toBeGreaterThan(0);
  });

  it("opens on the member's rank and turns with the arrows and the keyboard", () => {
    render(<TierCarousel3D tiers={tiers} currentTier="catalyst" nextTier="networker" invites={21} />);
    const live = () => document.querySelector("[aria-live='polite']")?.textContent;
    expect(live()).toBe("Rank 3 of 6: Catalyst");
    fireEvent.click(screen.getByRole("button", { name: "Next rank" }));
    expect(live()).toBe("Rank 4 of 6: Networker");
    fireEvent.keyDown(screen.getByRole("group", { name: "Circle ranks" }).querySelector("[tabindex='0']") as Element, { key: "ArrowLeft" });
    expect(live()).toBe("Rank 3 of 6: Catalyst");
    fireEvent.click(screen.getByRole("button", { name: "Show Icon" }));
    expect(live()).toBe("Rank 6 of 6: Icon");
  });

  it("marks what is reached, current and next", () => {
    render(<TierCarousel3D tiers={tiers} currentTier="connector" nextTier="catalyst" invites={9} />);
    expect(screen.getByText("Your rank")).toBeInTheDocument();
    expect(screen.getByText("Unlocked")).toBeInTheDocument(); // Spark
    expect(screen.getByText("11 to go")).toBeInTheDocument(); // Catalyst at 20
  });
});
