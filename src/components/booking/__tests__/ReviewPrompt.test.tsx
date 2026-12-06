import { fireEvent, render, screen, waitFor } from "@testing-library/react";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { afterEach, describe, expect, it, vi } from "vitest";
import { BookingSummaryCard } from "../BookingSummaryCard";
import { PublicReviews } from "../PublicReviews";
import type { GuestBooking } from "@/lib/booking/bookingPublicEndpoint";

const booking = (over: Partial<GuestBooking> = {}): GuestBooking => ({
  project_id: "p1", title: "Small tattoo", kind: "fixed", status: "DELIVERED", total_idr: 1_500_000, deposit_due_idr: 0, service_slug: "small-tattoo",
  sessions: [], hold_expires_at: null, open_quote: null, payment_requests: [], review: { invited: true, submitted: null }, credit_requests: [], ...over,
});

afterEach(() => vi.unstubAllGlobals());

describe("a client's review", () => {
  it("is not offered until the professional invites one, or without a way to send it", () => {
    const { rerender } = render(<BookingSummaryCard booking={booking({ review: { invited: false, submitted: null } })} ownerName="Noe" onReview={vi.fn()} />);
    expect(screen.queryByText(/how was it/i)).toBeNull();
    rerender(<BookingSummaryCard booking={booking()} ownerName="Noe" />);
    expect(screen.queryByText(/how was it/i)).toBeNull();
  });

  it("needs a rating, keeps 'show it publicly' off until ticked, and sends exactly what was chosen", async () => {
    const onReview = vi.fn().mockResolvedValue(undefined);
    render(<BookingSummaryCard booking={booking()} ownerName="Noe" onReview={onReview} />);
    const consent = screen.getByLabelText(/may show my review/i) as HTMLInputElement | HTMLButtonElement;
    expect(consent.getAttribute("aria-checked") ?? String((consent as HTMLInputElement).checked)).toBe("false");
    fireEvent.click(screen.getByRole("button", { name: /send review/i }));
    expect((await screen.findByRole("alert")).textContent).toMatch(/choose a rating/i);
    expect(onReview).not.toHaveBeenCalled();
    fireEvent.click(screen.getByRole("radio", { name: "4 out of 5" }));
    fireEvent.change(screen.getByLabelText(/your review/i), { target: { value: "Calm and careful." } });
    fireEvent.click(screen.getByRole("button", { name: /send review/i }));
    await waitFor(() => expect(onReview).toHaveBeenCalledTimes(1));
    expect(onReview).toHaveBeenCalledWith("p1", { rating: 4, body: "Calm and careful.", consentToPublish: false });
  });

  it("shows a refusal as a sentence and lets the guest try again", async () => {
    const onReview = vi.fn().mockRejectedValue(new Error("You already sent a review for this booking."));
    render(<BookingSummaryCard booking={booking()} ownerName="Noe" onReview={onReview} />);
    fireEvent.click(screen.getByRole("radio", { name: "5 out of 5" }));
    fireEvent.click(screen.getByRole("button", { name: /send review/i }));
    expect((await screen.findByRole("alert")).textContent).toMatch(/already sent/i);
  });

  it("afterwards says whether it is public, and never offers a second review", () => {
    const { rerender } = render(<BookingSummaryCard booking={booking({ review: { invited: true, submitted: { rating: 5, status: "submitted", consent_to_publish: false } } })} ownerName="Noe" onReview={vi.fn()} />);
    expect(screen.getByRole("status").textContent).toMatch(/stays private/i);
    expect(screen.queryByRole("button", { name: /send review/i })).toBeNull();
    rerender(<BookingSummaryCard booking={booking({ review: { invited: true, submitted: { rating: 5, status: "published", consent_to_publish: true } } })} ownerName="Noe" onReview={vi.fn()} />);
    expect(screen.getByRole("status").textContent).toMatch(/shown on the passport/i);
  });
});

describe("a client's answer to a credit request", () => {
  const withCredit = (allowed = false) => booking({ review: { invited: false, submitted: null }, credit_requests: [{ id: "d1", caption: "Small piece, Noe Studio", allowed }] });
  it("is a separate yes or no, sent as chosen", async () => {
    const onCreditChoice = vi.fn().mockResolvedValue(undefined);
    render(<BookingSummaryCard booking={withCredit()} ownerName="Noe" onCreditChoice={onCreditChoice} />);
    expect(screen.getByText(/small piece, noe studio/i)).toBeTruthy();
    fireEvent.click(screen.getByRole("button", { name: /no thanks/i }));
    await waitFor(() => expect(onCreditChoice).toHaveBeenCalledWith("d1", false));
    fireEvent.click(screen.getByRole("button", { name: /yes, credit me/i }));
    await waitFor(() => expect(onCreditChoice).toHaveBeenLastCalledWith("d1", true));
  });
  it("shows what was allowed and offers no way to change it here", () => {
    render(<BookingSummaryCard booking={withCredit(true)} ownerName="Noe" onCreditChoice={vi.fn()} />);
    expect(screen.getByRole("status").textContent).toMatch(/you allowed this credit/i);
    expect(screen.queryByRole("button", { name: /no thanks/i })).toBeNull();
  });
});

describe("the reviews on a Passport", () => {
  const wrap = (ui: React.ReactNode) => render(<QueryClientProvider client={new QueryClient({ defaultOptions: { queries: { retry: false } } })}>{ui}</QueryClientProvider>);
  const stub = (payload: unknown, ok = true) => vi.stubGlobal("fetch", vi.fn().mockResolvedValue({ ok, status: ok ? 200 : 500, json: async () => payload }));

  it("shows the average and each review by first name and initial", async () => {
    stub({ reviews: { count: 2, average: 4.5, reviews: [{ name: "Dewi S.", rating: 5, body: "Lovely.", published_at: "2026-12-01T00:00:00Z" }, { name: "Komang", rating: 4, body: null, published_at: "2026-11-01T00:00:00Z" }] } });
    wrap(<PublicReviews handle="nara" />);
    expect(await screen.findByText("Dewi S.")).toBeTruthy();
    expect(screen.getByText(/4\.5 · 2 reviews/)).toBeTruthy();
    expect(screen.getByText("Lovely.")).toBeTruthy();
  });
  it("renders nothing when there are none, or when they can't be read", async () => {
    stub({ reviews: { count: 0, average: null, reviews: [] } });
    const first = wrap(<PublicReviews handle="nara" />);
    await waitFor(() => expect(globalThis.fetch).toHaveBeenCalled());
    expect(first.container.textContent).toBe("");
    first.unmount();
    stub({ error: "x" }, false);
    const second = wrap(<PublicReviews handle="nara2" />);
    await waitFor(() => expect(globalThis.fetch).toHaveBeenCalled());
    expect(second.container.textContent).toBe("");
  });
});
