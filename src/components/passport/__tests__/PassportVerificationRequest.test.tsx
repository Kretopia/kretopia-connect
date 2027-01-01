import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { fireEvent, render, screen, waitFor } from "@testing-library/react";
import { MemoryRouter } from "react-router-dom";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

const rpc = vi.fn();
vi.mock("@/integrations/supabase/client", () => ({ supabase: { rpc: (...a: unknown[]) => rpc(...a) } }));
vi.mock("@/components/agent/SurfaceProactiveCards", () => ({ SurfaceProactiveCards: () => null }));
vi.mock("../PassportMomentum", () => ({ PassportMomentum: () => null }));
vi.mock("../RecentlyWorkedWith", () => ({ RecentlyWorkedWith: () => null }));
vi.mock("../ThriveRemembersChip", () => ({ ThriveRemembersChip: () => null }));
vi.mock("@/lib/analytics", () => ({ analytics: { trustActionStarted: vi.fn() } }));

import { VERIFICATION_REQUEST_PUBLISHED, verificationRequestEnabled } from "@/config/verificationRequest";
import { readVerificationRequest } from "@/lib/verificationRequest";
import { PassportOverview } from "../PassportOverview";

/** What the server answers, per function. */
const answers: Record<string, { data?: unknown; error?: unknown }> = {};
const calls = (name: string) => rpc.mock.calls.filter(([n]) => n === name).length;
const standing = { nextActions: [] } as unknown as Parameters<typeof PassportOverview>[0]["standing"];

const show = () =>
  render(
    <QueryClientProvider client={new QueryClient({ defaultOptions: { queries: { retry: false } } })}>
      <MemoryRouter>
        <PassportOverview userId="u1" credits={[]} verified={0} cosigns={0} standing={standing} onReviewCredits={vi.fn()} />
      </MemoryRouter>
    </QueryClientProvider>,
  );

beforeEach(() => {
  rpc.mockReset();
  rpc.mockImplementation(async (name: string) => ({ data: null, error: null, ...answers[name] }));
  for (const key of Object.keys(answers)) delete answers[key];
  VERIFICATION_REQUEST_PUBLISHED.enabled = true;
});
afterEach(() => { VERIFICATION_REQUEST_PUBLISHED.enabled = false; });

describe("asking for an identity review from the Passport", () => {
  it("is off on the published site: nothing is shown and nothing is asked of the server", () => {
    VERIFICATION_REQUEST_PUBLISHED.enabled = false;
    expect(verificationRequestEnabled()).toBe(false);
    show();
    expect(screen.queryByText("Identity verification")).not.toBeInTheDocument();
    expect(rpc).not.toHaveBeenCalled();
  });

  it("sends one request, then shows the date the server recorded", async () => {
    answers.my_verification_request = { data: { state: "none" } };
    answers.request_profile_verification = { data: { state: "requested", requested_at: "2027-01-04T10:00:00Z" } };
    show();
    const button = await screen.findByRole("button", { name: "Request verification" });
    expect(calls("request_profile_verification")).toBe(0);
    fireEvent.click(button);
    fireEvent.click(button);
    expect(await screen.findByText("Requested on 4 January 2027. An admin will review it.")).toBeInTheDocument();
    expect(calls("request_profile_verification")).toBe(1);
    expect(screen.queryByRole("button", { name: /Request/ })).not.toBeInTheDocument();
  });

  it("says so when the request was not saved, and lets the member try again", async () => {
    answers.my_verification_request = { data: { state: "none" } };
    answers.request_profile_verification = { error: { message: "boom" } };
    show();
    fireEvent.click(await screen.findByRole("button", { name: "Request verification" }));
    expect(await screen.findByRole("alert")).toHaveTextContent("Your request was not sent. Try again.");
    expect(screen.queryByText(/^Requested/)).not.toBeInTheDocument();
    answers.request_profile_verification = { data: { state: "requested", requested_at: null } };
    fireEvent.click(screen.getByRole("button", { name: "Request verification" }));
    expect(await screen.findByText("Requested. An admin will review it.")).toBeInTheDocument();
    expect(screen.queryByRole("alert")).not.toBeInTheDocument();
  });

  it("shows the admin's reason after a refusal and lets the member ask again", async () => {
    answers.my_verification_request = { data: { state: "declined", reason: "Name does not match" } };
    show();
    expect(await screen.findByText("Your request was not approved. Reason: Name does not match")).toBeInTheDocument();
    expect(screen.getByRole("button", { name: "Request again" })).toBeEnabled();
  });

  it("has nothing left to ask once an admin approved", async () => {
    answers.my_verification_request = { data: { state: "approved" } };
    show();
    expect(await screen.findByText("An admin approved your identity.")).toBeInTheDocument();
    expect(screen.queryByRole("button", { name: /Request/ })).not.toBeInTheDocument();
  });

  it("a status that could not be read is not shown as \"not requested\"", async () => {
    answers.my_verification_request = { error: { message: "boom" } };
    show();
    expect(await screen.findByText("Your verification status could not be loaded.")).toBeInTheDocument();
    expect(screen.queryByRole("button", { name: /Request/ })).not.toBeInTheDocument();
    answers.my_verification_request = { data: { state: "none" } };
    fireEvent.click(screen.getByRole("button", { name: "Try again" }));
    await waitFor(() => expect(screen.getByRole("button", { name: "Request verification" })).toBeEnabled());
  });

  it("refuses an answer it does not know", () => {
    for (const answer of [null, undefined, "approved", {}, { state: "verified" }]) expect(() => readVerificationRequest(answer)).toThrow();
  });
});
