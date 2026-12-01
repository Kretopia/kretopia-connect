import { Link } from "react-router-dom";
import { CalendarDays, FileText, Flag, Handshake, ListChecks, Users } from "lucide-react";
import { format } from "date-fns";

import { cn } from "@/lib/utils";

interface StudioSnapshotViewProps {
  project: { title: string; description: string | null; status: string | null; created_at?: string | null; deadline?: string | null };
  tasks: Array<{ id: string; status: string | null }>;
  files: Array<{ id: string; file_name?: string | null; file_type?: string | null; created_at?: string | null }>;
  milestones: Array<{ id: string; title: string; status: string | null; due_date: string | null }>;
  collaborators: Array<{ id: string; full_name: string; role: string | null }>;
}

const day = (iso?: string | null) => {
  if (!iso) return null;
  const d = new Date(iso);
  return Number.isNaN(d.getTime()) ? null : format(d, "d MMM yyyy");
};

/** What the Studio itself records about a milestone: its stored status, in plain words. A "paid" mark is the owner's own note, never a confirmed payment. */
const milestoneWord = (status: string | null) =>
  status === "paid" ? "Marked paid in Studio" : status === "completed" || status === "done" ? "Done" : status === "in_progress" ? "In progress" : "Open";

function Block({ Icon, title, tag, children }: { Icon: typeof FileText; title: string; tag: string; children: React.ReactNode }) {
  return (
    <section aria-label={title} className="rounded-2xl border border-border bg-card p-4 sm:p-5">
      <header className="mb-3 flex items-center justify-between gap-3">
        <h3 className="flex items-center gap-2 text-sm font-bold text-foreground"><Icon className="h-4 w-4 text-muted-foreground" aria-hidden />{title}</h3>
        <span className="shrink-0 rounded-full border border-border px-2 py-0.5 font-mono text-[10px] uppercase tracking-[0.12em] text-muted-foreground">{tag}</span>
      </header>
      {children}
    </section>
  );
}

const Empty = ({ children }: { children: React.ReactNode }) => <p className="text-sm text-muted-foreground">{children}</p>;

/**
 * A read-only picture of the project for a reviewer: what was agreed, how far it is, what was delivered and by whom. Everything is what
 * the Studio already records; nothing is computed into a claim. Labels say whose word it is: written in the Studio ("Self-declared"),
 * or "Not confirmed" where no one outside has confirmed it. File CONTENT is never shown, only names and types. No financial figure
 * appears here, and no state is shown as verified, because none of it is.
 */
export default function StudioSnapshotView({ project, tasks, files, milestones, collaborators }: StudioSnapshotViewProps) {
  const done = tasks.filter((t) => t.status === "done").length;
  const start = day(project.created_at);
  const end = day(project.deadline);
  return (
    <div className="mx-auto w-full max-w-5xl space-y-3">
      <header className="px-1">
        <p className="font-mono text-[10px] font-bold uppercase tracking-[0.2em] text-muted-foreground">Project snapshot · read-only</p>
        <h2 className="mt-1 text-xl font-black tracking-tight text-foreground">{project.title}</h2>
        <p className="mt-1 text-xs text-muted-foreground">As recorded in this Studio. Nothing on this page has been confirmed by anyone outside the project.</p>
      </header>

      <Block Icon={FileText} title="Brief and scope" tag="Self-declared">
        {project.description ? <p className="whitespace-pre-line text-sm leading-relaxed text-foreground">{project.description}</p> : <Empty>No brief has been written yet.</Empty>}
      </Block>

      <Block Icon={CalendarDays} title="Timeline" tag="Self-declared">
        <dl className="grid grid-cols-3 gap-3 text-sm">
          <div><dt className="text-xs text-muted-foreground">Status</dt><dd className="font-semibold capitalize text-foreground">{(project.status || "active").replace("_", " ")}</dd></div>
          <div><dt className="text-xs text-muted-foreground">Started</dt><dd className="font-semibold text-foreground">{start ?? "Not set"}</dd></div>
          <div><dt className="text-xs text-muted-foreground">Due</dt><dd className="font-semibold text-foreground">{end ?? "Not set"}</dd></div>
        </dl>
      </Block>

      <Block Icon={Flag} title="Milestones" tag="Self-declared">
        {milestones.length === 0 ? <Empty>No milestones yet.</Empty> : (
          <ul className="divide-y divide-border/60">
            {milestones.map((m) => (
              <li key={m.id} className="flex items-center justify-between gap-3 py-2 text-sm">
                <span className="min-w-0 flex-1 break-words text-foreground">{m.title}</span>
                <span className="shrink-0 text-xs text-muted-foreground">{day(m.due_date) ? `${day(m.due_date)} · ` : ""}{milestoneWord(m.status)}</span>
              </li>
            ))}
          </ul>
        )}
      </Block>

      <Block Icon={ListChecks} title="Work" tag="Self-declared">
        <p className="text-sm text-foreground"><span className="font-semibold tabular-nums">{done}</span> of <span className="font-semibold tabular-nums">{tasks.length}</span> tasks marked done · <span className="font-semibold tabular-nums">{files.length}</span> file{files.length === 1 ? "" : "s"} uploaded</p>
        {files.length > 0 ? (
          <ul className="mt-3 divide-y divide-border/60">
            {files.slice(0, 12).map((f) => (
              <li key={f.id} className="flex items-center justify-between gap-3 py-2 text-sm">
                <span className="min-w-0 flex-1 break-words text-foreground">{f.file_name || "Untitled file"}</span>
                <span className="shrink-0 text-xs text-muted-foreground">{[f.file_type, day(f.created_at)].filter(Boolean).join(" · ")}</span>
              </li>
            ))}
          </ul>
        ) : null}
        {files.length > 12 ? <p className="mt-2 text-xs text-muted-foreground">and {files.length - 12} more. Only names and types are listed, never the files themselves.</p> : null}
      </Block>

      <Block Icon={Users} title="Team and roles" tag="Self-declared">
        {collaborators.length === 0 ? <Empty>No one else has joined yet.</Empty> : (
          <ul className="grid gap-2 sm:grid-cols-2">
            {collaborators.map((c) => (
              <li key={c.id} className="flex items-center justify-between gap-3 rounded-xl border border-border px-3 py-2 text-sm">
                <span className="min-w-0 truncate font-medium text-foreground">{c.full_name}</span>
                <span className="shrink-0 text-xs capitalize text-muted-foreground">{c.role || "member"}</span>
              </li>
            ))}
          </ul>
        )}
      </Block>

      <Block Icon={Handshake} title="Credits" tag="Not confirmed">
        <p className="text-sm text-muted-foreground">A credit on a Passport is confirmed only when someone who worked on the project co-signs it.</p>
        <Link to="/credits" className={cn("mt-3 inline-flex min-h-11 items-center rounded-full border border-border bg-card px-4 text-[13px] font-semibold text-foreground transition-colors hover:border-foreground/40 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[hsl(var(--energy)/0.6)]")}>
          Request a Co-Sign
        </Link>
      </Block>
    </div>
  );
}
