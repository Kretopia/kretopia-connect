import type { ReactNode } from "react";
import { formatDistanceToNow } from "date-fns";
import { AlertCircle, Clock, Plus, ShieldCheck } from "lucide-react";

import { BrandLogo } from "@/components/BrandLogo";
import { KretoMark } from "@/components/brand/KretoMark";
import { OutlineCtaButton } from "@/components/ui/glass-cta";
import { LIVE_INTERVAL_MS } from "@/lib/scoutScan";
import { cn } from "@/lib/utils";
import { ScoutScanButton } from "./ScoutScanButton";
import { useScoutScan } from "./scoutScanContext";
import type { ScoutTab } from "./scout.types";

/** How long what the last scan said stays on the line under the button. */
const RESULT_VISIBLE_MS = 10 * 60_000;

const ago = (iso: string) => formatDistanceToNow(new Date(iso), { addSuffix: true }).replace("about ", "");

interface ScoutWrappedProps {
  /** Switch the page to a tab. Kept for the page's call; the hero itself no longer lists signals (the ticker below it does). */
  onSelectTab?: (tab: ScoutTab) => void;
  /** Opens the post form. The page owns it, so this card stays free of the form's dependencies; no button without it. */
  onPostOpportunity?: () => void;
  /** Actions only some members get (the page decides who). They sit in their own quiet strip, never among the two main actions. */
  extraActions?: ReactNode;
}

/**
 * Scout's header card. Left: who it is (the Kretopia lockup, Scout), the one number that matters (the gigs on your list) and a live status chip.
 * Right (under it on a phone): the two actions that matter, Scan now and Post opportunity, always on ONE line. Admin tools get a separate strip.
 *
 * It claims only what Scout does today: public job boards, matched against the Passport, re-checked every ten minutes while the page is open. It
 * never says it applies for anyone, and the number is a count of rows that exist.
 */
export function ScoutWrapped({ onPostOpportunity, extraActions }: ScoutWrappedProps) {
  const scan = useScoutScan();
  const { gigs, loading, listError, lastRunAt, busy, scanning, liveRefreshing, scanElapsed, scanUnavailable, scanNote, lastResult } = scan;
  // Read at render: the result stays on the line for ten minutes after the scan that produced it.
  const recentResult = lastResult && Date.now() - lastResult.at < RESULT_VISIBLE_MS ? lastResult : null;
  const failed = !busy && !!scanUnavailable;

  const buttonLabel = scanning ? "Scanning…" : liveRefreshing ? "Checking…" : failed ? "Try again" : "Scan now";

  const statusLabel = busy ? "Checking the job boards…" : listError ? "Couldn't load your list" : lastRunAt ? `Checked ${ago(lastRunAt)}` : "Not checked yet";
  const trouble = !busy && (listError || failed);

  const line = busy
    ? scanning
      ? `${scanElapsed}s elapsed. New gigs appear below as they're found.`
      : null
    : failed
      ? `Couldn't refresh opportunities. ${scanUnavailable}`
      : recentResult
        ? [recentResult.title, recentResult.description].filter(Boolean).join(". ")
        : scanNote;

  return (
    <section aria-label="Scout" className="relative isolate overflow-hidden rounded-[2rem] border border-primary/25 bg-card shadow-[var(--shadow-glow)]">
      <div aria-hidden className="pointer-events-none absolute inset-0 -z-10">
        <div className="absolute -left-24 -top-24 size-80 rounded-full bg-primary/15 blur-3xl" />
        <div className="absolute -bottom-28 -right-20 size-80 rounded-full bg-accent/15 blur-3xl" />
        <div className="absolute inset-0 bg-grid-quadrille opacity-60" />
        <KretoMark className="absolute -right-6 -top-6 h-40 w-40 opacity-[0.06]" />
        <div className="absolute inset-x-0 top-0 h-px bg-gradient-to-r from-transparent via-primary/60 to-transparent" />
      </div>

      <div className="p-5 sm:p-8">
        {/* Identity row: the lockup on the left, the live status on the right. */}
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div className="flex min-w-0 items-center gap-3">
            <BrandLogo lockup size="sm" />
            <span className="rounded-full border border-border/70 bg-background/70 px-3 py-1 text-[10px] font-semibold uppercase tracking-[0.18em] text-muted-foreground">Scout</span>
          </div>
          <p
            className={cn(
              "inline-flex min-h-8 items-center gap-2 rounded-full border px-3 text-xs",
              trouble ? "border-destructive/40 bg-destructive/10 font-medium text-destructive" : "border-border/70 bg-background/70 text-muted-foreground",
            )}
          >
            {busy ? (
              <span aria-hidden className="relative flex size-2"><span className="absolute inline-flex size-full rounded-full bg-primary opacity-60 motion-safe:animate-ping" /><span className="relative inline-flex size-2 rounded-full bg-primary" /></span>
            ) : trouble ? (
              <AlertCircle className="h-3.5 w-3.5" aria-hidden="true" />
            ) : (
              <Clock className="h-3.5 w-3.5" aria-hidden="true" />
            )}
            {statusLabel}
          </p>
        </div>

        {/* The number on the left, the two actions on the right, on one line. */}
        <div className="mt-6 grid items-end gap-5 md:grid-cols-[minmax(0,1fr)_auto] md:gap-8">
          <div className="min-w-0">
            <p className="text-[11px] font-semibold uppercase tracking-wider text-muted-foreground">Gigs on your list</p>
            {loading ? (
              <p className="k-gradient-text text-5xl font-black tracking-tight sm:text-6xl" aria-hidden>&nbsp;</p>
            ) : (
              <p className="k-gradient-text max-w-full truncate text-5xl font-black leading-none tracking-tight sm:text-6xl" aria-label={`Gigs on your list ${gigs.length}`}>{gigs.length}</p>
            )}
            <p className="mt-2 text-sm text-muted-foreground">Real openings, matched to your Passport.</p>
          </div>

          <div className="flex w-full flex-nowrap items-stretch gap-2 sm:gap-3 md:w-auto">
            <ScoutScanButton compact label={buttonLabel} busy={busy} onClick={() => void scan.scanNow()} />
            {onPostOpportunity && (
              <OutlineCtaButton size="md" className="min-h-12 min-w-0 flex-1 px-4 sm:flex-none sm:px-6" onClick={onPostOpportunity} icon={<Plus className="h-4 w-4 shrink-0" aria-hidden />}>
                <span className="truncate">Post opportunity</span>
              </OutlineCtaButton>
            )}
          </div>
        </div>

        {extraActions && (
          <div className="mt-5 flex flex-wrap items-center gap-2 border-t border-border/60 pt-4">
            <span className="inline-flex items-center gap-1.5 text-[11px] font-semibold uppercase tracking-wider text-muted-foreground"><ShieldCheck className="h-3.5 w-3.5" aria-hidden />Admin tools</span>
            {extraActions}
          </div>
        )}
      </div>

      {busy && <div aria-hidden className="h-0.5 w-full overflow-hidden bg-border/40"><div className="h-full w-1/3 bg-gradient-to-r from-transparent via-primary to-transparent motion-safe:animate-[scout-beam_1.4s_ease-in-out_infinite]" /></div>}

      <div className="border-t border-border/60 bg-background/50 px-5 py-3 text-center sm:px-8">
        <p role="status" aria-live="polite" className="min-h-[1.25rem] text-xs text-muted-foreground">{line}</p>
        {listError && (
          <p role="alert" className="mt-1 text-xs text-destructive">Couldn't load your opportunities. Check your connection, then scan again.</p>
        )}
        <p className="mt-1 text-[11px] text-muted-foreground">
          Scout checks public job boards for roles that match your Passport. It never applies for you. Every gig shows where it came from and how old it is; while this page is open, Scout checks again every {Math.round(LIVE_INTERVAL_MS / 60_000)} minutes.
        </p>
      </div>
    </section>
  );
}

export default ScoutWrapped;
