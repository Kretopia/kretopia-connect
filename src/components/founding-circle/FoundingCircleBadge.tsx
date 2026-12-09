import { Popover, PopoverContent, PopoverTrigger } from "@/components/ui/popover";
import { Switch } from "@/components/ui/switch";
import { Label } from "@/components/ui/label";
import { useFeatureFlag } from "@/lib/featureFlags";
import { useMyBadge, usePublicBadge, useSetBadgeVisibility } from "@/hooks/useFoundingCircleBadge";
import { BADGE } from "@/content/foundingCircle";
import { cn } from "@/lib/utils";

/** Below this size only the ring is drawn: there is no room for the number to be read. */
export const RING_ONLY_BELOW_PX = 24;

/**
 * PLACEHOLDER emblem. The official Founding Circle ring (the K inside one ring in the UI gradient, Bible p.5) has not been supplied to the
 * repository, so this is a plain ring in the current text colour, NOT the brand emblem. Replace the body of this component with the supplied
 * asset; nothing else needs to change. It is deliberately not a check mark, a shield or any mark of verification.
 */
function Ring({ size }: { size: number }) {
  return (
    <svg width={size} height={size} viewBox="0 0 24 24" fill="none" aria-hidden="true" data-emblem="placeholder" className="shrink-0 text-foreground">
      <circle cx="12" cy="12" r="9.5" stroke="currentColor" strokeWidth="2.5" />
    </svg>
  );
}

/** The badge itself: ring plus "Founding Circle #NNN", or the ring alone when small. Tapping it explains what it is and what it is not. */
export function FoundingCircleBadge({ memberNo, size = 28, ownerOnly = false, className }: { memberNo: number; size?: number; ownerOnly?: boolean; className?: string }) {
  const ringOnly = size < RING_ONLY_BELOW_PX;
  const label = BADGE.label(memberNo);
  return (
    <Popover>
      <PopoverTrigger asChild>
        <button type="button" aria-label={`${label}. ${BADGE.explainerCta}`} className={cn("inline-flex min-h-6 items-center gap-1.5 rounded-full border border-border bg-background px-1.5 py-0.5 text-xs font-medium text-foreground focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring", ringOnly && "border-transparent bg-transparent p-0", className)}>
          <Ring size={ringOnly ? size : Math.min(size, 18)} />
          {!ringOnly && <span>{label}</span>}
        </button>
      </PopoverTrigger>
      <PopoverContent className="w-72 space-y-2 text-sm" align="start">
        <p className="font-semibold text-foreground">{BADGE.explainerTitle}</p>
        <p className="text-muted-foreground">{BADGE.explainer}</p>
        <p className="text-muted-foreground">{BADGE.separate}</p>
        {ownerOnly && <p className="text-foreground">{BADGE.ownerOnlyNote}</p>}
      </PopoverContent>
    </Popover>
  );
}

/**
 * Beside the name on a Passport. Flag off: renders nothing and asks the server nothing. A visitor gets the badge only if the owner chose to show
 * it and the membership is active; the owner also sees it while it is private, with the switch that decides.
 */
export function FoundingCircleBadgeSlot({ userId, isOwner }: { userId: string; isOwner: boolean }) {
  const enabled = useFeatureFlag("FEATURE_FOUNDING_CIRCLE_BADGE");
  if (!enabled) return null;
  return isOwner ? <OwnerBadge userId={userId} /> : <VisitorBadge userId={userId} />;
}

function VisitorBadge({ userId }: { userId: string }) {
  const q = usePublicBadge(userId, true);
  return q.data == null ? null : <div className="mt-1.5"><FoundingCircleBadge memberNo={q.data} /></div>;
}

function OwnerBadge({ userId }: { userId: string }) {
  const q = useMyBadge(userId, true);
  const set = useSetBadgeVisibility(userId);
  const m = q.data;
  if (!m) return null;
  if (m.status !== "active") return <p className="mt-1.5 text-[11px] text-muted-foreground">{BADGE.notActive}</p>;
  return (
    <div className="mt-1.5 space-y-1.5">
      <FoundingCircleBadge memberNo={m.member_no} ownerOnly={!m.visible} />
      {!m.visible && <p className="text-[11px] text-muted-foreground">{BADGE.ownerOnlyNote}</p>}
      <div className="flex items-center gap-2">
        <Switch id="fc-badge-visible" checked={m.visible} disabled={set.isPending} onCheckedChange={(v) => set.mutate(v)} aria-describedby="fc-badge-help" />
        <Label htmlFor="fc-badge-visible" className="text-[11px] font-normal leading-snug">{BADGE.showLabel}</Label>
      </div>
      <p id="fc-badge-help" className="text-[11px] text-muted-foreground">{BADGE.showHelp}</p>
      {set.error && <p role="alert" className="text-[11px] text-destructive">{BADGE.saveFailed} {set.error.message}</p>}
    </div>
  );
}
