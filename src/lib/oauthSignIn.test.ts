import { describe, expect, it } from "vitest";
import { googleSignInVerdict, readOAuthReturn, withoutOAuthReturn } from "./oauthSignIn";

const google = (over: Record<string, unknown> = {}, at = "2026-12-09T10:00:00Z") => ({ provider: "google", last_sign_in_at: at, identity_data: { email: "dee@example.com", email_verified: true, ...over } });
const password = (at = "2026-12-01T10:00:00Z") => ({ provider: "email", last_sign_in_at: at, identity_data: { email: "dee@example.com", email_verified: true } });

describe("coming back from the provider without signing in", () => {
  it("reads a cancelled consent screen from the query or the hash", () => {
    expect(readOAuthReturn("?error=access_denied&error_description=User+denied", "")?.kind).toBe("cancelled");
    expect(readOAuthReturn("", "#error=access_denied&error_code=user_cancelled_authorize")?.kind).toBe("cancelled");
    expect(readOAuthReturn("?error=server_error&error_code=access_denied", "")?.kind).toBe("cancelled");
  });
  it("reads anything else as not completed, and never shows the provider's own words", () => {
    const r = readOAuthReturn("?error=server_error&error_description=Unsupported+provider%3A+missing+OAuth+secret", "");
    expect(r?.kind).toBe("failed");
    expect(r?.message).not.toMatch(/secret|provider/i);
  });
  it("says nothing on an ordinary visit or a link with other parameters", () => {
    expect(readOAuthReturn("", "")).toBeNull();
    expect(readOAuthReturn("?tab=signup&invite=ABC", "#access_token=x")).toBeNull();
  });
  it("clears only the error from the address", () => {
    expect(withoutOAuthReturn(new URL("https://kretopia.com/auth?tab=signin&error=access_denied&error_code=x&error_description=y"))).toBe("/auth?tab=signin");
    expect(withoutOAuthReturn(new URL("https://kretopia.com/auth?tab=signup#error=access_denied&error_code=x"))).toBe("/auth?tab=signup");
    expect(withoutOAuthReturn(new URL("https://kretopia.com/auth?claim=1#section"))).toBe("/auth?claim=1#section");
  });
});

describe("which Google sign-ins are kept", () => {
  it("keeps a new Google-only account with a verified address", () => {
    expect(googleSignInVerdict({ email: "dee@example.com", identities: [google()] })).toEqual({ ok: true });
  });
  it("keeps an existing email account that Google was linked to by the same verified address", () => {
    expect(googleSignInVerdict({ email: "Dee@Example.com", identities: [password(), google()] })).toEqual({ ok: true });
  });
  it("refuses a Google address that is not verified, new account or existing", () => {
    expect(googleSignInVerdict({ email: "dee@example.com", identities: [google({ email_verified: false })] })).toEqual({ ok: false, reason: "email_not_verified" });
    expect(googleSignInVerdict({ email: "dee@example.com", identities: [password(), google({ email_verified: undefined })] })).toEqual({ ok: false, reason: "email_not_verified" });
  });
  it("refuses a verified Google address that is not the address on the account", () => {
    expect(googleSignInVerdict({ email: "dee@example.com", identities: [password(), google({ email: "someone.else@example.com" })] })).toEqual({ ok: false, reason: "email_mismatch" });
    expect(googleSignInVerdict({ email: null, identities: [google()] })).toEqual({ ok: false, reason: "email_mismatch" });
  });
  it("does not touch a person who signed in another way after Google, or who never used Google", () => {
    expect(googleSignInVerdict({ email: "dee@example.com", identities: [google({ email_verified: false }, "2026-11-01T00:00:00Z"), password("2026-12-09T09:00:00Z")] })).toEqual({ ok: true });
    expect(googleSignInVerdict({ email: "dee@example.com", identities: [password()] })).toEqual({ ok: true });
    expect(googleSignInVerdict({ email: "dee@example.com", identities: [] })).toEqual({ ok: true });
    expect(googleSignInVerdict(null)).toEqual({ ok: true });
  });
});

describe("an email link that expired is not a cancelled sign-in", () => {
  it("says the link expired, from the query or the hash", () => {
    expect(readOAuthReturn("?error=access_denied&error_code=otp_expired&error_description=Email+link+is+invalid+or+has+expired", "")?.kind).toBe("expired");
    expect(readOAuthReturn("", "#error=access_denied&error_code=otp_expired")?.kind).toBe("expired");
  });
  it("still reads a refused consent screen as cancelled", () => {
    expect(readOAuthReturn("?error=access_denied", "")?.kind).toBe("cancelled");
  });
});
