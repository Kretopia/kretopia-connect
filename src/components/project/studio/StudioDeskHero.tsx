import { useState, type ReactNode } from "react";
import { Calendar, Pencil } from "lucide-react";
import { format } from "date-fns";

import { KretoScene } from "@/components/brand/KretoScene";
import { KretoMark } from "@/components/brand/KretoMark";
import { ProjectClientChip } from "@/components/clients/ProjectClientChip";
import { supabase } from "@/integrations/supabase/client";
import { useToast } from "@/hooks/use-toast";
import { cn } from "@/lib/utils";
import { StudioTimer } from "./StudioTimer";

interface StudioDeskHeroProps {
  project: {
    id: string;
    title: string;
    client_name?: string | null;
    client_id?: string | null;
    deadline?: string | null;
    status?: string | null;
  };
  clientDisplayName?: string | null;
  isOwner: boolean;
  currentUserId?: string;
  onUpdated: () => void;
  /** The quick start, drawn inside the same component while the project is empty. */
  children?: ReactNode;
}

const STATUS: Record<string, { label: string; tone: string; dot: string }> = {
  active: { label: "In progress", tone: "border-[hsl(var(--energy)/0.4)] bg-[hsl(var(--energy)/0.12)] text-foreground", dot: "bg-[hsl(var(--energy))]" },
  planning: { label: "Planning", tone: "border-border bg-muted/50 text-muted-foreground", dot: "bg-muted-foreground" },
  wrapping: { label: "Wrapping up", tone: "border-primary/30 bg-primary/10 text-foreground", dot: "bg-primary" },
  completed: { label: "Delivered", tone: "border-border bg-secondary text-secondary-foreground", dot: "bg-success" },
};

/**
 * The one Kretopia component that opens a Studio room, in the same anatomy as a Today card: a Kreto scene signed Kretopia, the eyebrow, the
 * project's name (the page's one h1, editable by the owner), its status, client, deadline and timer, and, while the project is empty,
 * the quick start. Nothing here repeats the bar above it (people, calls and the view switch live there).
 */
export function StudioDeskHero({ project, clientDisplayName, isOwner, currentUserId, onUpdated, children }: StudioDeskHeroProps) {
  const { toast } = useToast();
  const [editing, setEditing] = useState(false);
  const [draft, setDraft] = useState(project.title);
  const status = STATUS[project.status ?? "active"] ?? STATUS.active;
  const parsedDue = project.deadline ? new Date(project.deadline) : null;
  const due = parsedDue && !Number.isNaN(parsedDue.getTime()) ? parsedDue : null;
  const clientName = clientDisplayName ?? project.client_name;

  const saveTitle = async () => {
    const next = draft.trim();
    if (!next || next === project.title) {
      setEditing(false);
      setDraft(project.title);
      return;
    }
    const { error } = await supabase.from("projects").update({ title: next } as never).eq("id", project.id);
    if (error) {
      toast({ title: "Couldn't save", description: error.message, variant: "destructive" });
      return;
    }
    onUpdated();
    setEditing(false);
  };

  return (
    <section aria-label="Studio room" className="relative isolate overflow-hidden rounded-2xl border-[1.5px] border-border bg-card">
      <div className="grid min-w-0 sm:grid-cols-[minmax(0,1fr)_minmax(0,24rem)]">
        {/* Kreto's scene: on top on a phone, on the right from tablet up, melting into the card. */}
        <div className="relative h-28 sm:order-2 sm:h-auto sm:min-h-[11rem]">
          <KretoScene scene="studio" className="h-full w-full" />
          <span aria-hidden className="pointer-events-none absolute inset-x-0 bottom-0 h-10 bg-gradient-to-t from-card to-transparent sm:hidden" />
          <span aria-hidden className="pointer-events-none absolute inset-y-0 left-0 hidden w-1/3 bg-gradient-to-r from-card to-transparent sm:block" />
        </div>
        <div className="min-w-0 space-y-3 p-4 sm:order-1 sm:p-5">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <p className="inline-flex items-center gap-2 font-mono text-[10px] font-bold uppercase tracking-[0.18em] text-muted-foreground">
              <KretoMark variant="compact" size="xs" />
              <span className="text-foreground">Kretopia</span>
              <span aria-hidden className="h-3 w-px bg-border" />
              Studio room
            </p>
            <span className={cn("inline-flex items-center gap-1.5 rounded-full border px-2.5 py-1 text-[10px] font-semibold uppercase tracking-wider", status.tone)}>
              <span className={cn("h-1.5 w-1.5 rounded-full", status.dot)} />
              {status.label}
            </span>
          </div>

          {editing ? (
            <input
              autoFocus
              aria-label="Project name"
              value={draft}
              onChange={(e) => setDraft(e.target.value)}
              onBlur={saveTitle}
              onKeyDown={(e) => {
                if (e.key === "Enter") void saveTitle();
                if (e.key === "Escape") {
                  setEditing(false);
                  setDraft(project.title);
                }
              }}
              className="w-full border-b-2 border-[hsl(var(--energy))] bg-transparent pb-1 text-2xl font-black tracking-[-0.02em] outline-none sm:text-3xl"
            />
          ) : (
            <button type="button" disabled={!isOwner} onClick={() => isOwner && setEditing(true)} className="group flex min-h-11 w-full items-start gap-2 text-left disabled:cursor-default" aria-label={isOwner ? `Rename ${project.title}` : undefined}>
              <h1 className="break-words text-2xl font-black leading-tight tracking-[-0.02em] sm:text-3xl">{project.title}</h1>
              {isOwner ? <Pencil className="mt-2 h-3.5 w-3.5 shrink-0 text-muted-foreground/60 opacity-60 group-hover:opacity-100" aria-hidden /> : null}
            </button>
          )}

          <div className="flex flex-wrap items-center gap-x-3 gap-y-2">
            {isOwner ? (
              <ProjectClientChip projectId={project.id} currentClientId={project.client_id} fallbackName={clientName} />
            ) : clientName ? (
              <span className="truncate text-sm text-muted-foreground">For <span className="font-semibold text-foreground">{clientName}</span></span>
            ) : null}
            {due ? (
              <span className="inline-flex items-center gap-1 text-sm text-muted-foreground"><Calendar className="h-3.5 w-3.5" aria-hidden />{format(due, "MMM d, yyyy")}</span>
            ) : null}
            <div className="ml-auto"><StudioTimer projectId={project.id} userId={currentUserId} isOwner={isOwner} /></div>
          </div>
        </div>
      </div>
      {children ? <div className="border-t border-border p-4 sm:p-5">{children}</div> : null}
    </section>
  );
}

export default StudioDeskHero;
