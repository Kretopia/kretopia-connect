import { ROUTES } from "@/lib/routes";
import { type ReactNode } from "react";
import { Link } from "react-router-dom";
import { ArrowUpRight, Banknote, Briefcase, CalendarDays, Lock, Radio, Receipt, Sparkles, Users, type LucideIcon } from "lucide-react";

import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs";
import { useRadar } from "@/components/today/radar/useRadar";
import type { ProfileRow } from "@/components/today/today.types";
import { cn } from "@/lib/utils";
import { useCreditReward } from "@/hooks/useCreditReward";
import { CreditVerifiedModal } from "./CreditVerifiedModal";

export interface OwnerPanel {
  id: string;
  label: string;
  node: ReactNode;
}

const TILE =
  "group relative flex min-w-0 flex-col justify-between gap-2 rounded-xl border border-border bg-card p-3 transition-colors hover:border-[hsl(var(--energy)/0.55)] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[hsl(var(--energy)/0.6)]";

function OpportunityTile({ to, Icon, value, label, loading }: { to: string; Icon: LucideIcon; value: number; label: string; loading: boolean }) {
  return (
    <li className="min-w-0">
      <Link to={to} className={cn(TILE, "h-full")} aria-label={`${loading ? "…" : value} ${label}`}>
        <span className="flex items-center justify-between">
          <Icon className="h-4 w-4 text-muted-foreground" aria-hidden />
          <ArrowUpRight className="h-3.5 w-3.5 text-muted-foreground opacity-0 transition-opacity group-hover:opacity-100 group-focus-visible:opacity-100" aria-hidden />
        </span>
        <span>
          <span className="k-gradient-text block text-2xl font-extrabold leading-none tabular-nums">{loading ? "–" : value}</span>
          <span className="mt-1 block text-[11px] leading-tight text-muted-foreground">{label}</span>
        </span>
      </Link>
    </li>
  );
}

/**
 * What only the owner sees on their Passport, inside the Passport card itself and at the card's own width (it used to be a separate band
 * under the document):
 *   1. Get paid, first: receiving payments is what the owner needs most, so the payment link and the payouts are the first thing here
 *      (both are KrePay's own pages; nothing about a balance or a bank is drawn or claimed here);
 *   2. the opportunities around them, as live counts that open where they lead (the same figures as Today's radar);
 *   3. the rest of the private tools (Kreto, the Passport intelligence, the press to confirm, the reach) as tabs, one at a time.
 */
export function PassportOwnerConsole({ userId, profile, panels }: { userId: string; profile: ProfileRow | null | undefined; panels: OwnerPanel[] }) {
  const radar = useRadar({ userId, profile, enabled: true });
  const loading = Object.values(radar.status).some((s) => s === "loading");
  const visible = panels.filter((p) => p.node);
  // A credit verified since the owner last looked is celebrated once, with the points the server awarded.
  const { reward, totalXp, acknowledge } = useCreditReward(userId);
  return (
    <section aria-label="Only you see this" className="relative space-y-3 overflow-hidden rounded-2xl border border-dashed border-border bg-muted/20 p-3 sm:p-4">
      <span aria-hidden className="pointer-events-none absolute inset-x-0 top-0 h-px" style={{ background: "linear-gradient(90deg, transparent, var(--k-g-2), transparent)" }} />
      <CreditVerifiedModal reward={reward} totalXp={totalXp} onClose={() => void acknowledge()} />
      <header className="flex items-center justify-between gap-2">
        <p className="flex items-center gap-1.5 font-mono text-[10px] font-bold uppercase tracking-[0.2em] text-muted-foreground">
          <Lock className="h-3 w-3" aria-hidden />Only you see this
        </p>
        <span className="flex items-center gap-1.5 font-mono text-[10px] uppercase tracking-[0.16em] text-muted-foreground" aria-hidden>
          <span className="k-mc-node h-1.5 w-1.5 rounded-full bg-[hsl(var(--energy))]" />Private
        </span>
      </header>

      {/* 1. Get paid: the first thing. */}
      <div className="relative overflow-hidden rounded-xl border border-transparent p-[1.5px]" style={{ background: "linear-gradient(135deg, var(--k-g-1), var(--k-g-2) 35%, var(--k-g-3) 65%, var(--k-g-4))" }}>
        <div className="rounded-[10px] bg-card p-3.5">
          <div className="flex items-start gap-3">
            <span className="flex h-10 w-10 shrink-0 items-center justify-center rounded-xl text-white" style={{ background: "linear-gradient(135deg, var(--k-g-1), var(--k-g-3))" }}>
              <Banknote className="h-5 w-5" aria-hidden />
            </span>
            <div className="min-w-0">
              <h3 className="text-base font-black leading-tight tracking-[-0.01em]"><span className="text-foreground">Get paid</span> <span className="k-gradient-text">from anywhere</span></h3>
              <p className="mt-0.5 text-xs leading-relaxed text-muted-foreground">Share a payment link or send an invoice, and follow your payouts in KrePay.</p>
            </div>
          </div>
          <div className="mt-3 grid grid-cols-1 gap-2 sm:grid-cols-2">
            <Link to={`${ROUTES.krepay}?tab=get-paid`} className="inline-flex h-10 min-w-0 items-center justify-center gap-1.5 rounded-full border border-[hsl(var(--energy)/0.5)] bg-[hsl(var(--energy)/0.12)] px-3 text-[13px] font-semibold text-foreground transition-colors hover:bg-[hsl(var(--energy)/0.2)] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[hsl(var(--energy)/0.6)]">
              <Receipt className="h-4 w-4 shrink-0" aria-hidden /><span className="truncate">Payment link</span>
            </Link>
            <Link to={`${ROUTES.krepay}?tab=payouts`} className="inline-flex h-10 min-w-0 items-center justify-center gap-1.5 rounded-full border border-border bg-card px-3 text-[13px] font-semibold text-foreground transition-colors hover:border-foreground/40 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[hsl(var(--energy)/0.6)]">
              <Banknote className="h-4 w-4 shrink-0" aria-hidden /><span className="truncate">Payouts</span>
            </Link>
          </div>
        </div>
      </div>

      {/* 2. The opportunities around you, as live counts that open where they lead. */}
      <div>
        <h3 className="mb-2 flex items-center gap-1.5 font-mono text-[10px] font-bold uppercase tracking-[0.18em] text-muted-foreground"><Sparkles className="h-3 w-3" aria-hidden />Opportunities around you</h3>
        <ul className="grid grid-cols-2 gap-2 sm:grid-cols-4">
          <OpportunityTile to="/scout" Icon={Briefcase} value={radar.newGigs} label={radar.newGigs === 1 ? "new gig for you" : "new gigs for you"} loading={loading} />
          <OpportunityTile to={ROUTES.events} Icon={CalendarDays} value={radar.weekCount} label={radar.weekCount === 1 ? "event this week" : "events this week"} loading={loading} />
          <OpportunityTile to={`${ROUTES.stages}?tab=stages`} Icon={Radio} value={radar.liveCount} label={radar.liveCount === 1 ? "Stage live now" : "Stages live now"} loading={loading} />
          <OpportunityTile to="/match" Icon={Users} value={radar.newMembers} label={radar.newMembers === 1 ? "creative joined" : "creatives joined"} loading={loading} />
        </ul>
      </div>

      {/* 3. The rest of the private tools, one at a time. */}
      {visible.length > 0 ? (
        <Tabs defaultValue={visible[0].id} className="min-w-0">
          <TabsList className="grid h-auto w-full bg-muted/50 p-1" style={{ gridTemplateColumns: `repeat(${visible.length}, minmax(0, 1fr))` }}>
            {visible.map((p) => <TabsTrigger key={p.id} value={p.id} className="px-1 py-1.5 text-[11px] sm:text-xs">{p.label}</TabsTrigger>)}
          </TabsList>
          {visible.map((p) => <TabsContent key={p.id} value={p.id} className="mt-3 min-w-0 space-y-4 [&>*]:min-w-0">{p.node}</TabsContent>)}
        </Tabs>
      ) : null}
    </section>
  );
}

export default PassportOwnerConsole;
