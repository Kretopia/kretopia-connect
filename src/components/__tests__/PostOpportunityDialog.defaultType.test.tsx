import { fireEvent, render, screen, waitFor } from "@testing-library/react";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { MemoryRouter } from "react-router-dom";

/**
 * The post form starts on the type the member's account mode usually posts (creator: collaboration, company: paid), keeps offering
 * every type, never needs a mode switch, and leaves guests on the original "pick a type" step.
 */

const auth: { user: { id: string; email: string } | null } = { user: { id: "u1", email: "a@example.test" } };
const mode = { tone: "creative" as "creative" | "business" };

vi.mock("@/hooks/useAuth", () => ({ useAuth: () => ({ user: auth.user, subscriptionInfo: { tier: "free" } }) }));
vi.mock("@/hooks/useAccountTone", () => ({ useAccountTone: () => ({ tone: mode.tone }) }));
vi.mock("@/hooks/useFeatureGate", () => ({ useFeatureGate: () => ({ guard: () => true }) }));
vi.mock("@/hooks/use-toast", () => ({ useToast: () => ({ toast: vi.fn() }) }));
vi.mock("@/components/opportunity/AIJobDescriptionGenerator", () => ({ AIJobDescriptionGenerator: () => null }));

vi.mock("@/integrations/supabase/client", () => {
  const q: Record<string, unknown> = {};
  for (const m of ["select", "eq", "order", "limit"]) q[m] = () => q;
  q.maybeSingle = () => Promise.resolve({ data: { account_type: null, username: null }, error: null });
  q.single = () => Promise.resolve({ data: null, error: null });
  return { supabase: { from: () => q, functions: { invoke: vi.fn() }, auth: { getSession: () => Promise.resolve({ data: { session: null } }) } } };
});

import { PostOpportunityDialog } from "@/components/PostOpportunityDialog";
import { defaultOpportunityType } from "@/hooks/useDefaultOpportunityType";

const open = () => render(<MemoryRouter><PostOpportunityDialog open onOpenChange={() => {}} /></MemoryRouter>);

beforeEach(() => {
  auth.user = { id: "u1", email: "a@example.test" };
  mode.tone = "creative";
});

describe("default opportunity type by account mode", () => {
  it("maps creator to collaboration and company to a paid job", () => {
    expect(defaultOpportunityType("creative")).toBe("collab");
    expect(defaultOpportunityType("business")).toBe("job");
  });

  it("says what an opportunity is, and sends lasting connections to Match", async () => {
    open();
    expect(await screen.findByRole("heading", { name: "Post an opportunity" })).toBeInTheDocument();
    expect(screen.getByText(/for one project.*For lasting connections, use Match/)).toBeInTheDocument();
  });

  it("a creator opens straight on Collaboration, without the type step", async () => {
    open();
    expect(await screen.findByText("Collaboration")).toBeInTheDocument();
    expect(screen.queryByText("Barter / Trade")).toBeNull();
  });

  it("a company opens straight on Paid Gig", async () => {
    mode.tone = "business";
    open();
    expect(await screen.findByText("Paid Gig")).toBeInTheDocument();
    expect(screen.queryByText("Barter / Trade")).toBeNull();
  });

  it("Change offers every type, and the member's pick is kept, whatever the mode", async () => {
    open();
    fireEvent.click(await screen.findByRole("button", { name: "Change" }));
    expect(screen.getByText("Barter / Trade")).toBeInTheDocument();
    expect(screen.getByText("Paid Gig")).toBeInTheDocument();
    expect(screen.getByText("Collaboration")).toBeInTheDocument();
    fireEvent.click(screen.getByText("Barter / Trade"));
    await waitFor(() => expect(screen.getByRole("button", { name: "Change" })).toBeInTheDocument());
    expect(screen.getAllByText("Barter / Trade").length).toBeGreaterThan(0);
    expect(screen.queryByText("Paid Gig")).toBeNull();
  });

  it("follows the mode when it resolves late, until the member chooses", async () => {
    const view = render(<MemoryRouter><PostOpportunityDialog open onOpenChange={() => {}} /></MemoryRouter>);
    expect(await screen.findByText("Collaboration")).toBeInTheDocument();
    mode.tone = "business";
    view.rerender(<MemoryRouter><PostOpportunityDialog open onOpenChange={() => {}} /></MemoryRouter>);
    expect(await screen.findByText("Paid Gig")).toBeInTheDocument();
  });

  it("a guest still starts on the type step", async () => {
    auth.user = null;
    open();
    expect(await screen.findByText("Barter / Trade")).toBeInTheDocument();
    expect(screen.queryByRole("button", { name: "Change" })).toBeNull();
  });
});
