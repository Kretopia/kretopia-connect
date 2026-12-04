import type { QueryClient } from "@tanstack/react-query";
import { SCOUT_CATALOG_KEY } from "@/hooks/useScoutCatalog";
import { clearPublicSearchMemory } from "@/lib/publicSearch";

/**
 * What must be re-read once an opportunity has been posted, so it shows up where people look without waiting for a cache to expire:
 * Scout's All Sources catalog (5 min), the open-gigs feed, and the search's in-memory answers (30 s). Marking a query stale only
 * refetches it if it is on screen; otherwise it is re-read the next time it is opened. Nothing is written here.
 */
export function refreshAfterOpportunityPost(queryClient: QueryClient): void {
  clearPublicSearchMemory();
  void queryClient.invalidateQueries({ queryKey: SCOUT_CATALOG_KEY });
  void queryClient.invalidateQueries({ queryKey: ["opportunities-feed"] });
}
