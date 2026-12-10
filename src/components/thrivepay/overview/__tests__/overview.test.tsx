import { describe, it, expect, vi } from "vitest";
import { fireEvent, render, screen } from "@testing-library/react";
import { MemoryRouter } from "react-router-dom";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import type { ReactElement } from "react";

vi.mock("@/integrations/supabase/client", () => ({
  supabase: { functions: { invoke: vi.fn(() => Promise.resolve({ data: { available: 120, pending: 30, currency: "eur" }, error: null })) } },
}));

import { PaymentProofDialog } from "../PaymentProofDialog";
import { KrePayProofs } from "../KrePayProofs";
import { StripeConnectPanel } from "../StripeConnectPanel";
import { toProof } from "@/lib/krePayProofs";

const wrap = (ui: ReactElement) => render(<MemoryRouter><QueryClientProvider client={new QueryClient()}>{ui}</QueryClientProvider></MemoryRouter>);
const row = (over: Record<string, unknown> = {}) => ({ id: "abcd1234-0000", invoice_number: "INV-7", recipient_name: "Acme", total_amount: 200, amount: null, currency: "EUR", status: "paid", paid_at: new Date().toISOString(), created_at: new Date().toISOString(), due_date: null, ...over });

describe("payment proofs", () => {
  it("says a Stripe-referenced payment is confirmed by Stripe", () => {
    const proof = toProof(row({ stripe_payment_intent_id: "pi_3abcdefghijklmn" }) as never)!;
    wrap(<PaymentProofDialog proof={proof} onOpenChange={() => {}} />);
    expect(screen.getByText(/Confirmed by Stripe\./)).toBeInTheDocument();
    expect(screen.getByText(`Reference ${proof.reference}`)).toBeInTheDocument();
    expect(screen.queryByText(/pi_3abcdefghijklmn/)).not.toBeInTheDocument();
  });

  it("never borrows Stripe's authority for a payment the issuer recorded", () => {
    const proof = toProof(row() as never)!;
    wrap(<PaymentProofDialog proof={proof} onOpenChange={() => {}} />);
    expect(screen.getByText(/Recorded by the issuer\./)).toBeInTheDocument();
    expect(screen.queryByText(/Confirmed by Stripe\./)).not.toBeInTheDocument();
  });

  it("lists proofs and opens one on click, and is honest when empty", () => {
    const onOpen = vi.fn();
    const proof = toProof(row() as never)!;
    const { rerender } = wrap(<KrePayProofs proofs={[proof]} loading={false} failed={false} live onRetry={() => {}} onOpen={onOpen} onUseDraft={() => {}} />);
    fireEvent.click(screen.getByRole("button", { name: /Acme/ }));
    expect(onOpen).toHaveBeenCalledWith(proof);
    rerender(<MemoryRouter><QueryClientProvider client={new QueryClient()}><KrePayProofs proofs={[]} loading={false} failed={false} live={false} onRetry={() => {}} onOpen={onOpen} onUseDraft={() => {}} /></QueryClientProvider></MemoryRouter>);
    expect(screen.getByText(/No payments yet/)).toBeInTheDocument();
  });
});

describe("proofs actions", () => {
  it("puts 'Scan a receipt' and 'Kreto drafts it' on the proofs panel", () => {
    const events: string[] = [];
    const listen = (e: Event) => events.push(e.type);
    window.addEventListener("thrivepay:scan-receipt", listen);
    wrap(<KrePayProofs proofs={[]} loading={false} failed={false} live onRetry={() => {}} onOpen={() => {}} onUseDraft={() => {}} />);
    fireEvent.click(screen.getByRole("button", { name: /Scan a receipt/ }));
    window.removeEventListener("thrivepay:scan-receipt", listen);
    expect(events).toEqual(["thrivepay:scan-receipt"]);
    expect(screen.getByRole("button", { name: /Kreto drafts it/ })).toBeInTheDocument();
  });
});

describe("StripeConnectPanel", () => {
  const base = { details: null, checking: false, onSetup: vi.fn(), onRefresh: vi.fn(), onManage: vi.fn() };
  it("offers setup when no account is connected", () => {
    wrap(<StripeConnectPanel {...base} status="not_connected" />);
    fireEvent.click(screen.getByRole("button", { name: /Set up payout account/ }));
    expect(base.onSetup).toHaveBeenCalled();
    expect(screen.getByText(/does not hold or guarantee payments/)).toBeInTheDocument();
  });
  it("lists what Stripe still needs for an unfinished account", () => {
    wrap(<StripeConnectPanel {...base} status="restricted" details={{ requirements: ["Verify your ID"], detailsSubmitted: true }} />);
    expect(screen.getByText("• Verify your ID")).toBeInTheDocument();
    expect(screen.getByRole("button", { name: /Complete setup/ })).toBeInTheDocument();
  });
  it("shows Stripe's own balance once active", async () => {
    wrap(<StripeConnectPanel {...base} status="active" />);
    expect(await screen.findByText(/Available at Stripe/)).toBeInTheDocument();
    expect(screen.getByRole("button", { name: /Open Stripe dashboard/ })).toBeInTheDocument();
  });
});

import { Tabs } from "@/components/ui/tabs";
import { CreditCard } from "lucide-react";
import { KrePayTabBar } from "../KrePayTabs";

describe("KrePayTabBar", () => {
  it("marks the tab that is on, and draws no bar under any tab", () => {
    const defs = [
      { id: "a", label: "One", hint: "first", icon: CreditCard, scene: "krepay" as const },
      { id: "b", label: "Two", hint: "second", icon: CreditCard, scene: "workspace" as const },
    ];
    const { container } = render(<Tabs value="b"><KrePayTabBar tabs={defs} /></Tabs>);
    expect(screen.getByRole("tab", { name: /Two/ })).toHaveAttribute("data-state", "active");
    expect(screen.getByRole("tab", { name: /One/ })).toHaveAttribute("data-state", "inactive");
    expect(container.querySelector(".bg-gradient-to-r, .bg-gradient-to-t")).toBeNull();
  });
});
