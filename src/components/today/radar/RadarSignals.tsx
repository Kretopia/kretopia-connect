import { Link } from "react-router-dom";
import { ArrowUpRight, Briefcase, CalendarDays, Radio, Users, type LucideIcon } from "lucide-react";

import type { KretoSceneId } from "@/components/brand/kretoScenes";
import { Skeleton } from "@/components/ui/skeleton";
import { useCountUp } from "@/hooks/useCountUp";
import { useReducedMotion } from "@/hooks/useReducedMotion";
import { cn } from "@/lib/utils";
import { KretoArt, useKretoPointer } from "./KretoArt";
import type { SignalState } from "./useRadar";

export interface Signal {
  id: "stages" | "gigs" | "events" | "people";
  value: number;
  state: SignalState;
  /** What the number counts, e.g. "Stages live now". */
  label: string;
  /** The window or the invitation under it, e.g. "in the last 24 h". */
  hint: string;
  href: string;
}

const ICON: Record<Signal["id"], LucideIcon> = { stages: Radio, gigs: Briefcase, events: CalendarDays, people: Users };
/** Kreto in the form that fits each number: on a Stage, scouting, at an event, matching. */
const SCENE: Record<Signal["id"], KretoSceneId> = { stages: "soundstages", gigs: "scout", events: "event", people: "match" };

function SignalTile({ s }: { s: Signal }) {
  const reduced = useReducedMotion();
  const p = useKretoPointer<HTMLAnchorElement>();
  const Icon = ICON[s.id];
  const ready = s.state === "ready";
  const shown = useCountUp(s.value, reduced, ready);
  const hot = s.id === "stages" && ready && s.value > 0;
  const hint = s.state === "error" ? "Couldn't load" : s.hint;
  return (
    <li className="min-w-0">
      <Link
        ref={p.ref}
        onPointerMove={p.onPointerMove}
        onPointerLeave={p.onPointerLeave}
        to={s.href}
        className="k-kr-tile group relative isolate flex h-full min-h-[8.75rem] flex-col justify-between overflow-hidden rounded-2xl border border-border bg-card p-3.5 transition-colors hover:border-[hsl(var(--energy)/0.55)] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[hsl(var(--energy)/0.6)]"
      >
        {/* Kreto, in the form of the subject, behind the number: it fades into the card and leans toward the pointer. */}
        <KretoArt scene={SCENE[s.id]} className="absolute inset-y-0 right-0 -z-10 w-[62%] opacity-80 [mask-image:linear-gradient(to_left,black_45%,transparent)] group-hover:opacity-100" />
        <span className="flex items-center justify-between">
          <span className="relative inline-flex h-7 w-7 items-center justify-center rounded-lg border border-border bg-card/80 backdrop-blur-sm">
            <Icon className={cn("h-3.5 w-3.5", hot ? "text-[hsl(var(--energy))]" : "text-muted-foreground")} aria-hidden />
            {hot ? <span aria-hidden className="k-mc-node absolute -right-1 -top-1 h-2 w-2 rounded-full bg-[hsl(var(--energy))]" /> : null}
          </span>
          <ArrowUpRight className="h-4 w-4 text-muted-foreground opacity-0 transition-opacity group-hover:opacity-100 group-focus-visible:opacity-100" aria-hidden />
        </span>
        <span className="block">
          {s.state === "loading" ? (
            <Skeleton className="h-9 w-14" />
          ) : s.state === "error" ? (
            <span className="block text-4xl font-extrabold leading-none text-muted-foreground" title="Couldn't load this one">–</span>
          ) : (
            <span className="k-gradient-text block text-4xl font-extrabold leading-none tabular-nums" aria-label={String(s.value)}>{shown}</span>
          )}
          <span className="mt-1.5 block text-xs font-semibold text-foreground">{s.label}</span>
          {hint ? <span className="block font-mono text-[10px] uppercase tracking-[0.12em] text-muted-foreground">{hint}</span> : null}
        </span>
      </Link>
    </li>
  );
}

/** The Radar's four live numbers: each is a link to where it leads, with Kreto in a different form behind it. */
export function RadarSignals({ signals }: { signals: Signal[] }) {
  return (
    <ul aria-label="Live signals" className="grid grid-cols-2 gap-3 lg:grid-cols-4">
      {signals.map((s) => <SignalTile key={s.id} s={s} />)}
    </ul>
  );
}

export default RadarSignals;
