import { useState } from "react";
import { useMutation, useQuery } from "@tanstack/react-query";
import { toast } from "sonner";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { KretopiaLoader, KretopiaSpinner } from "@/components/brand/KretopiaLoader";
import { STATUS_LABEL } from "@/components/booking/BookingSummaryCard";
import { PaymentsSection } from "@/components/booking/studio/PaymentsSection";
import { QuoteComposer } from "@/components/booking/studio/QuoteComposer";
import { formatClock, formatDayLong, zoneLabel } from "@/lib/booking/bookingTime";
import { fetchProject, ownerRpc, type StudioProject, type StudioSession } from "@/lib/booking/bookingStudioApi";

const NEXT: Record<string, Array<{ to: string; label: string; tone?: "destructive" }>> = {
  REQUESTED: [{ to: "DECLINED", label: "Decline", tone: "destructive" }],
  QUOTED: [{ to: "CANCELLED", label: "Withdraw quote", tone: "destructive" }],
  ACCEPTED: [{ to: "CANCELLED", label: "Cancel booking", tone: "destructive" }],
  DEPOSIT_DUE: [{ to: "CANCELLED", label: "Cancel booking", tone: "destructive" }],
  CONFIRMED: [{ to: "IN_PROGRESS", label: "Start the work" }, { to: "CANCELLED", label: "Cancel booking", tone: "destructive" }],
  IN_PROGRESS: [{ to: "DELIVERED", label: "Mark delivered" }],
  DELIVERED: [{ to: "CLOSED", label: "Close the booking" }],
};

function SessionRow({ ownerId, session, onChanged }: { ownerId: string; session: StudioSession; onChanged: () => void }) {
  const [reason, setReason] = useState("");
  const [cancelling, setCancelling] = useState(false);
  const run = useMutation({
    mutationFn: async (action: "confirm" | "attended" | "no_show" | "cancel") => {
      if (action === "confirm") await ownerRpc("booking_confirm_booking", { p_owner: ownerId, p_session: session.id });
      else if (action === "cancel") { if (!reason.trim()) throw new Error("Add a short reason."); await ownerRpc("booking_cancel_session", { p_owner: ownerId, p_session: session.id, p_reason: reason.trim(), p_actor: "owner" }); }
      else await ownerRpc("booking_complete_session", { p_owner: ownerId, p_session: session.id, p_outcome: action === "attended" ? "ATTENDED" : "NO_SHOW" });
    },
    onSuccess: () => { setCancelling(false); onChanged(); },
    onError: (e) => toast.error(e instanceof Error ? e.message : "Something went wrong. Please try again."),
  });
  const ended = Date.parse(session.end_at) <= Date.now();
  return (
    <li className="space-y-2 rounded-md border border-border p-3">
      <div className="flex items-start justify-between gap-2"><p className="text-sm"><span className="font-medium text-foreground">{formatDayLong(session.start_at, session.time_zone)}, {formatClock(session.start_at, session.time_zone)}</span> <span className="text-muted-foreground">{zoneLabel(session.start_at, session.time_zone)}</span></p><Badge variant="outline">{session.status === "HELD" ? "Held" : session.status === "CONFIRMED" ? "Confirmed" : session.status.replace("_", " ").toLowerCase()}</Badge></div>
      <div className="flex flex-wrap gap-2">
        {session.status === "HELD" && <Button type="button" variant="hero" size="sm" className="min-h-11" disabled={run.isPending} onClick={() => run.mutate("confirm")}>Confirm this booking</Button>}
        {session.status === "CONFIRMED" && ended && <><Button type="button" variant="outline" size="sm" className="min-h-11" disabled={run.isPending} onClick={() => run.mutate("attended")}>Client came</Button><Button type="button" variant="outline" size="sm" className="min-h-11" disabled={run.isPending} onClick={() => run.mutate("no_show")}>No-show</Button></>}
        {(session.status === "HELD" || session.status === "CONFIRMED") && !cancelling && <Button type="button" variant="ghost" size="sm" className="min-h-11" onClick={() => setCancelling(true)}>Cancel this time</Button>}
      </div>
      {cancelling && <div className="flex flex-wrap gap-2"><Input aria-label="Reason for cancelling" className="h-11 flex-1" maxLength={300} value={reason} onChange={(e) => setReason(e.target.value)} placeholder="Reason" /><Button type="button" variant="destructive" className="min-h-11" disabled={run.isPending} onClick={() => run.mutate("cancel")}>Cancel it</Button></div>}
      {session.status === "HELD" && <p className="text-xs text-muted-foreground">Confirming needs the deposit to be confirmed first, or no deposit to be due.</p>}
    </li>
  );
}

/** Everything about one booking, in the order a professional works: who, when, quote, money, progress. */
export function ProjectPanel({ ownerId, projectId, onChanged }: { ownerId: string; projectId: string; onChanged: () => void }) {
  const query = useQuery({ queryKey: ["booking-studio", "project", ownerId, projectId], queryFn: () => fetchProject(ownerId, projectId) });
  const refresh = () => { void query.refetch(); onChanged(); };
  const move = useMutation({
    mutationFn: (to: string) => ownerRpc("booking_transition_project", { p_owner: ownerId, p_project: projectId, p_to: to }),
    onSuccess: refresh,
    onError: (e) => toast.error(e instanceof Error ? e.message : "Something went wrong. Please try again."),
  });
  const invite = useMutation({
    mutationFn: () => ownerRpc("booking_invite_review", { p_owner: ownerId, p_project: projectId }),
    onSuccess: () => { toast.success("Review invitation sent."); refresh(); },
    onError: (e) => toast.error(e instanceof Error ? e.message : "Something went wrong. Please try again."),
  });

  if (query.isPending) return <KretopiaLoader label="Loading booking" />;
  if (query.isError) return <p role="alert" className="text-sm text-destructive">We couldn't open this booking. <button type="button" className="underline" onClick={() => void query.refetch()}>Try again</button></p>;
  const p: StudioProject = query.data;
  const steps = NEXT[p.project.status] ?? [];
  const sentQuote = p.quotes.find((q) => q.status === "sent");

  return (
    <div className="space-y-5">
      <header className="space-y-1">
        <div className="flex items-start justify-between gap-2"><h2 className="min-w-0 break-words text-lg font-semibold text-foreground">{p.project.title}</h2><Badge variant="outline">{STATUS_LABEL[p.project.status] ?? p.project.status}</Badge></div>
        <p className="text-sm text-foreground">{p.client.name ?? "Client"}{p.client.email_verified ? "" : " (email not verified)"}</p>
        <p className="break-all text-sm text-muted-foreground">{[p.client.email, p.client.phone].filter(Boolean).join(" · ")}</p>
        {p.project.scope && Object.keys(p.project.scope).length > 0 && (
          <dl className="mt-2 space-y-1 rounded-md bg-secondary p-3 text-sm">
            {Object.entries(p.project.scope).map(([k, v]) => <div key={k}><dt className="text-xs capitalize text-muted-foreground">{k.replace(/_/g, " ")}</dt><dd className="whitespace-pre-line break-words text-foreground">{typeof v === "string" ? v : JSON.stringify(v)}</dd></div>)}
          </dl>
        )}
      </header>

      {p.sessions.filter((s) => s.status !== "CANCELLED").length > 0 && <section aria-labelledby="sess-heading" className="space-y-2"><h3 id="sess-heading" className="text-sm font-semibold text-foreground">Time</h3><ul className="space-y-2">{p.sessions.filter((s) => s.status !== "CANCELLED").map((s) => <SessionRow key={s.id} ownerId={ownerId} session={s} onChanged={refresh} />)}</ul></section>}

      {p.project.kind === "quote" && ["REQUESTED", "QUOTED"].includes(p.project.status) && (
        <section aria-labelledby="quote-heading" className="space-y-2"><h3 id="quote-heading" className="text-sm font-semibold text-foreground">{sentQuote ? "Send a new quote" : "Quote"}</h3>
          {sentQuote && <p className="text-sm text-muted-foreground">Quote {sentQuote.version} is waiting for your client. Sending a new one replaces it.</p>}
          <QuoteComposer ownerId={ownerId} project={p} onSent={refresh} /></section>
      )}

      {(p.requests.length > 0 || ["ACCEPTED", "DEPOSIT_DUE", "CONFIRMED", "IN_PROGRESS", "DELIVERED"].includes(p.project.status)) && <PaymentsSection ownerId={ownerId} project={p} onChanged={refresh} />}

      {(steps.length > 0 || ["DELIVERED", "CLOSED"].includes(p.project.status)) && (
        <section aria-labelledby="next-heading" className="space-y-2"><h3 id="next-heading" className="text-sm font-semibold text-foreground">Next</h3>
          <div className="flex flex-wrap gap-2">
            {steps.map((s) => <Button key={s.to} type="button" variant={s.tone === "destructive" ? "outline" : "hero"} className="min-h-11" disabled={move.isPending} onClick={() => move.mutate(s.to)}>{move.isPending && move.variables === s.to ? <KretopiaSpinner className="h-4 w-4" /> : s.label}</Button>)}
            {["DELIVERED", "CLOSED"].includes(p.project.status) && !p.project.review_invited_at && <Button type="button" variant="outline" className="min-h-11" disabled={invite.isPending} onClick={() => invite.mutate()}>Invite a review</Button>}
          </div>
          {p.project.review_invited_at && <p className="text-xs text-muted-foreground">Review invitation sent.</p>}
        </section>
      )}

      {p.activity.length > 0 && <details className="text-sm"><summary className="min-h-11 cursor-pointer py-2 font-medium text-foreground">History</summary><ul className="space-y-1 text-muted-foreground">{p.activity.map((a, i) => <li key={`${a.at}-${i}`}>{formatDayLong(a.at, "Asia/Makassar")}, {formatClock(a.at, "Asia/Makassar")} · {a.event.replace(/_/g, " ")} ({a.actor})</li>)}</ul></details>}
    </div>
  );
}
