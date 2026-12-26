import { beforeEach, expect, it, vi } from "vitest";
import { fireEvent, render, screen, waitFor } from "@testing-library/react";
import { MemoryRouter, Route, Routes } from "react-router-dom";

const db = vi.hoisted(() => ({ rpc: vi.fn(), insert: vi.fn() }));
vi.mock("@/integrations/supabase/client", () => ({
  supabase: {
    rpc: db.rpc,
    from: (table: string) => table === "profiles"
      ? { select: () => ({ eq: () => ({ single: async () => ({ data: { user_id: "imported", full_name: "Imported Person", role: "Director", is_claimed: false, claim_token: "t" }, error: null }) }) }) }
      : { insert: db.insert },
  },
}));
vi.mock("@/hooks/useAuth", () => ({ useAuth: () => ({ user: { id: "member", email: "member@example.invalid" }, loading: false }) }));
vi.mock("@/components/SEO", () => ({ SEO: () => null }));
vi.mock("sonner", () => ({ toast: { success: vi.fn(), error: vi.fn() } }));

import ClaimProfile from "../ClaimProfile";

beforeEach(() => { db.rpc.mockReset(); db.insert.mockReset().mockResolvedValue({ error: null }); });

it("offers a review, never an instant claim, to a signed-in member", async () => {
  render(<MemoryRouter initialEntries={["/claim/t"]}><Routes><Route path="/claim/:claimToken" element={<ClaimProfile />} /></Routes></MemoryRouter>);
  const submit = await screen.findByRole("button", { name: /submit for review/i });
  expect(screen.queryByRole("button", { name: /claim profile now/i })).toBeNull();
  fireEvent.change(screen.getByPlaceholderText("your@professional-email.com"), { target: { value: "work@example.invalid" } });
  fireEvent.click(submit);
  expect(await screen.findByText("Claim Request Submitted")).toBeInTheDocument();
  await waitFor(() => expect(db.insert).toHaveBeenCalledWith(expect.objectContaining({ profile_id: "imported", claimant_user_id: "member", status: "pending" })));
  expect(db.rpc).not.toHaveBeenCalled();
});
