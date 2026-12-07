import { fireEvent, render, screen } from "@testing-library/react";
import { describe, expect, it, vi } from "vitest";
import { BookingSummaryCard } from "../BookingSummaryCard";
import type { GuestBooking } from "@/lib/booking/bookingPublicEndpoint";

const inMinutes = (m: number) => new Date(Date.now() + m * 60_000).toISOString();

const base = (over: Partial<GuestBooking> = {}): GuestBooking => ({
  project_id: "p1", title: "Small tattoo", kind: "fixed", status: "DEPOSIT_DUE", total_idr: 1_000_000, deposit_due_idr: 300_000, service_slug: "small-tattoo",
  sessions: [{ id: "s1", status: "HELD", start_at: inMinutes(60 * 48), end_at: inMinutes(60 * 50), time_zone: "Asia/Makassar" }],
  hold_expires_at: inMinutes(25), open_quote: null,
  payment_requests: [{ id: "pr1", kind: "deposit", amount_idr: 300_000, status: "OPEN", due_at: null,
    destination: { merchant_name: "Studio Bali", qris_url: "https://signed.example/qris.png", bank_name: "BCA", account_name: "Studio Bali", account_number: "1234567890" } }],
  ...over,
});

describe("BookingSummaryCard", () => {
  it("shows a hold countdown and the deposit instructions, and says the professional confirms", () => {
    render(<BookingSummaryCard booking={base()} ownerName="Noe" />);
    expect(screen.getByRole("timer").textContent).toMatch(/held for/i);
    expect(screen.getByText("1234567890")).toBeTruthy();
    expect(screen.getByAltText(/qris code/i).getAttribute("src")).toBe("https://signed.example/qris.png");
    expect(screen.getByText(/Noe checks their own account/i)).toBeTruthy();
  });

  it("once the hold has run out it hides the payment details and offers another time", () => {
    const onChoose = vi.fn();
    const booking = base({ hold_expires_at: inMinutes(-1) });
    render(<BookingSummaryCard booking={booking} ownerName="Noe" onChooseNewTime={onChoose} />);
    expect(screen.queryByText("1234567890")).toBeNull();
    fireEvent.click(screen.getByRole("button", { name: /choose another time/i }));
    expect(onChoose).toHaveBeenCalledWith(booking);
  });

  it("shows a confirmed deposit as confirmed, without payment instructions", () => {
    const booking = base({ status: "CONFIRMED", hold_expires_at: null });
    booking.payment_requests = [{ ...booking.payment_requests[0], status: "MERCHANT_CONFIRMED" }];
    render(<BookingSummaryCard booking={booking} ownerName="Noe" />);
    expect(screen.getByText(/is confirmed/i)).toBeTruthy();
    expect(screen.queryByText("1234567890")).toBeNull();
  });

  it("only lets the guest accept a quote after ticking the terms", () => {
    const onAccept = vi.fn();
    const booking = base({ kind: "quote", status: "QUOTED", hold_expires_at: null, sessions: [], payment_requests: [],
      open_quote: { id: "q1", version: 1, amount_idr: 2_000_000, deposit_idr: 500_000, scope_summary: "Forearm piece", line_items: [], policy: "48h notice", valid_until: inMinutes(60 * 24), proposed_start_at: null, proposed_end_at: null, time_zone: null } });
    render(<BookingSummaryCard booking={booking} ownerName="Noe" onAcceptQuote={onAccept} />);
    const accept = screen.getByRole("button", { name: /accept quote/i }) as HTMLButtonElement;
    expect(accept.disabled).toBe(true);
    fireEvent.click(screen.getByRole("checkbox"));
    expect(accept.disabled).toBe(false);
    fireEvent.click(accept);
    expect(onAccept).toHaveBeenCalledWith("q1");
  });

  it("tells a quote request that nothing is charged until the quote is accepted", () => {
    render(<BookingSummaryCard booking={base({ kind: "quote", status: "REQUESTED", hold_expires_at: null, sessions: [], payment_requests: [] })} ownerName="Noe" />);
    expect(screen.getByText(/Nothing is charged until you accept/i)).toBeTruthy();
  });
});

describe("direct-payment disclaimer", () => {
  it("is shown, in English and Indonesian, wherever a client is told how to pay", () => {
    render(<BookingSummaryCard booking={{ project_id: "p1", title: "T", kind: "fixed", status: "DEPOSIT_DUE", total_idr: 1, deposit_due_idr: 1, service_slug: null, sessions: [], hold_expires_at: null, open_quote: null,
      payment_requests: [{ id: "r1", kind: "deposit", amount_idr: 1, status: "DUE", due_at: null, destination: { merchant_name: "Noe Studio", qris_url: null, bank_name: "BCA", account_name: "Noe", account_number: "1234567890" } }] }} ownerName="Noe" />);
    const box = screen.getByTestId("payment-disclaimer");
    expect(box.textContent).toMatch(/does not process, hold or guarantee payments/i);
    expect(box.textContent).toMatch(/tidak memproses, menahan, atau menjamin pembayaran/i);
  });
});
