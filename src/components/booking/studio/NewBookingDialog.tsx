import { useState } from "react";
import { useMutation, useQuery } from "@tanstack/react-query";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { Checkbox } from "@/components/ui/checkbox";
import { Dialog, DialogContent, DialogDescription, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { KretopiaSpinner } from "@/components/brand/KretopiaLoader";
import { supabase } from "@/integrations/supabase/client";
import { formatClock, formatDayLong } from "@/lib/booking/bookingTime";
import { fetchHours, fetchServices, ownerRpc } from "@/lib/booking/bookingStudioApi";

type Mode = "walkin" | "call";

function newKey(): string {
  const bytes = new Uint8Array(12);
  crypto.getRandomValues(bytes);
  return `own-${Array.from(bytes, (b) => b.toString(36).padStart(2, "0")).join("")}`;
}

/** A booking the professional enters by hand (a walk-in, a message, a phone call), or a free consultation that becomes a project. */
export function NewBookingDialog({ ownerId, open, onOpenChange, onCreated }: { ownerId: string; open: boolean; onOpenChange: (open: boolean) => void; onCreated: (projectId: string) => void }) {
  const [mode, setMode] = useState<Mode>("walkin");
  const services = useQuery({ queryKey: ["booking-studio", "services", ownerId], queryFn: () => fetchServices(ownerId), enabled: open });
  const hours = useQuery({ queryKey: ["booking-studio", "hours", ownerId], queryFn: () => fetchHours(ownerId), enabled: open });
  const meetings = useQuery({
    queryKey: ["booking-studio", "meetings", ownerId], enabled: open && mode === "call",
    queryFn: async () => {
      const { data, error } = await supabase.from("meetings" as never).select("id, scheduled_for" as never).eq("host_id" as never, ownerId as never).not("scheduled_for" as never, "is", null).order("scheduled_for" as never, { ascending: false }).limit(20);
      if (error) throw error;
      return (data ?? []) as unknown as Array<{ id: string; scheduled_for: string }>;
    },
  });
  const usable = (services.data ?? []).filter((s) => s.status !== "archived" && (s.published ?? s.latest));
  const [slug, setSlug] = useState("");
  const [name, setName] = useState("");
  const [email, setEmail] = useState("");
  const [phone, setPhone] = useState("");
  const [start, setStart] = useState("");
  const [policy, setPolicy] = useState(false);
  const [note, setNote] = useState("");
  const [meeting, setMeeting] = useState("");
  const [error, setError] = useState<string | null>(null);
  const [key] = useState(newKey);
  const chosen = usable.find((s) => s.slug === slug);
  const quoteOnly = mode === "call" || chosen?.kind === "quote";

  const create = useMutation({
    mutationFn: async () => {
      if (!chosen) throw new Error("Choose a service.");
      if (!name.trim()) throw new Error("Add your client's name.");
      if (!email.trim() && !phone.trim()) throw new Error("Add an email or a phone number for your client.");
      if (mode === "call") {
        if (!meeting) throw new Error("Choose the call.");
        if (chosen.kind !== "quote") throw new Error("A call becomes a quote request. Choose a quoted service.");
        return ownerRpc<string>("booking_convert_meeting", { p_owner: ownerId, p_meeting: meeting, p_service_slug: slug, p_client_name: name.trim(), p_email: email.trim() || null, p_phone: phone.trim() || null });
      }
      let begin: Date | null = null;
      if (chosen.kind === "fixed") {
        if (!hours.data?.resource_id) throw new Error("Set your weekly hours first.");
        begin = new Date(start);
        if (!start || !Number.isFinite(begin.getTime()) || begin.getTime() <= Date.now()) throw new Error("Choose a time in the future.");
        if (!policy) throw new Error("Confirm that your client agreed to the written terms.");
      }
      return ownerRpc<string>("booking_owner_create_walkin", { p_owner: ownerId, p_client_name: name.trim(), p_email: email.trim() || null, p_phone: phone.trim() || null, p_service_slug: slug, p_resource: begin ? hours.data?.resource_id : null, p_start: begin?.toISOString() ?? null, p_end: null, p_total: null, p_deposit: null, p_policy_confirmed: policy, p_note: note.trim() || null, p_hold_minutes: 60, p_idem: key });
    },
    onSuccess: (projectId) => { toast.success("Booking added."); onOpenChange(false); onCreated(projectId); },
    onError: (e) => setError(e instanceof Error ? e.message : "Something went wrong. Please try again."),
  });

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="max-h-[90vh] overflow-y-auto sm:max-w-lg">
        <DialogHeader><DialogTitle>Add a booking</DialogTitle><DialogDescription>For a client who booked outside Kretopia, or a call that turned into work.</DialogDescription></DialogHeader>
        <div className="grid grid-cols-2 gap-2" role="group" aria-label="Kind of booking">
          <Button type="button" variant={mode === "walkin" ? "default" : "outline"} aria-pressed={mode === "walkin"} className="min-h-11" onClick={() => setMode("walkin")}>Walk-in or message</Button>
          <Button type="button" variant={mode === "call" ? "default" : "outline"} aria-pressed={mode === "call"} className="min-h-11" onClick={() => setMode("call")}>From a call</Button>
        </div>
        <form className="space-y-3" noValidate onSubmit={(e) => { e.preventDefault(); setError(null); create.mutate(); }}>
          <div className="space-y-1.5"><Label htmlFor="nb-service">Service</Label>
            <Select value={slug} onValueChange={setSlug}><SelectTrigger id="nb-service" className="min-h-11"><SelectValue placeholder="Choose" /></SelectTrigger><SelectContent>{usable.filter((s) => mode === "walkin" || s.kind === "quote").map((s) => <SelectItem key={s.slug} value={s.slug}>{(s.published ?? s.latest)?.title}</SelectItem>)}</SelectContent></Select></div>
          {mode === "call" && <div className="space-y-1.5"><Label htmlFor="nb-meeting">Call</Label>
            <Select value={meeting} onValueChange={setMeeting}><SelectTrigger id="nb-meeting" className="min-h-11"><SelectValue placeholder={meetings.isPending ? "Loading…" : "Choose"} /></SelectTrigger><SelectContent>{(meetings.data ?? []).map((m) => <SelectItem key={m.id} value={m.id}>{formatDayLong(m.scheduled_for, "Asia/Makassar")}, {formatClock(m.scheduled_for, "Asia/Makassar")}</SelectItem>)}</SelectContent></Select></div>}
          <div className="space-y-1.5"><Label htmlFor="nb-name">Client's name</Label><Input id="nb-name" className="h-11" maxLength={120} value={name} onChange={(e) => setName(e.target.value)} /></div>
          <div className="grid grid-cols-2 gap-3">
            <div className="space-y-1.5"><Label htmlFor="nb-email">Email</Label><Input id="nb-email" className="h-11" type="email" inputMode="email" maxLength={254} value={email} onChange={(e) => setEmail(e.target.value)} /></div>
            <div className="space-y-1.5"><Label htmlFor="nb-phone">Phone</Label><Input id="nb-phone" className="h-11" type="tel" inputMode="tel" maxLength={40} value={phone} onChange={(e) => setPhone(e.target.value)} /></div>
          </div>
          {mode === "walkin" && chosen?.kind === "fixed" && <>
            <div className="space-y-1.5"><Label htmlFor="nb-start">Starts (your clock)</Label><Input id="nb-start" className="h-11" type="datetime-local" value={start} onChange={(e) => setStart(e.target.value)} /></div>
            <div className="flex items-start gap-2"><Checkbox id="nb-policy" checked={policy} onCheckedChange={(v) => setPolicy(v === true)} className="mt-0.5" /><Label htmlFor="nb-policy" className="text-sm font-normal leading-snug text-foreground">My client agreed to the written cancellation terms.</Label></div>
          </>}
          {mode === "walkin" && quoteOnly && <div className="space-y-1.5"><Label htmlFor="nb-note">What they asked for</Label><Input id="nb-note" className="h-11" maxLength={500} value={note} onChange={(e) => setNote(e.target.value)} /></div>}
          {error && <p role="alert" className="text-sm text-destructive">{error}</p>}
          <Button type="submit" variant="hero" className="min-h-11 w-full" disabled={create.isPending}>{create.isPending ? <><KretopiaSpinner className="h-4 w-4" /> Adding…</> : "Add booking"}</Button>
        </form>
      </DialogContent>
    </Dialog>
  );
}
