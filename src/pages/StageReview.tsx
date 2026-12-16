import { useMemo, useState } from "react";
import { useParams } from "react-router-dom";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { Columns2 } from "lucide-react";
import { KretopiaLoader } from "@/components/brand/KretopiaLoader";
import { CandidateList } from "@/components/circle/stageReview/CandidateList";
import { ComparePanel } from "@/components/circle/stageReview/ComparePanel";
import { ReviewPanel } from "@/components/circle/stageReview/ReviewPanel";
import { RubricEditor } from "@/components/circle/stageReview/RubricEditor";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Collapsible, CollapsibleContent, CollapsibleTrigger } from "@/components/ui/collapsible";
import { isFeatureEnabled } from "@/lib/featureFlags";
import {
  MAX_COMPARE, addNote, deleteNote, loadQueue, releaseResult, saveReview, setRubric, tally, toggleCompare, type Decision,
} from "@/lib/stageAudition";

/**
 * The host's private review of a Scout stage's auditions: a queue, a player that goes to each turn, one rubric, a decision and notes, and a side by side
 * comparison. Host only; nothing here is shown to a candidate, sent, or turned into a credit, co-sign or connection. See docs/product/SOUNDSTAGES_AUDITIONS.md.
 */
export default function StageReview({ embedded = false }: { embedded?: boolean }) {
  const { id } = useParams<{ id: string }>();
  const qc = useQueryClient();
  const enabled = isFeatureEnabled("FEATURE_STAGE_AUDITION_REVIEW");
  const key = useMemo(() => ["stage-audition-queue", id] as const, [id]);
  const queue = useQuery({ queryKey: key, enabled: enabled && !!id, retry: false, queryFn: () => loadQueue(id as string) });

  const [selectedId, setSelectedId] = useState<string | null>(null);
  const [compareMode, setCompareMode] = useState(false);
  const [compared, setCompared] = useState<string[]>([]);

  const Title = embedded ? "h2" : "h1";
  const shell = (children: React.ReactNode) => (
    <div className={embedded ? "pb-6" : "min-h-screen bg-background pb-24"}>
      <div className="mx-auto w-full max-w-3xl space-y-5 px-4 pt-4">
        <div>
          <Title className="text-xl font-bold text-foreground">Auditions review</Title>
          <p className="text-sm text-muted-foreground">Private to you. Candidates see nothing you write or score here.</p>
        </div>
        {children}
      </div>
    </div>
  );

  if (!enabled) return shell(<p className="rounded-2xl border border-border p-4 text-sm text-muted-foreground">Audition review isn't switched on for this account yet.</p>);
  if (!id || queue.isPending) return shell(<div className="flex justify-center py-16"><KretopiaLoader label="Loading the auditions" size="sm" /></div>);
  if (queue.isError || !queue.data) return shell(<p role="alert" className="rounded-2xl bg-destructive/10 p-4 text-sm text-destructive">The auditions couldn't be loaded. Nothing was changed.</p>);
  if (queue.data.ok === false) {
    const msg = queue.data.reason === "not_host" ? "Only the host of this stage can review its auditions." : queue.data.message;
    return shell(<p role={queue.data.reason === "failed" ? "alert" : "status"} className="rounded-2xl border border-border p-4 text-sm text-foreground">{msg}</p>);
  }

  const data = queue.data.data;
  const rows = data.rows;
  const refresh = () => qc.invalidateQueries({ queryKey: key });
  const done = async (res: { ok: boolean; message?: string }) => {
    if (res.ok) { await refresh(); return null; }
    return res.message ?? "That didn't save. Nothing changed.";
  };

  const selected = rows.find((r) => r.turn_id === selectedId) ?? rows[0] ?? null;
  const selectedIndex = selected ? rows.findIndex((r) => r.turn_id === selected.turn_id) : -1;
  const counts = tally(rows);
  const comparedRows = compared.map((t) => rows.find((r) => r.turn_id === t)).filter((r): r is NonNullable<typeof r> => !!r);
  const consentCollected = data.stage.review_enabled;

  return shell(
    <>
      <div className="flex flex-wrap items-center gap-2">
        <h3 className="mr-auto text-base font-bold text-foreground">{data.stage.title}</h3>
        <Badge variant="outline">{counts.undecided} undecided</Badge>
        <Badge>{counts.shortlist} shortlisted</Badge>
        <Badge variant="secondary">{counts.pass} pass</Badge>
      </div>

      {!consentCollected && (
        <p role="note" className="rounded-2xl border border-border bg-muted/40 p-3 text-xs text-muted-foreground">
          This stage doesn't keep a consent record for each candidate. They were told it is recorded; nothing says they were told it is reviewed.
        </p>
      )}
      {data.recordings_without_start_time > 0 && (
        <p role="note" className="rounded-2xl border border-border bg-muted/40 p-3 text-xs text-muted-foreground">
          {data.recordings_without_start_time} recording{data.recordings_without_start_time > 1 ? "s" : ""} of this stage {data.recordings_without_start_time > 1 ? "have" : "has"} no start time, so turns in {data.recordings_without_start_time > 1 ? "them" : "it"} can't be located automatically.
        </p>
      )}

      {rows.length === 0 ? (
        <p className="rounded-2xl border border-dashed border-border p-6 text-center text-sm text-muted-foreground">
          No one has taken a turn on this stage yet. Candidates appear here once you have pulled them up.
        </p>
      ) : (
        <>
          <div className="flex items-center justify-between gap-2">
            <h3 className="text-xs font-bold uppercase tracking-wider text-muted-foreground">Candidates</h3>
            <Button type="button" variant={compareMode ? "default" : "outline"} className="min-h-12 gap-2" aria-pressed={compareMode} onClick={() => { setCompareMode((v) => !v); setCompared([]); }}>
              <Columns2 className="h-4 w-4" aria-hidden /> Compare{compareMode ? ` (${compared.length}/${MAX_COMPARE})` : ""}
            </Button>
          </div>
          <CandidateList
            rows={rows}
            criteriaCount={data.criteria.length}
            selectedId={selected?.turn_id ?? null}
            onSelect={(t) => { setSelectedId(t); }}
            consentCollected={consentCollected}
            compareMode={compareMode}
            compared={compared}
            onToggleCompare={(t) => setCompared((c) => toggleCompare(c, t))}
            compareFull={compared.length >= MAX_COMPARE}
          />

          {compareMode ? (
            <ComparePanel rows={comparedRows} criteria={data.criteria} />
          ) : selected ? (
            <ReviewPanel
              row={selected}
              criteria={data.criteria}
              index={selectedIndex}
              count={rows.length}
              onPrev={() => setSelectedId(rows[Math.max(0, selectedIndex - 1)].turn_id)}
              onNext={() => setSelectedId(rows[Math.min(rows.length - 1, selectedIndex + 1)].turn_id)}
              onDecision={async (d: Decision) => done(await saveReview(selected.turn_id, d, null))}
              onScore={async (criterion, score) => done(await saveReview(selected.turn_id, null, { [String(criterion)]: score }))}
              onAddNote={async (at, body) => done(await addNote(selected.turn_id, at, body))}
              onDeleteNote={async (noteId) => done(await deleteNote(noteId))}
              onRelease={async (label) => done(await releaseResult(selected.turn_id, label))}
            />
          ) : null}
        </>
      )}

      <Collapsible className="rounded-2xl border border-border bg-card">
        <CollapsibleTrigger className="flex min-h-12 w-full items-center justify-between rounded-2xl px-4 text-left text-sm font-bold text-foreground focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring">
          Rubric ({data.criteria.length} criteria)
        </CollapsibleTrigger>
        <CollapsibleContent className="space-y-2 px-4 pb-4">
          <RubricEditor
            key={data.criteria.join("|")}
            criteria={data.criteria}
            locked={data.rubric_locked}
            onSave={async (c) => done(await setRubric(data.stage.id, c))}
          />
        </CollapsibleContent>
      </Collapsible>
    </>,
  );
}
