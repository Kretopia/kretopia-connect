import { describe, expect, it, vi, beforeEach } from "vitest";
import { act, render, screen, waitFor } from "@testing-library/react";
import { MemoryRouter, useNavigate } from "react-router-dom";

// What KrePay does while it loads: it draws as soon as the account row is known (Stripe's balance fills in later), it reads the wallet's balance
// and its transactions together, and it does not read any of it again when only the address changes.
const m = vi.hoisted(() => ({
  rpc: vi.fn(),
  invoke: vi.fn(),
  wallets: vi.fn(),
  transactions: vi.fn(),
  navigate: null as null | ((to: string) => void),
}));

vi.mock("@/integrations/supabase/client", () => {
  const chain = (table: string) => {
    const self: Record<string, unknown> = {};
    const proxy: unknown = new Proxy(self, {
      get(_t, prop) {
        if (prop === "maybeSingle") return () => (table === "wallets" ? m.wallets() : Promise.resolve({ data: null }));
        if (prop === "then") return (ok: (v: unknown) => unknown, bad: (e: unknown) => unknown) => (table === "transactions" ? m.transactions() : Promise.resolve({ data: [] })).then(ok, bad);
        return () => proxy;
      },
    });
    return proxy;
  };
  return { supabase: { rpc: (...a: unknown[]) => m.rpc(...a), functions: { invoke: (...a: unknown[]) => m.invoke(...a) }, from: chain } };
});
vi.mock("@/hooks/useAuth", () => ({ useAuth: () => ({ user: { id: "u1" } }) }));
vi.mock("@/hooks/use-toast", () => ({ useToast: () => ({ toast: vi.fn() }) }));
vi.mock("@/hooks/useAccountTone", () => ({ useAccountTone: () => ({ isBusiness: false, tone: "creative" }) }));
vi.mock("@/components/SEO", () => ({ SEO: () => null }));
vi.mock("@/components/FeeStructure", () => ({ FeeStructure: () => null }));
vi.mock("@/components/FeeCalculator", () => ({ FeeCalculator: () => null }));
vi.mock("@/components/FreeTierGate", () => ({ FreeTierGate: ({ children }: { children?: unknown }) => <>{children as never}</> }));
vi.mock("@/components/wallet/WalletTopUpDialog", () => ({ WalletTopUpDialog: () => null }));
vi.mock("@/components/wallet/ThriveWalletCard", () => ({ ThriveWalletCard: () => null }));
vi.mock("@/components/wallet/WalletTransferDialog", () => ({ WalletTransferDialog: () => null }));
vi.mock("@/components/project/AccountingDashboard", () => ({ AccountingDashboard: () => null }));
vi.mock("@/components/thrivepay/KrePayDashboard", () => ({ KrePayDashboard: () => null }));
vi.mock("@/components/thrivepay/SnapReceiptFAB", () => ({ SnapReceiptFAB: () => null }));
vi.mock("@/components/thrivepay/PaymentLinksSection", () => ({ PaymentLinksSection: () => null }));
vi.mock("@/components/thrivepay/TransactionDetailDrawer", () => ({ TransactionDetailDrawer: () => null }));
vi.mock("@/components/thrivepay/TrustControlsCard", () => ({ TrustControlsCard: () => null }));
vi.mock("@/components/thrivepay/SubscriptionBillingCard", () => ({ SubscriptionBillingCard: () => null }));
vi.mock("@/components/thrivepay/InvoiceSepaBeneficiaryCard", () => ({ InvoiceSepaBeneficiaryCard: () => null }));
vi.mock("@/components/features/FeaturePageHeader", () => ({ FeaturePageHeader: () => null }));
vi.mock("@/components/studio-reference/StudioFeatureShell", () => ({ StudioFeatureShell: ({ children }: { children?: unknown }) => <div>{children as never}</div> }));

import ThrivePay from "../ThrivePay";

function Nav() {
  const go = useNavigate();
  m.navigate = go;
  return null;
}
const mount = () => render(<MemoryRouter initialEntries={["/thrivepay"]}><Nav /><ThrivePay /></MemoryRouter>);

beforeEach(() => {
  m.rpc.mockReset().mockResolvedValue({ data: [{ stripe_account_id: "acct_1", stripe_account_status: "active", subscription_tier: "free" }] });
  m.invoke.mockReset().mockReturnValue(new Promise(() => {})); // Stripe's balance never answers: the page must not wait for it
  m.wallets.mockReset().mockResolvedValue({ data: { user_id: "u1", balance: 5 } });
  m.transactions.mockReset().mockResolvedValue({ data: [] });
});

describe("KrePay loading", () => {
  it("draws the page as soon as the account is known, without waiting for Stripe's balance", async () => {
    mount();
    expect(await screen.findByRole("region", { name: "Subscription and billing" })).toBeInTheDocument();
    expect(m.invoke).toHaveBeenCalledWith("get-connect-balance");
  });

  it("asks for the wallet's balance and its transactions together", async () => {
    let releaseWallet: (v: unknown) => void = () => {};
    m.wallets.mockReturnValue(new Promise((r) => { releaseWallet = r; }));
    mount();
    // the balance is still pending, and the transactions have already been asked for
    await waitFor(() => expect(m.transactions).toHaveBeenCalledTimes(1));
    expect(m.wallets).toHaveBeenCalledTimes(1);
    releaseWallet({ data: { user_id: "u1", balance: 5 } });
  });

  it("does not read the account or the wallet again when only the address changes", async () => {
    mount();
    await screen.findByRole("region", { name: "Subscription and billing" });
    expect(m.rpc).toHaveBeenCalledTimes(1);
    await act(async () => { m.navigate?.("/thrivepay?tab=invoices"); });
    await act(async () => { m.navigate?.("/thrivepay?tab=earnings"); });
    expect(m.rpc).toHaveBeenCalledTimes(1);
    expect(m.wallets).toHaveBeenCalledTimes(1);
    expect(m.invoke).toHaveBeenCalledTimes(1);
  });
});
