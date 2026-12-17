import { fireEvent, render, screen, waitFor, within } from "@testing-library/react";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { MemoryRouter } from "react-router-dom";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";

/**
 * Scout's results say what they can prove and nothing else: no fit percentage,
 * no "strongest match", no floating pay advice, and no date frozen into the
 * stored sentence. What Scout matched stays, as evidence; the source and the
 * age are computed now, from the gig's own fields.
 */

vi.mock("@/hooks/useAuth", () => ({ useAuth: () => ({ user: { id: "u1" } }) }));
vi.mock("@/hooks/useReducedMotion", () => ({ useReducedMotion: () => true }));
vi.mock("@/hooks/use-toast", () => ({ useToast: () => ({ toast: vi.fn() }) }));
vi.mock("../ScoutPreferencesDialog", () => ({ ScoutPreferencesDialog: () => null }));

const hoursAgo = (h: number) => new Date(Date.now() - h * 3_600_000).toISOString();

const gigRows = [
  {
    id: "g1", source: "gigboard", source_name: "Remote OK", source_url: "https://remoteok.com/remote-jobs/motion-designer-nord-12345",
    title: "Motion Designer", company: "Nord", location: "Remote", remote: true, description: "Make things move.",
    full_description: "Make things move.", image_url: null, compensation: "$60k / year", contact_email: null,
    apply_url: "https://remoteok.com/remote-jobs/motion-designer-nord-12345", fit_score: 88,
    fit_reason: "Matches your “motion design” · Remote · posted yesterday · $60k / year.",
    scouted_at: hoursAgo(5), posted_at: null, details_fetched_at: null,
  },
  {
    id: "g2", source: "web", source_name: "Studio Board", source_url: "https://studio.example/jobs/video-editor-sud-2",
    title: "Video Editor", company: "Sud", location: "Lyon", remote: false, description: "Cut films.",
    full_description: "Cut films.", image_url: null, compensation: null, contact_email: null,
    apply_url: null, fit_score: 71,
    fit_reason: "Wants an editor who has cut brand films · Posted 2 days ago",
    scouted_at: hoursAgo(30), posted_at: hoursAgo(48), details_fetched_at: null,
  },
];

// What this person did with gigs; each test sets it, and it is empty by default.
let actionRows: { scouted_gig_id: string; action: string; outcome: string | null }[] = [];

function builder(table: string) {
  let wantsDismissed = false;
  const q: Record<string, unknown> = {};
  for (const m of ["select", "gt", "order", "limit", "range", "in", "maybeSingle", "update", "upsert"]) q[m] = () => q;
  q.eq = (col: string, val: unknown) => {
    if (col === "action" && val === "dismissed") wantsDismissed = true;
    return q;
  };
  q.then = (res: (v: unknown) => unknown, rej?: (e: unknown) => unknown) => {
    const data =
      table === "scouted_gigs" ? gigRows
      : table === "scout_preferences" ? { last_run_at: hoursAgo(0.05) }
      : table === "scouted_gig_actions" ? (wantsDismissed ? actionRows.filter((a) => a.action === "dismissed") : actionRows)
      // The Passport these gigs are matched against today.
      : table === "profiles" ? { role: "Motion Designer", sub_roles: ["Video Editor"], professional_skills: ["Motion Design", "After Effects"], passion_skills: [], location: "Lyon, France", bio: "" }
      : [];
    return Promise.resolve({ data, error: null }).then(res, rej);
  };
  return q;
}

vi.mock("@/integrations/supabase/client", () => ({
  supabase: {
    from: (table: string) => builder(table),
    functions: { invoke: vi.fn(async () => ({ data: { skipped: "throttled" }, error: null })) },
  },
}));

import { ScoutedGigsSection } from "../ScoutedGigsSection";

beforeEach(() => {
  actionRows = [];
});

const renderSection = (props: { scanSurface?: "inline" | "wrapped" } = {}) => {
  const client = new QueryClient({ defaultOptions: { queries: { retry: false } } });
  return render(
    <QueryClientProvider client={client}>
      <MemoryRouter>
        <ScoutedGigsSection {...props} />
      </MemoryRouter>
    </QueryClientProvider>,
  );
};

beforeEach(() => {
  window.matchMedia ??= ((q: string) => ({ matches: false, media: q, addEventListener() {}, removeEventListener() {}, addListener() {}, removeListener() {}, onchange: null, dispatchEvent: () => false })) as typeof window.matchMedia;
});

const GONE = [/% fit/i, /strongest match/i, /why this fits you/i, /spend time on a pitch/i, /posted yesterday/i, /don't state their pay/i];

describe("Scout results", () => {
  it("shows no fit percentage, no superlative, no floating pay advice and no frozen date", async () => {
    renderSection();
    await screen.findAllByText("Motion Designer");
    for (const gone of GONE) expect(screen.queryByText(gone)).not.toBeInTheDocument();
    expect(document.body.textContent ?? "").not.toMatch(/\d+% fit/);
    // the stored sentence's relative date is not shown inside any evidence block
    for (const heading of screen.getAllByText("Your match")) {
      expect(heading.parentElement?.textContent ?? "").not.toMatch(/posted|yesterday|\bago\b/i);
    }
  });

  it("keeps what Scout matched, as evidence", async () => {
    renderSection();
    await screen.findAllByText("Motion Designer");
    expect(screen.getAllByText("Your match").length).toBeGreaterThan(0);
    // Matched again against today's Passport: the field it holds and the evidence for it, not the sentence stored by the scan.
    expect(screen.getAllByText(/In your field, Video & motion: your role, Motion Designer/).length).toBeGreaterThan(0);
    expect(screen.queryByText(/Matches your “motion design” · Remote/)).not.toBeInTheDocument();
  });

  it("explains every gig from the Passport by code: nothing on the list is a model's summary", async () => {
    renderSection();
    await screen.findAllByText("Video Editor");
    expect(screen.queryAllByText(/Summarised from the listing/)).toHaveLength(0);
  });

  it("keeps the source and a live age on the lead card and on the others", async () => {
    renderSection();
    await screen.findAllByText("Motion Designer");
    expect(screen.getAllByText(/via Remote OK/).length).toBeGreaterThan(0);
    expect(screen.getAllByText(/found .*ago/).length).toBeGreaterThan(0); // g1: no posted_at, so "found"
    expect(screen.getAllByText(/posted .*ago/).length).toBeGreaterThan(0); // g2: the board gave a date
  });

  it("keeps the pay filter and its real counts", async () => {
    renderSection();
    await screen.findAllByText("Motion Designer");
    const group = screen.getByRole("group", { name: "Pay filter" });
    expect(within(group).getByRole("button", { name: /All 2/ })).toBeInTheDocument();
    expect(within(group).getByRole("button", { name: /Pay listed 1/ })).toBeInTheDocument();
  });

  it("draws Scan now in its own header by default, and leaves it to the Wrapped surface when told to", async () => {
    const inline = renderSection();
    await screen.findAllByText("Motion Designer");
    expect(screen.getAllByRole("button", { name: "Scan now" })).toHaveLength(1);
    inline.unmount();

    renderSection({ scanSurface: "wrapped" });
    await screen.findAllByText("Motion Designer");
    expect(screen.queryByRole("button", { name: "Scan now" })).not.toBeInTheDocument();
    // Tune stays with the list
    expect(screen.getByTitle("Tune scout preferences")).toBeInTheDocument();
  });

  it("says where a gig stands in the person's own words, and never claims a receipt", async () => {
    actionRows = [
      { scouted_gig_id: "g1", action: "apply_clicked", outcome: null },
      { scouted_gig_id: "g2", action: "applied", outcome: "pending" },
    ];
    renderSection({ scanSurface: "wrapped" });
    await screen.findAllByText("Motion Designer");
    await waitFor(() => expect(screen.getAllByText("Handed off").length).toBeGreaterThan(0));
    expect(screen.getAllByText("Marked applied").length).toBeGreaterThan(0);
    expect(document.body.textContent ?? "").not.toMatch(/submitted|accepted|receipt confirmed|sent to/i);
  });

  it("each card links to its source, one tap away, with a real target size", async () => {
    renderSection({ scanSurface: "wrapped" });
    await screen.findAllByText("Motion Designer");
    // the lead card (Motion Designer) and the carousel card (Video Editor) both have it
    const lead = screen.getByRole("link", { name: "Open source for Motion Designer" });
    expect(lead).toHaveAttribute("href", "https://remoteok.com/remote-jobs/motion-designer-nord-12345");
    expect(lead).toHaveAttribute("target", "_blank");
    const card = screen.getByRole("link", { name: "Open source for Video Editor" });
    expect(card).toHaveAttribute("href", "https://studio.example/jobs/video-editor-sud-2");
    expect(card.className).toContain("h-11");
    for (const name of [/Save Video Editor/, /Dismiss Video Editor/]) {
      expect(screen.getByRole("button", { name }).className).toContain("h-11");
    }
  });

  it("says what the listing did not state, so it is checked before a pitch", async () => {
    renderSection({ scanSurface: "wrapped" });
    await screen.findAllByText("Motion Designer");
    // g1 has no posting date from its board; g2 has one, a place and a company
    const notStated = screen.getAllByText(/Not stated:/).map((el) => el.parentElement?.textContent ?? "");
    expect(notStated.some((t) => /posting date/.test(t))).toBe(true);
  });

  it("draws no coloured halo behind the scouted cards", async () => {
    const { container } = renderSection({ scanSurface: "wrapped" });
    await screen.findAllByText("Motion Designer");
    expect(container.querySelector(".ai-ambient-breathe")).toBeNull();
  });

  it("the brief dialog has the same evidence, the source and no percentage", async () => {
    renderSection();
    const [title] = await screen.findAllByText("Motion Designer");
    fireEvent.click(title);
    const dialog = await screen.findByRole("dialog");
    await waitFor(() => expect(within(dialog).getByText("Matched to your Passport")).toBeInTheDocument());
    // What is met, what is missing and how the score was reached are stated; the score is never a "% fit".
    expect(within(dialog).getByTestId("scout-match-detail")).toHaveTextContent(/In your field, Video & motion/);
    expect(within(dialog).getByText(/How this was scored/)).toBeInTheDocument();
    expect(within(dialog).queryByText(/% fit/)).not.toBeInTheDocument();
    expect(within(dialog).queryByText(/why this fits you/i)).not.toBeInTheDocument();
    expect(within(dialog).getByText(/Verify on Remote OK/)).toBeInTheDocument();
    expect(within(dialog).getByText(/via Remote OK/)).toBeInTheDocument();
  });
});
