import { fireEvent, render, screen } from "@testing-library/react";
import { describe, expect, it } from "vitest";

import { ScoutedGigsByCraft } from "../ScoutedGigsByCraft";
import type { ScoutedGig } from "../scout.types";

const gig = (id: string, title: string, fit: number): ScoutedGig => ({
  id, source: "web", source_name: "Backstage", source_url: `https://backstage.com/c/${id}`, title, company: null, location: null, remote: false,
  description: null, full_description: null, image_url: null, compensation: null, contact_email: null, apply_url: null, fit_score: fit,
  fit_reason: null, scouted_at: "2026-12-10T00:00:00Z", details_fetched_at: null,
});

describe("ScoutedGigsByCraft", () => {
  it("shows one headed rail per craft with its real count, and mounts only the first cards of a long rail until asked", () => {
    const gigs = [
      ...Array.from({ length: 30 }, (_, i) => gig(`m${i}`, "Fashion model wanted", 90 - i)),
      ...Array.from({ length: 4 }, (_, i) => gig(`t${i}`, "Guest tattoo artist", 60 - i)),
    ];
    render(<ScoutedGigsByCraft gigs={gigs} renderCard={(g) => <span data-testid="card">{g.title}</span>} />);
    expect(screen.getByRole("heading", { name: /Modeling & talent/ })).toHaveTextContent("30");
    expect(screen.getByRole("heading", { name: /Beauty, tattoo & body art/ })).toHaveTextContent("4");
    // 12 of the 30 models + the 4 tattoo gigs (a short rail opens whole)
    expect(screen.getAllByTestId("card")).toHaveLength(16);
    fireEvent.click(screen.getByRole("button", { name: "Show all 30" }));
    expect(screen.getAllByTestId("card")).toHaveLength(34);
    expect(screen.queryByRole("button", { name: /Show all/ })).toBeNull();
  });
});
