import { useState } from "react";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { Plus } from "lucide-react";
import { toast } from "sonner";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card } from "@/components/ui/card";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { Textarea } from "@/components/ui/textarea";
import { KretopiaLoader, KretopiaSpinner } from "@/components/brand/KretopiaLoader";
import { formatIdr, formatDuration } from "@/components/booking/ServiceCard";
import { SERVICE_TEMPLATES, slugify, suggestDeposit, type ServiceTemplate } from "@/lib/booking/serviceTemplates";
import { fetchServices, ownerRpc, parseIdr, type OwnerService, type ServiceVersion } from "@/lib/booking/bookingStudioApi";

interface Draft { slug: string; isNew: boolean; vertical: string; kind: "fixed" | "quote"; title: string; description: string; duration: string; price: string; priceIsFrom: boolean; deposit: string; policy: string; hold: string; bufferAfter: string; template: Record<string, unknown> }

function fromTemplate(t: ServiceTemplate): Draft {
  return { slug: slugify(t.title), isNew: true, vertical: t.vertical, kind: t.kind, title: t.title, description: t.description, duration: String(t.durationMinutes), price: "", priceIsFrom: t.kind === "quote", deposit: "", policy: t.cancellationPolicy, hold: "30", bufferAfter: String(t.bufferAfterMinutes), template: t.questions.length ? { questions: t.questions } : {} };
}
function fromVersion(s: OwnerService, v: ServiceVersion): Draft {
  return { slug: s.slug, isNew: false, vertical: s.vertical, kind: s.kind, title: v.title, description: v.description ?? "", duration: String(v.duration_minutes), price: v.price_idr ? String(v.price_idr) : "", priceIsFrom: v.price_is_from, deposit: v.deposit_idr ? String(v.deposit_idr) : "", policy: v.cancellation_policy, hold: String(v.hold_minutes), bufferAfter: String(v.buffer_after_minutes), template: v.template ?? {} };
}

function ServiceEditor({ ownerId, draft: initial, onClose }: { ownerId: string; draft: Draft; onClose: () => void }) {
  const queryClient = useQueryClient();
  const [d, setD] = useState<Draft>(initial);
  const [error, setError] = useState<string | null>(null);
  const set = (patch: Partial<Draft>) => setD({ ...d, ...patch });

  const save = useMutation({
    mutationFn: async (publish: boolean) => {
      const duration = Number(d.duration), hold = Number(d.hold), after = Number(d.bufferAfter || 0);
      if (!d.title.trim()) throw new Error("Give the service a name.");
      if (!Number.isInteger(duration) || duration < 15 || duration > 720) throw new Error("The length should be between 15 minutes and 12 hours.");
      const price = d.price.trim() ? parseIdr(d.price) : null;
      if (d.price.trim() && price === null) throw new Error("Enter the price as a whole number of rupiah.");
      if (d.kind === "fixed" && price === null) throw new Error("A fixed-price service needs a price.");
      const deposit = d.deposit.trim() ? parseIdr(d.deposit) : 0;
      if (deposit === null) throw new Error("Enter the deposit as a whole number of rupiah.");
      if (price !== null && deposit > price) throw new Error("The deposit can't be more than the price.");
      if (!Number.isInteger(hold) || hold < 5 || hold > 1440) throw new Error("A time is held for between 5 minutes and 24 hours.");
      await ownerRpc("booking_owner_save_service", { p_owner: ownerId, p_slug: d.slug, p_vertical: d.vertical, p_kind: d.kind, p_publish: publish, p_version: {
        title: d.title.trim(), description: d.description.trim() || null, duration_minutes: duration, buffer_after_minutes: after, price_idr: price, price_is_from: d.priceIsFrom, deposit_idr: deposit, cancellation_policy: d.policy.trim(), hold_minutes: hold, template: d.template } });
      return publish;
    },
    onSuccess: (published) => { toast.success(published ? "Published. Clients can book it now." : "Saved as a draft."); void queryClient.invalidateQueries({ queryKey: ["booking-studio", "services", ownerId] }); onClose(); },
    onError: (e) => setError(e instanceof Error ? e.message : "Something went wrong. Please try again."),
  });

  const priceNumber = parseIdr(d.price);
  return (
    <Card className="space-y-4 p-4">
      <h3 className="text-base font-semibold text-foreground">{d.isNew ? "New service" : `Edit ${d.title || "service"}`}</h3>
      <div className="space-y-1.5"><Label htmlFor="svc-title">Name</Label><Input id="svc-title" className="h-11" maxLength={120} value={d.title} onChange={(e) => set({ title: e.target.value, ...(d.isNew ? { slug: slugify(e.target.value) } : {}) })} /></div>
      <div className="space-y-1.5"><Label htmlFor="svc-desc">Description</Label><Textarea id="svc-desc" rows={3} maxLength={1000} value={d.description} onChange={(e) => set({ description: e.target.value })} /></div>
      <div className="grid grid-cols-2 gap-3">
        <div className="space-y-1.5"><Label htmlFor="svc-duration">Length (minutes)</Label><Input id="svc-duration" className="h-11" inputMode="numeric" value={d.duration} onChange={(e) => set({ duration: e.target.value })} /></div>
        <div className="space-y-1.5"><Label htmlFor="svc-after">Rest after (minutes)</Label><Input id="svc-after" className="h-11" inputMode="numeric" value={d.bufferAfter} onChange={(e) => set({ bufferAfter: e.target.value })} /></div>
        <div className="space-y-1.5"><Label htmlFor="svc-price">{d.kind === "fixed" ? "Price (IDR)" : "Starting price (IDR, optional)"}</Label><Input id="svc-price" className="h-11" inputMode="numeric" value={d.price} onChange={(e) => set({ price: e.target.value })} /></div>
        <div className="space-y-1.5"><Label htmlFor="svc-deposit">Deposit (IDR)</Label><Input id="svc-deposit" className="h-11" inputMode="numeric" value={d.deposit} onChange={(e) => set({ deposit: e.target.value })} />
          {d.kind === "fixed" && priceNumber && !d.deposit && <button type="button" className="text-xs underline text-muted-foreground" onClick={() => set({ deposit: String(suggestDeposit(priceNumber, 0.2)) })}>Suggest 20%</button>}</div>
      </div>
      <div className="space-y-1.5"><Label htmlFor="svc-hold">Hold a client's time for (minutes)</Label><Input id="svc-hold" className="h-11 max-w-[10rem]" inputMode="numeric" value={d.hold} onChange={(e) => set({ hold: e.target.value })} /></div>
      <div className="space-y-1.5"><Label htmlFor="svc-policy">Cancellation terms</Label><Textarea id="svc-policy" rows={3} maxLength={1000} value={d.policy} onChange={(e) => set({ policy: e.target.value })} /><p className="text-xs text-muted-foreground">Clients accept these before they book. Changing them later never changes a booking already made.</p></div>
      {error && <p role="alert" className="text-sm text-destructive">{error}</p>}
      <div className="flex flex-wrap gap-2">
        <Button type="button" variant="hero" className="min-h-11" disabled={save.isPending} onClick={() => { setError(null); save.mutate(true); }}>{save.isPending ? <><KretopiaSpinner className="h-4 w-4" /> Saving…</> : "Save and publish"}</Button>
        <Button type="button" variant="outline" className="min-h-11" disabled={save.isPending} onClick={() => { setError(null); save.mutate(false); }}>Save as draft</Button>
        <Button type="button" variant="ghost" className="min-h-11" disabled={save.isPending} onClick={onClose}>Cancel</Button>
      </div>
    </Card>
  );
}

export function StudioServices({ ownerId }: { ownerId: string }) {
  const queryClient = useQueryClient();
  const services = useQuery({ queryKey: ["booking-studio", "services", ownerId], queryFn: () => fetchServices(ownerId) });
  const [draft, setDraft] = useState<Draft | null>(null);
  const [templateId, setTemplateId] = useState(SERVICE_TEMPLATES[0].id);
  const status = useMutation({
    mutationFn: ({ id, to }: { id: string; to: "published" | "draft" | "archived" }) => ownerRpc("booking_owner_set_service_status", { p_owner: ownerId, p_service: id, p_status: to }),
    onSuccess: () => void queryClient.invalidateQueries({ queryKey: ["booking-studio", "services", ownerId] }),
    onError: (e) => toast.error(e instanceof Error ? e.message : "Something went wrong. Please try again."),
  });

  if (services.isPending) return <KretopiaLoader label="Loading your services" />;
  if (services.isError) return <p role="alert" className="text-sm text-destructive">We couldn't load your services. <button type="button" className="underline" onClick={() => void services.refetch()}>Try again</button></p>;
  if (draft) return <ServiceEditor ownerId={ownerId} draft={draft} onClose={() => setDraft(null)} />;

  return (
    <div className="space-y-4">
      <Card className="space-y-3 p-4">
        <h2 className="text-base font-semibold text-foreground">Add a service</h2>
        <div className="flex flex-wrap items-end gap-2">
          <div className="min-w-[14rem] flex-1 space-y-1.5"><Label htmlFor="tpl">Start from</Label>
            <Select value={templateId} onValueChange={setTemplateId}><SelectTrigger id="tpl" className="min-h-11"><SelectValue /></SelectTrigger><SelectContent>{SERVICE_TEMPLATES.map((t) => <SelectItem key={t.id} value={t.id}>{t.label}</SelectItem>)}</SelectContent></Select></div>
          <Button type="button" variant="hero" className="min-h-11" onClick={() => setDraft(fromTemplate(SERVICE_TEMPLATES.find((t) => t.id === templateId) ?? SERVICE_TEMPLATES[0]))}><Plus className="mr-1 h-4 w-4" aria-hidden="true" />Add</Button>
        </div>
      </Card>
      {(services.data ?? []).length === 0 ? <p className="text-sm text-muted-foreground">No services yet. Add your first one above, then publish it so clients can book.</p> : (
        <ul className="space-y-3">
          {(services.data ?? []).map((s) => {
            const v = s.latest ?? s.published;
            if (!v) return null;
            return (
              <li key={s.service_id}>
                <Card className="space-y-2 p-4">
                  <div className="flex items-start justify-between gap-2"><h3 className="min-w-0 break-words text-base font-semibold text-foreground">{v.title}</h3><Badge variant={s.status === "published" ? "default" : "outline"}>{s.status === "published" ? "Published" : "Draft"}</Badge></div>
                  <p className="text-sm text-muted-foreground">{s.kind === "quote" ? "Quoted for each client" : `${v.price_idr ? formatIdr(v.price_idr) : "No price"}${v.deposit_idr ? `, ${formatIdr(v.deposit_idr)} deposit` : ""}`} · {formatDuration(v.duration_minutes)}{s.open_projects ? ` · ${s.open_projects} open` : ""}</p>
                  {s.has_unpublished_changes && <p className="text-xs text-foreground">You have changes that clients can't see yet.</p>}
                  <div className="flex flex-wrap gap-2">
                    <Button type="button" variant="outline" className="min-h-11" onClick={() => setDraft(fromVersion(s, v))}>Edit</Button>
                    {s.status !== "published" || s.has_unpublished_changes
                      ? <Button type="button" variant="hero" className="min-h-11" disabled={status.isPending} onClick={() => status.mutate({ id: s.service_id, to: "published" })}>Publish</Button> : null}
                    {s.status === "published" && <Button type="button" variant="ghost" className="min-h-11" disabled={status.isPending} onClick={() => status.mutate({ id: s.service_id, to: "draft" })}>Unpublish</Button>}
                    <Button type="button" variant="ghost" className="min-h-11" disabled={status.isPending} onClick={() => status.mutate({ id: s.service_id, to: "archived" })}>Archive</Button>
                  </div>
                </Card>
              </li>
            );
          })}
        </ul>
      )}
    </div>
  );
}
