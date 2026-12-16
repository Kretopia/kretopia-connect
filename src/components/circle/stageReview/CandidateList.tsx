import { Avatar, AvatarFallback, AvatarImage } from "@/components/ui/avatar";
import { Badge } from "@/components/ui/badge";
import { DECISION_LABEL, candidateName, formatClock, positionKnown, ratingSummary, type AuditionRow } from "@/lib/stageAudition";
import { cn } from "@/lib/utils";

interface Props {
  rows: AuditionRow[];
  criteriaCount: number;
  selectedId: string | null;
  onSelect: (turnId: string) => void;
  /** Whether this stage collects a consent record per candidate (review mode on). When it doesn't, "consent missing" would be a false alarm. */
  consentCollected: boolean;
  compareMode: boolean;
  compared: string[];
  onToggleCompare: (turnId: string) => void;
  compareFull: boolean;
}

/** The queue: one row per candidate, in the order they went on. */
export function CandidateList({ rows, criteriaCount, selectedId, onSelect, consentCollected, compareMode, compared, onToggleCompare, compareFull }: Props) {
  return (
    <ul className="space-y-2" aria-label="Candidates">
      {rows.map((r, i) => {
        const selected = r.turn_id === selectedId;
        const checked = compared.includes(r.turn_id);
        return (
          <li key={r.turn_id} className={cn("flex items-stretch gap-2 rounded-2xl border bg-card", selected && !compareMode ? "border-primary" : "border-border")}>
            {compareMode && (
              <label className="flex min-h-12 w-12 shrink-0 cursor-pointer items-center justify-center">
                <input
                  type="checkbox"
                  className="h-5 w-5 accent-[hsl(var(--primary))]"
                  checked={checked}
                  disabled={!checked && compareFull}
                  onChange={() => onToggleCompare(r.turn_id)}
                  aria-label={`Compare ${candidateName(r)}`}
                />
              </label>
            )}
            <button
              type="button"
              onClick={() => onSelect(r.turn_id)}
              aria-current={selected ? "true" : undefined}
              className="flex min-h-12 min-w-0 flex-1 items-center gap-3 rounded-2xl p-3 text-left focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
            >
              <Avatar className="h-10 w-10 shrink-0">
                <AvatarImage src={r.avatar_url ?? undefined} alt="" />
                <AvatarFallback>{candidateName(r).replace(/^@/, "").slice(0, 1).toUpperCase()}</AvatarFallback>
              </Avatar>
              <span className="min-w-0 flex-1">
                <span className="block truncate text-sm font-bold text-foreground">{i + 1}. {candidateName(r)}</span>
                <span className="block truncate text-xs text-muted-foreground">
                  {ratingSummary(r, criteriaCount)}
                  {positionKnown(r) && r.offset_seconds !== null ? ` · at ${formatClock(r.offset_seconds)}` : ""}
                  {r.notes.length ? ` · ${r.notes.length} note${r.notes.length > 1 ? "s" : ""}` : ""}
                </span>
              </span>
              <span className="flex shrink-0 flex-col items-end gap-1">
                <Badge variant={r.decision === "shortlist" ? "default" : r.decision === "pass" ? "secondary" : "outline"}>{DECISION_LABEL[r.decision]}</Badge>
                {consentCollected && !r.consent && <Badge variant="destructive" className="text-[10px]">Consent missing</Badge>}
              </span>
            </button>
          </li>
        );
      })}
    </ul>
  );
}
