import { Navigate } from "react-router-dom";
import { SEO } from "@/components/SEO";
import { OwnerFlow } from "@/components/privateFirst/OwnerFlow";
import { privateFirstCreditsEnabled } from "@/config/privateFirstCredits";

/** Owner side of private-first credits, on sample data. Routed only while the switch is on (see config/privateFirstCredits.ts). */
export default function PrivateWorkPreview() {
  if (!privateFirstCreditsEnabled()) return <Navigate to="/" replace />;
  return (<><SEO title="Add a work privately · Kretopia" description="Add a work privately, back it with evidence and share one version with one person." noindex /><OwnerFlow /></>);
}
