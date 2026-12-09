import { describe, it, expect, vi, beforeEach } from "vitest";
import { fireEvent, render as rtlRender, screen, waitFor } from "@testing-library/react";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import type { ReactElement } from "react";

const m = vi.hoisted(() => ({
  invoices: [] as Record<string, unknown>[],
  expenses: [] as Record<string, unknown>[],
  bank: null as null | Record<string, unknown>,
}));

vi.mock("@/hooks/useAuth", () => ({ useAuth: () => ({ user: { id: "u1" } }) }));
vi.mock("@/integrations/supabase/client", () => ({
  supabase: {
    from: (table: string) => ({
      select: () => ({
        eq: () => {
          if (table === "invoice_sepa_beneficiaries") return { maybeSingle: () => Promise.resolve({ data: m.bank }) };
          return Promise.resolve({ data: table === "invoices" ? m.invoices : m.expenses });
        },
      }),
    }),
  },
}));

import { KrePayCommandCenter } from "../KrePayCommandCenter";

const render = (ui: ReactElement) =>
  rtlRender(<QueryClientProvider client={new QueryClient({ defaultOptions: { queries: { retry: false } } })}>{ui}</QueryClientProvider>);

const today = new Date().toISOString();
const props = { onCreateInvoice: vi.fn(), onOpenActivity: vi.fn() };

beforeEach(() => {
  m.invoices = [];
  m.expenses = [];
  m.bank = null;
  props.onCreateInvoice.mockReset();
  props.onOpenActivity.mockReset();
  localStorage.clear();
});

describe("KrePayCommandCenter", () => {
  it("shows honest empty figures and invents no numbers", async () => {
    render(<KrePayCommandCenter {...props} />);
    expect(await screen.findByText("Your first invoice or receipt sets your currency.")).toBeInTheDocument();
    expect(screen.getByText("Add your bank so clients can pay you by transfer.")).toBeInTheDocument();
    expect(screen.getByText("Kretopia does not hold or guarantee payments.")).toBeInTheDocument();
    expect(screen.getByText("Owed to you").nextElementSibling).toHaveTextContent("—");
    expect(document.querySelectorAll('[data-example="true"]')).toHaveLength(0);
  });

  it("has one central 'Create invoice' that starts the invoice flow, and no duplicate activity card", async () => {
    render(<KrePayCommandCenter {...props} />);
    await screen.findByText("Owed to you");
    const buttons = screen.getAllByRole("button", { name: /^Create invoice$/i });
    expect(buttons).toHaveLength(1);
    fireEvent.click(buttons[0]);
    expect(props.onCreateInvoice).toHaveBeenCalledTimes(1);
    expect(screen.queryByText("Income and outgoing")).not.toBeInTheDocument();
    expect(screen.queryByText("Latest activity")).not.toBeInTheDocument();
  });

  it("is branded with the Kretopia lockup", async () => {
    render(<KrePayCommandCenter {...props} />);
    await screen.findByText("Owed to you");
    expect(document.querySelector('img[src*="kretopia"]')).not.toBeNull();
  });

  it("opens the bank modal in place, never navigates away, and keeps scan and drafting off the hero", async () => {
    render(<KrePayCommandCenter {...props} />);
    expect(screen.queryByRole("button", { name: /Scan a receipt/ })).not.toBeInTheDocument();
    expect(screen.queryByRole("button", { name: /Kreto drafts it/ })).not.toBeInTheDocument();
    fireEvent.click(await screen.findByRole("button", { name: /Add bank/ }));
    // The bank modal opens right here, with the bank field and the IBAN.
    expect(await screen.findByRole("dialog", { name: /Add your bank/ })).toBeInTheDocument();
    expect(screen.getByLabelText("IBAN")).toBeInTheDocument();
    expect(props.onCreateInvoice).not.toHaveBeenCalled();
  });

  it("draws the proofs slot even before there is any currency", async () => {
    render(<KrePayCommandCenter {...props} proofs={<p>proofs slot</p>} />);
    expect(await screen.findByText("proofs slot")).toBeInTheDocument();
  });

  it("totals real records in their own currency", async () => {
    m.invoices = [
      { id: "a", invoice_number: "INV-1", recipient_name: "Acme", document_type: "invoice", total_amount: 200, amount: null, currency: "EUR", status: "paid", paid_at: today, due_date: null, created_at: today },
      { id: "b", invoice_number: "INV-2", recipient_name: null, document_type: "invoice", total_amount: 80, amount: null, currency: "EUR", status: "sent", paid_at: null, due_date: null, created_at: today },
    ];
    m.expenses = [{ id: "e", title: "Tripod", vendor: null, amount: 50, currency: "EUR", date: today.slice(0, 10) }];
    render(<KrePayCommandCenter {...props} />);
    const received = await screen.findByText(/^Received · 30 days$/);
    expect(received.parentElement?.nextElementSibling).toHaveTextContent("200");
    expect(screen.getByText(/^Spent · 30 days$/).parentElement?.nextElementSibling).toHaveTextContent("50");
    expect(screen.getAllByText("Owed to you")[0].nextElementSibling).toHaveTextContent("80");
    // The cash-flow chart offers the same numbers as a table, and a range switch.
    expect(screen.getByRole("button", { name: "7d" })).toBeInTheDocument();
    expect(screen.getAllByText("View as table").length).toBeGreaterThan(0);
  });

  it("leaves records without a currency out of the totals and offers to add one", async () => {
    m.invoices = [{ id: "n", invoice_number: null, recipient_name: null, document_type: "invoice", total_amount: 999, amount: null, currency: null, status: "sent", paid_at: null, due_date: null, created_at: today }];
    render(<KrePayCommandCenter {...props} />);
    expect(await screen.findByText(/1 record has no currency/)).toBeInTheDocument();
    expect(screen.queryByText(/999/)).not.toBeInTheDocument();
    fireEvent.click(screen.getByRole("button", { name: "Add currency" }));
    expect(props.onOpenActivity).toHaveBeenCalledTimes(1);
  });

  it("opens the bank modal from Manage with the current bank in it", async () => {
    m.bank = { beneficiary_name: "Test Studio", iban: "NL00INGB0000000012", bic: null };
    render(<KrePayCommandCenter {...props} />);
    fireEvent.click(await screen.findByRole("button", { name: "Manage" }));
    const dialog = await screen.findByRole("dialog", { name: /Manage your bank/ });
    expect(dialog).toHaveTextContent("NL •••• 0012");
    expect(screen.getByRole("button", { name: /Remove this bank/ })).toBeInTheDocument();
  });

  it("shows the connected bank masked, never the full number", async () => {
    m.bank = { beneficiary_name: "Test Studio", iban: "NL00INGB0000000012", bic: null };
    const { container } = render(<KrePayCommandCenter {...props} />);
    expect(await screen.findByText("NL •••• 0012")).toBeInTheDocument();
    await waitFor(() => expect(screen.getByText("ING")).toBeInTheDocument());
    expect(container.textContent).not.toContain("INGB0000");
  });
});
