import { Badge } from "@/components/ui/badge";
import { DECISION_LABEL, candidateName, formatClock, ratingSummary, type AuditionRow } from "@/lib/stageAudition";

/** Two or three candidates side by side on the host's own rubric. Scores that were not given read "Not rated", never 0. */
export function ComparePanel({ rows, criteria }: { rows: AuditionRow[]; criteria: string[] }) {
  if (rows.length < 2) {
    return <p className="rounded-2xl border border-dashed border-border p-4 text-sm text-muted-foreground">Pick two or three candidates in the list to compare them.</p>;
  }
  return (
    <div className="overflow-x-auto rounded-2xl border border-border bg-card" role="region" aria-label="Comparison" tabIndex={0}>
      <table className="w-full min-w-[34rem] border-collapse text-sm">
        <caption className="sr-only">Candidates compared on your rubric</caption>
        <thead>
          <tr className="border-b border-border">
            <th scope="col" className="p-3 text-left text-xs font-bold uppercase tracking-wider text-muted-foreground">Rubric</th>
            {rows.map((r) => <th scope="col" key={r.turn_id} className="p-3 text-left font-bold text-foreground">{candidateName(r)}</th>)}
          </tr>
        </thead>
        <tbody>
          <tr className="border-b border-border/60">
            <th scope="row" className="p-3 text-left font-semibold text-muted-foreground">Decision</th>
            {rows.map((r) => <td key={r.turn_id} className="p-3"><Badge variant={r.decision === "shortlist" ? "default" : r.decision === "pass" ? "secondary" : "outline"}>{DECISION_LABEL[r.decision]}</Badge></td>)}
          </tr>
          {criteria.map((label, i) => (
            <tr key={label} className="border-b border-border/60">
              <th scope="row" className="p-3 text-left font-semibold text-muted-foreground">{label}</th>
              {rows.map((r) => {
                const v = r.scores[String(i + 1)];
                return <td key={r.turn_id} className={v === undefined ? "p-3 text-muted-foreground" : "p-3 font-bold text-foreground"}>{v === undefined ? "Not rated" : `${v} / 5`}</td>;
              })}
            </tr>
          ))}
          <tr className="border-b border-border/60">
            <th scope="row" className="p-3 text-left font-semibold text-muted-foreground">Overall</th>
            {rows.map((r) => <td key={r.turn_id} className="p-3 text-foreground">{ratingSummary(r, criteria.length)}</td>)}
          </tr>
          <tr>
            <th scope="row" className="p-3 text-left align-top font-semibold text-muted-foreground">Notes</th>
            {rows.map((r) => (
              <td key={r.turn_id} className="p-3 align-top text-foreground">
                {r.notes.length === 0 ? <span className="text-muted-foreground">None</span> : (
                  <ul className="space-y-1.5">
                    {r.notes.map((n) => <li key={n.id}><span className="font-mono text-xs text-muted-foreground">{formatClock(n.at_seconds)}</span> {n.body}</li>)}
                  </ul>
                )}
              </td>
            ))}
          </tr>
        </tbody>
      </table>
    </div>
  );
}
