// Google (and, later, Apple) sign-in: the two decisions the browser makes around the provider's redirect.
// The provider exchange and any linking of identities happen on the backend; nothing here holds a provider secret.

/** What the address says when a person comes back from the provider without signing in. */
export type OAuthReturn = { kind: "cancelled" | "failed" | "expired"; message: string };

const CANCELLED = "Sign-in was cancelled. Nothing was changed. You can try again, or use your email.";
const FAILED = "Sign-in could not be completed. Nothing was changed. Try again, or use your email.";

const EXPIRED = "This link has expired or was already used. Request a new one and open it on this device.";

const PARAMS = ["error", "error_code", "error_description"] as const;

/**
 * The provider (via the backend) sends the person back to /auth with ?error=access_denied or #error=... when they close the consent
 * screen or refuse it. That is not a failure of ours and must not look like one. The raw description is never shown: it can carry
 * provider or configuration detail the person cannot act on.
 */
export function readOAuthReturn(search: string, hash: string): OAuthReturn | null {
  const fromQuery = new URLSearchParams(search.startsWith("?") ? search.slice(1) : search);
  const fromHash = new URLSearchParams(hash.startsWith("#") ? hash.slice(1) : hash);
  const error = fromQuery.get("error") ?? fromHash.get("error");
  if (!error) return null;
  const code = fromQuery.get("error_code") ?? fromHash.get("error_code") ?? "";
  // An email link (confirmation, magic link, password recovery) that expired or was already used comes back as access_denied with
  // error_code=otp_expired. The person cancelled nothing, and "try again" would not help: they need a new link.
  const description = (fromQuery.get("error_description") ?? fromHash.get("error_description") ?? "").toLowerCase();
  if (code === "otp_expired" || code === "flow_state_expired" || /expired|invalid.*link/.test(description)) return { kind: "expired", message: EXPIRED };
  const cancelled = error === "access_denied" || code === "access_denied" || code === "user_cancelled_authorize";
  return cancelled ? { kind: "cancelled", message: CANCELLED } : { kind: "failed", message: FAILED };
}

/** The same address without the provider's error, so a refresh does not show the message again. Other parameters are kept. */
export function withoutOAuthReturn(url: URL): string {
  const next = new URL(url.toString());
  for (const p of PARAMS) next.searchParams.delete(p);
  const hash = new URLSearchParams(next.hash.startsWith("#") ? next.hash.slice(1) : next.hash);
  if (hash.has("error")) next.hash = "";
  return `${next.pathname}${next.search}${next.hash}`;
}

interface IdentityLike { provider?: string | null; last_sign_in_at?: string | null; identity_data?: Record<string, unknown> | null }
export interface UserLike { email?: string | null; identities?: IdentityLike[] | null }

export type GoogleVerdict = { ok: true } | { ok: false; reason: "email_not_verified" | "email_mismatch" };

/**
 * A Google sign-in is accepted only when Google says the address is verified AND it is the address on the account. Linking Google to an
 * existing email account is the backend's job; this is the second lock, so an unverified or different address can never be used to
 * take over an account. It looks only at the identity that signed in last, so someone who signs in by password later is not affected.
 */
export function googleSignInVerdict(user: UserLike | null | undefined): GoogleVerdict {
  const identities = user?.identities ?? [];
  if (identities.length === 0) return { ok: true };
  const latest = [...identities].sort((a, b) => (b.last_sign_in_at ?? "").localeCompare(a.last_sign_in_at ?? ""))[0];
  if (latest.provider !== "google") return { ok: true };
  const data = latest.identity_data ?? {};
  const verified = data.email_verified === true || data.email_verified === "true";
  if (!verified) return { ok: false, reason: "email_not_verified" };
  const theirs = typeof data.email === "string" ? data.email.trim().toLowerCase() : "";
  const ours = (user?.email ?? "").trim().toLowerCase();
  if (!theirs || !ours || theirs !== ours) return { ok: false, reason: "email_mismatch" };
  return { ok: true };
}

export const OAUTH_REFUSED_KEY = "thrivein_oauth_refused";
export const REFUSED_MESSAGE: Record<"email_not_verified" | "email_mismatch", string> = {
  email_not_verified: "Google has not verified this email address, so we could not sign you in with it. Use your email and password, or a sign-in link.",
  email_mismatch: "The Google account's email does not match the email on this account, so nothing was linked. Use your email and password, or a sign-in link.",
};
