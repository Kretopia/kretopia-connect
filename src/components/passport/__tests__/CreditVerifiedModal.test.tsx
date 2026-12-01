import { describe, expect, it, vi } from "vitest";
import { fireEvent, render, screen } from "@testing-library/react";

vi.mock("react-dom-confetti", () => ({ default: () => null }));
vi.mock("@/components/brand/KretoScene", () => ({ KretoScene: () => null }));

import { CreditVerifiedModal } from "../CreditVerifiedModal";

describe("CreditVerifiedModal", () => {
  it("shows nothing without a reward", () => {
    render(<CreditVerifiedModal reward={null} onClose={() => {}} />);
    expect(screen.queryByRole("dialog")).toBeNull();
  });

  it("names the credit, its new status, the points and the total", () => {
    const onClose = vi.fn();
    render(<CreditVerifiedModal reward={{ creditId: "c1", creditName: "Static Bloom", status: "verified", points: 50 }} totalXp={1250} onClose={onClose} />);
    expect(screen.getByRole("dialog")).toBeInTheDocument();
    expect(screen.getByText("Static Bloom")).toBeInTheDocument();
    expect(screen.getByText("Verified")).toBeInTheDocument();
    expect(screen.getByLabelText("50 points earned")).toHaveTextContent("+50 pts");
    expect(screen.getByText(/1,250 points/)).toBeInTheDocument();
    fireEvent.click(screen.getByRole("button", { name: "Keep building" }));
    expect(onClose).toHaveBeenCalled();
  });

  it("says co-signed for a co-signed credit, without claiming more", () => {
    render(<CreditVerifiedModal reward={{ creditId: "c2", creditName: "Salt Road", status: "peer", points: 25 }} onClose={() => {}} />);
    expect(screen.getByText(/Credit co-signed/i)).toBeInTheDocument();
    expect(screen.getByLabelText("25 points earned")).toBeInTheDocument();
  });
});
