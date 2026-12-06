import { fireEvent, render, screen, waitFor } from "@testing-library/react";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { MemoryRouter, Route, Routes } from "react-router-dom";
import { beforeEach, describe, expect, it, vi } from "vitest";

const api = vi.hoisted(() => ({ fetchPortal: vi.fn(), signOutGuest: vi.fn(), acceptQuote: vi.fn(), chooseNewSlot: vi.fn(), startVerification: vi.fn(), verifyCode: vi.fn(), fetchSlots: vi.fn() }));
vi.mock("@/lib/booking/bookingPublicEndpoint", async (importOriginal) => ({ ...(await importOriginal<typeof import("@/lib/booking/bookingPublicEndpoint")>()), ...api }));
vi.mock("@/components/SEO", () => ({ SEO: () => null }));

import BookingPortalPage from "../BookingPortalPage";
import { BookingApiError, type GuestBooking } from "@/lib/booking/bookingPublicEndpoint";
import { readGuestToken, storeGuestToken } from "@/lib/booking/bookingSession";

const owner = { name: "Noe", avatar_url: null, handle: "noe" };
const booking = (over: Partial<GuestBooking> = {}): GuestBooking => ({
  project_id: "p1", title: "Small tattoo", kind: "fixed", status: "CONFIRMED", total_idr: 1_500_000, deposit_due_idr: 0, service_slug: "small-tattoo",
  sessions: [], hold_expires_at: null, open_quote: null, payment_requests: [], ...over,
});

function renderPage() {
  const client = new QueryClient({ defaultOptions: { queries: { retry: false } } });
  render(
    <QueryClientProvider client={client}>
      <MemoryRouter initialEntries={["/@noe/bookings"]}><Routes><Route path="/:handle/bookings" element={<BookingPortalPage />} /></Routes></MemoryRouter>
    </QueryClientProvider>,
  );
}
const signIn = () => storeGuestToken("noe", "bkg_test", new Date(Date.now() + 3_600_000).toISOString(), "a**@example.com");

beforeEach(() => {
  if (!document.elementFromPoint) document.elementFromPoint = () => null;
  Object.values(api).forEach((f) => f.mockReset());
  localStorage.clear(); sessionStorage.clear();
});

describe("BookingPortalPage", () => {
  it("asks for an email and name, and sends a code, when there is no session", async () => {
    api.startVerification.mockResolvedValue({ challenge_id: "c1", expires_in_seconds: 600 });
    renderPage();
    const send = screen.getByRole("button", { name: /email me a code/i }) as HTMLButtonElement;
    expect(send.disabled).toBe(true);
    fireEvent.change(screen.getByLabelText("Your name"), { target: { value: "Ana" } });
    fireEvent.change(screen.getByLabelText("Email"), { target: { value: "ana@example.com" } });
    fireEvent.click(send);
    expect(await screen.findByText(/enter the code we emailed you/i)).toBeTruthy();
    expect(api.fetchPortal).not.toHaveBeenCalled();
  });

  it("lists the guest's bookings with a valid session", async () => {
    signIn();
    api.fetchPortal.mockResolvedValue({ owner, portal: { client_name: "Ana", projects: [booking()] } });
    renderPage();
    expect(await screen.findByText("Small tattoo")).toBeTruthy();
    expect(api.fetchPortal).toHaveBeenCalledWith("noe", "bkg_test");
  });

  it("says so when there are no bookings", async () => {
    signIn();
    api.fetchPortal.mockResolvedValue({ owner, portal: { client_name: null, projects: [] } });
    renderPage();
    expect(await screen.findByText(/no bookings yet/i)).toBeTruthy();
  });

  it("falls back to the email step when the session has ended on the server", async () => {
    signIn();
    api.fetchPortal.mockRejectedValue(new BookingApiError("Your session has ended. Please verify your email again.", "session_expired", 401));
    renderPage();
    expect(await screen.findByText(/your session ended/i)).toBeTruthy();
  });

  it("signs out: forgets the token here and tells the server", async () => {
    signIn();
    api.fetchPortal.mockResolvedValue({ owner, portal: { client_name: "Ana", projects: [booking()] } });
    api.signOutGuest.mockResolvedValue(undefined);
    renderPage();
    fireEvent.click(await screen.findByRole("button", { name: /sign out/i }));
    await waitFor(() => expect(api.signOutGuest).toHaveBeenCalledWith("noe", "bkg_test"));
    expect(readGuestToken("noe")).toBeNull();
    expect(await screen.findByRole("button", { name: /email me a code/i })).toBeTruthy();
  });
});
