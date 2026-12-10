import { useEffect, useState } from "react";
import { format } from "date-fns";
import { AlertCircle, BarChart3, Radio } from "lucide-react";
import { supabase } from "@/integrations/supabase/client";
import { useAuth } from "@/hooks/useAuth";
import { Card } from "@/components/ui/card";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { KretopiaLoader, KretopiaSpinner } from "@/components/brand/KretopiaLoader";
import {
  describeStageRecording, formatWatchTime, parseAttendanceStats,
  type AttendanceStatsResult, type StageRecordingOutcome,
} from "@/lib/liveReadiness";

interface EndedStage { id: string; title: string; created_at: string; ended_at: string | null }
interface Loaded { stages: EndedStage[]; recorded: Set<string>; recordingsFailed: boolean }

const OUTCOME_CLASS: Record<StageRecordingOutcome, string> = {
  ready: "bg-[hsl(var(--success)/0.15)] text-[hsl(var(--success))]",
  processing: "bg-secondary text-secondary-foreground",
  missing: "bg-destructive/15 text-destructive",
  unknown: "bg-secondary text-secondary-foreground",
};

/** The host's own past live stages: was it recorded, and who came. Numbers are aggregates; unknown is never shown as zero. */
export function StageReports() {
  const { user } = useAuth();
  const [data, setData] = useState<Loaded | null>(null);
  const [error, setError] = useState<string | null>(null);

  const load = async () => {
    if (!user) return;
    setError(null);
    const { data: rows, error: e } = await supabase
      .from("sound_stages")
      .select("id, title, created_at, ended_at")
      .eq("host_user_id", user.id)
      .eq("is_live", false)
      .not("ended_at", "is", null)
      .order("ended_at", { ascending: false })
      .limit(10);
    if (e) { setError(e.message || "Couldn't load your stages"); return; }
    const stages = (rows as EndedStage[] | null) ?? [];
    let recorded = new Set<string>();
    let recordingsFailed = false;
    if (stages.length) {
      const { data: recs, error: re } = await supabase
        .from("call_transcripts")
        .select("call_id")
        .eq("call_kind", "sound_stage")
        .in("call_id", stages.map((s) => s.id))
        .not("recording_id", "is", null);
      if (re) recordingsFailed = true;
      else recorded = new Set(((recs as { call_id: string }[] | null) ?? []).map((r) => r.call_id));
    }
    setData({ stages, recorded, recordingsFailed });
  };

  // eslint-disable-next-line react-hooks/exhaustive-deps
  useEffect(() => { void load(); }, [user?.id]);

  if (!user) return null;
  if (error) {
    return (
      <Card role="alert" className="p-4 rounded-2xl shadow-none border-destructive/40 flex items-start gap-3">
        <AlertCircle className="h-5 w-5 text-destructive shrink-0 mt-0.5" aria-hidden />
        <div className="min-w-0">
          <p className="text-sm font-semibold">Couldn't load your live stages</p>
          <p className="text-xs text-muted-foreground">This is a loading problem, not an empty list.</p>
          <Button size="sm" variant="outline" className="mt-2" onClick={() => void load()}>Try again</Button>
        </div>
      </Card>
    );
  }
  if (!data) return <KretopiaLoader size="sm" label="Loading your live stages" className="py-6" />;
  if (data.stages.length === 0) return null;

  return (
    <section aria-labelledby="stage-reports-title" className="space-y-3">
      <div>
        <h2 id="stage-reports-title" className="text-sm font-bold flex items-center gap-1.5"><Radio className="h-4 w-4" aria-hidden /> Your live stages</h2>
        <p className="text-xs text-muted-foreground">Whether each stage was recorded, and how many people joined. Only you can see this.</p>
      </div>
      {data.stages.map((s) => (
        <StageReportCard key={s.id} stage={s} recordedRows={data.recorded.has(s.id) ? 1 : 0} recordingsFailed={data.recordingsFailed} />
      ))}
    </section>
  );
}

function StageReportCard({ stage, recordedRows, recordingsFailed }: { stage: EndedStage; recordedRows: number; recordingsFailed: boolean }) {
  const [stats, setStats] = useState<AttendanceStatsResult | "loading">("loading");
  useEffect(() => {
    let cancelled = false;
    void (async () => {
      const client = supabase as unknown as { rpc: (fn: string, args: Record<string, unknown>) => Promise<{ data: unknown; error: { code?: string; message?: string } | null }> };
      try {
        const { data, error } = await client.rpc("stage_host_stats", { p_stage_id: stage.id });
        if (!cancelled) setStats(parseAttendanceStats(data, error));
      } catch (e) {
        if (!cancelled) setStats({ kind: "unavailable", reason: e instanceof Error ? e.message : "Could not load the numbers." });
      }
    })();
    return () => { cancelled = true; };
  }, [stage.id]);

  const rec = describeStageRecording({ endedAt: stage.ended_at, recordingRows: recordedRows, loadFailed: recordingsFailed });
  const minutes = stage.ended_at ? Math.max(0, Math.round((Date.parse(stage.ended_at) - Date.parse(stage.created_at)) / 60000)) : null;

  return (
    <Card className="p-4 rounded-2xl shadow-none border-border/60 space-y-3">
      <div className="flex items-start justify-between gap-2">
        <div className="min-w-0">
          <p className="text-sm font-semibold truncate">{stage.title}</p>
          <p className="text-xs text-muted-foreground">
            {stage.ended_at ? format(new Date(stage.ended_at), "PP p") : ""}{minutes !== null ? ` · ${formatWatchTime(minutes * 60)} on air` : ""}
          </p>
        </div>
        <Badge className={`h-5 px-2 text-[10px] border-0 shrink-0 ${OUTCOME_CLASS[rec.outcome]}`}>{rec.label}</Badge>
      </div>
      <p className="text-xs text-muted-foreground">{rec.detail}</p>

      <div className="rounded-xl bg-muted/40 p-3">
        <p className="mb-1.5 flex items-center gap-1.5 text-[11px] font-bold uppercase tracking-wide text-muted-foreground"><BarChart3 className="h-3.5 w-3.5" aria-hidden /> Attendance</p>
        {stats === "loading" ? (
          <KretopiaSpinner className="h-4 w-4" />
        ) : stats.kind === "ok" ? (
          <>
            <dl className="grid grid-cols-2 gap-x-4 gap-y-2 sm:grid-cols-4">
              <Stat label="Joins" value={stats.stats.total_joins} />
              <Stat label="Different people" value={stats.stats.unique_viewers} />
              <Stat label="Most at once" value={stats.stats.peak_concurrent} />
              <Stat label="Average time" value={formatWatchTime(stats.stats.avg_watch_seconds)} />
            </dl>
            <p className="mt-2 text-[11px] text-muted-foreground">Signed-in people only. Guests without an account are not counted, so the real audience can be larger.</p>
          </>
        ) : stats.kind === "not_tracked" ? (
          <p className="text-xs text-muted-foreground">Not available for this stage: attendance was not being recorded when it ran. This is not zero.</p>
        ) : (
          <p className="text-xs text-muted-foreground">Couldn't load the numbers ({stats.reason}). This is not zero.</p>
        )}
      </div>
    </Card>
  );
}

function Stat({ label, value }: { label: string; value: number | string }) {
  return (
    <div>
      <dt className="text-[10px] uppercase tracking-wide text-muted-foreground">{label}</dt>
      <dd className="text-lg font-black k-gradient-text tabular-nums">{value}</dd>
    </div>
  );
}
