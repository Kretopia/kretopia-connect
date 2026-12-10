import { Navigate, useLocation } from "react-router-dom";
import { resolveLegacyPath } from "@/lib/routes";

/**
 * Mounted on every retired address (see LEGACY_ROUTE_PATTERNS): sends the visitor to the same place under today's path, keeping the rest of the
 * path, the query string and the hash. This is how old shared links, printed QR codes, emails and stored notification links keep working
 * indefinitely without rewriting any stored data. A client-side redirect: the HTTP status of the first response stays 200 (the app is a static SPA).
 */
export function LegacyRedirect() {
  const { pathname, search, hash } = useLocation();
  const to = resolveLegacyPath(pathname, search, hash);
  return <Navigate to={to ?? "/"} replace />;
}

export default LegacyRedirect;
