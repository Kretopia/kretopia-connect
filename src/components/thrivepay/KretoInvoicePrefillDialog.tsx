import { useRef, useState } from "react";
import { useQuery } from "@tanstack/react-query";
import { Camera, FileText, FolderOpen } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Dialog, DialogContent, DialogDescription, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { Textarea } from "@/components/ui/textarea";
import { KretopiaSpinner } from "@/components/brand/KretopiaLoader";
import { KretoMark } from "@/components/brand/KretoMark";
import { supabase } from "@/integrations/supabase/client";
import { cn } from "@/lib/utils";
import { imageToBase64, prefillFromOwnRecords, UNCERTAIN_BELOW, type InvoicePrefill } from "@/lib/invoicePrefill";

type Mode = "text" | "photo" | "project";

interface Props {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  /** The person chose to use the proposal: it opens the invoice form, still a draft. */
  onUse: (prefill: InvoicePrefill) => void;
}

const LABELS: Record<string, string> = {
  client_name: "Client",
  client_email: "Client email",
  currency: "Currency",
  due_date: "Due date",
  notes: "Notes",
  tax_rate: "Tax",
};

const money = (n: number, currency: string | null) =>
  currency ? new Intl.NumberFormat(undefined, { style: "currency", currency }).format(n) : n.toFixed(2);

/**
 * Kreto reads a document, a photo or one of your projects and proposes an invoice. It is a proposal only: you see how sure
 * Kreto is of each field, fix what is off in the invoice form, and save or send it yourself. Kreto never marks anything paid,
 * never changes payout details and never sends.
 */
export function KretoInvoicePrefillDialog({ open, onOpenChange, onUse }: Props) {
  const [mode, setMode] = useState<Mode>("text");
  const [text, setText] = useState("");
  const [projectId, setProjectId] = useState("");
  const [milestoneId, setMilestoneId] = useState("");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [result, setResult] = useState<{ prefill: InvoicePrefill; warnings: string[] } | null>(null);
  const fileRef = useRef<HTMLInputElement>(null);

  const projects = useQuery({
    queryKey: ["prefill-projects"],
    enabled: open && mode === "project",
    staleTime: 60_000,
    queryFn: async () => {
      const { data, error: e } = await supabase.from("projects").select("id,title").order("updated_at", { ascending: false }).limit(50);
      if (e) throw e;
      return (data ?? []) as { id: string; title: string | null }[];
    },
  });
  const milestones = useQuery({
    queryKey: ["prefill-milestones", projectId],
    enabled: open && mode === "project" && !!projectId,
    staleTime: 30_000,
    queryFn: async () => {
      const { data, error: e } = await supabase.from("milestones").select("id,title,status").eq("project_id", projectId).order("created_at", { ascending: true });
      if (e) throw e;
      return (data ?? []) as { id: string; title: string | null; status: string | null }[];
    },
  });

  const reset = () => {
    setResult(null);
    setError(null);
  };
  const close = (next: boolean) => {
    onOpenChange(next);
    if (!next) {
      reset();
      setText("");
    }
  };

  const callModel = async (body: Record<string, unknown>) => {
    setBusy(true);
    setError(null);
    try {
      const { data, error: e } = await supabase.functions.invoke("kreto-invoice-prefill", { body });
      if (e || !data?.prefill) {
        setError(typeof data?.error === "string" ? data.error : "I couldn't read that. Nothing was changed.");
        return;
      }
      setResult({ prefill: data.prefill as InvoicePrefill, warnings: [] });
    } catch {
      setError("I couldn't read that. Nothing was changed.");
    } finally {
      setBusy(false);
    }
  };

  const fromText = () => void callModel({ source: "text", text });
  const fromPhoto = async (file: File | undefined) => {
    if (!file) return;
    setBusy(true);
    setError(null);
    try {
      const image_base64 = await imageToBase64(file);
      await callModel({ source: "photo", image_base64 });
    } catch (e) {
      setBusy(false);
      setError(e instanceof Error ? e.message : "That photo couldn't be prepared.");
    }
  };
  const fromProject = async () => {
    setBusy(true);
    setError(null);
    try {
      const checked = await prefillFromOwnRecords(supabase as never, { projectId, milestoneId: milestoneId || null });
      if (checked.ok === true) setResult({ prefill: checked.prefill, warnings: checked.warnings });
      else setError(checked.errors.includes("not_found") ? "I can't find that project or milestone in your account." : "There's nothing to bill on that yet: add an amount first.");
    } catch {
      setError("I couldn't read that project. Nothing was changed.");
    } finally {
      setBusy(false);
    }
  };

  const tab = (value: Mode, label: string, Icon: typeof FileText) => (
    <button
      type="button"
      role="tab"
      aria-selected={mode === value}
      onClick={() => { setMode(value); reset(); }}
      className={cn(
        "flex min-h-11 flex-1 items-center justify-center gap-1.5 rounded-full px-3 text-xs font-semibold transition-colors",
        mode === value ? "bg-primary text-primary-foreground" : "bg-muted text-muted-foreground hover:bg-muted/70",
      )}
    >
      <Icon className="h-4 w-4" aria-hidden="true" /> {label}
    </button>
  );

  const p = result?.prefill;

  return (
    <Dialog open={open} onOpenChange={close}>
      <DialogContent brand blurBackdrop className="max-w-sm sm:max-w-lg">
        <DialogHeader>
          <DialogTitle className="flex items-center gap-2"><KretoMark className="h-5 w-5" /> Fill an invoice with Kreto</DialogTitle>
          <DialogDescription>
            Kreto proposes the fields and tells you how sure it is. You check them and save or send the invoice yourself.
          </DialogDescription>
        </DialogHeader>

        {!p ? (
          <div className="space-y-4">
            <div role="tablist" aria-label="Where to read from" className="flex gap-1.5">
              {tab("text", "Paste", FileText)}
              {tab("photo", "Photo", Camera)}
              {tab("project", "Project", FolderOpen)}
            </div>

            {mode === "text" && (
              <div className="space-y-3">
                <label htmlFor="prefill-text" className="text-xs font-medium">Paste an email, a brief or an old invoice</label>
                <Textarea id="prefill-text" value={text} onChange={(e) => setText(e.target.value)} rows={7} maxLength={20000} placeholder="Photo shoot for Acme, 2 days at 400 EUR, due in 14 days…" />
                <Button className="min-h-11 w-full" disabled={busy || text.trim().length < 3} onClick={fromText}>
                  {busy && <KretopiaSpinner className="mr-1.5 h-4 w-4" />} Read it
                </Button>
              </div>
            )}

            {mode === "photo" && (
              <div className="space-y-3">
                <p className="text-sm text-muted-foreground">Take or choose a photo of a quote, a brief or a paper invoice.</p>
                <input ref={fileRef} type="file" accept="image/*" capture="environment" className="sr-only" aria-label="Photo of a document" onChange={(e) => { void fromPhoto(e.target.files?.[0]); e.target.value = ""; }} />
                <Button className="min-h-11 w-full gap-2" disabled={busy} onClick={() => fileRef.current?.click()}>
                  {busy ? <KretopiaSpinner className="h-4 w-4" /> : <Camera className="h-4 w-4" aria-hidden="true" />} Choose a photo
                </Button>
              </div>
            )}

            {mode === "project" && (
              <div className="space-y-3">
                <label className="block text-xs font-medium">
                  Project
                  <select className="mt-1 min-h-11 w-full rounded-md border border-input bg-background px-3 text-sm" value={projectId} onChange={(e) => { setProjectId(e.target.value); setMilestoneId(""); }}>
                    <option value="">Choose a project</option>
                    {(projects.data ?? []).map((pr) => <option key={pr.id} value={pr.id}>{pr.title || "Untitled project"}</option>)}
                  </select>
                </label>
                {projectId && (
                  <label className="block text-xs font-medium">
                    Milestone (optional)
                    <select className="mt-1 min-h-11 w-full rounded-md border border-input bg-background px-3 text-sm" value={milestoneId} onChange={(e) => setMilestoneId(e.target.value)}>
                      <option value="">Whole project</option>
                      {(milestones.data ?? []).map((m) => <option key={m.id} value={m.id}>{m.title || "Milestone"}{m.status ? ` · ${m.status}` : ""}</option>)}
                    </select>
                  </label>
                )}
                <Button className="min-h-11 w-full" disabled={busy || !projectId} onClick={() => void fromProject()}>
                  {busy && <KretopiaSpinner className="mr-1.5 h-4 w-4" />} Fill from project
                </Button>
              </div>
            )}

            {error && <p role="alert" className="rounded-lg border border-destructive/40 bg-destructive/5 px-3 py-2 text-sm text-destructive">{error}</p>}
          </div>
        ) : (
          <div className="space-y-3">
            <p className="text-xs text-muted-foreground">Draft only. Nothing is saved, sent or paid. Fields marked "Check" are ones Kreto isn't sure of.</p>
            {result?.warnings.includes("already_invoiced") && (
              <p role="status" className="rounded-lg border border-primary/40 bg-primary/5 px-3 py-2 text-xs">This milestone already has an invoice. Check you don't bill it twice.</p>
            )}
            <dl className="divide-y divide-border/60 rounded-xl border border-border/60 text-sm">
              {Object.entries(LABELS).map(([key, label]) => {
                const value = { client_name: p.client_name, client_email: p.client_email, currency: p.currency, due_date: p.due_date, notes: p.notes, tax_rate: p.tax_rate !== null ? `${p.tax_rate}%` : null }[key];
                const unsure = p.uncertain.includes(key);
                return (
                  <div key={key} className="flex items-start justify-between gap-3 px-3 py-2">
                    <dt className="text-muted-foreground">{label}</dt>
                    <dd className="flex min-w-0 items-center gap-2 text-right">
                      <span className={cn("truncate", !value && "text-muted-foreground")}>{value || "Not found"}</span>
                      {unsure && <span className="shrink-0 rounded-full bg-primary/10 px-2 py-0.5 text-[10px] font-semibold text-primary">Check</span>}
                    </dd>
                  </div>
                );
              })}
            </dl>
            <ul className="space-y-1.5 rounded-xl border border-border/60 p-3 text-sm" aria-label="Line items">
              {p.line_items.map((line, i) => (
                <li key={i} className="flex items-start justify-between gap-3">
                  <span className="min-w-0 flex-1">
                    {line.description}
                    <span className="block text-xs text-muted-foreground">{line.quantity} × {money(line.rate, p.currency)}</span>
                  </span>
                  <span className="flex shrink-0 items-center gap-2">
                    {(p.uncertain.includes(`line_items.${i}`) || line.confidence < UNCERTAIN_BELOW) && <span className="rounded-full bg-primary/10 px-2 py-0.5 text-[10px] font-semibold text-primary">Check</span>}
                    {money(line.amount, p.currency)}
                  </span>
                </li>
              ))}
              <li className="flex justify-between border-t border-border/60 pt-2 font-semibold"><span>Total</span><span>{money(p.total, p.currency)}</span></li>
            </ul>
            <div className="flex gap-2">
              <Button className="min-h-11 flex-1" onClick={() => { onUse(p); close(false); }}>Use in invoice</Button>
              <Button variant="outline" className="min-h-11" onClick={reset}>Back</Button>
            </div>
          </div>
        )}
      </DialogContent>
    </Dialog>
  );
}

export default KretoInvoicePrefillDialog;
