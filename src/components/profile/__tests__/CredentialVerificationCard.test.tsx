import { act, fireEvent, render, screen } from "@testing-library/react";
import { afterEach, beforeEach, expect, it, vi } from "vitest";

const world = vi.hoisted(() => ({ toast: vi.fn(), answer: {} as Record<string, unknown> }));
vi.mock("@/hooks/use-toast", () => ({ useToast: () => ({ toast: world.toast }) }));
vi.mock("@/integrations/supabase/client", () => ({ supabase: { functions: { invoke: async () => ({ data: world.answer, error: null }) } } }));

import { CredentialVerificationCard } from "../CredentialVerificationCard";

const LEAD = { type: "award", source: "Grammy", title: "Best Album", verified: false };
beforeEach(() => { vi.useFakeTimers(); world.toast.mockReset(); });
afterEach(() => vi.useRealTimers());

async function runCheck() {
  fireEvent.click(screen.getByRole("button", { name: /Start AI Verification/ }));
  await act(async () => { await vi.advanceTimersByTimeAsync(10_500); });
}

it("does not announce a verified profile or a tier when nothing is confirmed", async () => {
  world.answer = { success: true, tier: null, achievements: [], credentials: [LEAD], totalScore: 40, breakdown: {} };
  render(<CredentialVerificationCard userId="u1" fullName="Ana Example" />);
  await runCheck();
  expect(screen.getByText("Verification Complete!")).toBeInTheDocument();
  expect(screen.queryByText(/ Tier$/)).toBeNull();
  await act(async () => { await vi.advanceTimersByTimeAsync(4_000); });
  expect(world.toast).toHaveBeenCalledTimes(1);
  expect(JSON.stringify(world.toast.mock.calls)).not.toMatch(/Profile Verified|verified successfully/);
});

it("still shows a tier the member really holds", async () => {
  world.answer = { success: true, tier: "industry", achievements: [], credentials: [], totalScore: 40, breakdown: {} };
  render(<CredentialVerificationCard userId="u1" fullName="Ana Example" />);
  await runCheck();
  expect(screen.getByText("INDUSTRY Tier")).toBeInTheDocument();
});

it("keeps unconfirmed leads out of the Verified Credentials list", () => {
  render(<CredentialVerificationCard userId="u1" currentTier="verified" verificationScore={40} verifiedCredentials={[LEAD]} />);
  fireEvent.click(screen.getByRole("button", { name: /View Full Report/ }));
  expect(screen.queryByText("Best Album")).toBeNull();
  expect(screen.queryByText("Verified Credentials")).toBeNull();
});
