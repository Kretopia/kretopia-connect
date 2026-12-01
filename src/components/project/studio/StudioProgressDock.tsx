import { useEffect, useState } from "react";
import { Check, ChevronUp, Lock, Pin, PinOff } from "lucide-react";

import { Button } from "@/components/ui/button";
import { Popover, PopoverContent, PopoverTrigger } from "@/components/ui/popover";
import {
  PROJECT_FLOW_STAGES,
  STUDIO_PHASES,
  stageToPhase,
  type ProjectFlow,
  type ProjectFlowStageId,
  type StudioPhaseId,
} from "@/hooks/useProjectFlow";
import { cn } from "@/lib/utils";

/** The logo's easing. */
const EASE = "cubic-bezier(0.2, 0.65, 0.3, 0.95)";

/** Make = Kickoff + Build, Deliver = Wrap + Complete: the two halves of the Studio's story. */
const HALF: Record<StudioPhaseId, "Make" | "Deliver"> = { kickoff: "Make", build: "Make", wrap: "Deliver", complete: "Deliver" };

const STATE_LABEL = { complete: "Done", current: "In progress", todo: "Not started" } as const;

/** True while a phone's on-screen keyboard is open (the visual viewport is much shorter than the layout one). */
function useKeyboardOpen(): boolean {
  const [open, setOpen] = useState(false);
  useEffect(() => {
    const vv = window.visualViewport;
    if (!vv) return;
    const check = () => setOpen(window.innerHeight - vv.height > 150);
    check();
    vv.addEventListener("resize", check);
    return () => vv.removeEventListener("resize", check);
  }, []);
  return open;
}

interface StudioProgressDockProps {
  flow: ProjectFlow;
  /** Open a tab, with the intent hint some tabs listen for (e.g. "add a kickoff brief"). */
  onGoToTab: (tab: string, intent?: string) => void;
  /** The explicit "I'm done with this phase" (the same handler the old Move-to dock used). */
  onValidateStep: () => void;
  onPinStage?: (stageId: ProjectFlowStageId | null) => void;
}

/**
 * Where the Studio is, as a discreet dock at the bottom of the room: one line collapsed (the step and its %), a track of four dots
 * expanded. Tapping a dot opens what is left in that step and one action. Everything is derived from the project's own data
 * (useProjectFlow): a step that has not been reached says "Not started", never a guess. It never advances a step by itself.
 */
export function StudioProgressDock({ flow, onGoToTab, onValidateStep, onPinStage }: StudioProgressDockProps) {
  const [expanded, setExpanded] = useState(false);
  const keyboard = useKeyboardOpen();
  if (keyboard) return null;

  const currentIdx = STUDIO_PHASES.findIndex((p) => p.id === flow.currentPhaseId);
  const current = STUDIO_PHASES[currentIdx];
  const next = STUDIO_PHASES[currentIdx + 1];
  const done = flow.currentPhaseId === "complete" && flow.phaseStatus.complete === "complete";
  const pct = Math.max(0, Math.min(100, flow.completionPct));

  return (
    <div
      role="region"
      aria-label="Studio progress"
      className={cn(
        "fixed z-30 rounded-2xl border border-border bg-card shadow-xl",
        "left-3 right-[5.25rem] bottom-[calc(4.9rem+env(safe-area-inset-bottom))] lg:left-1/2 lg:right-auto lg:bottom-4 lg:w-[26rem] lg:-translate-x-1/2",
      )}
    >
      <span aria-hidden className="pointer-events-none absolute inset-x-3 top-0 h-px" style={{ background: "linear-gradient(90deg, var(--k-g-1), var(--k-g-2), var(--k-g-3), var(--k-g-4))" }} />
      {/* The thin track: gradient fill to the current %, always visible. */}
      <div aria-hidden className="absolute inset-x-3 bottom-1 h-[3px] overflow-hidden rounded-full bg-muted">
        <div className="h-full rounded-full" style={{ width: `${Math.max(pct, 3)}%`, background: "linear-gradient(90deg, var(--k-g-1), var(--k-g-3), var(--k-g-4))", transition: `width 600ms ${EASE}` }} />
      </div>

      <button
        type="button"
        onClick={() => setExpanded((v) => !v)}
        aria-expanded={expanded}
        aria-controls="studio-progress-steps"
        className="flex h-11 w-full items-center gap-2 rounded-2xl px-3.5 pb-1 text-left focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[hsl(var(--energy)/0.6)]"
      >
        <span aria-hidden className="k-mc-node h-2 w-2 shrink-0 rounded-full bg-[hsl(var(--energy))]" />
        <span className="min-w-0 flex-1 truncate text-xs">
          <span className="font-mono text-[10px] font-bold uppercase tracking-[0.16em] text-muted-foreground">{done ? "Wrapped" : HALF[flow.currentPhaseId]}</span>
          <span className="mx-1.5 text-muted-foreground/60">·</span>
          <span className="font-semibold text-foreground">{current?.label}</span>
        </span>
        <span className="k-gradient-text shrink-0 text-sm font-extrabold tabular-nums">{pct}%</span>
        <ChevronUp className={cn("h-4 w-4 shrink-0 text-muted-foreground transition-transform duration-300", expanded ? "rotate-180" : "")} aria-hidden />
      </button>

      <div
        id="studio-progress-steps"
        hidden={!expanded}
        className="px-3 pb-4 pt-1"
      >
        <ol className="grid grid-cols-4 gap-1.5">
          {STUDIO_PHASES.map((phase) => {
            const status = flow.phaseStatus[phase.id];
            const stages = PROJECT_FLOW_STAGES.filter((s) => stageToPhase(s.id) === phase.id);
            const isCurrent = status === "current";
            const action =
              isCurrent
                ? { label: flow.nextStep.ctaLabel, run: () => onGoToTab(flow.nextStep.ctaTab, flow.nextStep.ctaIntent) }
                : status === "complete" && stages[0]
                  ? { label: `Open ${stages[0].short}`, run: () => onGoToTab(stages[0].tab) }
                  : null;
            return (
              <li key={phase.id} className="min-w-0">
                <Popover>
                  <PopoverTrigger asChild>
                    <button
                      type="button"
                      aria-current={isCurrent ? "step" : undefined}
                      aria-label={`${phase.label}: ${STATE_LABEL[status]}`}
                      className="group flex min-h-11 w-full flex-col items-center justify-center gap-1 rounded-xl px-1 py-1 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[hsl(var(--energy)/0.6)]"
                    >
                      <span
                        aria-hidden
                        className={cn(
                          "flex h-5 w-5 items-center justify-center rounded-full border text-[10px] transition-all",
                          status === "complete" && "border-transparent text-white",
                          isCurrent && "border-[hsl(var(--energy))] bg-[hsl(var(--energy)/0.18)] shadow-[0_0_12px_hsl(var(--energy)/0.7)]",
                          status === "todo" && "border-border bg-muted text-muted-foreground",
                        )}
                        style={status === "complete" ? { background: "linear-gradient(135deg, var(--k-g-1), var(--k-g-3))" } : undefined}
                      >
                        {status === "complete" ? <Check className="h-3 w-3" /> : status === "todo" ? <Lock className="h-2.5 w-2.5" /> : <span className="k-mc-node h-1.5 w-1.5 rounded-full bg-[hsl(var(--energy))]" />}
                      </span>
                      <span className={cn("truncate text-[10px] font-semibold", isCurrent ? "text-foreground" : "text-muted-foreground")}>{phase.label}</span>
                    </button>
                  </PopoverTrigger>
                  <PopoverContent side="top" align="center" className="w-64 space-y-3 p-3">
                    <div>
                      <p className="font-mono text-[10px] font-bold uppercase tracking-[0.16em] text-muted-foreground">{HALF[phase.id]} · {STATE_LABEL[status]}</p>
                      <p className="text-sm font-bold">{phase.label}</p>
                    </div>
                    <ul className="space-y-1.5 text-xs">
                      {stages.map((s) => {
                        const st = flow.stageStatus[s.id];
                        return (
                          <li key={s.id} className="flex items-center gap-2">
                            <span aria-hidden className={cn("h-1.5 w-1.5 shrink-0 rounded-full", st === "complete" ? "bg-[hsl(var(--energy))]" : st === "current" ? "bg-foreground" : "bg-border")} />
                            <span className={cn("min-w-0 flex-1 truncate", st === "todo" ? "text-muted-foreground" : "text-foreground")}>{s.label}</span>
                            <span className="shrink-0 text-[10px] text-muted-foreground">{STATE_LABEL[st]}</span>
                          </li>
                        );
                      })}
                    </ul>
                    {isCurrent ? <p className="text-xs leading-relaxed text-muted-foreground">{flow.nextStep.description}</p> : null}
                    {status === "todo" ? <p className="text-xs text-muted-foreground">Not started. It opens once the earlier steps are done.</p> : null}
                    {action ? <Button type="button" size="sm" className="h-10 w-full" onClick={action.run}>{action.label}</Button> : null}
                    {isCurrent && next && flow.canAdvance ? (
                      <Button type="button" size="sm" variant="outline" className="h-10 w-full" onClick={onValidateStep}>Move to {next.label}</Button>
                    ) : null}
                  </PopoverContent>
                </Popover>
              </li>
            );
          })}
        </ol>
        {onPinStage ? (
          <div className="mt-1 flex justify-end">
            <button
              type="button"
              onClick={() => onPinStage(flow.isPinned ? null : flow.currentStageId)}
              className="inline-flex min-h-8 items-center gap-1 rounded-md px-1.5 text-[10px] font-medium text-muted-foreground transition-colors hover:text-foreground focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[hsl(var(--energy)/0.6)]"
              title={flow.isPinned ? "Let Studio auto-detect the step" : "Pin this step so it doesn't auto-advance"}
            >
              {flow.isPinned ? <PinOff className="h-3 w-3" /> : <Pin className="h-3 w-3" />}
              {flow.isPinned ? "Pinned" : "Pin this step"}
            </button>
          </div>
        ) : null}
      </div>
    </div>
  );
}

export default StudioProgressDock;
