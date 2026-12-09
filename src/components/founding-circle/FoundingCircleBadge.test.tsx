import { beforeEach, describe, expect, it, vi } from "vitest";
import { fireEvent, render, screen, waitFor } from "@testing-library/react";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { readFileSync } from "node:fs";
import { join } from "node:path";

const rpc = vi.fn();
vi.mock("@/integrations/supabase/client", () => ({ supabase: { rpc: (...a: unknown[]) => rpc(...a) } }));
const flags: Record<string, boolean> = {};
vi.mock("@/lib/featureFlags", () => ({ useFeatureFlag: (f: string) => !!flags[f] }));

import { FoundingCircleBadge, FoundingCircleBadgeSlot } from "./FoundingCircleBadge";

function mount(ui: React.ReactElement) {
  const qc = new QueryClient({ defaultOptions: { queries: { retry: false } } });
  return render(<QueryClientProvider client={qc}>{ui}</QueryClientProvider>);
}
beforeEach(() => { rpc.mockReset(); for (const k of Object.keys(flags)) delete flags[k]; });

describe("badge", () => {
  it("shows ring and number at normal size, with the number padded", () => {
    render(<FoundingCircleBadge memberNo={7} />);
    expect(screen.getByText("Founding Circle #007")).toBeTruthy();
  });

  it("draws the ring alone below 24px, and the number stays in the accessible name", () => {
    const { container } = render(<FoundingCircleBadge memberNo={7} size={20} />);
    expect(screen.queryByText("Founding Circle #007")).toBeNull();
    expect(container.querySelector("svg")?.getAttribute("width")).toBe("20");
    expect(screen.getByRole("button", { name: /Founding Circle #007/ })).toBeTruthy();
    render(<FoundingCircleBadge memberNo={500} size={24} />);
    expect(screen.getByText("Founding Circle #500")).toBeTruthy();
  });

  it("explains itself on tap: what it marks, what it does not, and that it is apart from the work records", () => {
    render(<FoundingCircleBadge memberNo={7} />);
    fireEvent.click(screen.getByRole("button", { name: /Founding Circle #007/ }));
    expect(screen.getByText(/marks founding contribution/)).toBeTruthy();
    expect(screen.getByText(/does not establish professional competence or guarantee work/)).toBeTruthy();
    expect(screen.getByText(/separate from the work records and Co-Signs/)).toBeTruthy();
  });

  it("uses no check mark or verification imagery: a plain ring only", () => {
    const { container } = render(<FoundingCircleBadge memberNo={7} />);
    expect([...container.querySelectorAll("svg *")].map((n) => n.tagName)).toEqual(["circle"]);
    const src = readFileSync(join(process.cwd(), "src/components/founding-circle/FoundingCircleBadge.tsx"), "utf8");
    expect(src).not.toMatch(/lucide-react|\bCheck|BadgeCheck|ShieldCheck|CheckCircle|Verified/);
    expect(container.querySelector("svg")?.getAttribute("data-emblem")).toBe("placeholder");
  });
});

describe("badge on a Passport", () => {
  it("renders nothing and asks the server nothing while the flag is off", () => {
    const { container } = render(<FoundingCircleBadgeSlot userId="u1" isOwner={false} />);
    expect(container.innerHTML).toBe("");
    expect(rpc).not.toHaveBeenCalled();
  });

  it("shows a visitor the number only when the server returns one", async () => {
    flags.FEATURE_FOUNDING_CIRCLE_BADGE = true;
    rpc.mockResolvedValue({ data: { member_no: 12 }, error: null });
    mount(<FoundingCircleBadgeSlot userId="u1" isOwner={false} />);
    expect(await screen.findByText("Founding Circle #012")).toBeTruthy();
    expect(rpc).toHaveBeenCalledWith("fc_badge_for", { p_user: "u1" });
  });

  it.each([["null", { data: null, error: null }], ["an error", { data: null, error: { message: "boom" } }]])("shows a visitor nothing for %s", async (_n, answer) => {
    flags.FEATURE_FOUNDING_CIRCLE_BADGE = true;
    rpc.mockResolvedValue(answer);
    const { container } = mount(<FoundingCircleBadgeSlot userId="u1" isOwner={false} />);
    await waitFor(() => expect(rpc).toHaveBeenCalled());
    expect(container.textContent).toBe("");
  });

  it("lets the owner see a private badge and choose to show it, saving through the server", async () => {
    flags.FEATURE_FOUNDING_CIRCLE_BADGE = true;
    let visible = false;
    rpc.mockImplementation(async (fn: string) => {
      if (fn === "fc_my_badge") return { data: { member_no: 3, visible, status: "active" }, error: null };
      visible = true; return { data: { ok: true }, error: null };
    });
    mount(<FoundingCircleBadgeSlot userId="u1" isOwner />);
    expect(await screen.findByText("Founding Circle #003")).toBeTruthy();
    expect(screen.getByText("Only you can see this badge right now.")).toBeTruthy();
    const sw = screen.getByRole("switch", { name: /Show my Founding Circle badge/ });
    expect(sw.getAttribute("aria-checked")).toBe("false");
    fireEvent.click(sw);
    await waitFor(() => expect(rpc).toHaveBeenCalledWith("fc_set_badge_visibility", { p_visible: true }));
    await waitFor(() => expect(screen.getByRole("switch", { name: /Show my Founding Circle badge/ }).getAttribute("aria-checked")).toBe("true"));
    expect(screen.queryByText("Only you can see this badge right now.")).toBeNull();
  });

  it("keeps the switch where the server left it when saving fails", async () => {
    flags.FEATURE_FOUNDING_CIRCLE_BADGE = true;
    rpc.mockImplementation(async (fn: string) => fn === "fc_my_badge" ? { data: { member_no: 3, visible: false, status: "active" }, error: null } : { data: null, error: { message: "fc_not_member: there is no active membership on this account" } });
    mount(<FoundingCircleBadgeSlot userId="u1" isOwner />);
    fireEvent.click(await screen.findByRole("switch"));
    expect(await screen.findByText(/That was not saved/)).toBeTruthy();
    expect(screen.getByRole("switch").getAttribute("aria-checked")).toBe("false");
  });

  it("tells an owner whose membership is not active why there is no badge, with no switch", async () => {
    flags.FEATURE_FOUNDING_CIRCLE_BADGE = true;
    rpc.mockResolvedValue({ data: { member_no: 3, visible: true, status: "revoked" }, error: null });
    mount(<FoundingCircleBadgeSlot userId="u1" isOwner />);
    expect(await screen.findByText(/membership is not active/)).toBeTruthy();
    expect(screen.queryByRole("switch")).toBeNull();
    expect(screen.queryByText(/#003/)).toBeNull();
  });

  it("shows an owner with no membership nothing at all", async () => {
    flags.FEATURE_FOUNDING_CIRCLE_BADGE = true;
    rpc.mockResolvedValue({ data: null, error: null });
    const { container } = mount(<FoundingCircleBadgeSlot userId="u1" isOwner />);
    await waitFor(() => expect(rpc).toHaveBeenCalledWith("fc_my_badge", {}));
    expect(container.textContent).toBe("");
  });
});
