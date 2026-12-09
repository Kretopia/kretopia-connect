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
// Recharts needs a measured container, which jsdom does not give.
vi.mock("recharts", () => {
  const Box = ({ children }: { children?: unknown }) => <div>{children as never}</div>;
  return { ResponsiveContainer: Box, AreaChart: Box, Area: () => null, CartesianGrid: () => null, XAxis: () => null, YAxis: () => null, Tooltip: () => null };
});

import { KrePayCommandCenter } from "../KrePayCommandCenter";

const render = (ui: ReactElement) =>
  rtlRender(<QueryClientProvider client={new QueryClient({ defaultOptions: { queries: { retry: false } } })}>{ui}</QueryClientProvider>);

const today = new Date().toISOString();
const props = { onManageBank: vi.fn(), onOpenActivity: vi.fn() };

beforeEach(() => {
  m.invoices = [];
  m.expenses = [];
  m.bank = null;
  props.onManageBank.mockReset();
  props.onOpenActivity.mockReset();
});

describe("KrePayCommandCenter", () => {
  it("shows honest empty states and invents no numbers when there is no data", async () => {
    render(<KrePayCommandCenter {...props} />);
    expect(await screen.findByText(/Totals appear once an invoice or expense has a currency/)).toBeInTheDocument();
    expect(screen.getByText("Nothing yet. Invoices you send and receipts you scan will appear here.")).toBeInTheDocument();
    expect(screen.getByText("No bank yet. Add one so clients can pay you by transfer.")).toBeInTheDocument();
    expect(screen.getByText("Kretopia does not hold or guarantee payments.")).toBeInTheDocument();
    expect(screen.queryByText(/Income ·/)).not.toBeInTheDocument();
  });

  it("opens the existing scan flow and invoice flow by event, and the bank manager by callback", async () => {
    const events: string[] = [];
    const listen = (e: Event) => events.push(`${e.type}:${JSON.stringify((e as CustomEvent).detail ?? null)}`);
    window.addEventListener("thrivepay:scan-receipt", listen);
    window.addEventListener("thrivepay:create-document", listen);
    render(<KrePayCommandCenter {...props} />);
    fireEvent.click(await screen.findByRole("button", { name: /^Scan$/ }));
    fireEvent.click(screen.getByRole("button", { name: /Create invoice/ }));
    fireEvent.click(await screen.findByRole("button", { name: /^Add$/ }));
    window.removeEventListener("thrivepay:scan-receipt", listen);
    window.removeEventListener("thrivepay:create-document", listen);
    expect(events).toEqual(['thrivepay:scan-receipt:null', 'thrivepay:create-document:{"type":"invoice"}']);
    expect(props.onManageBank).toHaveBeenCalledTimes(1);
  });

  it("totals real records in their own currency and lists them", async () => {
    m.invoices = [
      { id: "a", invoice_number: "INV-1", recipient_name: "Acme", document_type: "invoice", total_amount: 200, amount: null, currency: "EUR", status: "paid", paid_at: today, due_date: null, created_at: today },
      { id: "b", invoice_number: "INV-2", recipient_name: null, document_type: "invoice", total_amount: 80, amount: null, currency: "EUR", status: "sent", paid_at: null, due_date: null, created_at: today },
    ];
    m.expenses = [{ id: "e", title: "Tripod", vendor: null, amount: 50, currency: "EUR", date: today.slice(0, 10) }];
    render(<KrePayCommandCenter {...props} />);
    const income = await screen.findByText("Income · 30d");
    expect(income.parentElement?.parentElement).toHaveTextContent("200");
    expect(screen.getByText("Owed to you").parentElement?.parentElement).toHaveTextContent("80");
    expect(screen.getByText("Net · 30d").parentElement?.parentElement).toHaveTextContent("150");
    expect(screen.getByText("Tripod")).toBeInTheDocument();
    expect(screen.getByText("Invoice paid")).toBeInTheDocument();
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
