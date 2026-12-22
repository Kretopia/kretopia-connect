import { describe, expect, it, vi } from "vitest";
import { fireEvent, render, screen, waitFor, within } from "@testing-library/react";
import { MemoryRouter } from "react-router-dom";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";

import DiscoverPublic from "@/pages/DiscoverPublic";

const results = vi.hoisted(() => vi.fn<(source: string) => unknown[]>(() => []));
vi.mock("@/integrations/supabase/client", () => {
  const read = (source: string) => {
    const chain: unknown = new Proxy({}, {
      get: (_target, prop) => prop === "then"
        ? (resolve: (v: unknown) => void) => resolve({ data: results(source), error: null })
        : () => chain,
    });
    return chain;
  };
  return { supabase: { from: read, rpc: read, channel: read, removeChannel: () => undefined } };
});
vi.mock("@/components/SEO", () => ({ SEO: () => null }));
vi.mock("@/hooks/useAuth", () => ({ useAuth: () => ({ user: null, subscriptionInfo: { subscribed: false, tier: null } }) }));
vi.mock("@/components/public/PublicPageHeader", () => ({
  FeaturePageHeader: ({ eyebrow, title, accentTitle, subtitle, tabs }: { eyebrow: string; title: string; accentTitle: string; subtitle: string; tabs: React.ReactNode }) => (
    <header>
      <span>{eyebrow}</span>
      <h1>{title} {accentTitle}</h1>
      <p>{subtitle}</p>
      {tabs}
    </header>
  ),
}));

const renderPage = () =>
  render(
    <QueryClientProvider client={new QueryClient({ defaultOptions: { queries: { retry: false } } })}>
      <MemoryRouter initialEntries={["/discover-preview"]}>
        <DiscoverPublic />
      </MemoryRouter>
    </QueryClientProvider>,
  );

const href = (name: string | RegExp) => screen.getByRole("link", { name }).getAttribute("href");

describe("the public Discover page", () => {
  it("has the approved headline, search and four numbered sections", async () => {
    renderPage();
    expect(screen.getByRole("heading", { level: 1 })).toHaveTextContent("What are you looking for?");
    expect(screen.getByText("DISCOVER KRETOPIA")).toBeInTheDocument();
    expect(screen.getByRole("combobox")).toHaveAttribute("placeholder", "Search Kretopia...");
    const topics = screen.getAllByRole("radio");
    expect(topics.map((el) => el.dataset.scopePill)).toEqual(["all", "scout", "people", "events", "soundstages"]);
    expect(topics.map((el) => el.textContent)).toEqual(["All", "Opportunities", "People", "Events", "SoundStages"]);
    fireEvent.click(topics[1]);
    expect(screen.getByRole("combobox")).toHaveAccessibleName("Search Opportunities");
    expect(topics[1]).toHaveAttribute("aria-checked", "true");
    const eyebrows = ["I — Opportunities", "II — People", "III — Events", "IV — SoundStages"];
    eyebrows.forEach((text) => expect(screen.getByText(text)).toBeInTheDocument());
    expect(screen.getByRole("heading", { level: 2, name: /Explore open\s*opportunities\./ })).toBeInTheDocument();
    expect(screen.getByRole("heading", { level: 2, name: /Discover who's\s*behind the work\./ })).toBeInTheDocument();
    expect(screen.getByRole("heading", { level: 2, name: /See what's\s*happening\./ })).toBeInTheDocument();
    expect(screen.getByRole("heading", { level: 2, name: /Make connections\s*in real time\./ })).toBeInTheDocument();
    expect(screen.getByRole("heading", { level: 2, name: /Be part of\s*what happens next\./ })).toBeInTheDocument();
    await waitFor(() => expect(screen.queryByLabelText("Loading")).toBeNull());
  });

  it("links every section to its dedicated page, and returns keyboard focus to search", async () => {
    renderPage();
    await waitFor(() => expect(screen.queryByLabelText("Loading")).toBeNull());
    expect(href("View all opportunities")).toBe("/scout?tab=all");
    expect(href("Post an opportunity")).toBe("/post-opportunity");
    expect(href("Explore people")).toBe("/match?tab=browse&view=grid");
    expect(href("Find talent")).toBe("/talent-finder");
    expect(href("View all events")).toBe("/events");
    expect(href("Host an event")).toBe("/events/manage");
    expect(screen.getByText("Sign in to host an event.")).toBeInTheDocument();
    expect(href("Explore SoundStages")).toBe("/stages");
    expect(href("Join Kretopia")).toBe("/auth?tab=signup");
    expect(href("Keep exploring")).toBe("/discover-preview#discover-search");
    const search = screen.getByRole("combobox");
    const scroll = vi.fn();
    document.getElementById("discover-search")!.scrollIntoView = scroll;
    fireEvent.click(screen.getByRole("link", { name: "Keep exploring" }));
    expect(scroll).toHaveBeenCalledWith({ block: "center" });
    expect(search).toHaveFocus();
  });

  it("says so when a public list is empty, and never lists or simulates live sessions", async () => {
    renderPage();
    const status = await screen.findByText("There are no open opportunities to show right now.");
    expect(status).toHaveAttribute("role", "status");
    expect(screen.getByText("There are no public Creative Passports to show right now.")).toBeInTheDocument();
    expect(screen.getByText("There are no public events to show right now.")).toBeInTheDocument();
    const stages = screen.getByRole("region", { name: /Make connections\s*in real time\./ });
    for (const name of ["Live Rooms", "Speed Sessions", "Auditions"]) {
      expect(within(stages).getByText(name)).toBeInTheDocument();
    }
    expect(within(stages).queryByRole("status")).toBeNull();
    expect(within(stages).queryByRole("article")).toBeNull();
  });

  it("uses organiser artwork only for eligible public events", async () => {
    const event = { category: "film", created_by: "host", status: "upcoming", start_time: "2099-01-01T12:00:00Z" };
    results.mockImplementation((source) => source === "creative_jams" ? [
      { ...event, id: "past", title: "Past screening", start_time: "2000-01-01T12:00:00Z" },
      { ...event, id: "demo", title: "[DEMO] Screening" },
      { ...event, id: "next", title: "Upcoming screening", cover_image_url: "/poster.jpg" },
    ] : []);
    try {
      renderPage();
      const section = within(screen.getByRole("region", { name: /See what's\s*happening/ }));
      const cards = await section.findAllByRole("listitem");
      expect(cards).toHaveLength(1);
      expect(cards[0]).toHaveTextContent("Upcoming screening");
      expect(cards[0].querySelector('img[src="/poster.jpg"]')).toBeInTheDocument();
    } finally {
      results.mockReset();
    }
  });

  it("excludes marked fixtures and expired listings, then shows at most four current opportunities", async () => {
    results.mockImplementation((source) => source === "opportunities" ? [
      { id: "fixture", title: "[TEST] Placeholder" },
      { id: "expired", title: "Past listing", application_deadline: "2000-01-01" },
      ...Array.from({ length: 5 }, (_, i) => ({ id: String(i), title: `Open listing ${i}`, scouted_by: i === 0 ? "curator" : null, image_url: i === 0 ? "/artwork.jpg" : null })),
    ] : []);
    try {
      renderPage();
      const section = within(screen.getByRole("region", { name: /Explore open\s*opportunities/ }));
      expect(await section.findAllByRole("listitem")).toHaveLength(4);
      expect(section.queryByText(/Placeholder|Past listing|Open listing 4/)).toBeNull();
      const artwork = section.getAllByRole("listitem")[0].querySelector('img[src="/artwork.jpg"]');
      expect(artwork).toBeInTheDocument();
      fireEvent.error(artwork!);
      expect(artwork).not.toBeInTheDocument();
      expect(section.getAllByRole("link", { name: "View gig" }).map((link) => link.getAttribute("href")))
        .toEqual([0, 1, 2, 3].map((id) => `/opportunity/${id}`));
    } finally {
      results.mockReset();
    }
  });
});
