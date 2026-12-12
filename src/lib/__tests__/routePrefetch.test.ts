import { describe, expect, it, vi } from "vitest";

// Each page module records that it was requested, so the test can tell which chunk a link warms.
const loaded = vi.hoisted(() => ({ names: [] as string[], warmed: [] as string[] }));
vi.mock("@/pages/Scout", () => { loaded.names.push("Scout"); return { default: () => null }; });
vi.mock("@/pages/Opportunities", () => { loaded.names.push("Opportunities"); return { default: () => null }; });
vi.mock("@/pages/PerksTab", () => { loaded.names.push("PerksTab"); return { default: () => null }; });
vi.mock("@/pages/CreativeCircle", () => { loaded.names.push("CreativeCircle"); return { default: () => null }; });
vi.mock("@/pages/ServiceBookingPage", () => { loaded.names.push("ServiceBookingPage"); return { default: () => null }; });
vi.mock("@/pages/BookingPortalPage", () => { loaded.names.push("BookingPortalPage"); return { default: () => null }; });
vi.mock("@/lib/booking/bookingPublicEndpoint", () => ({ prefetchServices: (handle: string) => { loaded.warmed.push(handle); } }));

import { prefetchRoute } from "../routePrefetch";

const settle = () => new Promise((resolve) => setTimeout(resolve, 0));

describe("route prefetch for the consolidated entry points", () => {
  it("a link to Scout inside Opportunities warms Scout's chunk, not the feed's (the longest prefix wins)", async () => {
    prefetchRoute("/opportunities/scout?tab=all&q=film");
    await settle();
    expect(loaded.names).toEqual(["Scout"]);
  });

  it("a link to the feed still warms the feed", async () => {
    prefetchRoute("/opportunities");
    await settle();
    expect(loaded.names).toEqual(["Scout", "Opportunities"]);
  });

  it("Perks, Creative Circle and the old Founding address warm what they land on", async () => {
    prefetchRoute("/perks");
    await settle();
    expect(loaded.names).toContain("PerksTab");
    prefetchRoute("/founding-member");
    await settle();
    expect(loaded.names).toContain("CreativeCircle");
  });
});

describe("route prefetch for booking pages under a handle", () => {
  it("warms the service page's code and its service list for /@handle/services/slug", async () => {
    prefetchRoute("/@noe/services/small-tattoo?utm_source=x");
    await settle();
    expect(loaded.names).toContain("ServiceBookingPage");
    expect(loaded.warmed).toEqual(["noe"]);
  });

  it("warms the guest portal for /@handle/bookings without fetching services", async () => {
    loaded.warmed.length = 0;
    prefetchRoute("/@noe/bookings");
    await settle();
    expect(loaded.names).toContain("BookingPortalPage");
    expect(loaded.warmed).toEqual([]);
  });
});

describe("route prefetch for detail pages and tools reached from in-app links", () => {
  it("every prefetch target is a real page module", async () => {
    const fs = await import("node:fs");
    const src = fs.readFileSync("src/lib/routePrefetch.ts", "utf8");
    const pages = [...src.matchAll(/import\("\.\.\/pages\/(\w+)"\)/g)].map((m) => m[1]);
    expect(pages.length).toBeGreaterThan(60);
    for (const page of new Set(pages)) expect(fs.existsSync(`src/pages/${page}.tsx`), page).toBe(true);
  });

  it("keeps each longest-prefix route separate: a gig detail is not the dashboard, the fund list is not a campaign", async () => {
    const fs = await import("node:fs");
    const src = fs.readFileSync("src/lib/routePrefetch.ts", "utf8");
    const entry = (prefix: string) => src.match(new RegExp(`\\["${prefix.replace(/\//g, "\\/")}", \\(\\) => import\\("\\.\\./pages/(\\w+)"\\)\\]`))?.[1];
    expect(entry("/opportunity/")).toBe("OpportunityDetail");
    expect(entry("/opportunity-dashboard")).toBe("OpportunityDashboard");
    expect(entry("/fund")).toBe("Fund");
    expect(entry("/fund/")).toBe("FundCampaign");
    expect(entry("/fund/new")).toBe("FundNew");
    expect(entry("/manage-opportunities")).toBe("ManageOpportunities");
  });
});
