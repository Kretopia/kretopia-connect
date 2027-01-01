import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { render, screen } from "@testing-library/react";
import { MemoryRouter } from "react-router-dom";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

const state = vi.hoisted(() => ({ profile: {} as Record<string, unknown>, credits: [] as unknown[] | null, tables: [] as string[] }));
vi.mock("@/integrations/supabase/client", () => ({
  supabase: { from: (table: string) => { state.tables.push(table); return { select: () => ({ eq: () => ({ maybeSingle: async () => ({ data: state.profile, error: null }) }) }) }; } },
}));
vi.mock("@/lib/passport/publicCredits", async (original) => ({ ...(await original<typeof import("@/lib/passport/publicCredits")>()), fetchPublicCredits: async () => state.credits }));

import { TrustPanel } from "../TrustPanel";

const credit = (id: number, extra = {}) => ({ id: `c${id}`, project_name: `Sample ${id}`, source: "manual", verification_status: "unverified", endorsement_count: 0, ...extra });
const mount = async () => {
  render(<QueryClientProvider client={new QueryClient({ defaultOptions: { queries: { retry: false } } })}><MemoryRouter><TrustPanel creatorId="u1" /></MemoryRouter></QueryClientProvider>);
  await screen.findByText("Trust Panel");
};
const figure = (label: string) => screen.getByText(label).previousElementSibling?.textContent;

beforeEach(() => {
  state.tables = [];
  state.profile = { user_id: "u1", full_name: "Sample Person", role: "Director", id_verified: false };
  state.credits = [...Array.from({ length: 8 }, (_, i) => credit(i)), credit(8, { endorsement_count: 2 }), credit(9, { verification_status: "verified", endorsement_count: 1 }), credit(10, { source: "portfolio" })];
});
afterEach(() => vi.unstubAllEnvs());

describe("TrustPanel", () => {
  it("does not call a creator Verified when no admin approved their identity", async () => {
    await mount();
    expect(screen.queryByText("Verified")).toBeNull();
  });

  it("says it when an admin did", async () => {
    state.profile.id_verified = true;
    await mount();
    expect(screen.getByText("Verified")).toBeInTheDocument();
  });

  it("counts this creator's own record, all of it, and never the endorsements of the whole site", async () => {
    await mount();
    expect([figure("Verified Credits"), figure("Vouches"), figure("Total Works")]).toEqual(["1", "3", "10"]);
    expect(state.tables).toEqual(["profiles"]);
  });

  it("shows an unknown, not a zero, when the credits could not be read", async () => {
    state.credits = null;
    await mount();
    expect([figure("Verified Credits"), figure("Total Works")]).toEqual(["—", "—"]);
  });

  it("uses the three labels when they are on", async () => {
    vi.stubEnv("VITE_FEATURE_TRUST_LABELS", "true");
    state.profile.id_verified = true;
    await mount();
    expect(screen.getByText("Identity verified")).toBeInTheDocument();
    expect([figure("Co-Signed"), figure("Self-declared")]).toEqual(["2", "8"]);
  });
});
