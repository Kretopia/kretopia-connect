import { Link } from "react-router-dom";
import { BadgeCheck, Clock, PenLine, Users } from "lucide-react";

import { VerificationLegend } from "./VerificationLegend";
import { trustLabelsEnabled } from "@/config/trustLabels";
import { COSIGNED_LABEL, creditMark, SELF_DECLARED_LABEL, type CreditMarkCounts } from "@/lib/trustLabels";
import { creditEvidenceLabel, publicCreditBadge, type CreditEvidenceStatus } from "@/lib/passport/creditEvidence";
import type { CreditsTrust } from "@/lib/passport/creditsTrust";
import { cn } from "@/lib/utils";

export interface TrustProof { id: string; project: string; role: string; year: number | null; evidence: CreditEvidenceStatus; basis: string; endorsements?: number | null; source?: string | null }

interface PassportCreditsTrustProps {
  trust: CreditsTrust;
  proof: readonly TrustProof[];
  /** How many credits carry each of the three trust labels, over the whole record. Read only while those labels are on. */
  marks?: CreditMarkCounts;
  isOwner: boolean;
  onOpenCredit?: (project: string) => void;
}

function Figure({ Icon, value, label, note }: { Icon: typeof BadgeCheck; value: string; label: string; note?: string }) {
  return (
    <li className="passport-frame min-w-0 p-3">
      <span className="flex items-center gap-1.5 text-[11px] font-semibold text-muted-foreground"><Icon className="h-3.5 w-3.5 text-[hsl(var(--energy))]" aria-hidden />{label}</span>
      <span className="passport-figure mt-1 block text-3xl">{value}</span>
      {note ? <span className="mt-1 block text-[11px] leading-tight text-muted-foreground">{note}</span> : null}
    </li>
  );
}

/**
 * Credits and Co-Signs, as the first thing a Passport proves: how many credits are Verified, how many are Co-signed, the strongest ones with
 * the status each really has, and what the words mean. A visitor sees only what is confirmed; the owner also sees what is still open and the
 * one next step (add a credit, or ask for a Co-Sign). Nothing is invented: a figure the data does not support is not drawn.
 */
export function PassportCreditsTrust({ trust, proof, marks, isOwner, onOpenCredit }: PassportCreditsTrustProps) {
  if (trust.total === 0 && !isOwner) return null;
  const lowerBound = trust.cosignedIsLowerBound ? "+" : "";
  const open = trust.pending + trust.unconfirmed;
  const threeLabels = trustLabelsEnabled();
  const counts: CreditMarkCounts | null = threeLabels ? marks ?? { total: trust.verified + trust.cosigned + open, cosigned: trust.cosigned, recorded: trust.verified, selfDeclared: open } : null;

  return (
    <section aria-labelledby="passport-credits-trust" className="relative space-y-3 overflow-hidden rounded-2xl border border-[hsl(var(--energy)/0.3)] bg-card p-4 sm:p-5">
      <header>
        <div className="min-w-0">
          <p className="font-mono text-[10px] font-bold uppercase tracking-[0.18em] text-muted-foreground">Proof of work</p>
          <h2 id="passport-credits-trust" className="text-lg font-black tracking-tight text-foreground">Credits <span className="k-gradient-text">&amp; Co-Signs</span></h2>
        </div>
      </header>

      {trust.total === 0 ? (
        <p className="rounded-xl border border-dashed border-border p-3 text-sm text-muted-foreground">
          No credits yet. Add the work you have done: each one can be confirmed, and a Co-Sign from someone who worked on it is what makes it count.
        </p>
      ) : counts ? (
        <ul className={cn("grid gap-2", counts.recorded > 0 ? "grid-cols-2 sm:grid-cols-4" : "grid-cols-3")}>
          <Figure Icon={PenLine} value={String(counts.total)} label="Credits" />
          <Figure Icon={Users} value={String(counts.cosigned)} label={COSIGNED_LABEL} />
          {counts.recorded > 0 ? <Figure Icon={BadgeCheck} value={String(counts.recorded)} label="Verified" note="By a platform or Kretopia" /> : null}
          <Figure Icon={PenLine} value={String(counts.selfDeclared)} label={SELF_DECLARED_LABEL} />
        </ul>
      ) : (
        <ul className={cn("grid gap-2", isOwner ? "grid-cols-2 sm:grid-cols-4" : "grid-cols-3")}>
          <Figure Icon={PenLine} value={String(trust.total)} label="Credits" />
          <Figure Icon={BadgeCheck} value={String(trust.verified)} label="Verified" note={trust.verifiedShare !== null && trust.total > 1 ? `${trust.verifiedShare}% of the record` : undefined} />
          <Figure Icon={Users} value={`${trust.cosigned}${lowerBound}`} label="Co-signed" note={trust.cosignedIsLowerBound ? "Among the latest credits" : undefined} />
          {isOwner ? <Figure Icon={Clock} value={String(open)} label="Still open" note={open > 0 ? "Not confirmed yet" : "Everything shown is confirmed"} /> : null}
        </ul>
      )}

      {proof.length > 0 ? (
        <div>
          <h3 className="mb-1.5 text-[11px] font-semibold uppercase tracking-wide text-muted-foreground">Strongest credits</h3>
          <ul className="divide-y divide-border overflow-hidden rounded-xl border border-border">
            {proof.map((p) => {
              const badge = threeLabels ? creditMark({ evidence: p.evidence, endorsement_count: p.endorsements, source: p.source }) : publicCreditBadge(p.evidence);
              return (
                <li key={p.id}>
                  <button
                    type="button"
                    onClick={() => onOpenCredit?.(p.project)}
                    disabled={!onOpenCredit}
                    className="flex min-h-14 w-full items-center gap-3 px-3 py-2 text-left transition-colors hover:bg-muted/40 focus-visible:bg-muted/40 focus-visible:outline-none disabled:cursor-default disabled:hover:bg-transparent"
                  >
                    <span className="min-w-0 flex-1">
                      <span className="block truncate text-sm font-semibold text-foreground">{p.project}</span>
                      <span className="block truncate text-xs text-muted-foreground">{[p.role, p.year].filter(Boolean).join(" · ")}{p.basis ? ` · ${p.basis}` : ""}</span>
                    </span>
                    <span className={cn("shrink-0 rounded-full border px-2 py-0.5 text-[11px] font-semibold", badge?.className ?? "border-border text-muted-foreground")}>{badge?.label ?? creditEvidenceLabel(p.evidence)}</span>
                  </button>
                </li>
              );
            })}
          </ul>
        </div>
      ) : null}

      {isOwner && trust.total > 0 && open > 0 ? (
        <p className="flex flex-wrap items-center gap-x-2 gap-y-1 rounded-xl border border-[hsl(var(--energy)/0.25)] bg-[hsl(var(--energy)/0.06)] px-3 py-2 text-xs text-foreground">
          {open} {open === 1 ? "credit is" : "credits are"} not confirmed yet. Ask a collaborator for a Co-Sign to make {open === 1 ? "it" : "them"} count.
          <Link to="/credits" className="font-semibold underline underline-offset-2">Request a Co-Sign</Link>
        </p>
      ) : null}

      <VerificationLegend />
    </section>
  );
}

export default PassportCreditsTrust;
