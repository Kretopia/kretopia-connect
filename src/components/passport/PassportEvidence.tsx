import { KretopiaIcon, type KretopiaIconName } from "@/components/pricing/KretopiaIcon";
import { cn } from "@/lib/utils";

/**
 * The states of a credit, as the Creative Passport shows them. The names, the order and the wording come from the app's
 * own EvidenceStateBadge; this is a presentation-only copy for the public site (no data, no requests).
 */
export const EVIDENCE_STATES = {
  claimed: { label: "Claimed", icon: "connection", text: "Self-reported. Not yet backed by a link, a co-sign, or an organization.", tone: "text-muted-foreground bg-muted/30 border-border" },
  sourced: { label: "Publicly Sourced", icon: "search", text: "Found from a public source (e.g. a streaming or listing platform), not self-claimed.", tone: "text-muted-foreground bg-muted/30 border-border" },
  backed: { label: "Evidence-backed", icon: "link", text: "Backed by a link to the original credit — a listing, article, or release page.", tone: "text-foreground bg-[hsl(var(--energy)/0.1)] border-[hsl(var(--energy)/0.25)]" },
  cosigned: { label: "Co-Signed", icon: "success", text: "Confirmed by a collaborator who worked on it with you.", tone: "text-foreground bg-[hsl(var(--energy)/0.15)] border-[hsl(var(--energy)/0.35)]" },
  organization: { label: "Organization Confirmed", icon: "shield", text: "Confirmed by the organization or platform of record.", tone: "text-foreground bg-[hsl(var(--energy)/0.2)] border-[hsl(var(--energy)/0.5)]" },
  pending: { label: "Pending Review", icon: "timeline", text: "Submitted and waiting on review before it counts toward your Passport.", tone: "text-muted-foreground bg-muted/30 border-border border-dashed" },
} as const satisfies Record<string, { label: string; icon: KretopiaIconName; text: string; tone: string }>;

export type EvidenceState = keyof typeof EVIDENCE_STATES;

/** A state is always an icon and a word, never colour alone. */
export const EvidenceStateBadge = ({ state, className }: { state: EvidenceState; className?: string }) => {
  const item = EVIDENCE_STATES[state];
  return (
    <span title={item.text} className={cn("inline-flex items-center gap-1.5 whitespace-nowrap rounded-full border px-3 py-1 text-xs font-medium", item.tone, className)}>
      <KretopiaIcon name={item.icon} size={12} aria-hidden />
      {item.label}
    </span>
  );
};

/** One illustrative record for the profile, portfolio, credits and Co-Sign example. */
export const SAMPLE_CREDITS = {
  musicVideo: { project: "Sample music video", role: "Director", contribution: "Directed the shoot and completed the final edit.", state: "cosigned" },
  documentary: { project: "Sample short documentary", role: "Editor", contribution: "Edited the footage and graded the colour.", state: "claimed" },
  liveSession: { project: "Sample live session", role: "Camera operator", contribution: "Operated the second camera during the performance.", state: "organization" },
} as const satisfies Record<string, { project: string; role: string; contribution: string; state: EvidenceState }>;

/** The one contribution that the page follows from Portfolio to Creative Credits to Co-Sign. Invented sample data. */
export const FEATURED_CREDIT = { project: "Independent film project", role: "Film Editor", contribution: "Picture editing" } as const;
