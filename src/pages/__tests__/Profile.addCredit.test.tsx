import { act, fireEvent, render, screen, waitFor } from "@testing-library/react";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { MemoryRouter } from "react-router-dom";
import { beforeEach, describe, expect, it, vi } from "vitest";

/**
 * The owner's Passport around a new credit: the page is real, the heavy sections are not. The form stands in as the props it receives.
 */
type FormProps = {
  open: boolean; prefill?: { project_name: string } | null; onOpenChange: (o: boolean) => void; onSuccess: () => void;
  onCreditAdded?: (c: { id: string; project_name: string; role: string }) => void;
};
const world = vi.hoisted(() => ({
  form: null as unknown, importRefused: false, toast: vi.fn(), unmounted: vi.fn(), fetchData: vi.fn(async () => {}), user: { id: "owner-1" },
  context: {
    profile: { user_id: "owner-1", full_name: "Test Owner", account_type: "creator", role: "Editor", professional_skills: [] },
    portfolioItems: [], reviews: [], companyReviews: [], partnerDiscounts: [], industryStats: [], credits: [], awards: [], pressLinks: [],
    userBadge: null, stats: { circle: 0, projects: 0, responseRate: 0 }, currentUserId: "owner-1", isLoading: false,
  } as Record<string, unknown>,
}));

vi.mock("@/components/profile/ICDBCreditForm", async () => {
  const { useEffect } = await import("react");
  return { ICDBCreditForm: (p: unknown) => { world.form = p; useEffect(() => () => { world.unmounted(); }, []); return null; } };
});
vi.mock("@/components/profile/CreditEndorsementDialog", () => ({
  CreditEndorsementDialog: ({ credit, userId, onOpenChange }: { credit: { id: string; project_name: string }; userId: string; onOpenChange: (o: boolean) => void }) => (
    <div role="dialog" aria-label="Who can confirm this?">{credit.id} {credit.project_name} {userId}<button onClick={() => onOpenChange(false)}>Later</button></div>
  ),
}));
vi.mock("@/hooks/useProfileData", () => ({ useProfileData: () => ({ fetchData: world.fetchData }) }));
vi.mock("@/contexts/ProfileContext", () => ({
  ProfileProvider: ({ children }: { children: React.ReactNode }) => <>{children}</>,
  useProfileContext: () => world.context,
}));
vi.mock("@/hooks/useAuth", () => ({ useAuth: () => ({ user: world.user, loading: false }) }));
vi.mock("@/hooks/useOnboarding", () => ({ useOnboarding: () => ({ isComplete: true, loading: false }) }));
vi.mock("@/hooks/useTaggedCredits", () => ({ useTaggedCredits: () => ({ count: 0 }) }));
vi.mock("@/hooks/useCosignRequests", () => ({ useCosignRequests: () => ({ byCredit: {} }) }));
vi.mock("@/hooks/useAvatarUpload", () => ({ useAvatarUpload: () => ({ uploadAvatar: vi.fn(), isUploading: false }) }));
vi.mock("@/hooks/usePassportReturn", () => ({ useRestoreReturnScroll: () => {} }));
vi.mock("@/lib/analytics", () => ({ analytics: new Proxy({}, { get: () => () => {} }) }));
vi.mock("@/hooks/use-toast", () => ({ useToast: () => ({ toast: world.toast }) }));
vi.mock("@/integrations/supabase/client", () => ({ supabase: {
  from: () => ({ insert: (rows: unknown[]) => ({ select: async () => (world.importRefused ? { data: null, error: { message: "refused" } } : { data: rows.map((_, i) => ({ id: String(i) })), error: null }) }) }),
} }));
vi.mock("@/components/passport/PublicPassportView", () => ({ PublicPassportView: () => null }));
vi.mock("@/components/passport/PassportPageHeader", () => ({ PassportPageHeader: () => null }));
vi.mock("@/components/passport/PassportOwnerConsole", () => ({ PassportOwnerConsole: () => null }));
vi.mock("@/components/passport/PassportShareSheet", () => ({ PassportShareSheet: () => null }));
vi.mock("@/components/passport/PassportFirstActionCard", () => ({ PassportFirstActionCard: () => null }));
vi.mock("@/components/passport/PassportAnchorStrip", () => ({ PassportAnchorStrip: () => null }));
vi.mock("@/components/passport/PassportCollaborationCta", () => ({ PassportCollaborationCta: () => null }));
vi.mock("@/components/passport/NextUsefulMoveCard", () => ({ NextUsefulMoveCard: () => null }));
vi.mock("@/components/epk/EPKPdfEditor", () => ({ EPKPdfEditor: () => null }));
vi.mock("@/components/epk/PassportOriginalEPK", () => ({ PassportOriginalEPK: () => null }));
vi.mock("@/components/profile/DiscoveriesInbox", () => ({ DiscoveriesInbox: () => null }));
vi.mock("@/components/profile/ClaimContinueBanner", () => ({ ClaimContinueBanner: () => null }));
vi.mock("@/components/profile/ScoutDiscoveryBanner", () => ({ ScoutDiscoveryBanner: () => null }));
vi.mock("@/components/profile/FinishProfileBanner", () => ({ FinishProfileBanner: () => null }));
vi.mock("@/components/profile/ProfileDashboardDrawer", () => ({ ProfileDashboardDrawer: () => null }));
vi.mock("@/components/profile/ProfileCompletionProgress", () => ({ ProfileCompletionProgress: () => null }));
vi.mock("@/components/profile/ProfileStrengthBar", () => ({ ProfileStrengthBar: () => null }));
vi.mock("@/components/profile/CompanyProfileView", () => ({ CompanyProfileView: () => null }));
vi.mock("@/components/profile/CompanyProfileEditDialog", () => ({ CompanyProfileEditDialog: () => null }));
vi.mock("@/components/profile/ShareProfileDialog", () => ({ ShareProfileDialog: () => null }));
vi.mock("@/components/profile/PressLinksSection", () => ({ PressLinksSection: () => null }));
vi.mock("@/components/profile/SocialStatsInline", () => ({ SocialStatsInline: () => null }));
vi.mock("@/components/InviteCircleCard", () => ({ InviteCircleCard: () => null }));
vi.mock("@/components/PageTip", () => ({ PageTip: () => null }));
vi.mock("@/components/onboarding/claim-flow/ClaimedProfileGlow", () => ({ ClaimedProfileGlow: () => null }));
vi.mock("@/pages/profile/ProfileDialogs", () => ({ ProfileDialogs: ({ onAddCreditManually, onImportData }: { onAddCreditManually: () => void; onImportData: (d: unknown) => void }) => (
  <>
    <button onClick={onAddCreditManually}>Add credit</button>
    <button onClick={() => onImportData({ portfolio_items: [{ title: "Harbour Film", media_url: "https://example.invalid/a.jpg" }] })}>Import</button>
  </>
) }));

import Profile from "../Profile";

const form = () => world.form as FormProps;
const page = (url: string) => <QueryClientProvider client={client}><MemoryRouter initialEntries={[url]}><Profile /></MemoryRouter></QueryClientProvider>;
const client = new QueryClient();
const openPage = (url = "/profile") => render(page(url));

beforeEach(() => { vi.clearAllMocks(); window.scrollTo = vi.fn(); world.context = { ...world.context, isLoading: false }; });

describe("a credit saved from the Passport", () => {
  it("reloads the Passport, then asks who can confirm it", async () => {
    openPage();
    expect(screen.queryByRole("dialog")).not.toBeInTheDocument();
    act(() => { form().onOpenChange(false); form().onSuccess(); form().onCreditAdded?.({ id: "credit-1", project_name: "Harbour Film", role: "Editor" }); });
    expect(world.fetchData).toHaveBeenCalledTimes(1);
    expect(screen.getByRole("dialog", { name: "Who can confirm this?" })).toHaveTextContent("credit-1 Harbour Film owner-1");
    fireEvent.click(screen.getByRole("button", { name: "Later" }));
    expect(screen.queryByRole("dialog")).not.toBeInTheDocument();
  });

  it("an award draft is offered once: the next Add credit starts empty", async () => {
    openPage("/profile?add=credit&award=Best%20Producer");
    await waitFor(() => expect(form().open).toBe(true));
    expect(form().prefill?.project_name).toContain("Best Producer");
    act(() => form().onOpenChange(false));
    fireEvent.click(screen.getByRole("button", { name: "Add credit" }));
    expect(form().open).toBe(true);
    expect(form().prefill).toBeNull();
  });

  it("the reload that follows every new credit does not take away the window the member is typing in", () => {
    const view = openPage();
    act(() => form().onOpenChange(true));
    world.context = { ...world.context, isLoading: true };
    view.rerender(page("/profile"));
    expect(world.unmounted).not.toHaveBeenCalled();
    expect(form().open).toBe(true);
  });

  it.each([
    [false, "1 portfolio items added as self-declared"],
    [true, "1 portfolio items could not be added"],
  ])("an import says what really happened to the work items (refused: %s)", async (refused, said) => {
    world.importRefused = refused;
    openPage();
    fireEvent.click(screen.getByRole("button", { name: "Import" }));
    await waitFor(() => expect(world.toast).toHaveBeenCalledWith(expect.objectContaining({ description: expect.stringContaining(said) })));
  });
});
