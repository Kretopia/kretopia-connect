import { act, fireEvent, render, screen } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { MemoryRouter } from "react-router-dom";
import { NewYearCountdown } from "@/components/landing/NewYearCountdown";

const at = (y: number, m: number, d: number, h = 0, min = 0, s = 0) => new Date(y, m, d, h, min, s);

describe("NewYearCountdown", () => {
  beforeEach(() => vi.useFakeTimers());
  afterEach(() => vi.useRealTimers());

  it("counts down to midnight and then says Happy New Year 2027", () => {
    vi.setSystemTime(at(2026, 11, 31, 23, 59, 57));
    render(<NewYearCountdown />, { wrapper: MemoryRouter });
    expect(screen.getByRole("timer")).toHaveTextContent("00h 00m 03s");
    act(() => {
      vi.advanceTimersByTime(3000);
    });
    expect(screen.getByText(/Happy New Year 2027/)).toBeInTheDocument();
    expect(screen.queryByRole("timer")).toBeNull();
  });

  it("shows days when more than a day is left, and tells a screen reader the minutes only", () => {
    vi.setSystemTime(at(2026, 11, 30, 20, 30, 0));
    render(<NewYearCountdown />, { wrapper: MemoryRouter });
    const timer = screen.getByRole("timer");
    expect(timer).toHaveTextContent("1d 03h 30m 00s");
    expect(timer.querySelector(".sr-only")).toHaveTextContent("1 day, 3 hours, 30 minutes");
  });

  it("asks to wait before midnight: Kreto and the time left, no film", () => {
    vi.setSystemTime(at(2026, 11, 31, 12));
    const { baseElement } = render(<NewYearCountdown />, { wrapper: MemoryRouter });
    fireEvent.click(screen.getByRole("button", { name: "Watch the teaser" }));
    expect(screen.getByRole("dialog", { name: /Not yet/ })).toBeInTheDocument();
    expect(baseElement.querySelector("video")).toBeNull();
  });

  it("only requests the film once the teaser is opened, after midnight", () => {
    vi.setSystemTime(at(2027, 0, 1, 0, 0, 5));
    const { baseElement } = render(<NewYearCountdown />, { wrapper: MemoryRouter });
    expect(baseElement.querySelector("video")).toBeNull();
    fireEvent.click(screen.getByRole("button", { name: "Watch the teaser" }));
    const video = baseElement.querySelector("video");
    expect(video).not.toBeNull();
    expect(video).toHaveAttribute("controls");
    expect(video).toHaveAttribute("poster");
    expect(screen.getByRole("dialog", { name: "Kretopia, 2027" })).toBeInTheDocument();
  });

  it("is gone a week into the year", () => {
    vi.setSystemTime(at(2027, 0, 8, 0, 0, 1));
    const { container } = render(<NewYearCountdown />, { wrapper: MemoryRouter });
    expect(container).toBeEmptyDOMElement();
  });
});
