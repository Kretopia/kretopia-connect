// "Identity verification" on a member's own Passport: ask an admin to review their identity, and see where the request stands.
//
// OFF BY DEFAULT: while this is off the Passport is unchanged. Turning it on is a decision for a pull request, once the migration
// 20270101090000_profile_verification_requests is applied and the wording is approved (see docs/product/VERIFICATION_REQUESTS.md).

/** The value of the published site. A published build receives no build variables, so the switch lives HERE and changes by a pull request. */
export const VERIFICATION_REQUEST_PUBLISHED = {
  enabled: false,
};

/** True when members can ask: the published setting above, or VITE_FEATURE_VERIFICATION_REQUEST=true in a local or preview build. */
export const verificationRequestEnabled = (): boolean =>
  VERIFICATION_REQUEST_PUBLISHED.enabled || import.meta.env.VITE_FEATURE_VERIFICATION_REQUEST === "true";
