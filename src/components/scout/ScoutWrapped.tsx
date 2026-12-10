import type { ReactNode } from "react";
import { formatDistanceToNow } from "date-fns";
import { Link } from "react-router-dom";
import { Plus, Users } from "lucide-react";

import { FeatureHero } from "@/components/features/kit/FeatureHero";
import { Button } from "@/components/ui/button";
import { KREPAY_CTA_QUIET } from "@/lib/krePayCta";
import { LIVE_INTERVAL_MS } from "@/lib/scoutScan";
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
  /** Actions only some members get (the page decides who); rendered after the post button. */
  extraActions?: ReactNode;
}

/**
 * Scout's hero, built like KrePay's: the Kretopia lockup, one number (the gigs on your list), and one large action in the middle,
 * Scan now, with the two other ways in (Match for a lasting connection, posting your own opportunity) as quiet pills beneath.
 *
 * It claims only what Scout does today: public job boards, matched against the Passport, re-checked every ten minutes while the
 * page is open. It never says it applies for anyone.
 */
export function ScoutWrapped({ onPostOpportunity, extraActions }: ScoutWrappedProps) {
  const scan = useScoutScan();
  const { gigs, loading, listError, lastRunAt, busy, scanning, liveRefreshing, scanElapsed, scanUnavailable, scanNote, lastResult } = scan;
  // Read at render: the result stays on the line for ten minutes after the scan that produced it.
  const recentResult = lastResult && Date.now() - lastResult.at < RESULT_VISIBLE_MS ? lastResult : null;
  const failed = !busy && !!scanUnavailable;

  const buttonLabel = scanning ? "Scanning job boards…" : liveRefreshing ? "Checking job boards…" : failed ? "Try again" : "Scan now";

  const statusLabel = busy ? "Checking the job boards…" : listError ? "Couldn't load your list" : lastRunAt ? `Checked ${ago(lastRunAt)}` : "Not checked yet";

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
    <FeatureHero
      kicker="Scout · Find your next opportunity"
      figure={loading ? undefined : String(gigs.length)}
      figureLabel="Gigs on your list"
      note={{ text: statusLabel, warn: listError || failed }}
      primary={<ScoutScanButton label={buttonLabel} busy={busy} onClick={() => void scan.scanNow()} />}
      secondary={
        <>
          <Button asChild variant="outline" className={KREPAY_CTA_QUIET}>
            <Link to="/match"><Users className="h-4 w-4" aria-hidden />Go to Match</Link>
          </Button>
          {onPostOpportunity && (
            <Button type="button" variant="outline" className={KREPAY_CTA_QUIET} onClick={onPostOpportunity}>
              <Plus className="h-4 w-4" aria-hidden />Post an opportunity
            </Button>
          )}
          {extraActions}
        </>
      }
    >
      <div className="border-t border-border/60 bg-background/50 px-5 py-3 text-center sm:px-8">
        <p role="status" aria-live="polite" className="min-h-[1.25rem] text-xs text-muted-foreground">{line}</p>
        {listError && (
          <p role="alert" className="mt-1 text-xs text-destructive">Couldn't load your opportunities. Check your connection, then scan again.</p>
        )}
        <p className="mt-1 text-[11px] text-muted-foreground">
          Scout checks public job boards for roles that match your Passport. It never applies for you. Every gig shows where it came from and how old it is; while this page is open, Scout checks again every {Math.round(LIVE_INTERVAL_MS / 60_000)} minutes.
        </p>
      </div>
    </FeatureHero>
  );
}

export default ScoutWrapped;
