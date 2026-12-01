import { describe, expect, it, vi, beforeEach, afterEach } from "vitest";
import { act, fireEvent, render, screen } from "@testing-library/react";
import { MemoryRouter } from "react-router-dom";

const search = vi.hoisted(() => vi.fn());
vi.mock("@/lib/scoutPeopleSearch", () => ({ searchScoutPeople: (...a: unknown[]) => search(...a), scoutSearchTarget: (q: string) => `/scout?q=${encodeURIComponent(q)}` }));
vi.mock("@/components/media/PersonAvatar", () => ({ PersonAvatar: () => null }));

import { CreativeSearch } from "../CreativeSearch";

const ADA = { user_id: "u1", full_name: "Ada Okoye", avatar_url: null, role: "Cinematographer", bio: "I shoot night exteriors.", location: "Lisbon" };
const type = (v: string) => fireEvent.change(screen.getByRole("searchbox"), { target: { value: v } });
const settle = async () => { await act(async () => { await vi.advanceTimersByTimeAsync(400); }); };

beforeEach(() => { vi.useFakeTimers(); search.mockReset(); });
afterEach(() => vi.useRealTimers());

const mount = () => render(<MemoryRouter><CreativeSearch /></MemoryRouter>);

describe("CreativeSearch", () => {
  it("does not search for a single character", async () => {
    mount();
    type("a");
    await settle();
    expect(search).not.toHaveBeenCalled();
    expect(screen.getByText(/at least 2 characters/i)).toBeInTheDocument();
  });

  it("finds a creative by title and links to their Passport", async () => {
    search.mockResolvedValue({ users: [ADA], hasMore: false });
    mount();
    type("cinematographer");
    await settle();
    expect(search).toHaveBeenCalledWith("cinematographer", 0);
    const link = screen.getByRole("link", { name: /Ada Okoye/ });
    expect(link).toHaveAttribute("href", "/profile/u1");
    expect(screen.getByText("Cinematographer · Lisbon")).toBeInTheDocument();
  });

  it("waits for the person to stop typing before it asks", async () => {
    search.mockResolvedValue({ users: [], hasMore: false });
    mount();
    type("ci"); type("cin"); type("cine");
    await settle();
    expect(search).toHaveBeenCalledTimes(1);
    expect(search).toHaveBeenCalledWith("cine", 0);
  });

  it("says so honestly when nobody matches", async () => {
    search.mockResolvedValue({ users: [], hasMore: false });
    mount();
    type("zzzz");
    await settle();
    expect(screen.getByText(/No public Passport matches/)).toBeInTheDocument();
  });

  it("shows an error with a way to try again", async () => {
    search.mockRejectedValueOnce(new Error("boom")).mockResolvedValueOnce({ users: [ADA], hasMore: false });
    mount();
    type("ada");
    await settle();
    expect(screen.getByText(/Search is unavailable/)).toBeInTheDocument();
    fireEvent.click(screen.getByRole("button", { name: "Try again" }));
    await settle();
    expect(screen.getByRole("link", { name: /Ada Okoye/ })).toBeInTheDocument();
  });

  it("clearing the box clears the results", async () => {
    search.mockResolvedValue({ users: [ADA], hasMore: false });
    mount();
    type("ada");
    await settle();
    fireEvent.click(screen.getByRole("button", { name: "Clear search" }));
    expect(screen.queryByRole("link", { name: /Ada Okoye/ })).toBeNull();
  });
});
