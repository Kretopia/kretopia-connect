import { cleanup, fireEvent, render, screen } from "@testing-library/react";
import { MemoryRouter } from "react-router-dom";
import { afterEach, describe, expect, it, vi } from "vitest";

import { CreatorPassportCard } from "../CreatorPassportCard";
import { MatchProfileCard } from "@/components/swipe/MatchProfileCard";
import { VerificationReportCard } from "@/components/profile/VerificationReportCard";
import type { SwipeProfile } from "@/hooks/useSwipeProfiles";

/** The three people every surface has to tell apart: a tier from one listed credit, an admin approval, confirmed industry work. */
const LISTED = { verification_tier: "verified", id_verified: false };
const APPROVED = { verification_tier: "verified", id_verified: true };
const INDUSTRY = { verification_tier: "industry", id_verified: false };
const person = { user_id: "u1", full_name: "Ava Example", role: "Designer", bio: "", avatar_url: null, cover_image_url: null, location: "Bali", professional_skills: ["UX"] };

afterEach(cleanup);

describe("Browse and Discover cards", () => {
  const draw = (facts: object) => render(<MemoryRouter><CreatorPassportCard profile={{ ...person, ...facts }} onOpen={vi.fn()} /></MemoryRouter>);

  it("does not call a person verified for a listed credit", () => {
    draw(LISTED);
    expect(screen.queryByText(/Verified/)).toBeNull();
  });

  it("shows an approved identity and an industry standing", () => {
    draw(APPROVED);
    expect(screen.getByText("Verified")).toBeInTheDocument();
    cleanup();
    draw(INDUSTRY);
    expect(screen.getByText("Industry Verified")).toBeInTheDocument();
  });
});

describe("Match cards", () => {
  const draw = (facts: object) => {
    render(<MemoryRouter><MatchProfileCard profile={{ ...person, ...facts } as unknown as SwipeProfile} busy={false} onLike={vi.fn()} onPass={vi.fn()} /></MemoryRouter>);
    fireEvent.click(screen.getByRole("button", { name: "View full Passport" }));
  };

  it("says Unverified for a listed credit, on both faces", () => {
    draw(LISTED);
    expect(screen.queryByText(/^Verified$/)).toBeNull();
    expect(screen.getByText("Unverified")).toBeInTheDocument();
  });

  it("says Verified for an approved identity", () => {
    draw(APPROVED);
    expect(screen.getAllByText("Verified").length).toBeGreaterThan(0);
    expect(screen.queryByText("Unverified")).toBeNull();
  });
});

describe("The member's own report", () => {
  it("carries the badge and its date only with an approval", () => {
    const draw = (idVerified: boolean) => render(<VerificationReportCard verificationTier="verified" idVerified={idVerified} verificationScore={40} verifiedAt="2026-01-02T12:00:00Z" />);
    draw(false);
    expect(screen.queryByText("VERIFIED")).toBeNull();
    expect(screen.queryByText(/Verified on/)).toBeNull();
    cleanup();
    draw(true);
    expect(screen.getByText("VERIFIED")).toBeInTheDocument();
    expect(screen.getByText(/Verified on Jan 2, 2026/)).toBeInTheDocument();
  });
});
