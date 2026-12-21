import { beforeEach, describe, expect, it, vi } from "vitest";

const update = vi.fn(() => ({ eq: () => Promise.resolve({ error: null }) }));
let owner = "partner-1";
vi.mock("@/integrations/supabase/client", () => ({
  supabase: {
    rpc: vi.fn(async () => ({ data: [{ user_id: owner, ambassador_code: "ABC123" }] })),
    from: () => ({
      select: () => ({ eq: () => ({ maybeSingle: async () => ({ data: { referred_by_ambassador: null } }) }) }),
      update,
    }),
  },
}));

import { attachAmbassadorCodeToProfile } from "../ambassadorAttribution";

describe("a partner's own link is never a referral", () => {
  beforeEach(() => {
    update.mockClear();
    sessionStorage.setItem("thrivein_amb_code", "ABC123");
    vi.spyOn(console, "info").mockImplementation(() => {});
  });

  it("does not attach the code to the account that owns it, and forgets it", async () => {
    owner = "partner-1";
    await attachAmbassadorCodeToProfile("partner-1");
    expect(update).not.toHaveBeenCalled();
    expect(sessionStorage.getItem("thrivein_amb_code")).toBeNull();
  });

  it("still attaches the code to someone else's new account", async () => {
    owner = "partner-1";
    await attachAmbassadorCodeToProfile("new-user-9");
    expect(update).toHaveBeenCalledWith({ referred_by_ambassador: "ABC123" });
  });
});
