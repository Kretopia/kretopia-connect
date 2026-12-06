import { beforeEach, describe, expect, it } from "vitest";
import { attemptKey, clearGuestToken, forgetAttempt, maskEmail, readGuestHint, readGuestToken, storeGuestToken } from "@/lib/booking/bookingSession";

const TOKEN = "bkg_" + "a".repeat(43);

beforeEach(() => { window.localStorage.clear(); window.sessionStorage.clear(); });

describe("guest session in the browser", () => {
  it("remembers a live token per professional, case and @ insensitive", () => {
    storeGuestToken("@Noe", TOKEN, new Date(Date.now() + 3_600_000).toISOString(), "a**@example.com");
    expect(readGuestToken("noe")).toBe(TOKEN);
    expect(readGuestHint("NOE")).toBe("a**@example.com");
    expect(readGuestToken("someone_else")).toBeNull();
  });

  it("forgets an expired token, or one that expires within a minute", () => {
    storeGuestToken("noe", TOKEN, new Date(Date.now() + 30_000).toISOString());
    expect(readGuestToken("noe")).toBeNull();
    expect(window.localStorage.length).toBe(0);
  });

  it("ignores a stored value that is not a token", () => {
    window.localStorage.setItem("kretopia.booking.session.noe", JSON.stringify({ token: "<script>", expiresAt: new Date(Date.now() + 3_600_000).toISOString(), hint: null }));
    expect(readGuestToken("noe")).toBeNull();
    window.localStorage.setItem("kretopia.booking.session.noe", "not json");
    expect(readGuestToken("noe")).toBeNull();
  });

  it("clears the token on sign-out", () => {
    storeGuestToken("noe", TOKEN, new Date(Date.now() + 3_600_000).toISOString());
    clearGuestToken("noe");
    expect(readGuestToken("noe")).toBeNull();
  });

  it("keeps one idempotency key per attempt until it is forgotten", () => {
    const a = attemptKey("noe", "svc:1");
    expect(attemptKey("noe", "svc:1")).toBe(a);
    expect(attemptKey("noe", "svc:2")).not.toBe(a);
    forgetAttempt("noe", "svc:1");
    expect(attemptKey("noe", "svc:1")).not.toBe(a);
    expect(a).toMatch(/^bk-[a-z0-9]{24}$/);
  });

  it("masks an email without exposing the name", () => {
    expect(maskEmail("Ana@Example.com")).toBe("a**@example.com");
    expect(maskEmail("not-an-email")).toBe("");
  });
});
