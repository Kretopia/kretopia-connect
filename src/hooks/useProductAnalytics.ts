import { useEffect } from "react";
import { useAuth } from "@/contexts/AuthContext";
import { COOKIE_CONSENT_CHANGED, hasAnalyticsConsent } from "@/lib/cookieConsent";
import { isPosthogConfigured } from "@/lib/posthogConfig";
import { forgetSentEvents, trackAppOpened } from "@/lib/productAnalytics";

/** Counts a visit when a signed-in person opens Kretopia or comes back to an open tab. Does nothing, and listens to nothing, while PostHog is off. */
export function useProductAnalytics() {
  const { user } = useAuth();
  const id = user?.id;
  const createdAt = user?.created_at;

  useEffect(() => {
    if (!isPosthogConfigured()) return;
    const opened = () => { if (id && document.visibilityState === "visible") void trackAppOpened({ id, created_at: createdAt }); };
    const consentChanged = () => { if (hasAnalyticsConsent()) opened(); else forgetSentEvents(); };
    opened();
    document.addEventListener("visibilitychange", opened);
    window.addEventListener(COOKIE_CONSENT_CHANGED, consentChanged);
    return () => {
      document.removeEventListener("visibilitychange", opened);
      window.removeEventListener(COOKIE_CONSENT_CHANGED, consentChanged);
    };
  }, [id, createdAt]);
}
