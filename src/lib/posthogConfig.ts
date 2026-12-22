import { isFeatureEnabled } from "@/lib/featureFlags";

/** EU cloud, fixed in code on purpose: no setting can point these events at another region. */
export const POSTHOG_HOST = "https://eu.i.posthog.com";

/** The public project key ("phc_…"). Anything else, above all a personal key ("phx_…"), is refused: this value ships in the page. */
export function posthogKey(): string | null {
  const key = String(import.meta.env.VITE_POSTHOG_KEY ?? "").trim();
  return /^phc_[A-Za-z0-9]{10,}$/.test(key) ? key : null;
}

/** Both the flag and a valid key. While false, nothing about PostHog exists for the person: no request, no storage, no change to the consent dialog. */
export const isPosthogConfigured = (): boolean => isFeatureEnabled("FEATURE_POSTHOG") && posthogKey() !== null;
