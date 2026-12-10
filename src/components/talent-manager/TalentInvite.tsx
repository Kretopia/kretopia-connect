import { useState } from "react";
import { Briefcase, Copy, Search, Share2, ShieldCheck } from "lucide-react";
import { Link } from "react-router-dom";
import { Button } from "@/components/ui/button";
import { KretopiaQRCode } from "@/components/brand/KretopiaQRCode";
import { KREPAY_CTA, KREPAY_CTA_QUIET } from "@/lib/krePayCta";
import { cn } from "@/lib/utils";

interface TalentInviteProps {
  link: string;
  code: string;
  rate: number;
  visits: number | null | undefined;
  onCopy: () => void;
  onShare?: () => void;
}

/**
 * The invite kit: the link, its branded QR code and what the link promises. Link visits are shown only when the counter exists, and
 * always as a rough guide: a visit is not a sign-up.
 */
export function TalentInvite({ link, code, rate, visits, onCopy, onShare }: TalentInviteProps) {
  const [qrOpen, setQrOpen] = useState(true);
  return (
    <div className="space-y-4">
      <div className="grid gap-4 md:grid-cols-[1fr_auto]">
        <div className="rounded-3xl border border-border/70 bg-card p-4 sm:p-5">
          <p className="text-[11px] font-semibold uppercase tracking-wider text-muted-foreground">Your invite link</p>
          <p className="k-gradient-text mt-1 break-all font-mono text-lg font-black tracking-tight sm:text-xl" data-testid="invite-link">/join/{code}</p>
          <p className="mt-1 break-all font-mono text-xs text-muted-foreground">{link}</p>
          <div className="mt-4 flex flex-wrap gap-2">
            <Button onClick={onCopy} className={KREPAY_CTA}><Copy className="h-4 w-4" aria-hidden="true" />Copy link</Button>
            {onShare && <Button type="button" variant="outline" onClick={onShare} className={KREPAY_CTA_QUIET}><Share2 className="h-4 w-4" aria-hidden="true" />Share</Button>}
          </div>
          <p className="mt-3 text-xs text-muted-foreground">
            Anyone who signs up through this link is permanently connected to you, and you earn {rate}% on every gig they book.
          </p>
          {visits != null && <p className="mt-1 text-xs text-muted-foreground" data-testid="link-visits">Link visits: {visits}. Counted once per browser per day; this is a rough guide, not proof of sign-ups.</p>}
        </div>
        <div className="flex flex-col items-center justify-center gap-2 rounded-3xl border border-border/70 bg-card p-4">
          {qrOpen ? <KretopiaQRCode data={link} size={140} /> : <div className="grid size-[140px] place-items-center text-xs text-muted-foreground">QR hidden</div>}
          <button type="button" onClick={() => setQrOpen((v) => !v)} aria-pressed={qrOpen} className="min-h-9 rounded-full px-3 text-xs font-semibold text-muted-foreground hover:text-foreground">{qrOpen ? "Hide QR code" : "Show QR code"}</button>
        </div>
      </div>

      <div className="grid gap-2 sm:grid-cols-2">
        <Link to="/post-opportunity" className={cn("flex items-center gap-3 rounded-2xl border border-border/70 bg-card p-3 transition-colors hover:border-primary/40")}>
          <span className="grid size-10 shrink-0 place-items-center rounded-full bg-primary/10 text-primary"><Briefcase className="h-5 w-5" aria-hidden="true" /></span>
          <span className="min-w-0"><span className="block text-sm font-semibold">Post a job for a client</span><span className="block text-xs text-muted-foreground">List gigs on behalf of your clients.</span></span>
        </Link>
        <Link to="/talent-finder" className="flex items-center gap-3 rounded-2xl border border-border/70 bg-card p-3 transition-colors hover:border-primary/40">
          <span className="grid size-10 shrink-0 place-items-center rounded-full bg-primary/10 text-primary"><Search className="h-5 w-5" aria-hidden="true" /></span>
          <span className="min-w-0"><span className="block text-sm font-semibold">Find talent to invite</span><span className="block text-xs text-muted-foreground">Search creators and bring them in.</span></span>
        </Link>
      </div>

      <details className="rounded-2xl border border-border/70 bg-card px-4 py-1">
        <summary className="flex min-h-11 cursor-pointer list-none items-center gap-2 text-sm font-semibold"><ShieldCheck className="h-4 w-4 text-primary" aria-hidden="true" />How your revenue is protected</summary>
        <ul className="space-y-1.5 pb-3 text-xs text-muted-foreground">
          <li>Every talent who joins via your link is permanently attributed to you.</li>
          <li>You earn {rate}% on every gig they book, whether you posted it or they found it themselves.</li>
          <li>Commissions are ongoing, not a one-time bonus.</li>
        </ul>
      </details>
    </div>
  );
}
