import { useCallback, useEffect, useRef, useState } from "react";
import { useQuery } from "@tanstack/react-query";
import { AlertCircle, ChevronLeft, ChevronRight, Clock, Trash2 } from "lucide-react";
import { KretopiaSpinner } from "@/components/brand/KretopiaLoader";
import { Button } from "@/components/ui/button";
import { Textarea } from "@/components/ui/textarea";
import { supabase } from "@/integrations/supabase/client";
import { extractInvokeError } from "@/lib/extractInvokeError";
import {
  DECISION_LABEL, candidateName, formatClock, parseClock, positionKnown, type AuditionRow, type Decision, type ReleaseLabel,
} from "@/lib/stageAudition";
import { ReleaseControl } from "@/components/circle/stageReview/ReleaseControl";
import { cn } from "@/lib/utils";

const DECISIONS: Decision[] = ["undecided", "shortlist", "pass"];

/** One short-lived signed link per recording, fetched through the same server check as every other replay (host only for stages). */
function useRecordingLink(transcriptId: string | null) {
  return useQuery({
    queryKey: ["stage-audition-link", transcriptId],
    enabled: !!transcriptId,
    staleTime: 4 * 60_000,
    retry: false,
    queryFn: async () => {
      const { data, error } = await supabase.functions.invoke("get-recording-link", { body: { transcript_id: transcriptId } });
      if (error) throw new Error((await extractInvokeError(error)) || "The recording may still be processing.");
      const link = (data as { download_link?: string } | null)?.download_link;
      if (!link) throw new Error("No recording link came back.");
      return link;
    },
  });
}

interface Props {
  row: AuditionRow;
  criteria: string[];
  index: number;
  count: number;
  onPrev: () => void;
  onNext: () => void;
  /** Each returns an error sentence, or null when the server confirmed the change. */
  onDecision: (decision: Decision) => Promise<string | null>;
  onScore: (criterion: number, score: number | null) => Promise<string | null>;
  onAddNote: (atSeconds: number, body: string) => Promise<string | null>;
  onDeleteNote: (noteId: string) => Promise<string | null>;
  onRelease: (label: ReleaseLabel | null) => Promise<string | null>;
}

/** The player, the rubric, the decision and the private notes for the candidate being reviewed. */
export function ReviewPanel({ row, criteria, index, count, onPrev, onNext, onDecision, onScore, onAddNote, onDeleteNote, onRelease }: Props) {
  const videoRef = useRef<HTMLVideoElement>(null);
  const link = useRecordingLink(row.transcript_id);
  const known = positionKnown(row);
  const [busy, setBusy] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [noteText, setNoteText] = useState("");
  const [notePos, setNotePos] = useState("0:00");

  const seek = useCallback((seconds: number) => {
    const v = videoRef.current;
    if (!v) return;
    v.currentTime = Math.max(0, seconds);
  }, []);

  // A new candidate: clear the form, and put the player at the start of their turn once it can seek (never autoplay).
  useEffect(() => {
    setNoteText("");
    setNotePos(formatClock(known && row.offset_seconds !== null ? row.offset_seconds : 0));
    setError(null);
    const v = videoRef.current;
    if (v && known && row.offset_seconds !== null && v.readyState >= 1) v.currentTime = row.offset_seconds;
  }, [row.turn_id, known, row.offset_seconds]);

  const run = async (key: string, task: () => Promise<string | null>) => {
    setBusy(key);
    setError(null);
    const message = await task();
    setBusy(null);
    if (message) setError(message);
    return message;
  };

  const useNow = () => setNotePos(formatClock(videoRef.current?.currentTime ?? 0));
  const parsed = parseClock(notePos);
  const canAdd = noteText.trim().length > 0 && parsed !== null && busy === null;

  return (
    <section aria-label={`Reviewing ${candidateName(row)}`} className="space-y-5 rounded-2xl border border-border bg-card p-4">
      <div className="flex items-center justify-between gap-2">
        <div className="min-w-0">
          <h3 className="truncate text-base font-bold text-foreground">{candidateName(row)}</h3>
          <p className="text-xs text-muted-foreground">
            Candidate {index + 1} of {count}
            {row.length_seconds ? ` · turn of ${formatClock(row.length_seconds)}` : ""}
          </p>
        </div>
        <div className="flex shrink-0 gap-1">
          <Button type="button" variant="outline" size="icon" className="h-12 w-12" onClick={onPrev} disabled={index === 0} aria-label="Previous candidate"><ChevronLeft className="h-5 w-5" /></Button>
          <Button type="button" variant="outline" size="icon" className="h-12 w-12" onClick={onNext} disabled={index >= count - 1} aria-label="Next candidate"><ChevronRight className="h-5 w-5" /></Button>
        </div>
      </div>

      {/* Player */}
      <div className="space-y-2">
        {!row.transcript_id ? (
          <p className="rounded-xl bg-muted/50 p-3 text-sm text-muted-foreground">
            No recording with a known start time covers this turn, so there is nothing to play here. Your rating and notes still save.
          </p>
        ) : link.isPending ? (
          <div className="flex h-24 items-center justify-center gap-2 rounded-xl bg-muted/50 text-sm text-muted-foreground"><KretopiaSpinner className="h-5 w-5" aria-hidden /> Loading recording…</div>
        ) : link.isError ? (
          <p role="alert" className="flex items-start gap-2 rounded-xl bg-destructive/10 p-3 text-sm text-destructive"><AlertCircle className="mt-0.5 h-4 w-4 shrink-0" aria-hidden />{(link.error as Error).message}</p>
        ) : (
          <video
            ref={videoRef}
            key={link.data}
            src={link.data}
            controls
            preload="metadata"
            className="aspect-video w-full rounded-xl bg-black"
            onLoadedMetadata={(e) => { if (known && row.offset_seconds !== null) e.currentTarget.currentTime = row.offset_seconds; }}
          />
        )}
        {row.transcript_id && (
          known && row.offset_seconds !== null ? (
            <Button type="button" variant="outline" className="min-h-12 w-full gap-2" onClick={() => seek(row.offset_seconds as number)} disabled={!link.data}>
              <Clock className="h-4 w-4" aria-hidden /> Jump to the start of this turn ({formatClock(row.offset_seconds)})
            </Button>
          ) : (
            <p className="text-xs text-muted-foreground">
              Where this turn starts in the recording isn't known (no turn was started for this person, or the recording has no start time), so the player is not moved. Find the turn by hand.
            </p>
          )
        )}
      </div>

      {error && <p role="alert" className="rounded-xl bg-destructive/10 p-3 text-sm text-destructive">{error}</p>}

      {/* Rubric */}
      <div className="space-y-3">
        <h4 className="text-xs font-bold uppercase tracking-wider text-muted-foreground">Rubric (1 low, 5 high)</h4>
        {criteria.map((label, i) => {
          const key = String(i + 1);
          const value = row.scores[key] ?? null;
          const gid = `crit-${row.turn_id}-${key}`;
          return (
            <div key={key} className="space-y-1.5">
              <div className="flex items-center justify-between gap-2">
                <p id={gid} className="text-sm font-semibold text-foreground">{label}</p>
                <Button type="button" variant="ghost" className="min-h-12 px-3 text-xs" disabled={value === null || busy !== null} onClick={() => run(`s${key}`, () => onScore(i + 1, null))}>
                  {value === null ? "Not rated" : "Clear"}
                </Button>
              </div>
              <div role="radiogroup" aria-labelledby={gid} className="grid grid-cols-5 gap-2">
                {[1, 2, 3, 4, 5].map((n) => (
                  <button
                    key={n}
                    type="button"
                    role="radio"
                    aria-checked={value === n}
                    aria-label={`${label}: ${n} of 5`}
                    disabled={busy !== null}
                    onClick={() => run(`s${key}`, () => onScore(i + 1, n))}
                    className={cn(
                      "min-h-12 rounded-xl border text-sm font-bold transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring disabled:opacity-60",
                      value === n ? "border-primary bg-primary text-primary-foreground" : "border-border bg-background text-foreground hover:bg-muted",
                    )}
                  >
                    {n}
                  </button>
                ))}
              </div>
            </div>
          );
        })}
      </div>

      {/* Decision */}
      <div className="space-y-2">
        <h4 id={`dec-${row.turn_id}`} className="text-xs font-bold uppercase tracking-wider text-muted-foreground">Your decision (private)</h4>
        <div role="radiogroup" aria-labelledby={`dec-${row.turn_id}`} className="grid grid-cols-3 gap-2">
          {DECISIONS.map((d) => (
            <button
              key={d}
              type="button"
              role="radio"
              aria-checked={row.decision === d}
              disabled={busy !== null}
              onClick={() => row.decision !== d && run("decision", () => onDecision(d))}
              className={cn(
                "min-h-12 rounded-xl border px-2 text-sm font-bold transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring disabled:opacity-60",
                row.decision === d ? "border-primary bg-primary text-primary-foreground" : "border-border bg-background text-foreground hover:bg-muted",
              )}
            >
              {DECISION_LABEL[d]}
            </button>
          ))}
        </div>
        <p className="text-xs text-muted-foreground">Only you see this. The candidate is told nothing unless you choose to share a result below, and nothing is sent or created.</p>
        <ReleaseControl row={row} onRelease={onRelease} />
      </div>

      {/* Notes */}
      <div className="space-y-3">
        <h4 className="text-xs font-bold uppercase tracking-wider text-muted-foreground">Private notes</h4>
        {row.notes.length === 0 ? (
          <p className="text-sm text-muted-foreground">No notes yet.</p>
        ) : (
          <ul className="space-y-2">
            {row.notes.map((n) => (
              <li key={n.id} className="flex items-start gap-2 rounded-xl bg-muted/40 p-2">
                <Button type="button" variant="outline" className="min-h-12 shrink-0 px-3 font-mono text-xs" onClick={() => seek(n.at_seconds)} disabled={!link.data} aria-label={`Go to ${formatClock(n.at_seconds)} in the recording`}>
                  {formatClock(n.at_seconds)}
                </Button>
                <p className="flex-1 whitespace-pre-wrap break-words pt-3 text-sm text-foreground">{n.body}</p>
                <Button type="button" variant="ghost" size="icon" className="h-12 w-12 shrink-0" disabled={busy !== null} onClick={() => run(`n${n.id}`, () => onDeleteNote(n.id))} aria-label="Delete this note"><Trash2 className="h-4 w-4" /></Button>
              </li>
            ))}
          </ul>
        )}
        <div className="space-y-2 rounded-xl border border-border p-3">
          <label htmlFor={`note-${row.turn_id}`} className="text-sm font-semibold text-foreground">Add a note</label>
          <Textarea id={`note-${row.turn_id}`} value={noteText} maxLength={500} rows={3} onChange={(e) => setNoteText(e.target.value)} placeholder="What you heard, at this moment" />
          <div className="flex flex-wrap items-center gap-2">
            <label htmlFor={`pos-${row.turn_id}`} className="text-xs text-muted-foreground">At</label>
            <input
              id={`pos-${row.turn_id}`}
              value={notePos}
              onChange={(e) => setNotePos(e.target.value)}
              inputMode="numeric"
              aria-invalid={parsed === null}
              className="h-12 w-24 rounded-xl border border-input bg-background px-3 font-mono text-sm text-foreground"
            />
            <Button type="button" variant="outline" className="min-h-12" onClick={useNow} disabled={!link.data}>Use player time</Button>
            <Button
              type="button"
              className="ml-auto min-h-12"
              disabled={!canAdd}
              onClick={async () => { const msg = await run("note", () => onAddNote(parsed as number, noteText.trim())); if (!msg) { setNoteText(""); } }}
            >
              {busy === "note" ? <KretopiaSpinner className="h-4 w-4" aria-hidden /> : "Save note"}
            </Button>
          </div>
          {parsed === null && <p className="text-xs text-destructive">Use minutes and seconds, like 1:23.</p>}
        </div>
      </div>
    </section>
  );
}
