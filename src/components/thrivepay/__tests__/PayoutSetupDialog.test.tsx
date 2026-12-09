import { describe, it, expect, vi, beforeEach } from "vitest";
import { fireEvent, render, screen, waitFor } from "@testing-library/react";

const m = vi.hoisted(() => ({ invoke: vi.fn(), assign: vi.fn() }));
vi.mock("@/integrations/supabase/client", () => ({ supabase: { functions: { invoke: (...a: unknown[]) => m.invoke(...a) } } }));

import { PayoutSetupDialog } from "../PayoutSetupDialog";

const props = { open: true, onOpenChange: vi.fn(), status: "not_connected", onConnected: vi.fn() };

beforeEach(() => {
  m.invoke.mockReset();
  m.assign.mockReset();
  props.onOpenChange.mockReset();
  props.onConnected.mockReset();
  Object.defineProperty(window, "location", { value: { ...window.location, assign: m.assign }, writable: true });
});

describe("PayoutSetupDialog", () => {
  it("explains the three steps in a modal and says Kretopia holds nothing", () => {
    render(<PayoutSetupDialog {...props} />);
    expect(screen.getByRole("dialog", { name: /Set up your payout account/ })).toBeInTheDocument();
    expect(screen.getByText(/Confirm who you are/)).toBeInTheDocument();
    expect(screen.getByText(/doesn't hold or guarantee payments/)).toBeInTheDocument();
  });

  it("goes to Stripe's page in this tab once the service returns the link", async () => {
    m.invoke.mockResolvedValue({ data: { url: "https://connect.stripe.com/setup/abc", status: "pending" }, error: null });
    render(<PayoutSetupDialog {...props} />);
    fireEvent.click(screen.getByRole("button", { name: /Continue to Stripe/ }));
    await waitFor(() => expect(m.assign).toHaveBeenCalledWith("https://connect.stripe.com/setup/abc"));
    expect(m.invoke).toHaveBeenCalledWith("create-connect-account");
  });

  it("keeps the failure in the modal with its reason and a retry, instead of a bare notification", async () => {
    m.invoke.mockResolvedValue({
      data: null,
      error: { name: "FunctionsHttpError", message: "Edge Function returned a non-2xx status code", context: new Response(JSON.stringify({ error: "Stripe not configured", message: "STRIPE_SECRET_KEY is not set." }), { status: 500 }) },
    });
    render(<PayoutSetupDialog {...props} />);
    fireEvent.click(screen.getByRole("button", { name: /Continue to Stripe/ }));
    expect(await screen.findByRole("alert")).toHaveTextContent(/isn't switched on yet/);
    expect(screen.getByRole("button", { name: "Try again" })).toBeInTheDocument();
    expect(m.assign).not.toHaveBeenCalled();
  });

  it("refuses a link that is not https", async () => {
    m.invoke.mockResolvedValue({ data: { url: "javascript:alert(1)" }, error: null });
    render(<PayoutSetupDialog {...props} />);
    fireEvent.click(screen.getByRole("button", { name: /Continue to Stripe/ }));
    expect(await screen.findByRole("alert")).toHaveTextContent(/didn't return Stripe's setup page/);
    expect(m.assign).not.toHaveBeenCalled();
  });

  it("tells a connected person so and refreshes the page's status", async () => {
    m.invoke.mockResolvedValue({ data: { status: "active", message: "Account already connected" }, error: null });
    render(<PayoutSetupDialog {...props} />);
    fireEvent.click(screen.getByRole("button", { name: /Continue to Stripe/ }));
    expect(await screen.findByRole("status")).toHaveTextContent(/already connected/);
    expect(props.onConnected).toHaveBeenCalledTimes(1);
  });

  it("offers to finish an unfinished setup and lists what Stripe still needs", () => {
    render(<PayoutSetupDialog {...props} status="restricted" requirements={["Verify your identity"]} />);
    expect(screen.getByRole("dialog", { name: /Finish your payout setup/ })).toBeInTheDocument();
    expect(screen.getByText("• Verify your identity")).toBeInTheDocument();
  });
});
