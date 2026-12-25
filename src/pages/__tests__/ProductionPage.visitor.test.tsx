import { render, screen, waitFor } from "@testing-library/react";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { HelmetProvider } from "react-helmet-async";
import { MemoryRouter, Route, Routes, useLocation } from "react-router-dom";
import { fireEvent } from "@testing-library/react";

const world = vi.hoisted(() => ({ auth: { user: null as { id: string } | null, loading: false }, reads: [] as string[] }));
vi.mock("@/contexts/AuthContext", () => ({ useAuth: () => world.auth }));
vi.mock("@/integrations/supabase/client", () => ({
  supabase: {
    from: (table: string) => {
      world.reads.push(table);
      const chain = { select: () => chain, ilike: () => chain, in: () => chain, order: () => chain, then: (done: (v: unknown) => void) => done({ data: [], error: null }) };
      return chain;
    },
    functions: { invoke: async (name: string) => { world.reads.push(name); return { data: null, error: null }; } },
  },
}));

import ProductionPage from "../ProductionPage";

const Where = () => { const { pathname, search } = useLocation(); return <p data-testid="where">{pathname + search}</p>; };
const open = () => render(
  <HelmetProvider><MemoryRouter initialEntries={["/production?name=Night%20%26%20Day"]}>
    <Routes><Route path="/production" element={<ProductionPage />} /><Route path="/auth" element={<Where />} /></Routes>
  </MemoryRouter></HelmetProvider>,
);

describe("ProductionPage: who worked on a project is for members", () => {
  beforeEach(() => { world.auth = { user: null, loading: false }; world.reads = []; });

  it("asks a visitor to sign in, reads nothing, and comes back to the project", () => {
    open();
    expect(screen.getByRole("heading", { name: "Sign in to see who worked on this project" })).toBeInTheDocument();
    expect(world.reads).toEqual([]);
    fireEvent.click(screen.getByRole("button", { name: "Sign in" }));
    const target = new URLSearchParams(screen.getByTestId("where").textContent!.split("?").slice(1).join("?")).get("redirect")!;
    expect(new URLSearchParams(target.split("?")[1]).get("name")).toBe("Night & Day");
  });

  it("does not flash the sign-in request while the session is still loading", () => {
    world.auth = { user: null, loading: true };
    open();
    expect(screen.queryByRole("heading", { name: /Sign in to see/ })).not.toBeInTheDocument();
  });

  it("loads the project for a member, as before", async () => {
    world.auth = { user: { id: "u1" }, loading: false };
    open();
    await waitFor(() => expect(world.reads).toEqual(["credits", "production-detail"]));
  });
});
