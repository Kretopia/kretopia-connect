import { render, screen, waitFor } from "@testing-library/react";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { MemoryRouter } from "react-router-dom";
import { HelmetProvider } from "react-helmet-async";

/** The public post page starts on the signed-in member's mode type, keeps a guest on collaboration, and respects a saved draft's choice. */

const auth: { user: { id: string; email: string } | null } = { user: { id: "u1", email: "a@example.test" } };
const mode = { tone: "creative" as "creative" | "business" };

vi.mock("@/hooks/useAuth", () => ({ useAuth: () => ({ user: auth.user, subscriptionInfo: { tier: "free" } }) }));
vi.mock("@/hooks/useAccountTone", () => ({ useAccountTone: () => ({ tone: mode.tone }) }));
vi.mock("@/hooks/use-toast", () => ({ useToast: () => ({ toast: vi.fn() }) }));
vi.mock("@/components/opportunity/AIJobDescriptionGenerator", () => ({ AIJobDescriptionGenerator: () => null }));
vi.mock("@/components/ImageCropDialog", () => ({ ImageCropDialog: () => null }));
vi.mock("@/components/brand/KretoScene", () => ({ KretoScene: () => null }));
vi.mock("@/components/pricing/KretopiaIcon", () => ({ KretopiaIcon: () => null }));
vi.mock("@/integrations/supabase/client", () => {
  const q: Record<string, unknown> = {};
  for (const m of ["select", "eq"]) q[m] = () => q;
  q.maybeSingle = () => Promise.resolve({ data: null, error: null });
  return { supabase: { from: () => q, functions: { invoke: vi.fn() } } };
});

import PostOpportunity from "@/pages/PostOpportunity";

const show = () => render(<HelmetProvider><MemoryRouter><PostOpportunity /></MemoryRouter></HelmetProvider>);
const typeTrigger = () => screen.getAllByRole("combobox")[0];

beforeEach(() => {
  auth.user = { id: "u1", email: "a@example.test" };
  mode.tone = "creative";
  sessionStorage.clear();
});

describe("PostOpportunity page default type", () => {
  it("a creator starts on Collaboration", async () => {
    show();
    await waitFor(() => expect(typeTrigger()).toHaveTextContent("Collaboration"));
  });

  it("a company starts on Paid Job", async () => {
    mode.tone = "business";
    show();
    await waitFor(() => expect(typeTrigger()).toHaveTextContent("Paid Job"));
  });

  it("a guest keeps the original Collaboration default", async () => {
    auth.user = null;
    mode.tone = "business";
    show();
    await waitFor(() => expect(typeTrigger()).toHaveTextContent("Collaboration"));
  });

  it("a draft the member typed in keeps its own type, whatever the mode", async () => {
    mode.tone = "business";
    sessionStorage.setItem("thrivein_draft_opportunity", JSON.stringify({ type: "barter", title: "Model call", typeChosen: true }));
    show();
    await waitFor(() => expect(typeTrigger()).toHaveTextContent("Barter/Trade"));
  });
});
