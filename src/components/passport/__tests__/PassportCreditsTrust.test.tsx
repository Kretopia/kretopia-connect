import { describe, expect, it, vi } from "vitest";
import { fireEvent, render, screen, within } from "@testing-library/react";
import { MemoryRouter } from "react-router-dom";
import { PassportCreditsTrust } from "../PassportCreditsTrust";

const trust = { total: 12, verified: 4, cosigned: 2, cosignedIsLowerBound: true, pending: 1, unconfirmed: 5, verifiedShare: 33 };
const proof = [
  { id: "a", project: "Static Bloom", role: "DoP", year: 2025, evidence: "verified" as const, basis: "Confirmed by the director" },
  { id: "b", project: "Salt Road", role: "Camera", year: 2024, evidence: "co_signed" as const, basis: "Co-signed by 2" },
  { id: "c", project: "Night Shift", role: "DoP", year: 2023, evidence: "self_claimed" as const, basis: "Self-declared" },
];
const mount = (props: Partial<Parameters<typeof PassportCreditsTrust>[0]> = {}) => render(<MemoryRouter><PassportCreditsTrust trust={trust} proof={proof} isOwner={false} {...props} /></MemoryRouter>);

describe("PassportCreditsTrust", () => {
  it("shows a visitor the credits, the verified and the co-signed, and nothing about what is open", () => {
    mount();
    const region = screen.getByRole("region", { name: /Credits/ });
    const figures = within(within(region).getAllByRole("list")[0]);
    expect(figures.getByText("Verified")).toBeInTheDocument();
    expect(figures.getByText("4")).toBeInTheDocument();
    expect(figures.getByText("2+")).toBeInTheDocument();
    expect(within(region).queryByText("Still open")).toBeNull();
    expect(within(region).queryByRole("link", { name: /Request a Co-Sign/ })).toBeNull();
  });

  it("labels each strong credit with the status it really has; a self-declared one is not dressed up", () => {
    mount();
    expect(screen.getByText("Verified", { selector: "span.rounded-full" })).toBeInTheDocument();
    expect(screen.getByText("Co-signed", { selector: "span.rounded-full" })).toBeInTheDocument();
    expect(screen.getByText("Self-declared", { selector: "span.rounded-full" })).toBeInTheDocument();
  });

  it("opens a credit's project", () => {
    const open = vi.fn();
    mount({ onOpenCredit: open });
    fireEvent.click(screen.getByRole("button", { name: /Static Bloom/ }));
    expect(open).toHaveBeenCalledWith("Static Bloom");
  });

  it("shows the owner what is still open and how to fix it", () => {
    mount({ isOwner: true });
    expect(screen.getByText("Still open")).toBeInTheDocument();
    expect(screen.getByText("6")).toBeInTheDocument();
    expect(screen.getByRole("link", { name: "Request a Co-Sign" })).toHaveAttribute("href", "/credits");
  });

  it("draws nothing for a visitor when there are no credits, and tells the owner why it is empty", () => {
    const empty = { total: 0, verified: 0, cosigned: 0, cosignedIsLowerBound: false, pending: 0, unconfirmed: 0, verifiedShare: null };
    const { container, unmount } = mount({ trust: empty, proof: [] });
    expect(container).toBeEmptyDOMElement();
    unmount();
    mount({ trust: empty, proof: [], isOwner: true });
    expect(screen.getByText(/No credits yet/)).toBeInTheDocument();
  });
});
