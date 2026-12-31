import { readFileSync } from "node:fs";
import { render, screen, waitFor } from "@testing-library/react";
import { HelmetProvider } from "react-helmet-async";
import { MemoryRouter, Route, Routes } from "react-router-dom";
import { beforeEach, describe, expect, it, vi } from "vitest";

const m = vi.hoisted(() => ({ answer: { data: null as unknown, error: null as unknown } }));
vi.mock("@/hooks/useSiteAnalytics", () => ({ useSiteViewTracker: () => undefined }));
vi.mock("@/integrations/supabase/client", () => {
  const query = { select: () => query, eq: () => query, maybeSingle: () => Promise.resolve(m.answer) };
  return { supabase: { from: () => query } };
});

import NotFound from "../NotFound";
import CreatorSiteByUsername from "../CreatorSiteByUsername";

const open = (path: string) =>
  render(
    <HelmetProvider>
      <MemoryRouter initialEntries={[path]}>
        <Routes>
          <Route path="/" element={<p>Home</p>} />
          <Route path="/:username" element={<CreatorSiteByUsername />} />
          <Route path="*" element={<NotFound />} />
        </Routes>
      </MemoryRouter>
    </HelmetProvider>,
  );
const title = () => screen.findByRole("heading", { level: 1, name: /This page isn't here/ });

beforeEach(() => { m.answer = { data: null, error: null }; });

describe("an address that is not a page", () => {
  it("says so, offers the logo, Home and Contact only, and stays out of search results", async () => {
    open("/nope/deep");
    await title();
    expect(screen.getAllByRole("link").map((a) => [a.textContent, a.getAttribute("href")])).toEqual([["", "/"], ["Go to Home", "/"], ["Contact", "/contact"]]);
    await waitFor(() => expect(document.querySelector('meta[name="robots"]')?.getAttribute("content")).toBe("noindex, nofollow"));
  });

  it("is what a single word that is nobody's username opens", async () => {
    open("/calendar");
    await title();
  });

  it("does not call a page missing when the read failed", async () => {
    m.answer = { data: null, error: { message: "offline" } };
    open("/calendar");
    expect(await screen.findByText("Home")).toBeInTheDocument();
  });

  it("is the app's catch-all", () => {
    expect(readFileSync("src/App.tsx", "utf8")).toContain('<Route path="*" element={<NotFound />} />');
  });
});
