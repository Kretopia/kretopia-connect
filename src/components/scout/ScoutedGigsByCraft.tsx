import { useState, type ReactNode } from "react";

import { Button } from "@/components/ui/button";
import { groupGigsByCraft } from "@/lib/scoutGigGroups";
import type { ScoutedGig } from "./scout.types";
import { ScoutFieldCarousel } from "./ScoutFieldCarousel";

/** Cards mounted per rail before "Show all": keeps a few hundred gigs cheap without hiding any of them. */
const FIRST_CARDS = 12;

/** A long For You list: one rail per craft, the person's own craft first, each rail opening with its best matches. */
export function ScoutedGigsByCraft({ gigs, renderCard, own = [] }: { gigs: ScoutedGig[]; renderCard: (gig: ScoutedGig) => ReactNode; own?: readonly string[] }) {
  const groups = groupGigsByCraft(gigs, own);
  const [opened, setOpened] = useState<Set<string>>(new Set());
  return (
    <div className="space-y-6">
      {groups.map((g) => {
        const open = opened.has(g.id) || g.items.length <= FIRST_CARDS + 3;
        const list = open ? g.items : g.items.slice(0, FIRST_CARDS);
        return (
          <section key={g.id} aria-labelledby={`for-you-${g.id}`} className="space-y-2">
            <ScoutFieldCarousel
              label={g.label}
              heading={<h3 id={`for-you-${g.id}`} className="flex items-baseline gap-2 text-sm font-bold text-foreground">{g.label}<span className="text-xs font-medium tabular-nums text-muted-foreground">{g.items.length}</span></h3>}
            >
              {list.map((gig) => <li key={gig.id}>{renderCard(gig)}</li>)}
              {!open && (
                <li className="flex items-center">
                  <Button type="button" variant="outline" className="min-h-12 rounded-full px-5" onClick={() => setOpened((prev) => new Set(prev).add(g.id))}>
                    Show all {g.items.length}
                  </Button>
                </li>
              )}
            </ScoutFieldCarousel>
          </section>
        );
      })}
    </div>
  );
}
