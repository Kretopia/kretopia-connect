import { useState } from "react";
import { Link } from "react-router-dom";
import { formatDistanceToNow } from "date-fns";
import { Check, X } from "lucide-react";
import { toast } from "sonner";
import { Avatar, AvatarFallback, AvatarImage } from "@/components/ui/avatar";
import { Button } from "@/components/ui/button";
import { useReceivedRequests } from "@/hooks/useReceivedRequests";

/**
 * The people who asked to connect and wait for the viewer's answer, at the top of Connected. Nothing is drawn when nobody waits.
 * Accepting and declining do exactly what they do on the person's Passport, which each name opens.
 */
export function ReceivedRequests({ onAccepted }: { onAccepted?: () => void }) {
  const { requests, failed, retry, answer } = useReceivedRequests();
  const [answering, setAnswering] = useState<ReadonlySet<string>>(new Set());

  const respond = async (userId: string, accept: boolean) => {
    setAnswering((ids) => new Set(ids).add(userId));
    const recorded = await answer(userId, accept);
    setAnswering((ids) => { const next = new Set(ids); next.delete(userId); return next; });
    if (!recorded) {
      toast.error(accept ? "Failed to accept connection" : "Failed to decline request");
      return;
    }
    if (!accept) {
      toast("Request declined", { description: "The sender won't be notified" });
      return;
    }
    toast.success("Connection accepted", { description: "You can now message each other and build the relationship." });
    onAccepted?.();
  };

  if (failed && requests.length === 0) {
    return (
      <div className="flex flex-wrap items-center justify-between gap-2 rounded-2xl border border-border bg-card p-4" role="alert">
        <p className="text-sm text-destructive">Your connection requests could not be loaded.</p>
        <Button type="button" variant="outline" onClick={() => void retry()} className="min-h-11">Try again</Button>
      </div>
    );
  }
  if (requests.length === 0) return null;

  return (
    <section aria-labelledby="received-requests" className="rounded-2xl border border-border bg-card p-4">
      <h2 id="received-requests" className="text-sm font-semibold text-foreground">Connection requests ({requests.length})</h2>
      <ul className="mt-2 divide-y divide-border">
        {requests.map((r) => {
          const busy = answering.has(r.userId);
          const about = [r.role, r.location].filter(Boolean).join(" · ");
          return (
            <li key={r.userId} className="flex flex-col gap-3 py-3 last:pb-0 sm:flex-row sm:items-center sm:justify-between">
              <Link to={`/profile/${r.userId}`} aria-label={`View ${r.name}'s Passport`} className="flex min-h-11 min-w-0 items-center gap-3 rounded-xl focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring">
                <Avatar className="h-11 w-11 shrink-0">
                  <AvatarImage src={r.avatarUrl ?? undefined} alt="" />
                  <AvatarFallback>{r.name.slice(0, 1).toUpperCase()}</AvatarFallback>
                </Avatar>
                <span className="min-w-0">
                  <span className="block truncate text-sm font-semibold text-foreground">{r.name}</span>
                  {about && <span className="block truncate text-xs text-muted-foreground">{about}</span>}
                  {r.askedAt && <span className="block text-xs text-muted-foreground">{formatDistanceToNow(new Date(r.askedAt), { addSuffix: true })}</span>}
                </span>
              </Link>
              <div role="group" aria-label={`Answer ${r.name}'s connection request`} className="grid shrink-0 grid-cols-2 gap-2">
                <Button onClick={() => void respond(r.userId, true)} disabled={busy} className="min-h-11 gap-1.5"><Check className="h-4 w-4 shrink-0" />Accept</Button>
                <Button variant="outline" onClick={() => void respond(r.userId, false)} disabled={busy} className="min-h-11 gap-1.5"><X className="h-4 w-4 shrink-0" />Decline</Button>
              </div>
            </li>
          );
        })}
      </ul>
    </section>
  );
}
