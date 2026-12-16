import { useQuery } from "@tanstack/react-query";
import { myResult, RELEASE_LABEL_TEXT } from "@/lib/stageAudition";

/**
 * Candidate: the one thing the host may have chosen to share. A label and a date — never a score, a note or the host's decision.
 * Renders nothing when nothing was shared, and nothing when it can't be read: silence is not a "no".
 */
export function StageResultLine({ stageId }: { stageId: string }) {
  const { data } = useQuery({
    queryKey: ["stage-audition-my-result", stageId],
    queryFn: async () => {
      const res = await myResult(stageId);
      return res.ok === true ? res.data : null;
    },
    staleTime: 60_000,
  });
  if (!data || !RELEASE_LABEL_TEXT[data.result]) return null;
  return (
    <p data-testid="stage-result-line" className="rounded-xl border border-border bg-card p-3 text-center text-sm">
      The host shared a result with you: <strong>{RELEASE_LABEL_TEXT[data.result]}</strong>
    </p>
  );
}
