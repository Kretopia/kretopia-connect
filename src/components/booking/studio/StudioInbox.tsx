import { useQuery } from "@tanstack/react-query";
import { ChevronRight } from "lucide-react";
import { Badge } from "@/components/ui/badge";
import { Card } from "@/components/ui/card";
import { KretopiaLoader } from "@/components/brand/KretopiaLoader";
import { STATUS_LABEL } from "@/components/booking/BookingSummaryCard";
import { formatIdr } from "@/components/booking/ServiceCard";
import { EXCEPTION_LABEL } from "@/components/booking/studio/ClaimReview";
import { formatClock, formatDayLong, zoneLabel } from "@/lib/booking/bookingTime";
import { fetchInbox, type Inbox } from "@/lib/booking/bookingStudioApi";

interface Row { id: string; project: string; title: string; who: string | null; detail: string; badge?: string }

function Section({ title, hint, rows, onOpen }: { title: string; hint?: string; rows: Row[]; onOpen: (projectId: string) => void }) {
  if (rows.length === 0) return null;
  return (
    <section aria-label={title} className="space-y-2">
      <div className="flex items-baseline justify-between gap-2"><h2 className="text-sm font-semibold text-foreground">{title} <span className="font-normal text-muted-foreground">({rows.length})</span></h2></div>
      {hint && <p className="text-xs text-muted-foreground">{hint}</p>}
      <ul className="space-y-2">
        {rows.map((r) => (
          <li key={r.id}>
            <button type="button" onClick={() => onOpen(r.project)} className="flex min-h-14 w-full items-center gap-3 rounded-lg border border-border bg-card p-3 text-left transition-colors hover:border-primary focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring">
              <span className="min-w-0 flex-1"><span className="block truncate text-sm font-medium text-foreground">{r.title}{r.who ? ` · ${r.who}` : ""}</span><span className="block truncate text-xs text-muted-foreground">{r.detail}</span></span>
              {r.badge && <Badge variant="outline" className="shrink-0">{r.badge}</Badge>}
              <ChevronRight className="h-4 w-4 shrink-0 text-muted-foreground" aria-hidden="true" />
            </button>
          </li>
        ))}
      </ul>
    </section>
  );
}

const when = (iso: string, tz: string) => `${formatDayLong(iso, tz)}, ${formatClock(iso, tz)} ${zoneLabel(iso, tz)}`;

/** What needs the professional now, in the order it matters: money to check, exceptions, new enquiries, then what is coming up. */
export function StudioInbox({ ownerId, onOpen, refreshKey }: { ownerId: string; onOpen: (projectId: string) => void; refreshKey: number }) {
  const inbox = useQuery({ queryKey: ["booking-studio", "inbox", ownerId, refreshKey], queryFn: () => fetchInbox(ownerId), refetchInterval: 60_000 });
  if (inbox.isPending) return <KretopiaLoader label="Loading your bookings" />;
  if (inbox.isError) return <p role="alert" className="text-sm text-destructive">We couldn't load your bookings. <button type="button" className="underline" onClick={() => void inbox.refetch()}>Try again</button></p>;
  const d: Inbox = inbox.data;
  const total = d.claims.length + d.exceptions.length + d.enquiries.length + d.upcoming.length + d.to_close.length + d.awaiting_client.length;
  if (total === 0) return <Card className="p-6 text-center"><p className="text-sm text-foreground">Nothing needs you right now.</p><p className="mt-1 text-sm text-muted-foreground">New enquiries, payments to check and upcoming sessions will show up here.</p></Card>;
  return (
    <div className="space-y-6">
      <Section title="Payments to check" hint="Check your own account before you confirm." onOpen={onOpen} rows={d.claims.map((c) => ({ id: c.claim_id, project: c.project_id, title: c.title, who: c.client_name, detail: `Says they paid ${formatIdr(c.claimed_idr)} (asked ${formatIdr(c.requested_idr)})`, badge: c.exception ? EXCEPTION_LABEL[c.exception] ?? "Check" : undefined }))} />
      <Section title="Needs your attention" onOpen={onOpen} rows={d.exceptions.map((x) => ({ id: x.claim_id, project: x.project_id, title: x.title, who: x.client_name, detail: `${EXCEPTION_LABEL[x.reason] ?? x.reason}: asked ${formatIdr(x.requested_idr)}, claimed ${formatIdr(x.claimed_idr)}`, badge: "Exception" }))} />
      <Section title="New enquiries" hint="Reply with a quote, or decline." onOpen={onOpen} rows={d.enquiries.map((q) => ({ id: q.project_id, project: q.project_id, title: q.title, who: q.client_name, detail: `Asked ${formatDayLong(q.created_at, "Asia/Makassar")}`, badge: q.source === "manual" ? "Added by you" : undefined }))} />
      <Section title="To close out" hint="These sessions have ended. Say whether the client came." onOpen={onOpen} rows={d.to_close.map((s) => ({ id: s.session_id, project: s.project_id, title: s.title, who: s.client_name, detail: when(s.start_at, s.time_zone) }))} />
      <Section title="Coming up" onOpen={onOpen} rows={d.upcoming.map((s) => ({ id: s.session_id, project: s.project_id, title: s.title, who: s.client_name, detail: when(s.start_at, s.time_zone), badge: s.status === "HELD" ? "Held" : "Confirmed" }))} />
      <Section title="Waiting for the client" onOpen={onOpen} rows={d.awaiting_client.map((a) => ({ id: a.project_id, project: a.project_id, title: a.title, who: a.client_name, detail: STATUS_LABEL[a.status] ?? a.status }))} />
    </div>
  );
}
