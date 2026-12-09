import { describe, it, expect, vi } from "vitest";
import { act, render, screen } from "@testing-library/react";

vi.mock("@/hooks/useAuth", () => ({ useAuth: () => ({ user: { id: "u1" } }) }));
vi.mock("@/integrations/supabase/client", () => ({ supabase: { functions: { invoke: vi.fn() }, from: vi.fn() } }));
vi.mock("@/lib/moneyStreak", () => ({ recordMoneyAction: vi.fn() }));
vi.mock("sonner", () => ({ toast: Object.assign(vi.fn(), { error: vi.fn(), success: vi.fn(), loading: vi.fn() }) }));

import { SnapReceiptFAB } from "../SnapReceiptFAB";

describe("Scan a receipt", () => {
  it("opens a centred Kretopia modal with both options when the deck's Scan button asks for it", async () => {
    render(<SnapReceiptFAB mobileOnly />);
    expect(screen.queryByRole("dialog")).not.toBeInTheDocument();
    act(() => { window.dispatchEvent(new CustomEvent("thrivepay:scan-receipt")); });
    const dialog = await screen.findByRole("dialog", { name: /Scan a receipt/ });
    // The shared dialog centres itself over a blurred backdrop; no floating menu is drawn.
    expect(dialog.className).toMatch(/left-\[50%\]/);
    expect(dialog.className).toMatch(/top-\[50%\]/);
    expect(document.querySelector(".backdrop-blur-3xl")).not.toBeNull();
    expect(screen.queryByRole("menu")).not.toBeInTheDocument();
    expect(screen.getByRole("button", { name: /Take photo/ })).toBeInTheDocument();
    expect(screen.getByRole("button", { name: /Upload screenshot/ })).toBeInTheDocument();
  });
});
