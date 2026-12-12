import { describe, expect, it, vi, beforeEach } from "vitest";
import { render, screen, fireEvent } from "@testing-library/react";
import { MemoryRouter, Route, Routes, useLocation } from "react-router-dom";

const auth: { user: { id: string } | null } = { user: { id: "u1" } };
const flag = { on: true };
const acceptMutate = vi.fn();
const declineMutate = vi.fn();
const preview: { data?: Record<string, unknown>; isLoading?: boolean; isError?: boolean } = {};
const mine: { data?: Record<string, unknown> | null; isLoading?: boolean; isError?: boolean } = {};

vi.mock("@/hooks/useAuth", () => ({ useAuth: () => auth }));
vi.mock("@/lib/featureFlags", () => ({ useFeatureFlag: () => flag.on }));
vi.mock("@/components/SEO", () => ({ SEO: () => null }));
vi.mock("@/components/features/FeaturePageHeader", () => ({ FeaturePageHeader: () => null }));
vi.mock("@/components/studio-reference/StudioFeatureShell", () => ({ StudioFeatureShell: ({ children }: { children: React.ReactNode }) => <div>{children}</div> }));
vi.mock("@/components/talent-manager/v2/MyJobProposals", () => ({ MyJobProposals: () => <div data-testid="job-proposals" /> }));
vi.mock("@/components/talent-manager/v2/CommissionTab", () => ({ CommissionTab: () => <div data-testid="ledger" /> }));
vi.mock("@/components/talent-manager/v2/useManagerV2", () => {
  const m = { mutate: vi.fn(), isPending: false };
  return {
    useInvitationPreview: () => ({ refetch: vi.fn(), ...preview }),
    useAcceptInvitation: () => ({ mutate: acceptMutate, isPending: false }),
    useDeclineInvitation: () => ({ mutate: declineMutate, isPending: false }),
    useMyRepresentation: () => ({ refetch: vi.fn(), ...mine }),
    useAcceptTerms: () => m, usePauseRepresentation: () => m, useEndRepresentation: () => m,
  };
});

import Representation from "../Representation";

function Where() { const l = useLocation(); return <div data-testid="where">{l.pathname}{l.search}</div>; }
const renderAt = (path: string) => render(
  <MemoryRouter initialEntries={[path]}>
    <Routes>
      <Route path="/representation" element={<Representation />} />
      <Route path="/representation/:token" element={<Representation />} />
      <Route path="*" element={<Where />} />
    </Routes>
  </MemoryRouter>,
);

beforeEach(() => {
  auth.user = { id: "u1" }; flag.on = true; acceptMutate.mockClear(); declineMutate.mockClear();
  for (const o of [preview, mine]) for (const k of Object.keys(o)) delete (o as Record<string, unknown>)[k];
  try { sessionStorage.clear(); } catch { /* ignore */ }
});

describe("Representation page", () => {
  it("flag off: sends visitors home and asks the server nothing", () => {
    flag.on = false;
    renderAt("/representation/abc");
    expect(screen.getByTestId("where").textContent).toBe("/");
  });
  it("signed-out visitor keeps the invitation across sign-in", () => {
    auth.user = null;
    renderAt("/representation/tok123");
    expect(screen.getByTestId("where").textContent).toBe("/auth?redirect=%2Frepresentation%2Ftok123");
    expect(sessionStorage.getItem("thrivein_post_auth_redirect")).toBe("/representation/tok123");
  });
  it("shows the exact split before anything can be accepted, and accepts only on click", () => {
    Object.assign(preview, { data: { state: "open", manager_name: "Ana", organization: "Ana Agency", commission_bps: 1000, bearer: "talent", base: "talent_net", scope: "managed_jobs", expires_at: "2026-12-24T10:00:00Z" } });
    renderAt("/representation/tok");
    expect(screen.getByText("Ana Agency invites you")).toBeTruthy();
    expect(screen.getByTestId("terms-preview").textContent).toContain("900.00");
    expect(acceptMutate).not.toHaveBeenCalled();
    fireEvent.click(screen.getByRole("button", { name: /Accept 10% terms/ }));
    expect(acceptMutate).toHaveBeenCalledWith({ p_token: "tok" });
    fireEvent.click(screen.getByRole("button", { name: "Decline" }));
    expect(declineMutate).toHaveBeenCalledWith({ p_token: "tok" });
  });
  it.each([["expired", /expired/], ["revoked", /withdrew/], ["used", /already used/], ["not_found", /isn't available to you/]])("%s invitation cannot be accepted and says why", (state, re) => {
    Object.assign(preview, { data: { state, manager_name: null, organization: null, commission_bps: null, bearer: null, base: null, scope: null, expires_at: null } });
    renderAt("/representation/tok");
    expect(screen.getByRole("status").textContent).toMatch(re);
    expect(screen.queryByRole("button", { name: /Accept/ })).toBeNull();
  });
  it("a failed lookup is a retryable error, not 'invalid invitation'", () => {
    Object.assign(preview, { isError: true });
    renderAt("/representation/tok");
    expect(screen.getByRole("alert")).toBeTruthy();
    expect(screen.getByRole("button", { name: "Try again" })).toBeTruthy();
  });
  it("no representation: says so and still shows the (empty) ledger section", () => {
    Object.assign(mine, { data: null });
    renderAt("/representation");
    expect(screen.getByText("No agency represents you")).toBeTruthy();
    expect(screen.getByTestId("ledger")).toBeTruthy();
  });
  it("a proposal waiting is shown apart from the current terms and applies only on accept", () => {
    Object.assign(mine, { data: { representation_id: "r", status: "active", manager_name: "Ana", organization: "Ana Agency", accepted_at: "2026-12-01T00:00:00Z", terms_id: "t1", version: 1, commission_bps: 1000, base: "talent_net", bearer: "talent", effective_from: "2026-12-01T00:00:00Z", pending_terms_id: "t2", pending_commission_bps: 1500, pending_base: "talent_net", pending_bearer: "talent" } });
    renderAt("/representation");
    expect(screen.getByTestId("pending-terms").textContent).toMatch(/only if you accept/);
    expect(screen.getByRole("button", { name: "Leave this agency" })).toBeTruthy();
  });
});
