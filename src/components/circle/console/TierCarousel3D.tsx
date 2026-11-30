import { useCallback, useEffect, useRef, useState, type KeyboardEvent, type PointerEvent } from "react";
import { Check, ChevronLeft, ChevronRight, Lock } from "lucide-react";

import { KretoScene } from "@/components/brand/KretoScene";
import type { KretoSceneId } from "@/components/brand/kretoScenes";
import { useReducedMotion } from "@/hooks/useReducedMotion";
import type { NetworkTier, NetworkTierMeta } from "@/lib/referralEngine";
import { cn } from "@/lib/utils";

/** Which of Kreto's existing scenes dresses each rank: the first spark of an assistant, then match, scout, a shared workspace, a live stage, the Passport. */
export const TIER_SCENE: Record<Exclude<NetworkTier, "none">, KretoSceneId> = {
  spark: "assistant",
  connector: "match",
  catalyst: "scout",
  networker: "coworking",
  mogul: "soundstages",
  icon: "passport",
};

const CARD_W = 17.5; // rem
const STEP_PX = 56;
/** The logo's easing. */
const EASE = "cubic-bezier(0.2, 0.65, 0.3, 0.95)";

type State = "current" | "unlocked" | "next" | "locked";

function stateOf(tier: NetworkTierMeta, currentTier: NetworkTier, nextTier: NetworkTier | null): State {
  if (tier.tier === currentTier) return "current";
  if (tier.tier === nextTier) return "next";
  return tier.minReferrals <= 0 ? "unlocked" : "locked";
}

function TierFace({ tier, state, invites, remaining }: { tier: NetworkTierMeta; state: State; invites: number; remaining: number }) {
  const Icon = tier.icon;
  const unlocked = invites >= tier.minReferrals;
  return (
    <article
      aria-label={`${tier.label}, ${tier.minReferrals} or more invites`}
      className={cn("k-tier-face relative flex h-full w-full flex-col overflow-hidden rounded-2xl border bg-card text-left", state === "current" ? "border-transparent k-tier-live" : "border-border")}
    >
      <div className="relative h-[36%] min-h-[5rem] shrink-0 overflow-hidden">
        <KretoScene scene={TIER_SCENE[tier.tier as Exclude<NetworkTier, "none">]} size="thumb" className="h-full w-full" />
        <span aria-hidden className="absolute inset-0 bg-gradient-to-t from-card via-card/20 to-transparent" />
        <span aria-hidden className="k-tier-scan absolute inset-x-0 top-0 h-px" style={{ background: "linear-gradient(90deg, transparent, var(--k-g-2), transparent)" }} />
        <span className="absolute right-2.5 top-2.5 inline-flex items-center gap-1 rounded-full border border-border bg-card/85 px-2 py-0.5 font-mono text-[9px] font-bold uppercase tracking-[0.16em] text-foreground backdrop-blur-sm">
          {state === "current" ? <><span className="k-tier-node h-1.5 w-1.5 rounded-full bg-[hsl(var(--energy))]" aria-hidden />Your rank</> : unlocked ? <><Check className="h-3 w-3" aria-hidden />Unlocked</> : state === "next" ? <>{remaining} to go</> : <><Lock className="h-3 w-3" aria-hidden />Locked</>}
        </span>
      </div>
      <div className="flex min-h-0 flex-1 flex-col gap-2 p-3.5 pt-2">
        <div className="min-w-0">
          <h3 className="flex items-baseline gap-2 text-xl font-black leading-none tracking-[-0.02em]">
            <Icon className="h-4 w-4 shrink-0 self-center text-foreground" aria-hidden />
            <span className="text-foreground">{tier.label}</span>
            <span className="k-gradient-text text-base font-extrabold">{tier.minReferrals}+ invites</span>
          </h3>
          <p className="mt-1 truncate text-xs text-muted-foreground">{tier.tagline}</p>
        </div>
        <ul className="min-h-0 flex-1 space-y-1 overflow-hidden text-xs text-foreground/90">
          {tier.perks.map((perk) => (
            <li key={perk} className="flex gap-2"><span aria-hidden className="mt-[5px] h-1 w-1 shrink-0 rounded-full" style={{ background: "linear-gradient(135deg, var(--k-g-2), var(--k-g-3))" }} /><span className="min-w-0">{perk}</span></li>
          ))}
        </ul>
        {state === "next" ? (
          <div className="shrink-0" aria-hidden>
            <div className="h-1 overflow-hidden rounded-full bg-muted"><div className="h-full rounded-full k-gradient-fill" style={{ width: `${Math.max(6, Math.min(100, (invites / tier.minReferrals) * 100))}%` }} /></div>
          </div>
        ) : null}
      </div>
    </article>
  );
}

/**
 * The ranks as a 3D carousel: the six faces stand on a cylinder that turns to bring one to the front. Drag or swipe, use the arrows or the
 * keyboard (←/→, Home/End). The face in front wears a slowly turning logo-gradient edge; the others recede in depth. It opens on the member's
 * current rank. With reduced motion it is a flat, scrolling row of the same faces.
 */
export function TierCarousel3D({ tiers, currentTier, nextTier, invites, className }: {
  tiers: NetworkTierMeta[]; currentTier: NetworkTier; nextTier: NetworkTier | null; invites: number; className?: string;
}) {
  const n = tiers.length;
  const reduced = useReducedMotion();
  const startIndex = Math.max(0, tiers.findIndex((t) => t.tier === (currentTier === "none" ? nextTier : currentTier)));
  const [active, setActive] = useState(startIndex);
  // unbounded turn count so the cylinder takes the short way round
  const [turn, setTurn] = useState(startIndex);
  const drag = useRef<{ x: number; moved: boolean } | null>(null);
  const suppress = useRef(false);
  const rail = useRef<HTMLUListElement>(null);

  const go = useCallback((delta: number) => { setTurn((t) => t + delta); setActive((a) => (a + delta + n * 100) % n); }, [n]);
  const goTo = useCallback((i: number) => {
    let d = i - active;
    if (d > n / 2) d -= n; else if (d < -n / 2) d += n;
    if (d) go(d);
  }, [active, go, n]);

  useEffect(() => { setActive(startIndex); setTurn(startIndex); }, [startIndex]);
  // flat mode: bring the chosen face into the row's view
  useEffect(() => {
    if (!reduced) return;
    rail.current?.children[active]?.scrollIntoView({ inline: "center", block: "nearest", behavior: "auto" });
  }, [active, reduced]);

  const remaining = (t: NetworkTierMeta) => Math.max(0, t.minReferrals - invites);
  const step = 360 / n;
  const radius = (CARD_W / 2) / Math.tan(Math.PI / n) + 1.2; // rem, a little clear air between faces

  const onKey = (e: KeyboardEvent<HTMLDivElement>) => {
    if (e.key === "ArrowRight") { e.preventDefault(); go(1); }
    else if (e.key === "ArrowLeft") { e.preventDefault(); go(-1); }
    else if (e.key === "Home") { e.preventDefault(); goTo(0); }
    else if (e.key === "End") { e.preventDefault(); goTo(n - 1); }
  };
  const down = (e: PointerEvent<HTMLDivElement>) => { if (e.pointerType === "mouse" && e.button !== 0) return; if ((e.target as Element).closest("button")) return; drag.current = { x: e.clientX, moved: false }; };
  const move = (e: PointerEvent<HTMLDivElement>) => { const d = drag.current; if (d && Math.abs(e.clientX - d.x) > 6) d.moved = true; };
  const up = (e: PointerEvent<HTMLDivElement>) => {
    const d = drag.current; drag.current = null;
    if (!d) return;
    const dx = e.clientX - d.x;
    if (Math.abs(dx) > STEP_PX) go(dx < 0 ? 1 : -1);
    if (d.moved) { suppress.current = true; window.setTimeout(() => { suppress.current = false; }, 0); }
  };

  const dots = (
    <div role="group" aria-label="Choose a rank" className="flex items-center justify-center gap-1">
      {tiers.map((t, i) => (
        <button key={t.tier} type="button" onClick={() => goTo(i)} aria-label={`Show ${t.label}`} aria-current={i === active ? "true" : undefined}
          className="inline-flex h-9 w-7 items-center justify-center rounded-full focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[hsl(var(--energy)/0.6)]">
          <span aria-hidden className={cn("h-1.5 rounded-full transition-[width,background-color] duration-300", i === active ? "w-6" : "w-1.5 bg-muted-foreground/50")} style={i === active ? { background: "linear-gradient(90deg, var(--k-g-1), var(--k-g-3))" } : undefined} />
        </button>
      ))}
    </div>
  );

  if (reduced) {
    return (
      <div className={className} role="group" aria-roledescription="carousel" aria-label="Circle ranks">
        <ul ref={rail} tabIndex={0} className="flex snap-x snap-mandatory gap-3 overflow-x-auto pb-2 [scrollbar-width:thin]">
          {tiers.map((t) => (
            <li key={t.tier} className="h-[var(--tier-h)] w-[17.5rem] shrink-0 snap-center">
              <TierFace tier={t} state={stateOf(t, currentTier, nextTier)} invites={invites} remaining={remaining(t)} />
            </li>
          ))}
        </ul>
        {dots}
      </div>
    );
  }

  return (
    <div className={className} role="group" aria-roledescription="carousel" aria-label="Circle ranks">
      <div
        tabIndex={0}
        onKeyDown={onKey} onPointerDown={down} onPointerMove={move} onPointerUp={up} onPointerCancel={() => { drag.current = null; }} onPointerLeave={() => { drag.current = null; }}
        onClickCapture={(e) => { if (suppress.current) { e.preventDefault(); e.stopPropagation(); } }}
        className="group relative mx-auto h-[var(--tier-h)] w-full touch-pan-y select-none overflow-hidden rounded-2xl focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[hsl(var(--energy)/0.6)]"
        style={{ perspective: "1500px", perspectiveOrigin: "50% 45%" }}
      >
        <div className="absolute left-1/2 top-0 h-full" style={{ width: `${CARD_W}rem`, marginLeft: `-${CARD_W / 2}rem`, transformStyle: "preserve-3d", transform: `translateZ(-${radius}rem) rotateY(${-turn * step}deg)`, transition: `transform 700ms ${EASE}` }}>
          {tiers.map((t, i) => {
            const diff = Math.min((i - active + n) % n, (active - i + n) % n);
            const front = diff === 0;
            return (
              <div key={t.tier} role="group" aria-roledescription="slide" aria-label={`${i + 1} of ${n}: ${t.label}`} aria-hidden={!front || undefined}
                onClickCapture={(e) => { if (!front) { e.preventDefault(); e.stopPropagation(); goTo(i); } }}
                className={cn("absolute inset-0", !front && "cursor-pointer")}
                style={{ transform: `rotateY(${i * step}deg) translateZ(${radius}rem)`, opacity: diff === 0 ? 1 : diff === 1 ? 0.62 : diff === 2 ? 0.18 : 0, pointerEvents: diff > 1 ? "none" : undefined, transition: `opacity 500ms ${EASE}` }}>
                <TierFace tier={t} state={stateOf(t, currentTier, nextTier)} invites={invites} remaining={remaining(t)} />
              </div>
            );
          })}
        </div>
        <button type="button" onClick={() => go(-1)} aria-label="Previous rank" className="absolute left-1 top-1/2 z-20 hidden h-10 w-10 -translate-y-1/2 items-center justify-center rounded-full border border-border bg-card/90 text-foreground backdrop-blur-sm sm:inline-flex transition-colors hover:border-foreground/40 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[hsl(var(--energy)/0.6)]"><ChevronLeft className="h-5 w-5" aria-hidden /></button>
        <button type="button" onClick={() => go(1)} aria-label="Next rank" className="absolute right-1 top-1/2 z-20 hidden h-10 w-10 -translate-y-1/2 items-center justify-center rounded-full border border-border bg-card/90 text-foreground backdrop-blur-sm sm:inline-flex transition-colors hover:border-foreground/40 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[hsl(var(--energy)/0.6)]"><ChevronRight className="h-5 w-5" aria-hidden /></button>
      </div>
      {dots}
      <p className="sr-only" aria-live="polite">Rank {active + 1} of {n}: {tiers[active]?.label}</p>
    </div>
  );
}

export default TierCarousel3D;
