import { describe, it, expect, vi, beforeEach } from "vitest";
import { fireEvent, render as rtlRender, screen, waitFor } from "@testing-library/react";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import type { ReactElement } from "react";

const m = vi.hoisted(() => ({ invoke: vi.fn() }));
vi.mock("@/integrations/supabase/client", () => ({
  supabase: { functions: { invoke: (...a: unknown[]) => m.invoke(...a) }, from: () => { throw new Error("the dialog must not write or read other tables here"); } },
}));

import { KretoInvoicePrefillDialog } from "../KretoInvoicePrefillDialog";

const render = (ui: ReactElement) => rtlRender(<QueryClientProvider client={new QueryClient()}>{ui}</QueryClientProvider>);

const prefill = {
  source: "text", client_name: "Acme Studio", client_email: null, currency: "EUR", due_date: "2026-12-30", notes: null, tax_rate: null,
  line_items: [{ description: "Photo shoot", quantity: 2, rate: 400, amount: 800, confidence: 0.4 }],
  subtotal: 800, tax_amount: 0, total: 800, project_id: null, milestone_id: null,
  confidence: { client_name: 0.9, client_email: 0, currency: 0.9, due_date: 0.8, notes: 0, tax_rate: 0 },
  uncertain: ["client_email", "notes", "tax_rate", "line_items.0"], draft_only: true,
};

beforeEach(() => m.invoke.mockReset());

describe("KretoInvoicePrefillDialog", () => {
  it("shows what Kreto found, marks the uncertain fields, says it is a draft, and hands it on only when asked", async () => {
    m.invoke.mockResolvedValue({ data: { prefill }, error: null });
    const onUse = vi.fn();
    render(<KretoInvoicePrefillDialog open onOpenChange={() => {}} onUse={onUse} />);
    fireEvent.change(screen.getByLabelText(/Paste an email/), { target: { value: "Photo shoot for Acme, 2 days at 400 EUR" } });
    fireEvent.click(screen.getByRole("button", { name: /Read it/ }));
    expect(await screen.findByText(/Draft only\. Nothing is saved, sent or paid/)).toBeInTheDocument();
    expect(m.invoke).toHaveBeenCalledWith("kreto-invoice-prefill", { body: { source: "text", text: "Photo shoot for Acme, 2 days at 400 EUR" } });
    expect(screen.getByText("Acme Studio")).toBeInTheDocument();
    expect(screen.getAllByText("Check").length).toBe(4);
    expect(screen.getAllByText("Not found").length).toBeGreaterThan(0);
    expect(onUse).not.toHaveBeenCalled();
    fireEvent.click(screen.getByRole("button", { name: "Use in invoice" }));
    expect(onUse).toHaveBeenCalledWith(expect.objectContaining({ draft_only: true, total: 800 }));
  });

  it("says plainly that nothing changed when Kreto couldn't read the document", async () => {
    m.invoke.mockResolvedValue({ data: { error: "I couldn't find invoice details I could trust in that. Nothing was changed." }, error: { message: "422" } });
    render(<KretoInvoicePrefillDialog open onOpenChange={() => {}} onUse={vi.fn()} />);
    fireEvent.change(screen.getByLabelText(/Paste an email/), { target: { value: "hello there" } });
    fireEvent.click(screen.getByRole("button", { name: /Read it/ }));
    await waitFor(() => expect(screen.getByRole("alert")).toHaveTextContent("Nothing was changed"));
    expect(screen.queryByRole("button", { name: "Use in invoice" })).not.toBeInTheDocument();
  });

  it("keeps one size and one footer through the source, reading and review states", async () => {
    let resolve: (v: unknown) => void = () => {};
    m.invoke.mockReturnValue(new Promise((r) => { resolve = r; }));
    render(<KretoInvoicePrefillDialog open onOpenChange={() => {}} onUse={vi.fn()} />);
    const size = () => screen.getByRole("dialog").className.split(" ").filter((c) => /^(h-|max-w-|w-)/.test(c)).sort().join(" ");
    const before = size();
    fireEvent.change(screen.getByLabelText(/Paste an email/), { target: { value: "Photo shoot for Acme, 2 days at 400 EUR" } });
    fireEvent.click(screen.getByRole("button", { name: /Read it/ }));
    expect(await screen.findByText("Kreto is reading…")).toBeInTheDocument();
    expect(size()).toBe(before);
    resolve({ data: { prefill }, error: null });
    expect(await screen.findByText(/Draft only/)).toBeInTheDocument();
    expect(size()).toBe(before);
    expect(screen.getByText(/fields sure/)).toBeInTheDocument();
    expect(screen.getByText("Proposed total")).toBeInTheDocument();
  });

  it("offers examples that only fill the box, and never read anything by themselves", () => {
    render(<KretoInvoicePrefillDialog open onOpenChange={() => {}} onUse={vi.fn()} />);
    fireEvent.click(screen.getByRole("button", { name: "Photo shoot" }));
    expect((screen.getByLabelText(/Paste an email/) as HTMLTextAreaElement).value).toMatch(/Acme Studio/);
    expect(m.invoke).not.toHaveBeenCalled();
  });
});
