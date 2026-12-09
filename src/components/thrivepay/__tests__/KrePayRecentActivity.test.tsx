import { describe, it, expect, vi, beforeEach } from "vitest";
import { fireEvent, render as rtlRender, screen, waitFor, act } from "@testing-library/react";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import type { ReactElement } from "react";

const m = vi.hoisted(() => ({ invoices: [] as Record<string, unknown>[], expenses: [] as Record<string, unknown>[] }));

vi.mock("@/hooks/useAuth", () => ({ useAuth: () => ({ user: { id: "u1" } }) }));
vi.mock("@/integrations/supabase/client", () => ({
  supabase: {
    from: (table: string) => ({ select: () => ({ eq: () => Promise.resolve({ data: table === "invoices" ? m.invoices : m.expenses }) }) }),
  },
}));

import { KrePayRecentActivity } from "../KrePayRecentActivity";
import { useKrePayLiveSync } from "@/hooks/useKrePayLiveSync";

const now = new Date().toISOString();
const invoice = (over: Record<string, unknown> = {}) => ({ id: "a", invoice_number: "INV-1", recipient_name: "Acme", document_type: "invoice", total_amount: 200, amount: null, currency: "EUR", status: "paid", paid_at: now, due_date: null, created_at: now, ...over });
const wallet = [{ id: "t1", type: "payment_received", description: "Gig payout", status: "completed", created_at: new Date(Date.now() - 86_400_000).toISOString() }];

let client: QueryClient;
const render = (ui: ReactElement) => {
  client = new QueryClient({ defaultOptions: { queries: { retry: false } } });
  return rtlRender(<QueryClientProvider client={client}>{ui}</QueryClientProvider>);
};

beforeEach(() => {
  m.invoices = [];
  m.expenses = [];
  localStorage.clear();
});

describe("KrePayRecentActivity", () => {
  it("lists what was created in Kretopia: invoices with their amount, expenses, and wallet movements", async () => {
    m.invoices = [invoice()];
    m.expenses = [{ id: "e", title: "Tripod", vendor: null, amount: 50, currency: "EUR", date: now.slice(0, 10) }];
    render(<KrePayRecentActivity walletTransactions={wallet} onOpenTransaction={vi.fn()} live={false} />);
    expect(await screen.findByText("Invoice paid")).toBeInTheDocument();
    expect(screen.getByText("Tripod")).toBeInTheDocument();
    expect(screen.getByText("Gig payout")).toBeInTheDocument();
    expect(screen.getByText(/200/)).toBeInTheDocument();
    // Real records are there, so the examples stay out until asked for.
    expect(document.querySelectorAll('[data-example="true"]')).toHaveLength(0);
  });

  it("opens a wallet movement's detail", async () => {
    const open = vi.fn();
    render(<KrePayRecentActivity walletTransactions={wallet} onOpenTransaction={open} live={false} />);
    fireEvent.click(await screen.findByRole("button", { name: /Gig payout/ }));
    expect(open).toHaveBeenCalledWith("t1");
  });

  it("shows two labelled examples while there is nothing real, and lets the person hide them", async () => {
    render(<KrePayRecentActivity walletTransactions={[]} onOpenTransaction={vi.fn()} live={false} />);
    await screen.findByText("Hide examples");
    const rows = document.querySelectorAll('[data-example="true"]');
    expect(rows).toHaveLength(2);
    expect(rows[0]).toHaveTextContent("ClientKretopia");
    expect(rows[0]).toHaveTextContent("Example");
    expect(rows[1]).toHaveTextContent("KretopiaClient");
    fireEvent.click(screen.getByRole("button", { name: "Hide examples" }));
    expect(screen.getByText(/Nothing yet\. Invoices you create/)).toBeInTheDocument();
    expect(localStorage.getItem("kretopia-krepay-examples:u1")).toBe("hide");
  });

  it("says Live only while the realtime channel is really subscribed", async () => {
    const { rerender } = render(<KrePayRecentActivity walletTransactions={[]} onOpenTransaction={vi.fn()} live={false} />);
    expect(await screen.findByText("Latest")).toBeInTheDocument();
    rerender(<QueryClientProvider client={client}><KrePayRecentActivity walletTransactions={[]} onOpenTransaction={vi.fn()} live /></QueryClientProvider>);
    expect(screen.getByText("Live")).toBeInTheDocument();
  });

  it("shows a new invoice as soon as the save is announced", async () => {
    function Harness() {
      useKrePayLiveSync("u1");
      return <KrePayRecentActivity walletTransactions={[]} onOpenTransaction={vi.fn()} live={false} />;
    }
    render(<Harness />);
    await screen.findByText("Hide examples");
    m.invoices = [invoice({ id: "new", status: "sent", paid_at: null, recipient_name: "Fresh Client", invoice_number: "INV-NEW" })];
    act(() => { window.dispatchEvent(new CustomEvent("thrivepay:activity-changed")); });
    expect(await screen.findByText("Waiting for payment")).toBeInTheDocument();
    expect(screen.getByText(/Fresh Client/)).toBeInTheDocument();
    await waitFor(() => expect(document.querySelectorAll('[data-example="true"]')).toHaveLength(0));
  });
});
