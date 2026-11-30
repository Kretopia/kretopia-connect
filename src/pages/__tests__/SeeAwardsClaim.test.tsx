import { describe, expect, it, vi, beforeEach, afterEach } from "vitest";
import { fireEvent, render, screen, waitFor } from "@testing-library/react";
import { MemoryRouter, Route, Routes, useLocation } from "react-router-dom";

const state = vi.hoisted(() => ({ user: null as null | { id: string }, rpc: vi.fn(), check: vi.fn(async () => {}) }));
vi.mock("@/hooks/useAuth", () => ({ useAuth: () => ({ user: state.user, loading: false, checkSubscription: state.check }) }));
vi.mock("@/integrations/supabase/client", () => ({ supabase: { rpc: (...a: unknown[]) => state.rpc(...a) } }));
vi.mock("@/components/SEO", () => ({ SEO: () => null }));

import SeeAwardsClaim from "../SeeAwardsClaim";
import { SEE_AWARDS_PUBLISHED } from "@/config/seeAwards";

function Where() { const l = useLocation(); return <output data-testid="where">{l.pathname}{l.search}</output>; }
const renderAt = (url: string) => render(
  <MemoryRouter initialEntries={[url]}>
    <Routes><Route path="/see-awards/claim" element={<><SeeAwardsClaim /><Where /></>} /><Route path="/" element={<p>home</p>} /></Routes>
  </MemoryRouter>,
);

beforeEach(() => { state.user = null; state.rpc.mockReset(); state.check.mockClear(); sessionStorage.clear(); vi.stubEnv("VITE_FEATURE_SEE_AWARDS", "true"); });
afterEach(() => vi.unstubAllEnvs());

describe("/see-awards/claim", () => {
  it("is off when the page is switched off", () => {
    const was = SEE_AWARDS_PUBLISHED.enabled;
    SEE_AWARDS_PUBLISHED.enabled = false;
    vi.stubEnv("VITE_FEATURE_SEE_AWARDS", "false");
    try {
      renderAt("/see-awards/claim");
      expect(screen.getByText("home")).toBeInTheDocument();
    } finally { SEE_AWARDS_PUBLISHED.enabled = was; }
  });
  it("moves the code out of the address bar and offers sign-up/sign-in that return here; nothing is redeemed signed out", async () => {
    renderAt("/see-awards/claim?code=ab12-cd34-ef56");
    await waitFor(() => expect(screen.getByTestId("where")).toHaveTextContent(/^\/see-awards\/claim$/));
    expect(screen.getByLabelText("Activation code")).toHaveValue("AB12-CD34-EF56");
    expect(screen.getByRole("link", { name: "Create my Passport" })).toHaveAttribute("href", "/auth?tab=signup&redirect=%2Fsee-awards%2Fclaim");
    expect(screen.getByRole("link", { name: "I already have an account" })).toHaveAttribute("href", "/auth?tab=signin&redirect=%2Fsee-awards%2Fclaim");
    expect(state.rpc).not.toHaveBeenCalled();
  });
  it("redeems a stored code once after sign-in, shows the plan and its expiry, and refreshes the plan", async () => {
    sessionStorage.setItem("see_awards_claim_code", "AB12CD34EF56");
    state.user = { id: "u1" };
    state.rpc.mockResolvedValue({ data: { ok: true, already: false, tier: "pro", ends_at: "2027-12-02T00:00:00Z", category_label: "Best Venue" }, error: null });
    renderAt("/see-awards/claim");
    expect(await screen.findByText("Your plan is active")).toBeInTheDocument();
    expect(state.rpc).toHaveBeenCalledTimes(1);
    expect(state.rpc).toHaveBeenCalledWith("redeem_activation_code", { p_code: "AB12CD34EF56" });
    expect(screen.getByText(/No payment, no automatic renewal/)).toBeInTheDocument();
    expect(state.check).toHaveBeenCalledWith("u1", true);
    expect(sessionStorage.getItem("see_awards_claim_code")).toBeNull();
    expect(screen.getByRole("link", { name: "Add this award to your Passport" })).toHaveAttribute("href", "/profile?add=credit&award=Best%20Venue");
    expect(screen.getByText(/confirmed only after SEE Events Bali confirms/i)).toBeInTheDocument();
  });
  it("a wrong, used or expired code gets one clear message and a free-Passport way out; typing again clears it", async () => {
    state.user = { id: "u1" };
    state.rpc.mockResolvedValue({ data: { ok: false, error: "invalid_code" }, error: null });
    renderAt("/see-awards/claim");
    fireEvent.change(screen.getByLabelText("Activation code"), { target: { value: "zzzzyyyyxxxx" } });
    fireEvent.click(screen.getByRole("button", { name: "Activate" }));
    expect(await screen.findByRole("alert")).toHaveTextContent(/didn't work.*used already or may have expired/i);
    expect(screen.getByRole("link", { name: /free Passport/i })).toHaveAttribute("href", "/passport");
    expect(state.check).not.toHaveBeenCalled();
    fireEvent.change(screen.getByLabelText("Activation code"), { target: { value: "zzzzyyyyxxx" } });
    expect(screen.queryByRole("alert")).toBeNull();
  });
  it("tells a member with a plan that nothing changed and the code is unused; a server error says nothing was changed", async () => {
    state.user = { id: "u1" };
    state.rpc.mockResolvedValueOnce({ data: { ok: false, error: "already_subscribed" }, error: null });
    renderAt("/see-awards/claim");
    fireEvent.change(screen.getByLabelText("Activation code"), { target: { value: "AB12CD34EF56" } });
    fireEvent.click(screen.getByRole("button", { name: "Activate" }));
    expect(await screen.findByRole("alert")).toHaveTextContent(/nothing was changed and your code is still unused/i);
    state.rpc.mockResolvedValueOnce({ data: null, error: { message: "boom" } });
    fireEvent.click(screen.getByRole("button", { name: "Activate" }));
    await waitFor(() => expect(screen.getByRole("alert")).toHaveTextContent(/Nothing was changed/));
  });
});
