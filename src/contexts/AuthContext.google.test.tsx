import { act, render, screen, waitFor } from "@testing-library/react";
import { beforeEach, describe, expect, it, vi } from "vitest";

const m = vi.hoisted(() => ({ cb: null as null | ((event: string, session: unknown) => void), signOut: vi.fn() }));

vi.mock("@/integrations/supabase/client", () => {
  const chain: unknown = new Proxy(() => undefined, {
    get: (_t, prop) => (prop === "then" ? (resolve: (v: unknown) => void) => resolve({ data: null, error: null }) : () => chain),
    apply: () => chain,
  });
  return {
    supabase: {
      from: () => chain,
      rpc: () => Promise.resolve({ data: null, error: null }),
      functions: { invoke: async () => ({ data: null, error: null }) },
      auth: {
        getSession: async () => ({ data: { session: null }, error: null }),
        onAuthStateChange: (cb: (e: string, s: unknown) => void) => { m.cb = cb; return { data: { subscription: { unsubscribe: () => undefined } } }; },
        signOut: (...a: unknown[]) => { m.signOut(...a); return Promise.resolve({ error: null }); },
      },
    },
  };
});
vi.mock("@/lib/pendingPost", () => ({ processPendingPost: async () => null }));
vi.mock("@/lib/pendingCreditClaim", () => ({ attachPendingCreditClaim: async () => undefined }));
vi.mock("@/lib/subscriptionSession", () => ({ validatedSubscriptionToken: async () => null }));
vi.mock("@/lib/usernameAuth", () => ({ linkUsernameLogin: async () => undefined }));
vi.mock("@/lib/ambassadorAttribution", () => ({ attachAmbassadorCodeToProfile: async () => undefined }));

import { AuthProvider, useAuth } from "./AuthContext";

const Who = () => { const { user } = useAuth(); return <p data-testid="who">{user ? user.email : "nobody"}</p>; };
const session = (identities: unknown[]) => ({ access_token: "t", user: { id: "u1", email: "dee@example.com", identities } });
const google = (data: Record<string, unknown>) => ({ provider: "google", last_sign_in_at: "2026-12-09T10:00:00Z", identity_data: data });

beforeEach(() => { m.signOut.mockReset(); sessionStorage.clear(); m.cb = null; });

describe("a Google sign-in is kept only when Google verified the address on the account", () => {
  const mount = async () => { render(<AuthProvider><Who /></AuthProvider>); await waitFor(() => expect(m.cb).not.toBeNull()); };

  it("signs in a verified, matching Google account", async () => {
    await mount();
    act(() => m.cb!("SIGNED_IN", session([google({ email: "dee@example.com", email_verified: true })])));
    expect(screen.getByTestId("who").textContent).toBe("dee@example.com");
    expect(m.signOut).not.toHaveBeenCalled();
  });

  it("refuses an unverified Google address: nobody is signed in, the session is ended, and the page is told why", async () => {
    await mount();
    act(() => m.cb!("SIGNED_IN", session([google({ email: "dee@example.com", email_verified: false })])));
    expect(screen.getByTestId("who").textContent).toBe("nobody");
    await waitFor(() => expect(m.signOut).toHaveBeenCalled());
    expect(sessionStorage.getItem("thrivein_oauth_refused")).toBe("email_not_verified");
  });

  it("refuses a Google address that differs from the account's", async () => {
    await mount();
    act(() => m.cb!("SIGNED_IN", session([google({ email: "other@example.com", email_verified: true })])));
    expect(screen.getByTestId("who").textContent).toBe("nobody");
    await waitFor(() => expect(m.signOut).toHaveBeenCalled());
    expect(sessionStorage.getItem("thrivein_oauth_refused")).toBe("email_mismatch");
  });

  it("leaves an ordinary email sign-in alone", async () => {
    await mount();
    act(() => m.cb!("SIGNED_IN", session([{ provider: "email", last_sign_in_at: "2026-12-09T10:00:00Z", identity_data: { email: "dee@example.com", email_verified: true } }])));
    expect(screen.getByTestId("who").textContent).toBe("dee@example.com");
    expect(m.signOut).not.toHaveBeenCalled();
  });
});
