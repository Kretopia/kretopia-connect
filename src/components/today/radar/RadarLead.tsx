import { ROUTES } from "@/lib/routes";
import { CalendarClock, MapPin, Video } from "lucide-react";

import { MediaImage } from "@/components/media/MediaImage";
import { KretoScene } from "@/components/brand/KretoScene";
import { OutlineCta } from "@/components/ui/glass-cta";
import { KretoEmpty } from "./KretoEmpty";
import { formatEventWhen, type NextEvent } from "@/lib/nextEvent";
import { startsIn } from "./radar.logic";

/**
 * "Your next event": the one event that is coming up for this person (hosted or
 * going), with its real cover. With no cover of its own it shows the Kreto
 * Coworking scene (never a made-up picture), and with no event at all it
 * says so and points to where events are.
 */
function EventArt() {
  return <KretoScene scene="coworking" className="h-full w-full" />;
}

export function RadarLead({ event }: { event: NextEvent | null }) {
  if (!event) {
    return (
      <section aria-label="Your next event" className="w-full">
        <KretoEmpty scene="event" large title="Your next event" body="Nothing on your calendar yet." detail="Pick one below, or host your own." to={ROUTES.events} cta="Browse events" className="w-full" />
      </section>
    );
  }

  const online = /online|virtual/i.test(event.event_mode ?? "");
  const where = event.venue_name || (online ? "Online" : null);
  const soon = startsIn(event.start_time);

  return (
    // Full width of the Radar: the cover fills one half edge to edge, the facts sit in the other, centred against it.
    // On a phone the cover goes on top at 16:9 and the facts follow, so nothing is squeezed.
    <section aria-label="Your next event" className="grid w-full overflow-hidden rounded-2xl border border-border bg-card md:grid-cols-2">
      <MediaImage
        src={event.cover_image_url}
        alt={`Cover of ${event.title}`}
        aspect="aspect-[16/9] md:aspect-auto"
        className="h-full md:min-h-[18rem]"
        imgClassName="object-cover"
        fallback={<EventArt />}
      />
      <div className="flex min-w-0 flex-col justify-center gap-4 p-5 sm:p-7 lg:p-10">
        <div className="flex flex-wrap items-center gap-2">
          <p className="text-[10px] font-bold uppercase tracking-[0.16em] text-muted-foreground">Your next event</p>
          <span className="rounded-full border border-border px-2 py-0.5 text-[10px] font-bold uppercase tracking-wider text-foreground">
            {event.role === "hosting" ? "Hosting" : "Going"}
          </span>
          {soon && <span className="text-[11px] font-semibold text-foreground">{soon}</span>}
        </div>
        <h3 className="line-clamp-3 break-words text-2xl font-bold leading-tight tracking-tight text-foreground sm:text-3xl">{event.title}</h3>
        <ul className="flex flex-col gap-2 text-sm text-muted-foreground sm:flex-row sm:flex-wrap sm:gap-x-6">
          <li className="flex items-center gap-2">
            <CalendarClock className="h-4 w-4 shrink-0" aria-hidden />
            <span>{formatEventWhen(event.start_time)}</span>
          </li>
          {where && (
            <li className="flex min-w-0 items-center gap-2">
              {event.venue_name ? <MapPin className="h-4 w-4 shrink-0" aria-hidden /> : <Video className="h-4 w-4 shrink-0" aria-hidden />}
              <span className="truncate">{where}</span>
            </li>
          )}
        </ul>
        <OutlineCta to={`/event/${event.id}`} className="mt-1 min-h-11 w-full sm:w-fit">
          Open event
        </OutlineCta>
      </div>
    </section>
  );
}

export default RadarLead;
