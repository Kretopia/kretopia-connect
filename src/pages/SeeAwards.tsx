import { useEffect, useMemo, useState } from "react";
import { Link, Navigate, useSearchParams } from "react-router-dom";
import { Button } from "@/components/ui/button";
import { SEO } from "@/components/SEO";
import { useAuth } from "@/hooks/useAuth";
import { supabase } from "@/integrations/supabase/client";
import { getEventCountdown } from "@/lib/eventCountdown";
import { stageLinkState } from "@/lib/stageLinkState";
import { seeAwardsLiveView, stageJoinPath, youtubeEmbedUrl, type StageState } from "@/lib/seeAwardsLive";
import { SEE_AWARDS_DATE_LABEL, SEE_AWARDS_QR_URL, SEE_AWARDS_TIME_ZONE, resolveAwardsStageId, seeAwardsConfig, seeAwardsEnabled } from "@/config/seeAwards";
import { ShareQRPanel } from "@/components/brand/ShareQRPanel";

const CLAIM_HREF = `/auth?tab=signup&redirect=${encodeURIComponent("/see-awards")}`;
const track = (fn: (a: typeof import("@/lib/analytics")["analytics"]) => unknown) => {
  import("@/lib/analytics").then(({ analytics }) => fn(analytics)).catch(() => {});
};

function useStageState(stageId: string | null, signedIn: boolean): StageState {
  const [state, setState] = useState<StageState>("unknown");
  useEffect(() => {
    // Only members can read the stage list: a visitor's state is unknown, never "ended".
    if (!stageId || !signedIn) { setState("unknown"); return; }
    let cancelled = false;
    const read = async () => {
      const { data, error } = await supabase.from("sound_stages").select("is_live, ended_at").eq("id", stageId).maybeSingle();
      if (!cancelled) setState(error || !data ? "unknown" : stageLinkState(data));
    };
    read();
    const timer = setInterval(() => { if (document.visibilityState === "visible") read(); }, 20_000);
    return () => { cancelled = true; clearInterval(timer); };
  }, [stageId, signedIn]);
  return state;
}

function Countdown({ startAt, endAt }: { startAt: string | null; endAt: string | null }) {
  const [now, setNow] = useState(() => Date.now());
  useEffect(() => {
    if (!startAt) return;
    const timer = setInterval(() => setNow(Date.now()), 30_000);
    return () => clearInterval(timer);
  }, [startAt]);
  const left = getEventCountdown(startAt, now);
  const startLabel = useMemo(() => {
    if (!startAt) return null;
    return new Intl.DateTimeFormat("en-GB", { weekday: "long", day: "numeric", month: "long", hour: "2-digit", minute: "2-digit", timeZone: SEE_AWARDS_TIME_ZONE, timeZoneName: "short" }).format(new Date(startAt));
  }, [startAt]);
  // Fixed height: the page does not jump when the time is known or the countdown ends.
  return (
    <div className="min-h-[5.5rem] rounded-xl border border-border bg-card p-4" aria-live="off">
      {!left ? (
        <p className="font-semibold">{SEE_AWARDS_DATE_LABEL} · Bali</p>
      ) : left.ended && endAt && now > Date.parse(endAt) ? (
        <p className="font-semibold">The awards have ended. Thank you for joining.</p>
      ) : left.ended ? (
        <p className="font-semibold">The awards are on.</p>
      ) : (
        <div className="flex flex-wrap items-baseline gap-x-6 gap-y-1">
          {([["days", left.days], ["hours", left.hours], ["minutes", left.minutes]] as const).map(([unit, value]) => (
            <p key={unit} className="tabular-nums"><span className="text-3xl font-bold">{value}</span> <span className="text-sm text-muted-foreground">{unit}</span></p>
          ))}
        </div>
      )}
      <p className="mt-1 text-xs text-muted-foreground">{startLabel ?? "Time to be announced"} · Bali time</p>
    </div>
  );
}

export default function SeeAwards() {
  const enabled = seeAwardsEnabled();
  const { user, loading } = useAuth();
  const config = useMemo(seeAwardsConfig, []);
  const [params] = useSearchParams();
  const stageId = resolveAwardsStageId(config.stageId, params.get("stage"));
  const stageState = useStageState(stageId, !loading && !!user);
  const view = seeAwardsLiveView({ stageState, youtubeId: config.youtubeId });
  const joinHref = stageId ? (user ? stageJoinPath(stageId) : `/auth?redirect=${encodeURIComponent(stageJoinPath(stageId))}`) : null;

  useEffect(() => { if (enabled) track((a) => a.pageView("see_awards")); }, [enabled]);

  if (!enabled) return <Navigate to="/" replace />;

  return (
    <main className="container mx-auto max-w-3xl space-y-6 px-4 py-8">
      <SEO title="SEE Events Bali Awards 2026 — Kretopia" description="Watch the SEE Events Bali Awards live and claim your Kretopia Passport." />
      <header className="space-y-2">
        <p className="text-xs font-semibold uppercase tracking-widest text-muted-foreground">SEE Events Bali Awards 2026</p>
        <h1 className="text-3xl font-black sm:text-4xl">Watch the awards live</h1>
        <p className="text-muted-foreground">Join from anywhere, then claim your Passport: one shareable profile for your work and credits.</p>
      </header>

      <Countdown startAt={config.startAt} endAt={config.endAt} />

      <section aria-label="Live" className="space-y-3">
        <div className="aspect-video w-full overflow-hidden rounded-xl border border-border bg-muted">
          {view.kind === "youtube" ? (
            <iframe title="SEE Events Bali Awards live stream" src={youtubeEmbedUrl(view.videoId)} className="h-full w-full" allow="autoplay; encrypted-media; picture-in-picture" allowFullScreen referrerPolicy="strict-origin-when-cross-origin" />
          ) : (
            <div className="flex h-full flex-col items-center justify-center gap-3 p-4 text-center" role="status">
              <p className="text-lg font-semibold">
                {view.kind === "stage_live" ? "Live now on SoundStage" : view.kind === "stage_ended" ? "The live session has ended" : "Starting soon"}
              </p>
              <p className="max-w-sm text-sm text-muted-foreground">
                {view.kind === "stage_ended" ? "Thank you for joining. Claim your Passport below." : "The live stream opens here. You can also join the SoundStage directly."}
              </p>
            </div>
          )}
        </div>
        {joinHref && view.kind !== "stage_ended" && (
          <Button asChild variant={view.kind === "stage_live" ? "default" : "outline"} className="min-h-11 w-full sm:w-auto">
            <Link to={joinHref} onClick={() => track((a) => a.featureUsed("see_awards_stage_join_click"))}>
              {view.kind === "stage_live" ? "Join the live SoundStage" : "Join the SoundStage"}
            </Link>
          </Button>
        )}
      </section>

      <section className="flex flex-col gap-3 sm:flex-row sm:items-center" aria-label="Next steps">
        <Button asChild size="lg" className="min-h-11">
          <Link to={user ? "/passport" : CLAIM_HREF} onClick={() => track((a) => a.ctaClick("claim_your_passport", "see_awards"))}>Claim your Passport</Link>
        </Button>
        <Link to="/post-opportunity" className="text-sm underline underline-offset-4" onClick={() => track((a) => a.ctaClick("post_opportunity_free", "see_awards"))}>
          Hiring? Post an opportunity free
        </Link>
      </section>

      <section aria-label="SEE Awards QR code" className="rounded-xl border border-border bg-card p-4">
        <p className="mb-3 text-center text-xs font-semibold uppercase tracking-widest text-muted-foreground">SEE Awards × Kretopia</p>
        <ShareQRPanel url={SEE_AWARDS_QR_URL} size={176} caption="Scan to watch the awards live and claim your Passport" ariaLabel="Kretopia QR code for the SEE Awards" fileName="see-awards-kretopia-qr.png" shareTitle="SEE Events Bali Awards 2026 × Kretopia" />
      </section>

      <section aria-label="For venues and promoters" className="rounded-xl border border-border bg-card p-4">
        <p className="font-semibold">Running a venue or an event?</p>
        <p className="mt-1 text-sm text-muted-foreground">Find the creatives for your next night: post an opportunity, free.</p>
        <Link to="/post-opportunity" className="mt-2 inline-block text-sm font-medium underline underline-offset-4" onClick={() => track((a) => a.ctaClick("venue_post_opportunity", "see_awards"))}>
          Post an opportunity for your venue
        </Link>
      </section>

      <footer className="border-t border-border pt-4 text-xs text-muted-foreground">Powered by Kretopia</footer>
    </main>
  );
}
