import { describe, it, expect, vi, beforeEach } from "vitest";
import { fireEvent, render as rtlRender, screen, waitFor } from "@testing-library/react";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import type { ReactElement } from "react";

const m = vi.hoisted(() => ({ row: null as null | Record<string, unknown>, rpc: vi.fn(), toast: vi.fn() }));

vi.mock("@/hooks/useAuth", () => ({ useAuth: () => ({ user: { id: "u1" } }) }));
vi.mock("@/hooks/use-toast", () => ({ useToast: () => ({ toast: m.toast }) }));
vi.mock("@/integrations/supabase/client", () => ({
  supabase: {
    from: () => ({ select: () => ({ eq: () => ({ maybeSingle: () => Promise.resolve({ data: m.row }) }) }) }),
    rpc: (...a: unknown[]) => m.rpc(...a),
  },
}));

import { InvoiceSepaBeneficiaryCard } from "../InvoiceSepaBeneficiaryCard";

const render = (ui: ReactElement) =>
  rtlRender(<QueryClientProvider client={new QueryClient({ defaultOptions: { queries: { retry: false } } })}>{ui}</QueryClientProvider>);

// Fictional account: zero digits, no real bank data.
const FULL_IBAN = "NL00INGB0000000012";

beforeEach(() => {
  m.row = { beneficiary_name: "Test Studio", iban: FULL_IBAN, bic: null };
  m.rpc.mockReset().mockResolvedValue({ data: {}, error: null });
  m.toast.mockReset();
});

describe("InvoiceSepaBeneficiaryCard", () => {
  it("shows live linking as disabled, says plainly it is coming soon, and does nothing when pressed", async () => {
    render(<InvoiceSepaBeneficiaryCard />);
    const button = await screen.findByRole("button", { name: /Connect in real time/ });
    expect(button).toBeDisabled();
    expect(button).toHaveAccessibleDescription(/can't see your account or balance.*coming soon/i);
    fireEvent.click(button);
    expect(m.rpc).not.toHaveBeenCalled();
  });

  it("shows the bank and the masked account, never the full IBAN", async () => {
    const { container } = render(<InvoiceSepaBeneficiaryCard />);
    expect(await screen.findByText("ING")).toBeInTheDocument();
    expect(screen.getByText("NL •••• 0012")).toBeInTheDocument();
    expect(container.textContent).not.toContain(FULL_IBAN);
    expect(container.textContent).not.toContain("INGB0000");
  });

  it("offers an empty state and no remove button when nothing is connected", async () => {
    m.row = null;
    render(<InvoiceSepaBeneficiaryCard />);
    expect(await screen.findByText("No bank connected yet")).toBeInTheDocument();
    expect(screen.queryByRole("button", { name: "Remove" })).not.toBeInTheDocument();
  });

  it("asks before removing, and only then calls the owner-only function", async () => {
    render(<InvoiceSepaBeneficiaryCard />);
    fireEvent.click(await screen.findByRole("button", { name: "Remove" }));
    expect(m.rpc).not.toHaveBeenCalled();
    fireEvent.click(screen.getByRole("button", { name: "Remove bank" }));
    await waitFor(() => expect(m.rpc).toHaveBeenCalledWith("remove_invoice_sepa_beneficiary"));
    expect(await screen.findByText("No bank connected yet")).toBeInTheDocument();
  });

  it("keeps the bank when removing fails and says so", async () => {
    m.rpc.mockResolvedValue({ data: null, error: { message: "function does not exist" } });
    render(<InvoiceSepaBeneficiaryCard />);
    fireEvent.click(await screen.findByRole("button", { name: "Remove" }));
    fireEvent.click(screen.getByRole("button", { name: "Remove bank" }));
    await waitFor(() => expect(m.toast).toHaveBeenCalledWith(expect.objectContaining({ title: "Couldn't remove", variant: "destructive" })));
    expect(screen.getByText("NL •••• 0012")).toBeInTheDocument();
  });

  it("names the bank as the IBAN is typed and drops the number after saving", async () => {
    m.row = null;
    const { baseElement } = render(<InvoiceSepaBeneficiaryCard />);
    fireEvent.click(await screen.findByRole("button", { name: /add bank details/i }));
    fireEvent.change(screen.getByLabelText("Beneficiary name"), { target: { value: "Test Studio" } });
    fireEvent.change(screen.getByLabelText("IBAN"), { target: { value: "NL00 RABO 0000 0000 34" } });
    expect(await screen.findByRole("status")).toHaveTextContent("Rabobank");
    fireEvent.click(screen.getByRole("button", { name: "Save" }));
    await waitFor(() => expect(m.rpc).toHaveBeenCalledWith("set_invoice_sepa_beneficiary", { p_beneficiary_name: "Test Studio", p_iban: "NL00 RABO 0000 0000 34", p_bic: null }));
    expect(await screen.findByText("NL •••• 0034")).toBeInTheDocument();
    expect(baseElement.textContent).not.toContain("RABO0000");
    expect(baseElement.textContent).not.toContain("RABO 0000");
  });
});
