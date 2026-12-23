import { Navigate } from "react-router-dom";
import { SEO } from "@/components/SEO";
import { RecipientView } from "@/components/privateFirst/RecipientView";
import { privateFirstCreditsEnabled } from "@/config/privateFirstCredits";

/** Recipient side of private-first credits, on sample data. Routed only while the switch is on. */
export default function SharedWorkPreview() {
  if (!privateFirstCreditsEnabled()) return <Navigate to="/" replace />;
  return (<><SEO title="A work shared with you · Kretopia" description="Open a version of a work shared with you." noindex /><RecipientView /></>);
}
