import { useState } from "react";
import { Trash2 } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Textarea } from "@/components/ui/textarea";
import { KretopiaLoader, KretopiaSpinner } from "@/components/brand/KretopiaLoader";
import { FeaturePanel } from "@/components/features/kit/FeaturePanel";
import { KREPAY_CTA, KREPAY_CTA_QUIET } from "@/lib/krePayCta";
import { useDeleteClient, useManagerClients, useSaveClient } from "./useManagerV2";

/** The manager's own clients. Private to the manager: the talent, the brand and other managers can never read them. */
export function ClientsTab({ managerId }: { managerId: string }) {
  const clients = useManagerClients(managerId);
  const save = useSaveClient(managerId);
  const remove = useDeleteClient();
  const [name, setName] = useState("");
  const [company, setCompany] = useState("");
  const [email, setEmail] = useState("");
  const [currency, setCurrency] = useState("");
  const [notes, setNotes] = useState("");
  const currencyOk = currency.trim() === "" || /^[A-Za-z]{3}$/.test(currency.trim());
  const canSave = name.trim().length > 0 && currencyOk && !save.isPending;

  return (
    <div className="space-y-4">
      <FeaturePanel title="Add a client" description="Visible only to you. It is never shown to talents, brands or other managers.">
        <form
          className="grid gap-3 sm:grid-cols-2"
          onSubmit={(e) => {
            e.preventDefault();
            if (!canSave) return;
            save.mutate({ name, company, email, currency, notes }, { onSuccess: () => { setName(""); setCompany(""); setEmail(""); setCurrency(""); setNotes(""); } });
          }}
        >
          <div><Label htmlFor="mv2-c-name">Name</Label><Input id="mv2-c-name" value={name} onChange={(e) => setName(e.target.value)} maxLength={120} className="min-h-12" required /></div>
          <div><Label htmlFor="mv2-c-company">Company</Label><Input id="mv2-c-company" value={company} onChange={(e) => setCompany(e.target.value)} maxLength={120} className="min-h-12" /></div>
          <div><Label htmlFor="mv2-c-email">Email</Label><Input id="mv2-c-email" type="email" value={email} onChange={(e) => setEmail(e.target.value)} maxLength={254} className="min-h-12" /></div>
          <div>
            <Label htmlFor="mv2-c-cur">Currency (3 letters, optional)</Label>
            <Input id="mv2-c-cur" value={currency} onChange={(e) => setCurrency(e.target.value)} maxLength={3} placeholder="EUR" aria-invalid={!currencyOk} className="min-h-12 uppercase" />
            {!currencyOk && <p role="alert" className="mt-1 text-xs text-destructive">Use a 3-letter code such as EUR or USD.</p>}
          </div>
          <div className="sm:col-span-2"><Label htmlFor="mv2-c-notes">Notes</Label><Textarea id="mv2-c-notes" value={notes} onChange={(e) => setNotes(e.target.value)} maxLength={2000} rows={3} /></div>
          <div className="sm:col-span-2"><Button type="submit" className={KREPAY_CTA} disabled={!canSave}>{save.isPending && <KretopiaSpinner />}Save client</Button></div>
        </form>
        <p className="mt-3 text-xs text-muted-foreground">Creating jobs for a client from here is not available yet.</p>
      </FeaturePanel>

      <FeaturePanel title="Your clients">
        {clients.isLoading ? (
          <div className="py-6"><KretopiaLoader label="Loading your clients" /></div>
        ) : clients.isError ? (
          <div>
            <p role="alert" className="text-sm text-muted-foreground">We couldn't load your clients. Nothing was changed.</p>
            <Button className={`${KREPAY_CTA} mt-3`} onClick={() => void clients.refetch()}>Try again</Button>
          </div>
        ) : (clients.data ?? []).length === 0 ? (
          <p className="text-sm text-muted-foreground">No client yet.</p>
        ) : (
          <ul className="divide-y divide-border/60">
            {(clients.data ?? []).map((c) => (
              <li key={c.id} className="flex min-h-14 items-center justify-between gap-3 py-2">
                <span className="min-w-0">
                  <span className="block truncate text-sm font-semibold">{c.name}{c.company ? ` · ${c.company}` : ""}</span>
                  <span className="block truncate text-xs text-muted-foreground">{[c.email, c.currency].filter(Boolean).join(" · ") || "No contact details"}</span>
                </span>
                <Button type="button" variant="outline" className={KREPAY_CTA_QUIET} aria-label={`Remove ${c.name}`} disabled={remove.isPending} onClick={() => remove.mutate(c.id)}><Trash2 className="h-4 w-4" aria-hidden="true" /></Button>
              </li>
            ))}
          </ul>
        )}
      </FeaturePanel>
    </div>
  );
}
