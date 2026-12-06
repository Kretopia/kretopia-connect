import { useState } from "react";
import { useMutation, useQuery } from "@tanstack/react-query";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Textarea } from "@/components/ui/textarea";
import { KretopiaSpinner } from "@/components/brand/KretopiaLoader";
import { fetchHours, ownerRpc, parseIdr, type StudioProject } from "@/lib/booking/bookingStudioApi";

/** A quote is a new immutable version: the client sees exactly this scope, price and terms, and accepts exactly this. Nothing is charged until they do. */
export function QuoteComposer({ ownerId, project, onSent }: { ownerId: string; project: StudioProject; onSent: () => void }) {
  const hours = useQuery({ queryKey: ["booking-studio", "hours", ownerId], queryFn: () => fetchHours(ownerId), staleTime: 60_000 });
  const defaultPolicy = typeof project.project.policy_snapshot === "string" ? project.project.policy_snapshot : "";
  const [amount, setAmount] = useState("");
  const [deposit, setDeposit] = useState("");
  const [scope, setScope] = useState("");
  const [policy, setPolicy] = useState(defaultPolicy);
  const [days, setDays] = useState("7");
  const [start, setStart] = useState("");
  const [minutes, setMinutes] = useState("120");
  const [error, setError] = useState<string | null>(null);

  const send = useMutation({
    mutationFn: async () => {
      const total = parseIdr(amount);
      if (total === null) throw new Error("Enter the price as a whole number of rupiah.");
      const dep = deposit.trim() ? parseIdr(deposit) : 0;
      if (dep === null || dep > total) throw new Error("The deposit can't be more than the price.");
      if (scope.trim().length < 10) throw new Error("Describe what the quote covers, so there's no doubt later.");
      const validDays = Number(days);
      if (!Number.isInteger(validDays) || validDays < 1 || validDays > 60) throw new Error("A quote stays open for 1 to 60 days.");
      let proposed: { start: string; end: string; resource: string } | null = null;
      if (start) {
        if (!hours.data?.resource_id) throw new Error("Set your weekly hours before proposing a time.");
        const begin = new Date(start);
        const mins = Number(minutes);
        if (!Number.isFinite(begin.getTime()) || begin.getTime() <= Date.now()) throw new Error("Choose a time in the future.");
        if (!Number.isInteger(mins) || mins < 15 || mins > 720) throw new Error("The session length should be between 15 minutes and 12 hours.");
        proposed = { start: begin.toISOString(), end: new Date(begin.getTime() + mins * 60_000).toISOString(), resource: hours.data.resource_id };
      }
      await ownerRpc("booking_send_quote", { p_owner: ownerId, p_project: project.project.id, p_amount: total, p_deposit: dep, p_scope: scope.trim(), p_policy: policy.trim(), p_valid_until: new Date(Date.now() + validDays * 86_400_000).toISOString(), p_line_items: [], p_resource: proposed?.resource ?? null, p_start: proposed?.start ?? null, p_end: proposed?.end ?? null });
    },
    onSuccess: () => { setError(null); toast.success("Quote sent."); onSent(); },
    onError: (e) => setError(e instanceof Error ? e.message : "Something went wrong. Please try again."),
  });

  return (
    <form className="space-y-3" noValidate onSubmit={(e) => { e.preventDefault(); setError(null); send.mutate(); }}>
      <div className="grid grid-cols-2 gap-3">
        <div className="space-y-1.5"><Label htmlFor="q-amount">Price (IDR)</Label><Input id="q-amount" className="h-11" inputMode="numeric" value={amount} onChange={(e) => setAmount(e.target.value)} /></div>
        <div className="space-y-1.5"><Label htmlFor="q-deposit">Deposit (IDR)</Label><Input id="q-deposit" className="h-11" inputMode="numeric" value={deposit} onChange={(e) => setDeposit(e.target.value)} /></div>
      </div>
      <div className="space-y-1.5"><Label htmlFor="q-scope">What the quote covers</Label><Textarea id="q-scope" rows={4} maxLength={2000} value={scope} onChange={(e) => setScope(e.target.value)} /></div>
      <div className="space-y-1.5"><Label htmlFor="q-policy">Cancellation terms</Label><Textarea id="q-policy" rows={3} maxLength={1000} value={policy} onChange={(e) => setPolicy(e.target.value)} /></div>
      <div className="space-y-1.5"><Label htmlFor="q-days">Open for (days)</Label><Input id="q-days" className="h-11 max-w-[8rem]" inputMode="numeric" value={days} onChange={(e) => setDays(e.target.value)} /></div>
      <details className="rounded-md border border-border p-3"><summary className="min-h-11 cursor-pointer py-2 text-sm font-medium text-foreground">Propose a time (optional)</summary>
        <div className="mt-2 grid grid-cols-2 gap-3">
          <div className="space-y-1.5"><Label htmlFor="q-start">Starts (your clock)</Label><Input id="q-start" className="h-11" type="datetime-local" value={start} onChange={(e) => setStart(e.target.value)} /></div>
          <div className="space-y-1.5"><Label htmlFor="q-mins">Length (minutes)</Label><Input id="q-mins" className="h-11" inputMode="numeric" value={minutes} onChange={(e) => setMinutes(e.target.value)} /></div>
        </div>
        <p className="mt-2 text-xs text-muted-foreground">The time is held for your client until the quote is accepted or expires.</p>
      </details>
      {error && <p role="alert" className="text-sm text-destructive">{error}</p>}
      <Button type="submit" variant="hero" className="min-h-11" disabled={send.isPending}>{send.isPending ? <><KretopiaSpinner className="h-4 w-4" /> Sending…</> : "Send quote"}</Button>
    </form>
  );
}
