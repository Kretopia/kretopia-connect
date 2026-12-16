import { describe, expect, it, vi } from "vitest";
import { renderHook, waitFor } from "@testing-library/react";

const row = vi.hoisted(() => ({ value: { onboarding_completed: false, onboarding_step: 1, account_type: "company" } as Record<string, unknown> }));
vi.mock("../useAuth", () => ({ useAuth: () => ({ user: { id: "u1" } }) }));
vi.mock("@/integrations/supabase/client", () => ({
  supabase: { from: () => ({ select: () => ({ eq: () => ({ single: async () => ({ data: row.value }) }) }) }) },
}));

import { useOnboarding } from "../useOnboarding";

describe("useOnboarding.onboardingPath", () => {
  it("is the company page for a company account that has not finished", async () => {
    row.value = { onboarding_completed: false, onboarding_step: 1, account_type: "company" };
    const { result } = renderHook(() => useOnboarding());
    await waitFor(() => expect(result.current.loading).toBe(false));
    expect(result.current.isComplete).toBe(false);
    expect(result.current.onboardingPath).toBe("/company-onboarding");
  });
  it("is the creator page for everyone else", async () => {
    row.value = { onboarding_completed: false, onboarding_step: 0, account_type: "individual" };
    const { result } = renderHook(() => useOnboarding());
    await waitFor(() => expect(result.current.loading).toBe(false));
    expect(result.current.onboardingPath).toBe("/onboarding");
  });
});
