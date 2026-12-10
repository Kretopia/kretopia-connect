import type { ReactNode } from "react";
import { fireEvent, render, screen } from "@testing-library/react";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { MemoryRouter } from "react-router-dom";

vi.mock("@/hooks/useAuth", () => ({ useAuth: () => ({ user: { id: "m1" } }) }));
vi.mock("@/components/SEO", () => ({ SEO: () => null }));
vi.mock("@/components/studio-reference/StudioFeatureShell", () => ({ StudioFeatureShell: ({ children }: { children: ReactNode }) => <main>{children}</main> }));
vi.mock("recharts", async () => {
  const actual = await vi.importActual<Record<string, unknown>>("recharts");
  return { ...actual, ResponsiveContainer: ({ children }: { children: ReactNode }) => <div style={{ width: 400, height: 240 }}>{children}</div> };
});
const header: Array<Record<string, unknown>> = [];
vi.mock("@/components/features/FeaturePageHeader", () => ({
  FeaturePageHeader: (props: Record<string, unknown>) => { header.push(props); return <header data-testid="header">{String(props.title)} {String(props.accentTitle)}</header>; },
}));

const bundle = vi.hoisted(() => ({ value: { data: undefined as unknown, isLoading: false, isError: false, refetch: () => undefined } }));
vi.mock("@/components/talent-manager/useTalentManager", () => ({
  useManagerBundle: () => bundle.value,
  useLinkVisits: () => ({ data: 12 }),
  useTalentProfiles: () => ({ data: { t1: { user_id: "t1", full_name: "Ada Lovelace", avatar_url: null, role: "Composer", username: "ada" } }, isLoading: false }),
  useActivateManager: () => ({ isPending: false, mutate: vi.fn() }),
}));

import TalentManager from "../TalentManager";

const day = (n: number) => new Date(Date.now() - n * 86_400_000).toISOString();
const manager = { id: "mg", referral_code: "ABCD12", commission_rate: 10, display_name: null, organization: null, total_referred: 0, total_earned: 0, is_active: true };

const renderPage = (path = "/talent-manager") => render(<MemoryRouter initialEntries={[path]}><TalentManager /></MemoryRouter>);

describe("Talent Manager", () => {
  beforeEach(() => { header.length = 0; });

  it("shows the shared header with a white line, a gradient line and the tutorial trigger", () => {
    bundle.value = { ...bundle.value, data: { manager: null, referrals: [], commissions: [] } };
    renderPage();
    expect(header[0]).toMatchObject({ scene: "talent-search", eyebrow: "Talent Manager", title: "Bring in new talent", accentTitle: "and grow with them." });
    expect((header[0].tutorial as { label: string }).label).toBe("How Talent Manager works");
  });

  it("before activation, offers one central action and opens the activation dialog", () => {
    bundle.value = { ...bundle.value, data: { manager: null, referrals: [], commissions: [] } };
    renderPage();
    fireEvent.click(screen.getByRole("button", { name: /activate manager profile/i }));
    expect(screen.getByRole("dialog")).toBeInTheDocument();
    expect(screen.getByText("/join/MGR······")).toBeInTheDocument();
  });

  it("after activation, counts the roster and commissions from the rows", () => {
    bundle.value = {
      ...bundle.value,
      data: {
        manager,
        referrals: [{ id: "r1", talent_user_id: "t1", referred_at: day(1), status: "active" }, { id: "r2", talent_user_id: "t2", referred_at: day(2), status: "pending" }],
        commissions: [
          { id: "c1", talent_user_id: "t1", gross_amount: 200, commission_amount: 20, commission_rate: 10, source_type: "gig", status: "paid", currency: "USD", created_at: day(1) },
          { id: "c2", talent_user_id: "t1", gross_amount: 100, commission_amount: 10, commission_rate: 10, source_type: "gig", status: "pending", currency: "USD", created_at: day(0) },
        ],
      },
    };
    renderPage();
    expect(screen.getByLabelText("Talents on your roster 2")).toBeInTheDocument();
    const ticker = screen.getByRole("list", { name: "Talent Manager at a glance" });
    expect(ticker).toHaveTextContent("ROST");
    expect(ticker).toHaveTextContent("$20.00");
    expect(ticker).toHaveTextContent("$10.00");
    expect(screen.getAllByText("Ada Lovelace").length).toBeGreaterThan(0);
    expect(screen.getAllByText("Talent on Kretopia").length).toBeGreaterThan(0);
  });

  it("switches between the three sections", () => {
    bundle.value = { ...bundle.value, data: { manager, referrals: [], commissions: [] } };
    renderPage();
    expect(screen.getByText("Your roster starts with one link")).toBeInTheDocument();
    fireEvent.mouseDown(screen.getByRole("tab", { name: /earnings/i }), { button: 0 });
    fireEvent.click(screen.getByRole("tab", { name: /earnings/i }));
    expect(screen.getByText("10% on every job your talent completes")).toBeInTheDocument();
    fireEvent.mouseDown(screen.getByRole("tab", { name: /invite/i }), { button: 0 });
    fireEvent.click(screen.getByRole("tab", { name: /invite/i }));
    expect(screen.getByTestId("invite-link")).toHaveTextContent("/join/ABCD12");
    expect(screen.getByTestId("link-visits")).toHaveTextContent("Link visits: 12");
  });
});
