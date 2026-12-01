import { ArrowRight, FileText, ListChecks, Sparkles, UserPlus } from "lucide-react";

import { cn } from "@/lib/utils";

interface StudioQuickStartProps {
  projectId: string;
  onGoToTab: (tab: string) => void;
}

const STEPS = [
  { n: 1, tab: "brief", Icon: FileText, title: "Describe it", body: "Goal and scope, in a sentence or two." },
  { n: 2, tab: "crew", Icon: UserPlus, title: "Invite your crew", body: "People, a client, or a free project-only guest link." },
  { n: 3, tab: "tasks", Icon: ListChecks, title: "Add the first task", body: "Something small with a name on it." },
] as const;

/**
 * Shown only on an empty project: three taps to a started project, each one the existing place to do it. Kreto's suggestion only opens
 * his chat with a request to DRAFT a setup: nothing is created or sent until the person approves it.
 */
export function StudioQuickStart({ projectId, onGoToTab }: StudioQuickStartProps) {
  const askKreto = () =>
    window.dispatchEvent(
      new CustomEvent("thrive-copilot:open", {
        detail: {
          projectId,
          prompt: "Set this project up for me: draft a short brief, suggest the crew roles it needs and a few first tasks. Draft only: I will review and approve each one before anything is created.",
        },
      }),
    );
  return (
    <section aria-label="Quick start" className="relative overflow-hidden rounded-2xl border border-border bg-card p-4 sm:p-5">
      <span aria-hidden className="pointer-events-none absolute inset-x-0 top-0 h-px" style={{ background: "linear-gradient(90deg, var(--k-g-1), var(--k-g-2) 35%, var(--k-g-3) 65%, var(--k-g-4))" }} />
      <p className="font-mono text-[10px] font-bold uppercase tracking-[0.2em] text-muted-foreground">Quick start · three taps</p>
      <h2 className="mt-1 text-lg font-black tracking-tight"><span className="text-foreground">Start this project</span> <span className="k-gradient-text">in a minute</span></h2>
      <ol className="mt-3 grid grid-cols-3 gap-2">
        {STEPS.map(({ n, tab, Icon, title, body }) => (
          <li key={n} className="min-w-0">
            <button
              type="button"
              onClick={() => onGoToTab(tab)}
              className={cn("group flex min-h-[4.5rem] w-full flex-col items-start gap-2 rounded-xl border border-border bg-background/60 p-2.5 text-left sm:flex-row sm:gap-3 sm:p-3 transition-colors hover:border-[hsl(var(--energy)/0.55)] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[hsl(var(--energy)/0.6)]")}
            >
              <span className="flex h-9 w-9 shrink-0 items-center justify-center rounded-lg text-white" style={{ background: "linear-gradient(135deg, var(--k-g-1), var(--k-g-3))" }}>
                <Icon className="h-4 w-4" aria-hidden />
              </span>
              <span className="min-w-0 flex-1">
                <span className="flex items-center gap-1 text-[13px] font-semibold leading-tight text-foreground sm:text-sm"><span className="text-muted-foreground">{n}.</span> {title}<ArrowRight className="ml-auto hidden h-3.5 w-3.5 shrink-0 text-muted-foreground transition-transform group-hover:translate-x-0.5 sm:block" aria-hidden /></span>
                <span className="mt-0.5 hidden text-xs leading-snug text-muted-foreground sm:block">{body}</span>
              </span>
            </button>
          </li>
        ))}
      </ol>
      <button
        type="button"
        onClick={askKreto}
        className="mt-3 inline-flex min-h-11 items-center gap-2 rounded-full border border-[hsl(var(--energy)/0.5)] bg-[hsl(var(--energy)/0.1)] px-4 text-[13px] font-semibold text-foreground transition-colors hover:bg-[hsl(var(--energy)/0.2)] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[hsl(var(--energy)/0.6)]"
      >
        <Sparkles className="h-4 w-4" aria-hidden />Kreto, set this up for me
        <span className="text-[11px] font-normal text-muted-foreground">Drafts only. You approve.</span>
      </button>
    </section>
  );
}

export default StudioQuickStart;
