import { useState } from "react";
import { Button } from "@/components/ui/button";
import { Collapsible, CollapsibleContent, CollapsibleTrigger } from "@/components/ui/collapsible";
import {
  RELEASE_FOR_DECISION, RELEASE_LABEL_TEXT, candidateName, type AuditionRow, type ReleaseLabel,
} from "@/lib/stageAudition";

interface Props {
  row: Pick<AuditionRow, "turn_id" | "decision" | "released_label" | "full_name" | "username">;
  /** Returns an error sentence, or null once the server confirmed. */
  onRelease: (label: ReleaseLabel | null) => Promise<string | null>;
}

/**
 * The only way a candidate ever hears anything: the host chooses to share one label that matches their own decision.
 * Never scores, notes or the decision itself; taking it back is one tap. Nothing shows as shared unless the server says so.
 */
export function ReleaseControl({ row, onRelease }: Props) {
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const label = RELEASE_FOR_DECISION[row.decision];
  if (!label && !row.released_label) return null;

  const run = async (next: ReleaseLabel | null) => {
    setBusy(true); setError(null);
    const message = await onRelease(next);
    setBusy(false);
    if (message) setError(message);
  };
  const name = candidateName(row);

  return (
    <Collapsible className="rounded-xl border border-border" data-testid="release-control">
      <CollapsibleTrigger className="flex min-h-12 w-full items-center justify-between rounded-xl px-3 text-left text-sm font-bold text-foreground focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring">
        Share a result with this candidate
        <span className="text-xs font-normal text-muted-foreground">{row.released_label ? `Shared: ${RELEASE_LABEL_TEXT[row.released_label]}` : "Not shared"}</span>
      </CollapsibleTrigger>
      <CollapsibleContent className="space-y-3 px-3 pb-3">
        <p className="text-xs text-muted-foreground">
          {name} sees only this one label, on the stage page. They never see your ratings or notes. Nothing is sent to them: they see it when they open the stage.
        </p>
        {row.released_label ? (
          <Button type="button" variant="outline" className="min-h-12 w-full" disabled={busy} onClick={() => run(null)}>
            Take back “{RELEASE_LABEL_TEXT[row.released_label]}”
          </Button>
        ) : label ? (
          <Button type="button" className="min-h-12 w-full" disabled={busy} onClick={() => run(label)}>
            Share “{RELEASE_LABEL_TEXT[label]}”
          </Button>
        ) : null}
        {error && <p role="alert" className="text-xs text-destructive">{error}</p>}
      </CollapsibleContent>
    </Collapsible>
  );
}
