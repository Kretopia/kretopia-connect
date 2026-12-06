import { fireEvent, render, screen, waitFor } from "@testing-library/react";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { MemoryRouter, Route, Routes } from "react-router-dom";
import { beforeEach, describe, expect, it, vi } from "vitest";

const api = vi.hoisted(() => ({
  fetchServices: vi.fn(), fetchSlots: vi.fn(), startVerification: vi.fn(), verifyCode: vi.fn(), bookFixed: vi.fn(), sendEnquiry: vi.fn(),
}));

vi.mock("@/lib/booking/bookingPublicEndpoint", async (importOriginal) => {
  const actual = await importOriginal<typeof import("@/lib/booking/bookingPublicEndpoint")>();
  return { ...actual, ...api, collectAttribution: () => undefined, hasAttributionToShare: () => false };
});
vi.mock("@/components/SEO", () => ({ SEO: () => null }));

import ServiceBookingPage, { questionsFor } from "../ServiceBookingPage";
import { BookingApiError, type GuestBooking, type PublicService } from "@/lib/booking/bookingPublicEndpoint";
import { storeGuestToken } from "@/lib/booking/bookingSession";

const owner = { name: "Noe", avatar_url: null, handle: "noe" };
const fixed: PublicService = {
  slug: "small-tattoo", vertical: "tattoo", kind: "fixed", version_id: "v1", version: 1, title: "Small tattoo", description: "Up to 8 cm.",
  duration_minutes: 120, price_idr: 1_500_000, price_is_from: false, deposit_idr: 300_000, cancellation_policy: "48h notice", hold_minutes: 30, template: {}, bookable: true,
};
const custom: PublicService = { ...fixed, slug: "custom-piece", kind: "quote", title: "Custom piece", price_idr: null, price_is_from: true, deposit_idr: 0 };
const day = new Date(Date.now() + 3 * 86_400_000).toISOString().slice(0, 10);
const slot = { start_at: `${day}T02:00:00Z`, end_at: `${day}T04:00:00Z`, resource_id: "r1", time_zone: "Asia/Makassar" };
const booking = (over: Partial<GuestBooking> = {}): GuestBooking => ({
  project_id: "p1", title: "Small tattoo", kind: "fixed", status: "DEPOSIT_DUE", total_idr: 1_500_000, deposit_due_idr: 300_000, service_slug: "small-tattoo",
  sessions: [{ id: "s1", status: "HELD", start_at: slot.start_at, end_at: slot.end_at, time_zone: "Asia/Makassar" }],
  hold_expires_at: new Date(Date.now() + 25 * 60_000).toISOString(), open_quote: null, payment_requests: [], ...over,
});

function renderPage(slug: string) {
  const client = new QueryClient({ defaultOptions: { queries: { retry: false } } });
  render(
    <QueryClientProvider client={client}>
      <MemoryRouter initialEntries={[`/@noe/services/${slug}`]}>
        <Routes><Route path="/:handle/services/:slug" element={<ServiceBookingPage />} /></Routes>
      </MemoryRouter>
    </QueryClientProvider>,
  );
}

const signedIn = () => storeGuestToken("noe", "bkg_test", new Date(Date.now() + 3_600_000).toISOString(), "n***@example.com");

beforeEach(() => {
  // jsdom has no hit-testing; the one-time-code input probes it for password-manager badges.
  if (!document.elementFromPoint) document.elementFromPoint = () => null;
  Object.values(api).forEach((f) => f.mockReset());
  sessionStorage.clear();
  localStorage.clear();
  api.fetchServices.mockResolvedValue({ owner, services: [fixed, custom] });
  api.fetchSlots.mockResolvedValue([slot]);
});

describe("ServiceBookingPage", () => {
  it("shows the service and its times without asking for an account", async () => {
    renderPage("small-tattoo");
    expect(await screen.findByRole("heading", { name: "Small tattoo" })).toBeTruthy();
    expect(await screen.findByRole("button", { name: /10:00/ })).toBeTruthy();
    expect(screen.queryByLabelText(/email/i)).toBeNull();
  });

  it("asks for details only after a time is chosen, and needs the terms ticked before it will send a code", async () => {
    renderPage("small-tattoo");
    fireEvent.click(await screen.findByRole("button", { name: /10:00/ }));
    const submit = (await screen.findByRole("button", { name: /email me a code/i })) as HTMLButtonElement;
    expect(submit.disabled).toBe(true);
    fireEvent.change(screen.getByLabelText("Your name"), { target: { value: "Ana" } });
    fireEvent.change(screen.getByLabelText("Email"), { target: { value: "ana@example.com" } });
    expect(submit.disabled).toBe(true);
    fireEvent.click(screen.getByLabelText(/I accept the cancellation terms/i));
    expect(submit.disabled).toBe(false);
  });

  it("emails a code and moves to the code step", async () => {
    api.startVerification.mockResolvedValue({ challenge_id: "c1", expires_in_seconds: 600 });
    renderPage("small-tattoo");
    fireEvent.click(await screen.findByRole("button", { name: /10:00/ }));
    fireEvent.change(await screen.findByLabelText("Your name"), { target: { value: "Ana" } });
    fireEvent.change(screen.getByLabelText("Email"), { target: { value: "ana@example.com" } });
    fireEvent.click(screen.getByLabelText(/I accept the cancellation terms/i));
    fireEvent.click(screen.getByRole("button", { name: /email me a code/i }));
    expect(await screen.findByText(/enter the code we emailed you/i)).toBeTruthy();
    expect(api.startVerification).toHaveBeenCalledWith("noe", "ana@example.com", "Ana");
    expect(api.bookFixed).not.toHaveBeenCalled();
  });

  it("with a verified session, holds the chosen time and shows the held booking", async () => {
    signedIn();
    api.bookFixed.mockResolvedValue(booking());
    renderPage("small-tattoo");
    fireEvent.click(await screen.findByRole("button", { name: /10:00/ }));
    fireEvent.click(await screen.findByLabelText(/I accept the cancellation terms/i));
    fireEvent.click(screen.getByRole("button", { name: /hold this time/i }));
    expect(await screen.findByRole("heading", { name: /your time is held/i })).toBeTruthy();
    expect(api.bookFixed).toHaveBeenCalledTimes(1);
    const [handle, input] = api.bookFixed.mock.calls[0];
    expect(handle).toBe("noe");
    expect(input).toMatchObject({ token: "bkg_test", slug: "small-tattoo", resourceId: "r1", startIso: slot.start_at });
    expect(input.idempotencyKey).toBeTruthy();
  });

  it("goes back to the time list with a message when the time was just taken", async () => {
    signedIn();
    api.bookFixed.mockRejectedValue(new BookingApiError("That time was just taken. Please choose another.", "slot_taken", 409));
    renderPage("small-tattoo");
    fireEvent.click(await screen.findByRole("button", { name: /10:00/ }));
    fireEvent.click(await screen.findByLabelText(/I accept the cancellation terms/i));
    fireEvent.click(screen.getByRole("button", { name: /hold this time/i }));
    expect((await screen.findByRole("alert")).textContent).toMatch(/just taken/i);
    await waitFor(() => expect(api.fetchSlots.mock.calls.length).toBeGreaterThan(1));
    expect(screen.getByRole("heading", { name: /choose a time/i })).toBeTruthy();
  });

  it("a custom service takes a brief and states that nothing is charged before a quote", async () => {
    renderPage("custom-piece");
    expect(await screen.findByText(/commits you to nothing/i)).toBeTruthy();
    const submit = screen.getByRole("button", { name: /email me a code/i }) as HTMLButtonElement;
    expect(submit.disabled).toBe(true);
    fireEvent.change(screen.getByLabelText(/describe what you have in mind/i), { target: { value: "A fern" } });
    fireEvent.change(screen.getByLabelText(/where on your body/i), { target: { value: "Forearm" } });
    fireEvent.change(screen.getByLabelText("Your name"), { target: { value: "Ana" } });
    fireEvent.change(screen.getByLabelText("Email"), { target: { value: "ana@example.com" } });
    expect(submit.disabled).toBe(false);
  });

  it("explains when a service is not open for online booking", async () => {
    api.fetchServices.mockResolvedValue({ owner, services: [{ ...fixed, bookable: false }] });
    renderPage("small-tattoo");
    expect(await screen.findByText(/not open for online booking yet/i)).toBeTruthy();
  });

  it("shows a not-available state for an unknown service", async () => {
    renderPage("nope");
    expect(await screen.findByText(/this service isn't available/i)).toBeTruthy();
  });
});

describe("questionsFor", () => {
  it("uses the template's questions and drops malformed ones", () => {
    const qs = questionsFor({ ...custom, template: { questions: [{ key: "idea", label: "Idea", type: "textarea", required: true }, { key: "Bad Key", label: "x" }, { label: "no key" }] } });
    expect(qs.map((q) => q.key)).toEqual(["idea"]);
  });
  it("falls back to the default brief when the template has none", () => {
    expect(questionsFor(custom).map((q) => q.key)).toContain("placement");
  });
});
