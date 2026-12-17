import { Check, CircleHelp, ListChecks, Minus } from "lucide-react";

import { cn } from "@/lib/utils";
import { scoutEvidence, scoutUnknowns, type ScoutEvidenceInput } from "@/lib/scoutEvidence";
import type { MatchBreakdown, MatchResult } from "../../../supabase/functions/_shared/scoutMatch";

interface ScoutEvidenceProps {
  gig: ScoutEvidenceInput & { match?: MatchResult };
  /** Card use: at most three lines of text, the dialog shows it whole. */
  compact?: boolean;
  /** The card's description slot: one paragraph, what the listing does not say first, so a two-line cut never hides it. */
  inline?: boolean;
  className?: string;
}

const VERDICT: Record<MatchResult["verdict"], string> = { strong: "Strong match", good: "Good match", possible: "Possible match" };

/** The parts of the score, in the words a person would use, and only the ones that moved it. */
const PARTS: Array<[keyof MatchBreakdown, string]> = [
  ["role", "Your field of work"],
  ["skills", "Skills you list"],
  ["requirements", "Requirements not on your Passport"],
  ["experience", "Experience asked for"],
  ["location", "Place"],
  ["freshness", "How recent it is"],
  ["preferences", "What you asked Scout for"],
  ["feedback", "What you saved or applied to"],
];

/** How a gig matches the Passport today: what lines up, what is met, what is missing and what could not be checked. */
export function ScoutMatchDetail({ match, className }: { match: MatchResult; className?: string }) {
  const rows: Array<{ label: string; items: string[]; Icon: typeof Check; tone: string }> = [
    { label: "You meet", items: match.satisfied, Icon: Check, tone: "text-foreground" },
    { label: "Not on your Passport", items: match.missing, Icon: Minus, tone: "text-foreground" },
    { label: "Could not be checked", items: match.unverified, Icon: CircleHelp, tone: "text-muted-foreground" },
  ].filter((r) => r.items.length > 0);
  const parts = PARTS.filter(([key]) => match.breakdown[key] !== 0);
  return (
    <div className={cn("space-y-2.5", className)} data-testid="scout-match-detail">
      <p className="flex flex-wrap items-center gap-x-2 gap-y-1 text-[11px] text-muted-foreground">
        <span className="rounded-full border border-border bg-background px-2 py-0.5 text-[10px] font-bold uppercase tracking-wider text-foreground">{VERDICT[match.verdict]}</span>
        <span>{match.confidence === "high" ? "Well supported by your Passport" : match.confidence === "medium" ? "Partly supported by your Passport" : "Little on your Passport supports this yet"}</span>
      </p>
      {match.why.length > 0 && (
        <ul className="space-y-1 text-[12px] leading-snug text-foreground/85">
          {match.why.map((line) => <li key={line}>{line}</li>)}
        </ul>
      )}
      {rows.map(({ label, items, Icon, tone }) => (
        <div key={label}>
          <p className="mb-1 text-[9px] font-bold uppercase tracking-wider text-muted-foreground">{label}</p>
          <ul className="space-y-0.5">
            {items.map((item) => (
              <li key={item} className={cn("flex items-start gap-1.5 text-[11px] leading-snug", tone)}>
                <Icon className="mt-0.5 h-3 w-3 shrink-0 text-muted-foreground" aria-hidden />{item}
              </li>
            ))}
          </ul>
        </div>
      ))}
      {parts.length > 0 && (
        <details className="group text-[11px] text-muted-foreground">
          <summary className="cursor-pointer list-none font-semibold text-foreground/80 underline-offset-2 hover:underline focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring">
            How this was scored: <span className="tabular-nums text-foreground">{match.score}</span> out of 100
          </summary>
          <dl className="mt-1.5 grid grid-cols-[1fr_auto] gap-x-3 gap-y-0.5">
            {parts.map(([key, label]) => (
              <div key={key} className="contents">
                <dt>{label}</dt>
                <dd className="text-right font-mono tabular-nums text-foreground">{match.breakdown[key] > 0 ? "+" : "−"}{Math.abs(match.breakdown[key])}</dd>
              </div>
            ))}
          </dl>
        </details>
      )}
    </div>
  );
}

/**
 * The reason a gig is on the list, as evidence rather than a verdict: what
 * Scout matched, in the words the match produced, without the date that went stale.
 * Under it, in plain words, what the listing did not say.
 * Renders nothing when there is neither.
 */
export function ScoutEvidence({ gig, compact = false, inline = false, className }: ScoutEvidenceProps) {
  // A gig matched against today's Passport is explained by code, never summarised by a model.
  const evidence = scoutEvidence(gig.match ? { ...gig, source: "gigboard" } : gig);
  const unknowns = scoutUnknowns(gig);
  if (!evidence && unknowns.length === 0 && !gig.match) return null;

  if (inline) {
    // Labels first and the evidence last: a two-line cut takes the tail, so it must never be what the listing does not say.
    return (
      <p className={className}>
        {evidence ? <span className="font-semibold text-foreground/70">{gig.match ? "Your match" : "Relevant evidence"}</span> : null}
        {evidence?.summarised ? <span> · Summarised from the listing</span> : null}
        {unknowns.length > 0 ? <>{evidence ? " · " : ""}<span className="font-semibold text-foreground/70">Not stated:</span> {unknowns.join(", ")}</> : null}
        {evidence ? <> · {evidence.lines.join(" · ")}</> : null}
      </p>
    );
  }

  if (gig.match) {
    return (
      <div className={cn("rounded-lg border border-border bg-muted/30 px-3 py-2.5", className)}>
        <p className="mb-1.5 flex items-center gap-1 text-[9px] font-bold uppercase tracking-wider text-muted-foreground">
          <ListChecks className="h-2.5 w-2.5" aria-hidden />
          Matched to your Passport
        </p>
        <ScoutMatchDetail match={gig.match} />
        {unknowns.length > 0 && (
          <p className="mt-2 text-[10px] leading-snug text-muted-foreground">
            <span className="font-semibold text-foreground/70">Not stated by the listing:</span> {unknowns.join(", ")}
          </p>
        )}
      </div>
    );
  }

  return (
    <div className={cn("rounded-lg border border-border bg-muted/30 px-2.5 py-2", className)}>
      {evidence && (
        <>
          <p className="mb-0.5 flex items-center gap-1 text-[9px] font-bold uppercase tracking-wider text-muted-foreground">
            <ListChecks className="h-2.5 w-2.5" aria-hidden />
            Relevant evidence
          </p>
          <p className={cn("text-[11px] leading-snug text-foreground/80", compact && "line-clamp-3")}>
            {evidence.lines.join(" · ")}
          </p>
          {evidence.summarised && (
            <p className="mt-1 text-[10px] leading-snug text-muted-foreground">Summarised from the listing. Check the source before you pitch.</p>
          )}
        </>
      )}
      {unknowns.length > 0 && (
        <p className={cn("text-[10px] leading-snug text-muted-foreground", evidence && "mt-1.5")}>
          <span className="font-semibold text-foreground/70">Not stated:</span> {unknowns.join(", ")}
        </p>
      )}
    </div>
  );
}

export default ScoutEvidence;
