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
const props = { onCreateInvoice: vi.fn(), onManageBank: vi.fn(), onOpenActivity: vi.fn() };

beforeEach(() => {
  m.invoices = [];
  m.expenses = [];
  m.bank = null;
  props.onCreateInvoice.mockReset();
  props.onManageBank.mockReset();
  props.onOpenActivity.mockReset();
  localStorage.clear();
});

describe("KrePayCommandCenter", () => {
  it("invents no numbers when there is no data, and labels the examples it shows", async () => {
    render(<KrePayCommandCenter {...props} />);
    expect(await screen.findByText("Your first invoice or receipt sets your currency.")).toBeInTheDocument();
    expect(screen.getByText("Add your bank so clients can pay you by transfer.")).toBeInTheDocument();
    expect(screen.getByText("Kretopia does not hold or guarantee payments.")).toBeInTheDocument();
    // One payment in and one out, both marked as examples and neither counted anywhere.
    const rows = document.querySelectorAll('[data-example="true"]');
    expect(rows).toHaveLength(2);
    expect(rows[0]).toHaveTextContent("ClientKretopia");
    expect(rows[0]).toHaveTextContent("Example");
    expect(rows[0]).toHaveTextContent("+");
    expect(rows[1]).toHaveTextContent("KretopiaClient");
    expect(rows[1]).toHaveTextContent("Example");
    expect(screen.getByText("Owed to you").nextElementSibling).toHaveTextContent("—");
  });

  it("has no second 'Create invoice', no chart cards and no duplicate activity card", async () => {
    render(<KrePayCommandCenter {...props} />);
    await screen.findByText("Owed to you");
    expect(screen.queryByRole("button", { name: /^Create invoice$/i })).not.toBeInTheDocument();
    expect(screen.queryByText("Income and outgoing")).not.toBeInTheDocument();
    expect(screen.queryByText("Latest activity")).not.toBeInTheDocument();
    expect(screen.queryByRole("button", { name: "7d" })).not.toBeInTheDocument();
  });

  it("lets the person hide the examples and remembers it", async () => {
    render(<KrePayCommandCenter {...props} />);
    fireEvent.click(await screen.findByRole("button", { name: "Hide examples" }));
    expect(document.querySelectorAll('[data-example="true"]')).toHaveLength(0);
    expect(screen.getByText("Nothing yet. Invoices you send and receipts you scan appear here.")).toBeInTheDocument();
    expect(localStorage.getItem("kretopia-krepay-examples:u1")).toBe("hide");
    fireEvent.click(screen.getByRole("button", { name: "Show examples" }));
    expect(document.querySelectorAll('[data-example="true"]')).toHaveLength(2);
  });

  it("opens the scan flow by event, and Kreto's draft and the bank manager by callback", async () => {
    const events: string[] = [];
    const listen = (e: Event) => events.push(`${e.type}:${JSON.stringify((e as CustomEvent).detail ?? null)}`);
    window.addEventListener("thrivepay:scan-receipt", listen);
    render(<KrePayCommandCenter {...props} />);
    fireEvent.click(await screen.findByRole("button", { name: /Scan a receipt/ }));
    fireEvent.click(await screen.findByRole("button", { name: /Add bank/ }));
    window.removeEventListener("thrivepay:scan-receipt", listen);
    expect(events).toEqual(["thrivepay:scan-receipt:null"]);
    expect(props.onManageBank).toHaveBeenCalledTimes(1);
    expect(props.onCreateInvoice).not.toHaveBeenCalled();
  });

  it("totals real records in their own currency, lists them, and shows no examples beside them", async () => {
    m.invoices = [
      { id: "a", invoice_number: "INV-1", recipient_name: "Acme", document_type: "invoice", total_amount: 200, amount: null, currency: "EUR", status: "paid", paid_at: today, due_date: null, created_at: today },
      { id: "b", invoice_number: "INV-2", recipient_name: null, document_type: "invoice", total_amount: 80, amount: null, currency: "EUR", status: "sent", paid_at: null, due_date: null, created_at: today },
    ];
    m.expenses = [{ id: "e", title: "Tripod", vendor: null, amount: 50, currency: "EUR", date: today.slice(0, 10) }];
    render(<KrePayCommandCenter {...props} />);
    expect(await screen.findByText(/Get paid · received 30d/)).toBeInTheDocument();
    expect(screen.getByText(/Get paid · received 30d/).nextElementSibling).toHaveTextContent("200");
    expect(screen.getByText(/Pay · spent 30d/).nextElementSibling).toHaveTextContent("50");
    expect(screen.getByText("Owed to you").nextElementSibling).toHaveTextContent("80");
    expect(screen.getByText("Tripod")).toBeInTheDocument();
    expect(screen.getByText("Invoice paid")).toBeInTheDocument();
    expect(document.querySelectorAll('[data-example="true"]')).toHaveLength(0);
  });

  it("can bring the examples back next to real records without changing a total", async () => {
    m.invoices = [{ id: "a", invoice_number: "INV-1", recipient_name: "Acme", document_type: "invoice", total_amount: 200, amount: null, currency: "EUR", status: "paid", paid_at: today, due_date: null, created_at: today }];
    render(<KrePayCommandCenter {...props} />);
    fireEvent.click(await screen.findByRole("button", { name: "Show examples" }));
    expect(document.querySelectorAll('[data-example="true"]')).toHaveLength(2);
    expect(screen.getByText(/Get paid · received 30d/).nextElementSibling).toHaveTextContent("200");
    expect(screen.getByText(/Get paid · received 30d/).nextElementSibling).not.toHaveTextContent("2,000");
  });

  it("leaves records without a currency out of the totals and offers to add one", async () => {
    m.invoices = [{ id: "n", invoice_number: null, recipient_name: null, document_type: "invoice", total_amount: 999, amount: null, currency: null, status: "sent", paid_at: null, due_date: null, created_at: today }];
    render(<KrePayCommandCenter {...props} />);
    expect(await screen.findByText(/1 record has no currency/)).toBeInTheDocument();
    expect(screen.queryByText(/999/)).not.toBeInTheDocument();
    fireEvent.click(screen.getByRole("button", { name: "Add currency" }));
    expect(props.onOpenActivity).toHaveBeenCalledTimes(1);
  });

  it("shows the connected bank masked, never the full number", async () => {
    m.bank = { beneficiary_name: "Test Studio", iban: "NL00INGB0000000012", bic: null };
    const { container } = render(<KrePayCommandCenter {...props} />);
    expect(await screen.findByText("NL •••• 0012")).toBeInTheDocument();
    await waitFor(() => expect(screen.getByText("ING")).toBeInTheDocument());
    expect(container.textContent).not.toContain("INGB0000");
  });
});
