import { afterEach, describe, expect, it, vi } from "vitest";
import { BankLinkUnavailableError, getBankLinkProvider } from "@/lib/bankLinking";

describe("bank linking interface (no provider yet)", () => {
  afterEach(() => vi.restoreAllMocks());

  it("is not live and says it is coming soon", () => {
    const provider = getBankLinkProvider();
    expect(provider.id).toBe("stub");
    expect(provider.availability).toEqual({ live: false, reason: "coming_soon" });
  });

  it("refuses every action, so nothing can look linked, and makes no network call", async () => {
    const fetchSpy = vi.spyOn(globalThis, "fetch").mockRejectedValue(new Error("no network expected"));
    const provider = getBankLinkProvider();
    await expect(provider.createLinkSession({ scopes: ["balances"], country: "NL" })).rejects.toBeInstanceOf(BankLinkUnavailableError);
    await expect(provider.completeLink({ code: "x" })).rejects.toBeInstanceOf(BankLinkUnavailableError);
    await expect(provider.listLinkedAccounts()).rejects.toBeInstanceOf(BankLinkUnavailableError);
    await expect(provider.revokeLink("any")).rejects.toBeInstanceOf(BankLinkUnavailableError);
    expect(fetchSpy).not.toHaveBeenCalled();
  });

  it("carries no credentials or provider configuration", () => {
    expect(Object.keys(getBankLinkProvider()).sort()).toEqual(["availability", "completeLink", "createLinkSession", "id", "listLinkedAccounts", "revokeLink"]);
  });
});
