import { useMemo, useState } from "react";
import { Link } from "react-router-dom";
import { ArrowUpRight, CalendarDays, MapPin, Sparkles, Trophy, Waves } from "lucide-react";

import { useNow } from "@/hooks/useNow";
import { cn } from "@/lib/utils";
import { SEE_AWARDS_TIME_ZONE } from "@/config/seeAwards";
import { visibleTodayEvents, type TodayEvent, type TodayEventStatus } from "@/config/todayEvents";
import { KretoCore } from "./KretoCore";

const ICON = { trophy: Trophy, spark: Sparkles, wave: Waves } as const;

const CHIP: Record<TodayEventStatus, string> = {
  LIVE: "border-transparent bg-[hsl(var(--destructive))] text-white",
  UPCOMING: "border-[hsl(var(--energy)/0.5)] bg-[hsl(var(--energy)/0.12)] text-foreground",
  PAST: "border-border bg-muted text-muted-foreground",
  ARCHIVE: "border-border bg-transparent text-muted-foreground",
};

const dateLabel = (ms: number) =>
  new Date(ms).toLocaleDateString("en-GB", { weekday: "short", day: "numeric", month: "short", year: "numeric", timeZone: SEE_AWARDS_TIME_ZONE });

/** Decorative HUD: gauges, a waveform and telemetry ticks. Nothing here claims a number; it is drawn, not measured, and hidden from assistive tech. */
function Hud() {
  return (
    <div aria-hidden className="pointer-events-none absolute inset-0 select-none font-mono text-[9px] uppercase tracking-[0.18em] text-muted-foreground">
      <span className="absolute left-3 top-3">Kreto · core</span>
      <span className="absolute right-3 top-3 flex items-center gap-1.5"><span className="k-mc-node h-1.5 w-1.5 rounded-full bg-[hsl(var(--energy))]" />link</span>
      <svg viewBox="0 0 64 64" className="absolute bottom-3 left-3 h-12 w-12">
        <circle cx="32" cy="32" r="26" fill="none" stroke="currentColor" strokeOpacity="0.2" strokeWidth="3" />
        <circle cx="32" cy="32" r="26" fill="none" stroke="url(#kc-hud)" strokeWidth="3" strokeLinecap="round" strokeDasharray="120 164" className="k-mc-gauge" />
        <defs><linearGradient id="kc-hud" x1="0" y1="0" x2="1" y2="1"><stop offset="0" stopColor="var(--k-g-1)" /><stop offset="1" stopColor="var(--k-g-3)" /></linearGradient></defs>
      </svg>
      <svg viewBox="0 0 120 28" className="absolute bottom-4 right-3 h-7 w-28">
        <polyline fill="none" stroke="var(--k-g-2)" strokeWidth="1.5" strokeLinecap="round" strokeLinejoin="round" className="k-mc-wave"
          points="0,14 8,14 12,5 17,23 22,9 27,18 32,14 44,14 48,3 53,25 58,10 63,17 68,14 82,14 86,7 91,21 96,12 101,16 106,14 120,14" />
      </svg>
      <div className="absolute bottom-3 left-1/2 flex -translate-x-1/2 items-end gap-[3px]">
        {Array.from({ length: 13 }, (_, i) => <span key={i} className={cn("w-px bg-current opacity-40", i % 4 === 0 ? "h-3" : "h-1.5")} />)}
      </div>
      {/* the scanning line */}
      <span className="k-mc-scan absolute inset-x-0 top-0 h-px" style={{ background: "linear-gradient(90deg, transparent, var(--k-g-2), transparent)" }} />
    </div>
  );
}

function EventArt({ event }: { event: TodayEvent }) {
  const [broken, setBroken] = useState(false);
  const Icon = ICON[event.art];
  return (
    <div className="relative h-24 w-24 shrink-0 overflow-hidden rounded-xl border border-border sm:h-28 sm:w-32" style={{ background: "linear-gradient(135deg, var(--k-g-1), var(--k-g-2) 45%, var(--k-g-3) 80%, var(--k-g-4))" }}>
      {event.image && !broken ? (
        <img src={event.image} alt="" loading="lazy" decoding="async" onError={() => setBroken(true)} className="h-full w-full object-cover" />
      ) : (
        <>
          <span aria-hidden className="absolute inset-0 opacity-30" style={{ backgroundImage: "linear-gradient(rgba(255,255,255,.35) 1px, transparent 1px), linear-gradient(90deg, rgba(255,255,255,.35) 1px, transparent 1px)", backgroundSize: "14px 14px" }} />
          <Icon className="absolute inset-0 m-auto h-9 w-9 text-white drop-shadow" aria-hidden />
        </>
      )}
    </div>
  );
}

function EventTile({ event }: { event: TodayEvent }) {
  const internal = event.internalHref;
  const cta = "inline-flex h-9 items-center gap-1.5 rounded-full border border-border bg-card px-3 text-xs font-semibold text-foreground transition-colors hover:border-foreground/40 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[hsl(var(--energy)/0.6)]";
  return (
    <li className="k-mc-tile group relative flex min-w-0 gap-3 rounded-2xl border border-border bg-card/80 p-3 backdrop-blur-sm">
      <EventArt event={event} />
      <div className="flex min-w-0 flex-1 flex-col">
        <div className="flex items-center gap-2">
          <span className={cn("inline-flex items-center gap-1 rounded-full border px-2 py-0.5 font-mono text-[10px] font-bold tracking-[0.14em]", CHIP[event.status])}>
            {event.status === "LIVE" ? <span className="k-mc-node h-1.5 w-1.5 rounded-full bg-white" aria-hidden /> : null}{event.status}
          </span>
        </div>
        <h3 className="mt-1.5 line-clamp-2 text-sm font-bold leading-snug text-foreground sm:text-base">{event.title}</h3>
        <p className="mt-1 flex items-center gap-1.5 text-xs text-muted-foreground"><CalendarDays className="h-3.5 w-3.5 shrink-0" aria-hidden />{dateLabel(event.start)}</p>
        <p className="mt-0.5 flex items-center gap-1.5 text-xs text-muted-foreground"><MapPin className="h-3.5 w-3.5 shrink-0" aria-hidden /><span className="truncate">{event.place}</span></p>
        {event.blurb ? <p className="mt-1 hidden text-xs text-foreground/80 sm:block">{event.blurb}</p> : null}
        <div className="mt-auto flex flex-wrap gap-2 pt-2">
          {internal ? <Link to={internal} className={cta}>{event.cta}<ArrowUpRight className="h-3.5 w-3.5" aria-hidden /></Link> : null}
          {event.href ? <a href={event.href} target="_blank" rel="noopener noreferrer" className={cn(cta, internal && "text-muted-foreground")}>{internal ? "Event site" : event.cta}<ArrowUpRight className="h-3.5 w-3.5" aria-hidden /></a> : null}
        </div>
      </div>
    </li>
  );
}

/**
 * A mission-control strip (Today's radar, Creative Circle): the Kreto core with its HUD on one side, the events (from src/config/todayEvents.ts,
 * sorted, each with a status chip) on the other. An event whose facts are not filled in yet is simply absent.
 */
/** Shared by Today and Creative Circle: one panel, one events config. */
export function MissionControl({ liveStages = [], core = true }: { liveStages?: ReadonlyArray<{ id: string; title: string | null }>; core?: boolean }) {
  const now = useNow(60_000);
  const events = useMemo(() => visibleTodayEvents(now, liveStages).slice(0, 3), [now, liveStages]);
  return (
    <div className={core ? "grid gap-4 lg:grid-cols-[minmax(0,5fr)_minmax(0,7fr)]" : "grid gap-4"} data-mission-control>
      {core ? (
      <div className="relative h-56 overflow-hidden rounded-2xl border border-border sm:h-64 lg:h-auto lg:min-h-[17rem]" style={{ background: "radial-gradient(120% 90% at 50% 40%, hsl(var(--card)), hsl(var(--background)))" }}>
        <span aria-hidden className="pointer-events-none absolute inset-0 opacity-[0.07]" style={{ backgroundImage: "linear-gradient(currentColor 1px, transparent 1px), linear-gradient(90deg, currentColor 1px, transparent 1px)", backgroundSize: "28px 28px" }} />
        <KretoCore className="absolute inset-0" />
        <Hud />
      </div>
      ) : null}
      <div className="min-w-0">
        <h3 className="mb-2 font-mono text-[10px] font-bold uppercase tracking-[0.2em] text-muted-foreground">Events · sorted by date</h3>
        {events.length > 0 ? (
          <ul className={core ? "grid gap-3" : "grid gap-3 lg:grid-cols-2"} aria-label="Events">{events.map((e) => <EventTile key={e.id} event={e} />)}</ul>
        ) : (
          <p className="rounded-2xl border border-dashed border-border p-4 text-sm text-muted-foreground">No events to show yet.</p>
        )}
      </div>
    </div>
  );
}

export default MissionControl;
