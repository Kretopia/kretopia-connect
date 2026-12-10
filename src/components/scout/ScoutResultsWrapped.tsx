import type { ReactNode } from "react";

import { useScoutScan } from "./scoutScanContext";

interface ScoutResultsWrappedProps {
  /** The tab cards, the results and Kreto's panel: everything under the top section. */
  children: ReactNode;
  /** What the status line says when the section is not the personal list (the "All sources" catalog counts its own rows). */
  status?: { label: string; active: boolean };
}

/**
 * The bottom of Scout: the list's own status line, then the results. No second frame of its own now that the page wears one
 * (the hero, the ticker and the charts are the panels); it states two numbers it can count (gigs on the list, gigs saved).
 */
export function ScoutResultsWrapped({ children, status }: ScoutResultsWrappedProps) {
  const { gigs, progress, loading, listError } = useScoutScan();
  const saved = progress.saved;

  const label = status
    ? status.label
    : listError
      ? "Couldn't load your list"
      : loading
        ? "Loading your list…"
        : gigs.length === 0
          ? "Nothing on your list yet"
          : `${gigs.length} gig${gigs.length === 1 ? "" : "s"} on your list`;
  const active = status ? status.active : !listError && gigs.length > 0;

  return (
    <section aria-labelledby="scout-results-title" className="space-y-4">
      <h2 id="scout-results-title" className="sr-only">Your opportunities</h2>
      <p role="status" className="flex items-center gap-2 text-xs text-muted-foreground">
        <span aria-hidden className={active ? "size-1.5 rounded-full bg-success motion-safe:animate-pulse" : "size-1.5 rounded-full bg-muted-foreground/50"} />
        {label}
        {!status && saved > 0 ? <span>· {saved} saved</span> : null}
      </p>
      {children}
    </section>
  );
}

export default ScoutResultsWrapped;
