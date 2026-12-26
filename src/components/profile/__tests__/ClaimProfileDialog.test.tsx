import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { fireEvent, render, screen, waitFor } from "@testing-library/react";
import { MemoryRouter } from "react-router-dom";

const db = vi.hoisted(() => ({ rpc: vi.fn(), from: vi.fn(), invoke: vi.fn() }));
vi.mock("@/integrations/supabase/client", () => ({ supabase: { rpc: db.rpc, from: db.from, functions: { invoke: db.invoke }, auth: { signUp: vi.fn() } } }));
vi.mock("@/hooks/useAuth", () => ({ useAuth: () => ({ user: { id: "member" } }) }));
vi.mock("sonner", () => ({ toast: { success: vi.fn(), error: vi.fn(), info: vi.fn() } }));

import { ClaimProfileDialog } from "../ClaimProfileDialog";

const profile = { user_id: "imported", full_name: "Imported Person", role: "Director", avatar_url: "https://example.invalid/a.jpg" };
const open = () => render(<MemoryRouter><ClaimProfileDialog open onOpenChange={vi.fn()} profile={profile} onSuccess={vi.fn()} /></MemoryRouter>);

async function takeSelfie() {
  fireEvent.click(screen.getByRole("button", { name: /start face verification/i }));
  const capture = await screen.findByRole("button", { name: /capture & verify/i });
  await waitFor(() => expect(navigator.mediaDevices.getUserMedia).toHaveBeenCalled());
  fireEvent.click(capture);
}

describe("Claiming an unclaimed profile", () => {
  beforeEach(() => {
    Object.values(db).forEach((f) => f.mockReset());
    Object.defineProperty(navigator, "mediaDevices", { configurable: true, value: { getUserMedia: vi.fn().mockResolvedValue({ getTracks: () => [] }) } });
    vi.spyOn(HTMLCanvasElement.prototype, "getContext").mockReturnValue({ translate: vi.fn(), scale: vi.fn(), drawImage: vi.fn() } as never);
    vi.spyOn(HTMLCanvasElement.prototype, "toDataURL").mockReturnValue("data:image/jpeg;base64,x");
    db.invoke.mockResolvedValue({ data: { verified: true, confidence: 0.9 }, error: null });
  });
  afterEach(() => vi.restoreAllMocks());

  it("promises no badge", () => {
    open();
    expect(document.body.textContent).not.toMatch(/industry verified/i);
  });

  it("files a request and says it will be reviewed, without writing to any table", async () => {
    db.rpc.mockResolvedValue({ data: true, error: null });
    open();
    await takeSelfie();
    expect(await screen.findByText("Claim Request Submitted")).toBeInTheDocument();
    expect(db.rpc).toHaveBeenCalledTimes(1);
    expect(db.rpc).toHaveBeenCalledWith("finalize_unclaimed_profile_claim", { p_unclaimed_user_id: "imported" });
    expect(db.from).not.toHaveBeenCalled();
    expect(document.body.textContent).not.toMatch(/has been claimed|industry verified/i);
  });

  it.each([["an error", { data: null, error: { message: "down" } }], ["a refusal", { data: false, error: null }]])("does not announce a request after %s", async (_name, answer) => {
    db.rpc.mockResolvedValue(answer);
    open();
    await takeSelfie();
    expect(await screen.findByText("Failed to submit claim request")).toBeInTheDocument();
    expect(screen.queryByText("Claim Request Submitted")).toBeNull();
  });
});
