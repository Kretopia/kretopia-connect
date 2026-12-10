import { AlertTriangle, CheckCircle2, Circle, HelpCircle, Info, XCircle } from "lucide-react";
import { cn } from "@/lib/utils";
import type { CheckStatus, PreflightItem } from "@/lib/liveReadiness";

const ICON: Record<CheckStatus, typeof CheckCircle2> = {
  ok: CheckCircle2,
  warn: AlertTriangle,
  fail: XCircle,
  unknown: HelpCircle,
  info: Info,
};
const TONE: Record<CheckStatus, string> = {
  ok: "text-[hsl(var(--success))]",
  warn: "text-[hsl(var(--signal-amber))]",
  fail: "text-destructive",
  unknown: "text-muted-foreground",
  info: "text-muted-foreground",
};
const WORD: Record<CheckStatus, string> = { ok: "Ready", warn: "Check", fail: "Problem", unknown: "Not yet", info: "Note" };

/** Host-only list shown during the mic check: what is ready, what needs attention, what is simply not known yet. */
export function LivePreflightPanel({ items, className }: { items: PreflightItem[]; className?: string }) {
  return (
    <section aria-label="Before you go live" className={cn("w-full max-w-sm rounded-2xl border border-border bg-card/60 p-3 text-left", className)}>
      <h3 className="mb-2 text-[11px] font-black uppercase tracking-[0.14em] text-muted-foreground">Before you go live</h3>
      <ul className="space-y-2">
        {items.map((it) => {
          const Icon = ICON[it.status];
          return (
            <li key={it.id} className="flex items-start gap-2.5" data-status={it.status}>
              <Icon className={cn("mt-0.5 h-4 w-4 shrink-0", TONE[it.status])} aria-hidden />
              <div className="min-w-0">
                <p className="text-xs font-semibold leading-tight">
                  {it.label} <span className={cn("ml-1 text-[10px] font-bold uppercase tracking-wide", TONE[it.status])}>{WORD[it.status]}</span>
                </p>
                <p className="text-[11px] leading-snug text-muted-foreground">{it.detail}</p>
              </div>
            </li>
          );
        })}
      </ul>
    </section>
  );
}

/** Persistent host banner while the room is live and nothing is being recorded, or the recording failed. */
export function RecordingStatusBanner({ phase, error }: { phase: "off" | "requested" | "recording" | "stopping" | "failed"; error: string | null }) {
  if (phase === "recording" || phase === "stopping") return null;
  const failed = phase === "failed";
  return (
    <div
      role={failed ? "alert" : "status"}
      className={cn(
        "flex items-start gap-2 rounded-xl border px-3 py-2",
        failed ? "border-destructive/50 bg-destructive/10" : "border-[hsl(var(--signal-amber))]/40 bg-[hsl(var(--signal-amber))]/10",
      )}
    >
      <Circle className={cn("mt-0.5 h-3 w-3 shrink-0", failed ? "fill-destructive text-destructive" : "text-[hsl(var(--signal-amber))]")} aria-hidden />
      <div className="min-w-0">
        <p className="text-[11px] font-semibold leading-tight">
          {failed ? "Recording failed" : phase === "requested" ? "Starting the recording…" : "Not recording"}
        </p>
        <p className="text-[10px] leading-snug text-muted-foreground">
          {failed
            ? `${error ?? "The recording service reported an error."} Nothing is being saved. Press Record to try again.`
            : phase === "requested"
              ? "Waiting for the recording service to confirm. Recording is on only when the red REC badge shows."
              : "This stage is live but nothing is being saved. Press Record, then wait for the red REC badge."}
        </p>
      </div>
    </div>
  );
}
