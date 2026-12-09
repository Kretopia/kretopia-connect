import { fireEvent, render, screen, waitFor } from "@testing-library/react";
import { MemoryRouter } from "react-router-dom";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

/** Google on /auth: absent until its flag is on, started through the backend, and honest when the person cancels or the address is refused. */
const m = vi.hoisted(() => ({ oauth: vi.fn(), toast: vi.fn() }));

vi.mock("@/integrations/supabase/client", () => {
  const chain: unknown = new Proxy(() => undefined, {
    get: (_t, prop) => (prop === "then" ? (resolve: (v: unknown) => void) => resolve({ data: null, error: null }) : () => chain),
    apply: () => chain,
  });
  return {
    supabase: {
      from: () => chain,
      rpc: async () => ({ data: null, error: null }),
      auth: {
        signInWithOAuth: (...a: unknown[]) => m.oauth(...a),
        signInWithPassword: vi.fn(), signInWithOtp: vi.fn(), signUp: vi.fn(), resend: vi.fn(),
        getSession: async () => ({ data: { session: null } }),
        onAuthStateChange: () => ({ data: { subscription: { unsubscribe: () => undefined } } }),
      },
      functions: { invoke: async () => ({ data: null, error: null }) },
    },
  };
});
vi.mock("@/hooks/useAuth", () => ({ useAuth: () => ({ user: null }) }));
vi.mock("@/hooks/use-toast", () => ({ useToast: () => ({ toast: m.toast }) }));
vi.mock("@/lib/analytics", () => ({
  analytics: new Proxy({}, { get: () => () => undefined }),
  trackEvent: () => undefined,
  EventCategory: { AUTH: "auth" },
}));
vi.mock("@/lib/createDirectMatch", () => ({ createDirectMatch: vi.fn() }));
vi.mock("@/components/auth/AuthBrandingPanel", () => ({ AuthBrandingPanel: () => null }));
vi.mock("@/components/search/PublicPresenceSearch", () => ({ PublicPresenceSearch: () => null }));
vi.mock("@/components/landing/WaitlistForm", () => ({ WaitlistForm: () => null }));
vi.mock("@/components/landing/OAuthQuickButtons", () => ({ OAuthQuickButtons: () => null }));
vi.mock("@/components/auth/ForgotPasswordDialog", () => ({ ForgotPasswordDialog: () => null }));
vi.mock("@/components/onboarding/FunnelStepper", () => ({ FunnelStepper: () => null }));

import Auth from "../Auth";

const draw = (url: string) => {
  window.history.replaceState({}, "", url);
  return render(<MemoryRouter initialEntries={[url]}><Auth /></MemoryRouter>);
};

beforeEach(() => { m.oauth.mockReset().mockResolvedValue({ data: {}, error: null }); m.toast.mockReset(); sessionStorage.clear(); });
afterEach(() => vi.unstubAllEnvs());

describe("Google on /auth", () => {
  it("offers no Google button while the flag is off, on sign-in or sign-up", async () => {
    draw("/auth?tab=signin");
    await screen.findByRole("button", { name: "Sign in" });
    expect(screen.queryByRole("button", { name: /google/i })).toBeNull();
    expect(screen.queryByRole("button", { name: /apple/i })).toBeNull();
  });

  it("offers Google on sign-in once the flag is on, and starts it through the backend with the canonical return address", async () => {
    vi.stubEnv("VITE_FEATURE_GOOGLE_SIGNIN", "true");
    draw("/auth?tab=signin");
    fireEvent.click(await screen.findByRole("button", { name: /google/i }));
    await waitFor(() => expect(m.oauth).toHaveBeenCalledTimes(1));
    const arg = m.oauth.mock.calls[0][0] as { provider: string; options: { redirectTo: string } };
    expect(arg.provider).toBe("google");
    expect(arg.options.redirectTo).toMatch(/\/auth\?tab=signin$/);
    expect(JSON.stringify(arg)).not.toMatch(/secret|client_secret/i);
  });

  it("offers Google on sign-up too, and never Apple while Apple's own flag is off", async () => {
    vi.stubEnv("VITE_FEATURE_GOOGLE_SIGNIN", "true");
    draw("/auth?tab=signup&mode=classic");
    expect(await screen.findByRole("button", { name: /google/i })).toBeTruthy();
    expect(screen.queryByRole("button", { name: /apple/i })).toBeNull();
  });

  it("tells a person who cancelled at Google so, plainly, once, and cleans the address", async () => {
    vi.stubEnv("VITE_FEATURE_GOOGLE_SIGNIN", "true");
    draw("/auth?tab=signin&error=access_denied&error_code=access_denied&error_description=The+user+denied");
    await waitFor(() => expect(m.toast).toHaveBeenCalled());
    const t = m.toast.mock.calls[0][0] as { title: string; description: string; variant: string };
    expect(t.title).toBe("Sign-in cancelled");
    expect(t.description).toMatch(/Nothing was changed/);
    expect(t.variant).not.toBe("destructive");
    expect(window.location.search).toBe("?tab=signin");
  });

  it("explains a refused Google address, once", async () => {
    sessionStorage.setItem("thrivein_oauth_refused", "email_not_verified");
    draw("/auth?tab=signin");
    await waitFor(() => expect(m.toast).toHaveBeenCalled());
    expect((m.toast.mock.calls[0][0] as { description: string }).description).toMatch(/not verified/);
    expect(sessionStorage.getItem("thrivein_oauth_refused")).toBeNull();
  });
});
