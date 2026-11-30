import { useEffect, useRef, useState } from "react";
import { ArrowRight, CheckCircle2, Copy, Gift, Link2, QrCode, Share2, UserPlus, Users, Zap } from "lucide-react";
import { Link } from "react-router-dom";
import { QRCodeSVG } from "qrcode.react";

import { Button } from "@/components/ui/button";
import { HudCorners } from "@/components/wrapped/WrappedShell";
import { FoundingStatusPanel } from "@/components/founding/FoundingStatusPanel";
import { MissionControl } from "@/components/mission/MissionControl";
import { TierMedallion } from "@/components/circle/TierRewardsList";
import { useReducedMotion } from "@/hooks/useReducedMotion";
import { getAllNetworkTiers, getReferralsToNextTier, type NetworkTierMeta } from "@/lib/referralEngine";
import { cn } from "@/lib/utils";
import { TierCarousel3D } from "./TierCarousel3D";

export interface CircleConsoleProps {
  network: {
    referralCount: number;
    totalNetworkSize: number;
    longestChain: number;
    commissionEarned: number;
    tier: NetworkTierMeta;
  };
  personalLink: string | null;
  copied: boolean;
  onCopy: () => void;
  onShare: () => void;
}

/** A number that counts up to its value (not at all under reduced motion). */
function useCountUp(value: number, reduced: boolean) {
  const [shown, setShown] = useState(reduced ? value : 0);
  useEffect(() => {
    if (reduced) { setShown(value); return; }
    let raf = 0; const t0 = performance.now(); const from = 0;
    const tick = (now: number) => {
      const p = Math.min(1, (now - t0) / 700);
      setShown(Math.round(from + (value - from) * (1 - Math.pow(1 - p, 3))));
      if (p < 1) raf = requestAnimationFrame(tick);
    };
    raf = requestAnimationFrame(tick);
    return () => cancelAnimationFrame(raf);
  }, [value, reduced]);
  return shown;
}

/** The radial gauge of progress toward the next rank: an arc drawn once, on the logo's colours. */
function RankGauge({ percent, children }: { percent: number; children: React.ReactNode }) {
  const C = 2 * Math.PI * 34;
  return (
    <div className="relative h-20 w-20 shrink-0">
      <svg viewBox="0 0 80 80" className="h-full w-full -rotate-90" aria-hidden>
        <defs><linearGradient id="rg-grad" x1="0" y1="0" x2="1" y2="1"><stop offset="0" stopColor="var(--k-g-1)" /><stop offset="0.5" stopColor="var(--k-g-3)" /><stop offset="1" stopColor="var(--k-g-4)" /></linearGradient></defs>
        <circle cx="40" cy="40" r="34" fill="none" stroke="currentColor" strokeOpacity="0.14" strokeWidth="5" />
        <circle cx="40" cy="40" r="34" fill="none" stroke="url(#rg-grad)" strokeWidth="5" strokeLinecap="round" strokeDasharray={C} strokeDashoffset={C * (1 - Math.max(0.02, Math.min(1, percent / 100)))} style={{ transition: "stroke-dashoffset 900ms cubic-bezier(0.2, 0.65, 0.3, 0.95)" }} />
      </svg>
      <div className="absolute inset-0 flex items-center justify-center">{children}</div>
    </div>
  );
}

/**
 * Creative Circle as one console: your rank and what comes next, the ranks as a 3D carousel, your numbers, the invite tools, the Founding
 * status and what is happening around you, in a single surface. Every figure is the member's own (the referral engine); nothing is
 * estimated or invented. It replaces the separate Holo rank card, the tier list and the stack of cards.
 */
export function CircleConsole({ network, personalLink, copied, onCopy, onShare }: CircleConsoleProps) {
  const reduced = useReducedMotion();
  const [showQR, setShowQR] = useState(false);
  const invites = useCountUp(network.referralCount, reduced);
  const tiers = getAllNetworkTiers().filter((t) => t.tier !== "none");
  const next = getReferralsToNextTier(network.referralCount);
  const percent = next ? Math.min(100, ((network.referralCount - network.tier.minReferrals) / (next.next.minReferrals - network.tier.minReferrals)) * 100) : 100;
  const invite = useRef<HTMLDivElement>(null);
  const toInvite = () => invite.current?.scrollIntoView({ behavior: reduced ? "auto" : "smooth", block: "center" });

  return (
    <section aria-label="Your Creative Circle" className="relative min-w-0 overflow-hidden rounded-3xl border border-border bg-card/70 p-4 sm:p-6" style={{ ["--tier-h" as string]: "clamp(20rem, calc(100svh - 21rem), 24rem)" }}>
      <span aria-hidden className="pointer-events-none absolute inset-x-0 top-0 h-px" style={{ background: "linear-gradient(90deg, var(--k-g-1), var(--k-g-2) 35%, var(--k-g-3) 65%, var(--k-g-4))" }} />
      <span aria-hidden className="pointer-events-none absolute -left-24 -top-24 h-64 w-64 rounded-full opacity-25 blur-3xl" style={{ background: "radial-gradient(closest-side, var(--k-g-2), transparent)" }} />
      <HudCorners />

      <div className="relative space-y-5">
        {/* Rank readout: where you stand, what unlocks next, one action. */}
        <div className="flex flex-wrap items-center gap-x-5 gap-y-3">
          <RankGauge percent={percent}>
            <TierMedallion tier={network.tier} size="md" />
          </RankGauge>
          <div className="min-w-0 flex-1">
            <p className="font-mono text-[10px] font-bold uppercase tracking-[0.2em] text-muted-foreground">Your Circle rank</p>
            <p className="text-2xl font-black leading-tight tracking-[-0.02em]"><span className="text-foreground">{network.tier.label}</span></p>
            <p className="mt-0.5 text-xs text-muted-foreground" aria-live="polite">
              {next ? <>{next.remaining} more invite{next.remaining === 1 ? "" : "s"} to <span className="font-semibold text-foreground">{next.next.label}</span> · next: {next.next.perks[0]}</> : "You have reached the top rank."}
            </p>
          </div>
          <div className="flex items-center gap-4">
            <div className="text-right"><p className="text-3xl font-black leading-none tabular-nums">{invites}</p><p className="font-mono text-[10px] font-semibold uppercase tracking-wider text-muted-foreground">Invited</p></div>
            {/* Always the way to the invite card; copying lives there. */}
            <Button size="sm" className="gap-1.5" onClick={toInvite}><UserPlus className="h-4 w-4" />Invite friends</Button>
          </div>
        </div>

        <TierCarousel3D tiers={tiers} currentTier={network.tier.tier} nextTier={next?.next.tier ?? null} invites={network.referralCount} />

        {/* Your numbers. Commission is one honest lifetime total: the schema has no pending / approved / paid split. */}
        <dl className="grid grid-cols-2 gap-px overflow-hidden rounded-2xl border border-border bg-border sm:grid-cols-4">
          {[
            ["Direct invites", String(network.referralCount)],
            ["Your reach", String(network.totalNetworkSize)],
            ["Extended circle", String(network.longestChain)],
            ["Commission earned", `$${network.commissionEarned.toFixed(2)}`],
          ].map(([label, value]) => (
            <div key={label} className="bg-card px-3 py-3 text-center">
              <dd className="text-xl font-bold tabular-nums text-foreground">{value}</dd>
              <dt className="mt-0.5 text-[11px] text-muted-foreground">{label}</dt>
            </div>
          ))}
        </dl>

        {/* Invite tools */}
        <div ref={invite} id="invite-friends" className="scroll-mt-24 space-y-3 rounded-2xl border border-border bg-card p-4">
          <h2 className="flex items-center gap-2 text-lg font-bold tracking-tight"><Users className="h-5 w-5" style={{ color: "hsl(var(--energy))" }} />Invite friends</h2>
          {personalLink ? (
            <>
              <div className="rounded-xl border border-border/60 bg-muted/30 p-3">
                <p className="mb-2 flex items-center gap-1 text-[11px] text-muted-foreground"><Link2 className="h-3 w-3" />Your personal invite link</p>
                <code className="block truncate font-mono text-xs">{personalLink.replace("https://", "")}</code>
              </div>
              <div className="grid grid-cols-3 gap-2">
                <Button variant="outline" size="sm" onClick={() => setShowQR((v) => !v)} aria-expanded={showQR} className="gap-1.5"><QrCode className="h-4 w-4" />QR</Button>
                <Button variant="outline" size="sm" onClick={onShare} className="gap-1.5"><Share2 className="h-4 w-4" />Share</Button>
                <Button size="sm" onClick={onCopy} className="gap-1.5">{copied ? <CheckCircle2 className="h-4 w-4" /> : <Copy className="h-4 w-4" />}{copied ? "Copied!" : "Copy"}</Button>
              </div>
              {showQR ? <div className="flex justify-center pt-1"><div className="rounded-xl bg-white p-4"><QRCodeSVG value={personalLink} size={160} level="H" /></div></div> : null}
            </>
          ) : (
            <div className="py-3 text-center"><Users className="mx-auto mb-2 h-9 w-9 text-muted-foreground" /><p className="text-sm text-muted-foreground">Complete your profile to get your invite link</p></div>
          )}
          <p className="text-xs text-muted-foreground">Invitations are tracked separately from your professional network.</p>
        </div>

        {/* Member benefits: Perks is reached from here, as what a Circle member gets (never bought), not from a menu entry of its own. */}
        <section aria-labelledby="member-benefits-heading">
          <Link to="/perks" className="group block rounded-2xl border border-border bg-card p-4 transition-colors hover:border-[hsl(var(--energy)/0.4)] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring">
            <div className="flex items-center gap-4">
              <div className="flex h-11 w-11 shrink-0 items-center justify-center rounded-xl" style={{ backgroundColor: "hsl(var(--energy) / 0.12)" }}><Gift className="h-5 w-5" style={{ color: "hsl(var(--energy))" }} aria-hidden /></div>
              <div className="min-w-0 flex-1">
                <h2 id="member-benefits-heading" className="text-lg font-bold tracking-tight">Member benefits</h2>
                <p className="text-sm text-muted-foreground">Perks by ThriveStatus tier: what each one unlocks, earned from verified credits and never bought.</p>
              </div>
              <ArrowRight className="h-4 w-4 shrink-0 text-muted-foreground transition-transform group-hover:translate-x-0.5" aria-hidden />
            </div>
          </Link>
        </section>

        <FoundingStatusPanel />

        <details className="group rounded-2xl border border-border px-4 py-3">
          <summary className="flex cursor-pointer list-none items-center justify-between font-mono text-[11px] font-bold uppercase tracking-[0.2em] text-muted-foreground focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring">
            <span className="flex items-center gap-2"><Zap className="h-4 w-4" style={{ color: "hsl(var(--energy))" }} />How Creative Circle works</span>
            <ArrowRight className="h-3.5 w-3.5 transition-transform group-open:rotate-90" aria-hidden />
          </summary>
          <ol className="mt-3 space-y-3 text-sm text-muted-foreground">
            {[
              ["Invite creatives", "using your personal link, QR code, or direct share"],
              ["Level up your tier", "as more people join through you — unlock free Pro, reduced fees, and status points"],
              ["Earn passive commission", "from Kretopia's service fee when your referrals complete paid gigs — they keep 100% of their earnings"],
            ].map(([title, body], i) => (
              <li key={title} className="flex gap-3"><span className={cn("flex h-7 w-7 shrink-0 items-center justify-center rounded-full text-xs font-bold text-white")} style={{ background: "linear-gradient(135deg, var(--k-g-1), var(--k-g-3))" }}>{i + 1}</span><span><span className="font-medium text-foreground">{title}</span> {body}</span></li>
            ))}
          </ol>
        </details>

        <MissionControl />

        <p className="text-center text-[11px] text-muted-foreground">Commission is earned from Kretopia's platform fee — your referrals keep 100% of their earnings. This isn't MLM — it's supporting each other to grow.</p>
      </div>
    </section>
  );
}

export default CircleConsole;
