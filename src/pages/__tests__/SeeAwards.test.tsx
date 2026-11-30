import { describe, expect, it, vi, beforeEach, afterEach } from "vitest";
import { render, screen, waitFor } from "@testing-library/react";
import { MemoryRouter, Route, Routes } from "react-router-dom";

const state = vi.hoisted(() => ({ user: null as null | { id: string }, stage: { data: null as unknown, error: null as unknown } }));
vi.mock("@/hooks/useAuth", () => ({ useAuth: () => ({ user: state.user, loading: false }) }));
vi.mock("@/integrations/supabase/client", () => ({
  supabase: { from: () => ({ select: () => ({ eq: () => ({ maybeSingle: async () => state.stage }) }) }) },
}));
vi.mock("@/components/SEO", () => ({ SEO: () => null }));
vi.mock("@/components/brand/KretopiaQRCode", () => ({ KretopiaQRCode: ({ data }: { data: string }) => <div data-testid="qr" data-payload={data} /> }));
vi.mock("@/hooks/use-toast", () => ({ useToast: () => ({ toast: vi.fn() }) }));

import SeeAwards from "../SeeAwards";

const STAGE = "11111111-2222-3333-4444-555555555555";
const renderPage = () => render(
  <MemoryRouter initialEntries={["/see-awards"]}>
    <Routes><Route path="/see-awards" element={<SeeAwards />} /><Route path="/" element={<p>home</p>} /></Routes>
  </MemoryRouter>,
);
const on = () => { vi.stubEnv("VITE_FEATURE_SEE_AWARDS", "true"); vi.stubEnv("VITE_SEE_AWARDS_STAGE_ID", STAGE); vi.stubEnv("VITE_SEE_AWARDS_START", "2999-12-02T18:00:00+08:00"); };

beforeEach(() => { state.user = null; state.stage = { data: null, error: null }; });
afterEach(() => vi.unstubAllEnvs());

describe("/see-awards", () => {
  it("sends visitors home while the flag is off", () => {
    renderPage();
    expect(screen.getByText("home")).toBeInTheDocument();
  });
  it("shows the countdown, a calm 'Starting soon' (never 'ended') and the claim CTA with the return path for a visitor", () => {
    on();
    renderPage();
    expect(screen.getByText(/Powered by Kretopia/)).toBeInTheDocument();
    expect(screen.getByText("Starting soon")).toBeInTheDocument();
    expect(screen.queryByText(/ended/i)).toBeNull();
    expect(screen.getByRole("link", { name: "Claim your Passport" })).toHaveAttribute("href", "/auth?tab=signup&redirect=%2Fsee-awards");
    expect(screen.getByRole("link", { name: /Post an opportunity free/ })).toHaveAttribute("href", "/post-opportunity");
    expect(screen.getByRole("link", { name: "Post an opportunity for your venue" })).toHaveAttribute("href", "/post-opportunity");
    expect(screen.getByRole("link", { name: "Join the SoundStage" }).getAttribute("href")).toBe(`/auth?redirect=${encodeURIComponent(`/circle?join=${STAGE}&viewer=1`)}`);
  });
  it("shows the SEE Awards x Kretopia QR code, branded like the Passport's, pointing at the public awards page", () => {
    on();
    renderPage();
    expect(screen.getByRole("img", { name: "Kretopia QR code for the SEE Awards" })).toBeInTheDocument();
    expect(screen.getByTestId("qr")).toHaveAttribute("data-payload", "https://www.kretopia.com/see-awards");
    expect(screen.getByRole("button", { name: /Download QR code/ })).toBeInTheDocument();
  });
  it("embeds the backup YouTube stream when the stage is not live and one is configured", () => {
    on();
    vi.stubEnv("VITE_SEE_AWARDS_YOUTUBE_ID", "abcdefghijk");
    renderPage();
    expect(screen.getByTitle(/live stream/i)).toHaveAttribute("src", expect.stringContaining("youtube-nocookie.com/embed/abcdefghijk"));
  });
  it("tells a signed-in member the stage is live and links straight to it", async () => {
    on();
    state.user = { id: "u1" };
    state.stage = { data: { is_live: true, ended_at: null }, error: null };
    renderPage();
    expect(await screen.findByText("Live now on SoundStage")).toBeInTheDocument();
    expect(screen.getByRole("link", { name: "Join the live SoundStage" })).toHaveAttribute("href", `/circle?join=${STAGE}&viewer=1`);
    expect(screen.getByRole("link", { name: "Claim your Passport" })).toHaveAttribute("href", "/passport");
  });
  it("says ended only when the host ended the stage; a read error stays 'Starting soon'", async () => {
    on();
    state.user = { id: "u1" };
    state.stage = { data: { is_live: false, ended_at: "2026-12-02T12:00:00Z" }, error: null };
    renderPage();
    expect(await screen.findByText("The live session has ended")).toBeInTheDocument();
  });
  it("a failed stage read is 'unknown', not ended", async () => {
    on();
    state.user = { id: "u1" };
    state.stage = { data: null, error: { message: "offline" } };
    renderPage();
    await waitFor(() => expect(screen.getByText("Starting soon")).toBeInTheDocument());
    expect(screen.queryByText(/has ended/i)).toBeNull();
  });
});
