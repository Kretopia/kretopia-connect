import { render, screen, waitFor } from "@testing-library/react";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { MemoryRouter, Route, Routes, useLocation } from "react-router-dom";
import { shouldTryAddressUnsubscribe } from "@/lib/unsubscribeLink";

/**
 * The unsubscribe link in app emails carries a per-address token. The category page (/unsubscribe) cannot look that token up (HTTP 404), so it hands
 * the link to the address page (/email-unsubscribe) instead of showing "invalid link". Other failures stay errors, and a known preference token
 * still opens the category page. Nothing here sends a message.
 */
vi.mock("@/hooks/use-toast", () => ({ useToast: () => ({ toast: vi.fn() }) }));
type Reply = { data: unknown; error: unknown };
let reply: Reply = { data: null, error: null };
const invoke = vi.fn(async (..._a: unknown[]) => reply);
vi.mock("@/integrations/supabase/client", () => ({ supabase: { functions: { invoke: (...a: unknown[]) => invoke(...a) } } }));

import Unsubscribe from "../Unsubscribe";

const Where = () => { const l = useLocation(); return <p data-testid="where">{l.pathname}{l.search}</p>; };
const renderAt = (url: string) => render(
  <MemoryRouter initialEntries={[url]}>
    <Routes>
      <Route path="/unsubscribe" element={<Unsubscribe />} />
      <Route path="/email-unsubscribe" element={<Where />} />
    </Routes>
  </MemoryRouter>,
);
const httpError = (status: number) => ({ message: "Edge Function returned a non-2xx status code", context: { status } });

describe("shouldTryAddressUnsubscribe", () => {
  it("is true only for a 404 from the category function", () => {
    expect(shouldTryAddressUnsubscribe(httpError(404))).toBe(true);
    for (const e of [httpError(500), httpError(429), httpError(400), new Error("network"), null, undefined, {}, { context: {} }, { context: { status: "404" } }]) expect(shouldTryAddressUnsubscribe(e)).toBe(false);
  });
});

describe("the /unsubscribe page", () => {
  beforeEach(() => { invoke.mockClear(); reply = { data: null, error: null }; });

  it("hands an unknown token (404) to the address unsubscribe page, keeping the token", async () => {
    reply = { data: null, error: httpError(404) };
    renderAt("/unsubscribe?token=abc123");
    await waitFor(() => expect(screen.getByTestId("where").textContent).toBe("/email-unsubscribe?token=abc123"));
    expect(invoke).toHaveBeenCalledWith("handle-unsubscribe", { body: { token: "abc123", action: "get" } });
  });

  it("keeps an awkward token intact when handing it over", async () => {
    reply = { data: null, error: httpError(404) };
    renderAt(`/unsubscribe?token=${encodeURIComponent("a+b/c=d")}`);
    await waitFor(() => expect(screen.getByTestId("where").textContent).toBe(`/email-unsubscribe?token=${encodeURIComponent("a+b/c=d")}`));
  });

  it("does not hand over on a server error: the person sees the error", async () => {
    reply = { data: null, error: httpError(500) };
    renderAt("/unsubscribe?token=abc123");
    await waitFor(() => expect(screen.getByText(/Edge Function returned a non-2xx status code/)).toBeTruthy());
    expect(screen.queryByTestId("where")).toBeNull();
  });

  it("still shows the category choices for a token the category function knows", async () => {
    reply = { data: { success: true, preferences: { email_matches: true, email_messages: false, email_projects: true } }, error: null };
    renderAt("/unsubscribe?token=known");
    await waitFor(() => expect(invoke).toHaveBeenCalled());
    await waitFor(() => expect(document.getElementById("email_messages")).not.toBeNull());
    expect(screen.queryByTestId("where")).toBeNull();
  });

  it("with no token, shows the invalid-link message and calls nothing", async () => {
    renderAt("/unsubscribe");
    await waitFor(() => expect(screen.getByText(/Invalid unsubscribe link/)).toBeTruthy());
    expect(invoke).not.toHaveBeenCalled();
  });
});
