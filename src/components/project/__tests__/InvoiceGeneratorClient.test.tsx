import { describe, it, expect, vi, beforeEach } from "vitest";
import { act, fireEvent, render, screen } from "@testing-library/react";

const m = vi.hoisted(() => ({ error: vi.fn(), success: vi.fn() }));

vi.mock("sonner", () => ({ toast: Object.assign(vi.fn(), { error: m.error, success: m.success }) }));
vi.mock("@/hooks/useAuth", () => ({ useAuth: () => ({ user: { id: "u1" } }) }));
vi.mock("@/hooks/useFeatureGate", () => ({ useFeatureGate: () => ({ guard: () => true, remaining: 5, cap: 5 }) }));
vi.mock("@/lib/moneyStreak", () => ({ recordMoneyAction: vi.fn() }));
vi.mock("../invoice/PricingCoPilot", () => ({ PricingCoPilot: () => <div>copilot</div> }));
vi.mock("@/integrations/supabase/client", () => {
  const chain: Record<string, unknown> = {};
  for (const k of ["select", "order", "eq", "in"]) chain[k] = () => chain;
  chain.then = (resolve: (v: unknown) => void) => resolve({ data: [], error: null });
  chain.insert = () => Promise.resolve({ error: null });
  chain.single = () => Promise.resolve({ data: null, error: null });
  chain.maybeSingle = () => Promise.resolve({ data: null, error: null });
  return { supabase: { from: () => chain } };
});

import { InvoiceGenerator } from "../InvoiceGenerator";

const openForm = () => act(() => { window.dispatchEvent(new CustomEvent("thrivepay:create-document", { detail: { type: "invoice" } })); });

beforeEach(() => {
  m.error.mockReset();
  m.success.mockReset();
  localStorage.clear();
});

describe("InvoiceGenerator: the client", () => {
  it("shows a dedicated, required client field in the open, not inside a closed disclosure", async () => {
    render(<InvoiceGenerator />);
    openForm();
    const field = await screen.findByLabelText(/Client name/);
    expect(field).toBeRequired();
    expect(field.closest("details")).toBeNull();
    expect(screen.getByLabelText(/Client email/)).toBeInTheDocument();
    // Items are in the open too, so the other half of the old error was never hidden either.
    expect(screen.getByLabelText("Item 1 description").closest("details")).toBeNull();
  });

  it("says what is missing next to the field instead of a message about a hidden one", async () => {
    render(<InvoiceGenerator />);
    openForm();
    const field = await screen.findByLabelText(/Client name/);
    fireEvent.click(screen.getByRole("button", { name: /Next: Your branding/ }));
    expect(m.error).toHaveBeenCalledWith("Add the client's name first.");
    expect(m.error).not.toHaveBeenCalledWith(expect.stringMatching(/line item descriptions/));
    expect(await screen.findByText("Add the client's name to continue.")).toBeInTheDocument();
    expect(field).toHaveAttribute("aria-invalid", "true");
    expect(screen.getByLabelText("Item 1 description")).toHaveAttribute("aria-invalid", "true");
  });

  it("moves on once the client and the items are filled in", async () => {
    render(<InvoiceGenerator />);
    openForm();
    fireEvent.change(await screen.findByLabelText(/Client name/), { target: { value: "Acme Studio" } });
    fireEvent.change(screen.getByLabelText("Item 1 description"), { target: { value: "Brand film" } });
    fireEvent.click(screen.getByRole("button", { name: /Next: Your branding/ }));
    expect(m.error).not.toHaveBeenCalled();
    expect(await screen.findByRole("button", { name: /Next: Payment/ })).toBeInTheDocument();
  });
});
