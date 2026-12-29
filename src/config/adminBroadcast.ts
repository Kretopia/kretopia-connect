// The checked broadcast on Admin > System: choose who, read how many, send yourself a test, then confirm the number.
//
// OFF BY DEFAULT: while this is off the admin sees the older "Broadcast Email" card, unchanged. Turning it on is a decision for a pull request, once the
// server side is deployed and its settings exist (sender, reply address, postal address; see docs/product/ADMIN_BROADCAST.md).

/** The value of the published site. A published build receives no build variables, so the switch lives HERE and changes by a pull request. */
export const ADMIN_BROADCAST_PUBLISHED = {
  enabled: false,
};

/** True when the checked broadcast is on: the published setting above, or VITE_FEATURE_ADMIN_BROADCAST=true in a local or preview build. */
export const adminBroadcastEnabled = (): boolean =>
  ADMIN_BROADCAST_PUBLISHED.enabled || import.meta.env.VITE_FEATURE_ADMIN_BROADCAST === "true";
