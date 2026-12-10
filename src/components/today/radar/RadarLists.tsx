import { ROUTES } from "@/lib/routes";
import { Link } from "react-router-dom";
import { ArrowRight, CalendarDays, MapPin } from "lucide-react";
import { formatDistance } from "date-fns";

import { MediaImage } from "@/components/media/MediaImage";
import { Skeleton } from "@/components/ui/skeleton";
import { KretoEmpty } from "./KretoEmpty";
import { formatEventWhen } from "@/lib/nextEvent";
import { hasRealCompensation } from "@/lib/scoutPay";
import { cn } from "@/lib/utils";
import { startsIn, type NearbyEvent, type RadarGig } from "./radar.logic";
import type { SignalState } from "./useRadar";

function ListHeader({ title, href, linkLabel }: { title: string; href: string; linkLabel: string }) {
  return (
    <div className="mb-2 flex items-baseline justify-between gap-3">
      <h3 className="text-[10px] font-bold uppercase tracking-[0.16em] text-muted-foreground">{title}</h3>
      <Link to={href} className="inline-flex min-h-6 items-center gap-1 text-xs font-semibold text-foreground underline-offset-2 hover:underline focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[hsl(var(--energy)/0.6)]">
        {linkLabel} <ArrowRight className="h-3 w-3" aria-hidden />
      </Link>
    </div>
  );
}

function RowSkeleton() {
  return (
    <div className="space-y-2" aria-busy="true">
      {[0, 1].map((i) => (
        <Skeleton key={i} className="h-14 w-full rounded-xl" />
      ))}
    </div>
  );
}

const rowClass =
  "group flex min-h-14 items-center gap-3 rounded-xl border border-border bg-card px-3 py-2 transition-colors hover:border-[hsl(var(--energy)/0.45)] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[hsl(var(--energy)/0.6)]";

/* ───────────── events near you ───────────── */

export function RadarEvents({ events, state, total }: { events: NearbyEvent[]; state: SignalState; total: number }) {
  return (
    <section aria-label="Events near you">
      <ListHeader title="Events near you" href={ROUTES.events} linkLabel="All events" />
      {state === "loading" ? (
        <RowSkeleton />
      ) : state === "error" ? (
        <p className="rounded-xl border border-dashed border-border p-3 text-xs text-muted-foreground">Couldn't load events right now.</p>
      ) : events.length === 0 ? (
        <KretoEmpty scene="event" body={`No public events in the next two weeks${total === 0 ? "" : " besides yours"}. Hosting one puts you on everyone's radar.`} to={ROUTES.events} cta="Browse" />
      ) : (
        <ul className="space-y-2">
          {events.map((e) => {
            const soon = startsIn(e.start_time);
            return (
              <li key={e.id}>
                <Link to={`/event/${e.id}`} className={rowClass}>
                  <MediaImage
                    src={e.cover_image_url}
                    alt=""
                    aspect="aspect-square"
                    className="h-11 w-11 shrink-0 rounded-lg"
                    fallback={
                      <span className="flex h-full w-full items-center justify-center bg-muted text-muted-foreground">
                        <CalendarDays className="h-4 w-4" aria-hidden />
                      </span>
                    }
                  />
                  <span className="min-w-0 flex-1">
                    <span className="block truncate text-sm font-semibold text-foreground">{e.title}</span>
                    <span className="flex min-w-0 items-center gap-1 truncate text-[11px] text-muted-foreground">
                      {formatEventWhen(e.start_time)}
                      {e.venue_name && (
                        <>
                          <span aria-hidden>·</span>
                          <MapPin className="h-3 w-3 shrink-0" aria-hidden />
                          <span className="truncate">{e.venue_name}</span>
                        </>
                      )}
                    </span>
                  </span>
                  {soon && <span className="shrink-0 text-[11px] font-semibold text-muted-foreground">{soon}</span>}
                </Link>
              </li>
            );
          })}
        </ul>
      )}
    </section>
  );
}

/* ───────────── gigs Scout found for me ───────────── */

const ago = (iso: string | null, now: Date) =>
  iso && Number.isFinite(Date.parse(iso)) ? formatDistance(new Date(Math.min(Date.parse(iso), now.getTime())), now, { addSuffix: true }).replace("about ", "") : null;

export function RadarGigs({ gigs, state, now = new Date() }: { gigs: RadarGig[]; state: SignalState; now?: Date }) {
  return (
    <section aria-label="Gigs for you" className="space-y-3 rounded-2xl border border-[hsl(var(--energy)/0.3)] bg-card p-3 sm:p-4">
      <header className="flex items-start justify-between gap-3">
        <div className="min-w-0">
          <h3 className="text-base font-black tracking-tight text-foreground">Gigs <span className="k-gradient-text">for you</span></h3>
          <p className="text-xs text-muted-foreground">{state === "ready" && gigs.length > 0 ? `${gigs.length} ${gigs.length === 1 ? "opportunity" : "opportunities"} Scout found for your Passport.` : "Opportunities Scout finds for your Passport."}</p>
        </div>
        <Link to="/scout" className="inline-flex min-h-11 shrink-0 items-center gap-1 text-xs font-semibold text-foreground underline-offset-2 hover:underline focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[hsl(var(--energy)/0.6)]">
          Open Scout <ArrowRight className="h-3 w-3" aria-hidden />
        </Link>
      </header>
      {state === "loading" ? (
        <RowSkeleton />
      ) : state === "error" ? (
        <p className="rounded-xl border border-dashed border-border p-3 text-xs text-muted-foreground">Couldn't load your gigs right now.</p>
      ) : gigs.length === 0 ? (
        <KretoEmpty scene="scout" body="Scout hasn't found a fit yet. It keeps looking while Today is open." to="/scout" cta="Open Scout" />
      ) : (
        <ul className="grid gap-2 md:grid-cols-3">
          {gigs.map((g, i) => {
            const when = g.posted_at ? `Posted ${ago(g.posted_at, now)}` : `Found ${ago(g.scouted_at, now)}`;
            const pay = hasRealCompensation(g.compensation) ? g.compensation : null;
            const place = g.remote ? "Remote" : g.location;
            return (
              <li key={g.id} className="min-w-0">
                <Link
                  to="/scout"
                  aria-label={`${g.title}. Open Scout.`}
                  className={cn(
                    "group flex h-full min-h-[8.5rem] flex-col gap-2 rounded-xl border bg-background p-3 transition-colors hover:border-[hsl(var(--energy)/0.55)] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[hsl(var(--energy)/0.6)]",
                    i === 0 ? "border-[hsl(var(--energy)/0.45)]" : "border-border",
                  )}
                >
                  {i === 0 ? <span className="font-mono text-[10px] font-bold uppercase tracking-[0.16em] text-[hsl(var(--energy))]">Best fit</span> : null}
                  <span className="min-w-0">
                    <span className="line-clamp-2 break-words text-sm font-bold leading-snug text-foreground">{g.title}</span>
                    {g.company ? <span className="mt-0.5 block truncate text-xs text-muted-foreground">{g.company}</span> : null}
                  </span>
                  <span className="flex flex-wrap gap-1.5">
                    {place ? <span className="inline-flex items-center gap-1 rounded-full border border-border px-2 py-0.5 text-[11px] text-foreground"><MapPin className="h-3 w-3" aria-hidden />{place}</span> : null}
                    {pay ? <span className="rounded-full border border-[hsl(var(--energy)/0.4)] bg-[hsl(var(--energy)/0.1)] px-2 py-0.5 text-[11px] font-semibold text-foreground">{pay}</span> : null}
                  </span>
                  <span className="mt-auto flex items-center justify-between gap-2 text-[11px] text-muted-foreground">
                    <span className="truncate">{when}</span>
                    <span className="inline-flex shrink-0 items-center gap-1 font-semibold text-foreground">View in Scout <ArrowRight className="h-3 w-3 transition-transform group-hover:translate-x-0.5" aria-hidden /></span>
                  </span>
                </Link>
              </li>
            );
          })}
        </ul>
      )}
    </section>
  );
}
