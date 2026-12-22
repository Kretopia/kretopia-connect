import { isFeatureEnabled } from "@/lib/featureFlags";

/** EU cloud, fixed in code on purpose: no setting can point these events at another region. */
export const POSTHOG_HOST = "https://eu.i.posthog.com";

/**
 * The switch for the published site. A published build receives no build variables (see config/seeAwards.ts), so it is turned on HERE, by a pull request:
 * `enabled: true` and the project key. VITE_FEATURE_POSTHOG and VITE_POSTHOG_KEY serve local runs and tests; a key given there wins.
 */
export const POSTHOG_PUBLISHED: { enabled: boolean; key: string } = { enabled: false, key: "" };

/** The public project key ("phc_…"). Anything else, above all a personal key ("phx_…"), is refused: this value ships in the page. */
export function posthogKey(published = POSTHOG_PUBLISHED): string | null {
  const key = String(import.meta.env.VITE_POSTHOG_KEY || published.key).trim();
  return /^phc_[A-Za-z0-9]{10,}$/.test(key) ? key : null;
}

/** Both the switch and a valid key. While false, nothing about PostHog exists for the person: no request, no storage, no change to the consent dialog. */
export const isPosthogConfigured = (published = POSTHOG_PUBLISHED): boolean =>
  (published.enabled || isFeatureEnabled("FEATURE_POSTHOG")) && posthogKey(published) !== null;
