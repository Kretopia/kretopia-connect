import { beforeEach, describe, expect, it, vi } from "vitest";
import { fireEvent, render, screen } from "@testing-library/react";
import { MemoryRouter } from "react-router-dom";

const h = vi.hoisted(() => ({ user: { id: "u1" }, signals: { data: undefined as unknown }, log: vi.fn() }));
vi.mock("@/contexts/AuthContext", () => ({ useAuth: () => ({ user: h.user }) }));
vi.mock("@/hooks/useProducerSignals", () => ({ useProducerSignals: () => h.signals }));
vi.mock("@/lib/kretoProducerEvents", () => ({ logProducerEvent: (...a: unknown[]) => h.log(...a) }));

import { KretoNextMoveCard } from "../KretoNextMoveCard";

const sig = (over: Record<string, unknown> = {}) => ({ cosign: null, enquiries: null, nextSession: null, passport: null, intents: null, ...over });
const renderCard = (onDraft = vi.fn()) => { render(<MemoryRouter><KretoNextMoveCard onDraft={onDraft} /></MemoryRouter>); return onDraft; };

beforeEach(() => { localStorage.clear(); h.log.mockReset(); h.signals = { data: undefined }; });

describe("KretoNextMoveCard", () => {
  it("renders nothing while loading, when nothing is waiting, or when nothing could be read", () => {
    renderCard();
    expect(screen.queryByTestId("kreto-next-move")).toBeNull();
  });
  it("renders nothing when everything known is quiet", () => {
    h.signals = { data: sig({ cosign: { waiting: 0, openHref: null }, enquiries: 0 }) };
    renderCard();
    expect(screen.queryByTestId("kreto-next-move")).toBeNull();
    expect(h.log).not.toHaveBeenCalled();
  });
  it("shows one sentence and a destination, and records that it was shown", () => {
    h.signals = { data: sig({ enquiries: 2 }) };
    renderCard();
    expect(screen.getByText("2 booking enquiries have not been answered yet.")).toBeTruthy();
    expect(screen.getByRole("link", { name: /Open bookings/ }).getAttribute("href")).toBe("/manage/bookings");
    expect(h.log).toHaveBeenCalledWith("enquiry_to_answer", "shown");
  });
  it("opening and drafting are recorded; drafting hands the chat the request and sends nothing", () => {
    h.signals = { data: sig({ enquiries: 1 }) };
    const onDraft = renderCard();
    fireEvent.click(screen.getByRole("link", { name: /Open bookings/ }));
    fireEvent.click(screen.getByRole("button", { name: "Draft it" }));
    expect(h.log).toHaveBeenCalledWith("enquiry_to_answer", "opened");
    expect(h.log).toHaveBeenCalledWith("enquiry_to_answer", "drafted");
    expect(onDraft).toHaveBeenCalledWith("Draft a reply to my newest booking enquiry.");
  });
  it("no Draft button when Kreto cannot draft it", () => {
    h.signals = { data: sig({ cosign: { waiting: 1, openHref: "/credit-verify?token=t" } }) };
    renderCard();
    expect(screen.queryByRole("button", { name: "Draft it" })).toBeNull();
    expect(screen.getByRole("link", { name: /Open the request/ }).getAttribute("href")).toBe("/credit-verify?token=t");
  });
  it("Not now hides it for this browser, and the choice survives a remount", () => {
    h.signals = { data: sig({ enquiries: 1 }) };
    renderCard();
    fireEvent.click(screen.getByRole("button", { name: "Not now" }));
    expect(screen.queryByTestId("kreto-next-move")).toBeNull();
    expect(h.log).toHaveBeenCalledWith("enquiry_to_answer", "dismissed");
    renderCard();
    expect(screen.queryByTestId("kreto-next-move")).toBeNull();
  });
  it("buttons are at least 48px high", () => {
    h.signals = { data: sig({ enquiries: 1 }) };
    renderCard();
    for (const el of [screen.getByRole("link", { name: /Open bookings/ }), screen.getByRole("button", { name: "Draft it" }), screen.getByRole("button", { name: "Not now" })]) expect(el.className).toMatch(/min-h-12/);
  });
});
