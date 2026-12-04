import { describe, expect, it, vi } from "vitest";
import { QueryClient } from "@tanstack/react-query";

const clearMemory = vi.fn();
vi.mock("@/lib/publicSearch", () => ({ clearPublicSearchMemory: () => clearMemory() }));
vi.mock("@/integrations/supabase/client", () => ({ supabase: {} }));

import { refreshAfterOpportunityPost } from "@/lib/opportunityPosted";
import { SCOUT_CATALOG_KEY } from "@/hooks/useScoutCatalog";

describe("refreshAfterOpportunityPost", () => {
  it("drops the search's remembered answers and marks the catalog and the open-gigs feed stale", () => {
    const qc = new QueryClient();
    const spy = vi.spyOn(qc, "invalidateQueries");
    refreshAfterOpportunityPost(qc);
    expect(clearMemory).toHaveBeenCalledTimes(1);
    const keys = spy.mock.calls.map((c) => (c[0] as { queryKey: unknown }).queryKey);
    expect(keys).toEqual([SCOUT_CATALOG_KEY, ["opportunities-feed"]]);
  });

  it("only refetches what is on screen: an unused catalog is just flagged for the next visit", async () => {
    const qc = new QueryClient();
    const fn = vi.fn().mockResolvedValue({ items: [], partial: false });
    await qc.prefetchQuery({ queryKey: SCOUT_CATALOG_KEY, queryFn: fn });
    refreshAfterOpportunityPost(qc);
    expect(qc.getQueryState(SCOUT_CATALOG_KEY)?.isInvalidated).toBe(true);
  });
});
