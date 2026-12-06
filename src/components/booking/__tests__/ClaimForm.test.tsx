import { fireEvent, render, screen, waitFor } from "@testing-library/react";
import { describe, expect, it, vi } from "vitest";
import { BookingSummaryCard } from "../BookingSummaryCard";
import type { GuestBooking } from "@/lib/booking/bookingPublicEndpoint";

const base = (claim: unknown = null): GuestBooking => ({
  project_id: "p1", title: "Small tattoo", kind: "fixed", status: "DEPOSIT_DUE", total_idr: 1_500_000, deposit_due_idr: 300_000, service_slug: "small-tattoo",
  sessions: [], hold_expires_at: null, open_quote: null,
  payment_requests: [{ id: "r1", kind: "deposit", amount_idr: 300_000, status: claim ? "PENDING_REVIEW" : "DUE", due_at: null, claim: claim as never,
    destination: { merchant_name: "Noe Studio", qris_url: null, bank_name: "BCA", account_name: "Noe", account_number: "1234567890" } }],
});

describe("a client's 'I have paid'", () => {
  it("is only offered when the card is given a way to send it", () => {
    render(<BookingSummaryCard booking={base()} ownerName="Noe" />);
    expect(screen.queryByRole("button", { name: /i have paid/i })).toBeNull();
  });

  it("needs a reference or a screenshot, then sends what was entered", async () => {
    const onClaim = vi.fn().mockResolvedValue(undefined);
    render(<BookingSummaryCard booking={base()} ownerName="Noe" onClaim={onClaim} />);
    fireEvent.click(screen.getByRole("button", { name: /i have paid/i }));
    fireEvent.click(screen.getByRole("button", { name: /send to noe/i }));
    expect((await screen.findByRole("alert")).textContent).toMatch(/reference or a screenshot/i);
    expect(onClaim).not.toHaveBeenCalled();
    fireEvent.change(screen.getByLabelText(/payment reference/i), { target: { value: "RRN-998877" } });
    fireEvent.click(screen.getByRole("button", { name: /send to noe/i }));
    await waitFor(() => expect(onClaim).toHaveBeenCalledTimes(1));
    expect(onClaim.mock.calls[0][0]).toBe("r1");
    expect(onClaim.mock.calls[0][1]).toMatchObject({ amountIdr: 300_000, method: "bank_transfer", reference: "RRN-998877", file: null });
    expect(typeof onClaim.mock.calls[0][1].paidAtIso).toBe("string");
  });

  it("shows the server's sentence when the claim is refused and keeps what was typed", async () => {
    const onClaim = vi.fn().mockRejectedValue(new Error("You already told us about this payment."));
    render(<BookingSummaryCard booking={base()} ownerName="Noe" onClaim={onClaim} />);
    fireEvent.click(screen.getByRole("button", { name: /i have paid/i }));
    fireEvent.change(screen.getByLabelText(/payment reference/i), { target: { value: "RRN-998877" } });
    fireEvent.click(screen.getByRole("button", { name: /send to noe/i }));
    expect((await screen.findByRole("alert")).textContent).toMatch(/already told us/i);
    expect((screen.getByLabelText(/payment reference/i) as HTMLInputElement).value).toBe("RRN-998877");
  });

  it("refuses an attachment that isn't an image before sending anything", async () => {
    const onClaim = vi.fn();
    render(<BookingSummaryCard booking={base()} ownerName="Noe" onClaim={onClaim} />);
    fireEvent.click(screen.getByRole("button", { name: /i have paid/i }));
    fireEvent.change(screen.getByLabelText(/screenshot/i), { target: { files: [new File(["x"], "a.pdf", { type: "application/pdf" })] } });
    fireEvent.click(screen.getByRole("button", { name: /send to noe/i }));
    expect((await screen.findByRole("alert")).textContent).toMatch(/JPEG, PNG or WebP|reference or a screenshot/i);
    expect(onClaim).not.toHaveBeenCalled();
  });

  it("says it is waiting once a claim is pending, and does not offer a second one", () => {
    render(<BookingSummaryCard booking={base({ status: "PENDING_REVIEW", submitted_at: new Date().toISOString(), claimed_idr: 300_000, confirmed_idr: null, rejection_reason: null })} ownerName="Noe" onClaim={vi.fn()} />);
    expect(screen.getByText(/will check and confirm/i)).toBeTruthy();
    expect(screen.queryByRole("button", { name: /i have paid/i })).toBeNull();
  });

  it("shows the professional's reason when a claim was sent back, and lets the client try again", () => {
    render(<BookingSummaryCard booking={base({ status: "REJECTED", submitted_at: new Date().toISOString(), claimed_idr: 300_000, confirmed_idr: null, rejection_reason: "nothing arrived under this reference" })} ownerName="Noe" onClaim={vi.fn()} />);
    expect(screen.getByText(/nothing arrived under this reference/i)).toBeTruthy();
    expect(screen.getByRole("button", { name: /i have paid/i })).toBeTruthy();
  });
});
