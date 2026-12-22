import { isFeatureEnabled } from "@/lib/featureFlags";

/**
 * The waving Kreto of the public hero in his Christmas drawing (same wave). A published build receives no build variables (see config/seeAwards.ts), so it is switched on HERE, by a pull request.
 *   enabled  true shows it
 *   lastDay  the last calendar day it shows, in the visitor's own time zone; from the next day the usual waving Kreto is back, with nothing to publish
 */
export const CHRISTMAS_KRETO = { enabled: false, lastDay: "2027-01-01" } as const;

const localDay = (d: Date) => `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}-${String(d.getDate()).padStart(2, "0")}`;

export const isChristmasKretoOn = (now: Date = new Date(), setting: { enabled: boolean; lastDay: string } = CHRISTMAS_KRETO): boolean =>
  (setting.enabled || isFeatureEnabled("FEATURE_CHRISTMAS_KRETO")) && localDay(now) <= setting.lastDay;
