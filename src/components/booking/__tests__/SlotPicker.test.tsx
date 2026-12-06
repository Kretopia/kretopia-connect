import { fireEvent, render, screen, waitFor } from "@testing-library/react";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { beforeEach, describe, expect, it, vi } from "vitest";

const api = vi.hoisted(() => ({ fetchSlots: vi.fn() }));
vi.mock("@/lib/booking/bookingPublicEndpoint", () => ({ fetchSlots: api.fetchSlots }));

import { SlotPicker } from "../SlotPicker";

const TZ = "Asia/Makassar";
// 02:00Z and 03:00Z are 10:00 and 11:00 in Bali (UTC+8), on a day far enough ahead to stay in the first window.
const day = () => new Date(Date.now() + 3 * 86_400_000).toISOString().slice(0, 10);
const slot = (hourUtc: number, resource = "r1") => ({
  start_at: `${day()}T${String(hourUtc).padStart(2, "0")}:00:00Z`,
  end_at: `${day()}T${String(hourUtc + 1).padStart(2, "0")}:00:00Z`,
  resource_id: resource,
  time_zone: TZ,
});

function renderPicker(onSelect = vi.fn(), selected = null as ReturnType<typeof slot> | null) {
  const client = new QueryClient({ defaultOptions: { queries: { retry: false } } });
  render(<QueryClientProvider client={client}><SlotPicker handle="@noe" slug="small-tattoo" selected={selected} onSelect={onSelect} /></QueryClientProvider>);
  return onSelect;
}

beforeEach(() => api.fetchSlots.mockReset());

describe("SlotPicker", () => {
  it("shows a loading state first, then the times in the professional's Bali time", async () => {
    api.fetchSlots.mockResolvedValue([slot(2), slot(3)]);
    renderPicker();
    expect(screen.getByRole("status", { name: /loading times/i })).toBeTruthy();
    expect(await screen.findByRole("button", { name: /10:00/ })).toBeTruthy();
    expect(screen.getByRole("button", { name: /11:00/ })).toBeTruthy();
  });

  it("hands the chosen slot to the parent", async () => {
    const chosen = slot(2);
    api.fetchSlots.mockResolvedValue([chosen, slot(3)]);
    const onSelect = renderPicker();
    fireEvent.click(await screen.findByRole("button", { name: /10:00/ }));
    expect(onSelect).toHaveBeenCalledWith(chosen);
  });

  it("marks the selected time as pressed", async () => {
    const chosen = slot(3);
    api.fetchSlots.mockResolvedValue([slot(2), chosen]);
    renderPicker(vi.fn(), chosen);
    const button = await screen.findByRole("button", { name: /11:00/ });
    expect(button.getAttribute("aria-pressed")).toBe("true");
  });

  it("says so when there are no free times and offers the next two weeks", async () => {
    api.fetchSlots.mockResolvedValue([]);
    renderPicker();
    expect(await screen.findByText(/no free times/i)).toBeTruthy();
    fireEvent.click(screen.getByRole("button", { name: /next two weeks/i }));
    await waitFor(() => expect(api.fetchSlots).toHaveBeenCalledTimes(2));
  });

  it("shows an error with a retry instead of a blank list", async () => {
    // The picker retries once on its own (about a second apart) before it shows the error.
    api.fetchSlots.mockRejectedValueOnce(new Error("down")).mockRejectedValueOnce(new Error("down")).mockResolvedValue([slot(2)]);
    renderPicker();
    expect((await screen.findByRole("alert", {}, { timeout: 4000 })).textContent).toMatch(/couldn't load the times/i);
    fireEvent.click(screen.getByRole("button", { name: /try again/i }));
    expect(await screen.findByRole("button", { name: /10:00/ })).toBeTruthy();
  }, 10_000);
});
