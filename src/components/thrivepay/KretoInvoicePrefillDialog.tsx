import { useRef, useState } from "react";
import { useQuery } from "@tanstack/react-query";
import { ArrowLeft, Camera, CheckCircle2, FileText, FolderOpen, ShieldCheck, Sparkles } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Dialog, DialogContent, DialogDescription, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { KREPAY_CTA, KREPAY_CTA_QUIET } from "@/lib/krePayCta";
import { Textarea } from "@/components/ui/textarea";
import { KretopiaSpinner } from "@/components/brand/KretopiaLoader";
import { KretoMark } from "@/components/brand/KretoMark";
import { supabase } from "@/integrations/supabase/client";
import { cn } from "@/lib/utils";
import { useExternalReadConsent } from "@/components/thrivepay/ExternalReadConsent";
import { EXTERNAL_READ_CONSENT } from "@/content/externalReadConsent";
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

/** Starting points for the paste box. They are only text to edit: nothing is read or saved until "Read it". */
const EXAMPLES = [
  { label: "Photo shoot", text: "Photo shoot for Acme Studio, 2 days at 400 EUR per day, due in 14 days." },
  { label: "Retainer", text: "Monthly retainer for Nova Records, social content, 1,500 USD, 20% VAT, due on the 5th." },
  { label: "Edit & mix", text: "Edit and mix of 3 tracks for Luna, 3 x 250 EUR, plus 100 EUR mastering." },
];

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
  const { confirm: confirmExternalRead, consentDialog } = useExternalReadConsent();

  const projects = useQuery({
    queryKey: ["prefill-projects"],
    enabled: open && mode === "project",
    staleTime: 60_000,
    queryFn: async () => {
      const { data, error: e } = await supabase.from("projects").select("id,title,client_name,currency,client_price").order("updated_at", { ascending: false }).limit(50);
      if (e) throw e;
      return (data ?? []) as { id: string; title: string | null; client_name?: string | null; currency?: string | null; client_price?: number | null }[];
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
      const { data, error: e } = await supabase.functions.invoke("kreto-invoice-prefill", { body: { ...body, consent: EXTERNAL_READ_CONSENT } });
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

  // Pasted text and photos go to an outside model provider: asked each time, nothing is sent before an explicit "Send to be read".
  const fromText = async () => {
    if (!(await confirmExternalRead("text"))) return;
    await callModel({ source: "text", text });
  };
  const fromPhoto = async (file: File | undefined) => {
    if (!file) return;
    if (!(await confirmExternalRead("document"))) return;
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
        mode === value ? "bg-primary text-primary-foreground shadow-[var(--shadow-glow)]" : "bg-muted text-muted-foreground hover:bg-muted/70",
      )}
    >
      <Icon className="h-4 w-4" aria-hidden="true" /> {label}
    </button>
  );

  const p = result?.prefill;
  const picked = (projects.data ?? []).find((pr) => pr.id === projectId);
  const canRead = mode === "text" ? text.trim().length >= 3 : mode === "project" ? !!projectId : true;
  const fieldKeys = Object.keys(LABELS);
  const sure = p ? fieldKeys.filter((k) => !p.uncertain.includes(k)).length : 0;
  const steps = ["Source", "Review", "Invoice"];
  const stepIndex = p ? 1 : 0;

  return (
    <>
    {consentDialog}
    <Dialog open={open} onOpenChange={close}>
      {/* One fixed size for every state (source, reading, review, error): the modal never grows or shrinks under the person. */}
      <DialogContent brand blurBackdrop className="flex h-[min(42rem,88dvh)] w-[calc(100%-2rem)] max-w-xl flex-col gap-0 overflow-hidden p-0 sm:p-0">
        <DialogHeader className="shrink-0 space-y-3 border-b border-border/60 px-5 pb-4 pt-5 text-left sm:px-6">
          <DialogTitle className="flex items-center gap-2 pr-8">
            <span className="grid size-8 place-items-center rounded-full bg-primary/10"><KretoMark className="h-5 w-5" /></span>
            Fill an invoice with Kreto
          </DialogTitle>
          <DialogDescription>
            Kreto proposes the fields and tells you how sure it is. You check them and save or send the invoice yourself.
          </DialogDescription>
          <ol className="flex items-center gap-2 text-[11px] font-semibold" aria-label="Steps">
            {steps.map((label, i) => (
              <li key={label} className="flex items-center gap-2" aria-current={i === stepIndex ? "step" : undefined}>
                <span className={cn("grid size-5 place-items-center rounded-full text-[10px]", i < stepIndex ? "bg-success text-success-foreground" : i === stepIndex ? "bg-primary text-primary-foreground" : "bg-muted text-muted-foreground")}>
                  {i < stepIndex ? <CheckCircle2 className="h-3 w-3" aria-hidden="true" /> : i + 1}
                </span>
                <span className={i === stepIndex ? "text-foreground" : "text-muted-foreground"}>{label}</span>
                {i < steps.length - 1 && <span aria-hidden className="h-px w-5 bg-border" />}
              </li>
            ))}
          </ol>
        </DialogHeader>

        <div className="min-h-0 flex-1 overflow-y-auto px-5 py-4 sm:px-6">
          {busy ? (
            <div role="status" aria-live="polite" className="flex h-full min-h-60 flex-col items-center justify-center gap-3 text-center">
              <KretopiaSpinner className="h-8 w-8" />
              <p className="text-sm font-semibold">Kreto is reading…</p>
              <p className="max-w-xs text-xs text-muted-foreground">It only looks at what you gave it. Nothing is saved or sent.</p>
            </div>
          ) : !p ? (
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
                  <div className="flex flex-wrap items-center gap-1.5">
                    <span className="text-[11px] text-muted-foreground">Try an example:</span>
                    {EXAMPLES.map((ex) => (
                      <button key={ex.label} type="button" onClick={() => setText(ex.text)} className="min-h-9 rounded-full border border-border px-3 text-[11px] font-medium hover:bg-muted">{ex.label}</button>
                    ))}
                  </div>
                  <p className="text-right text-[11px] text-muted-foreground">{text.length.toLocaleString()} / 20,000</p>
                </div>
              )}

              {mode === "photo" && (
                <div className="space-y-3">
                  <input ref={fileRef} type="file" accept="image/*" capture="environment" className="sr-only" aria-label="Photo of a document" onChange={(e) => { void fromPhoto(e.target.files?.[0]); e.target.value = ""; }} />
                  <button type="button" onClick={() => fileRef.current?.click()} className="flex h-44 w-full flex-col items-center justify-center gap-2 rounded-2xl border border-dashed border-primary/40 bg-primary/5 px-4 text-center transition-colors hover:bg-primary/10">
                    <Camera className="h-7 w-7 text-primary" aria-hidden="true" />
                    <span className="text-sm font-semibold">Choose a photo</span>
                    <span className="text-xs text-muted-foreground">A quote, a brief or a paper invoice. It is shrunk on your device before it is read.</span>
                  </button>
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
                  {picked && (picked.client_name || picked.client_price) && (
                    <p className="rounded-xl border border-border/60 bg-muted/30 px-3 py-2 text-xs text-muted-foreground">
                      {picked.client_name ? <>Client <strong className="text-foreground">{picked.client_name}</strong></> : null}
                      {picked.client_name && picked.client_price ? " · " : ""}
                      {picked.client_price ? <>Price <strong className="text-foreground">{money(Number(picked.client_price), picked.currency ?? null)}</strong></> : null}
                    </p>
                  )}
                  {projectId && (
                    <label className="block text-xs font-medium">
                      Milestone (optional)
                      <select className="mt-1 min-h-11 w-full rounded-md border border-input bg-background px-3 text-sm" value={milestoneId} onChange={(e) => setMilestoneId(e.target.value)}>
                        <option value="">Whole project</option>
                        {(milestones.data ?? []).map((m) => <option key={m.id} value={m.id}>{m.title || "Milestone"}{m.status ? ` · ${m.status}` : ""}</option>)}
                      </select>
                    </label>
                  )}
                </div>
              )}

              {error && <p role="alert" className="rounded-lg border border-destructive/40 bg-destructive/5 px-3 py-2 text-sm text-destructive">{error}</p>}

              <div className="flex items-start gap-2 rounded-xl border border-border/60 bg-muted/30 p-3 text-[11px] text-muted-foreground">
                <ShieldCheck className="mt-0.5 h-4 w-4 shrink-0 text-primary" aria-hidden="true" />
                <p>Kreto only reads what you give it here. It never sends an invoice, marks anything paid or changes your payout details.</p>
              </div>
            </div>
          ) : (
            <div className="space-y-3">
              <div className="rounded-2xl border border-primary/25 bg-primary/5 p-4">
                <p className="text-[11px] font-semibold uppercase tracking-wider text-muted-foreground">Proposed total</p>
                <p className="k-gradient-text truncate text-3xl font-black tracking-tight">{money(p.total, p.currency)}</p>
                <div className="mt-2 flex items-center gap-2">
                  <div className="h-1.5 flex-1 overflow-hidden rounded-full bg-muted" role="img" aria-label={`${sure} of ${fieldKeys.length} fields read with confidence`}>
                    <div className="h-full rounded-full bg-primary" style={{ width: `${(sure / fieldKeys.length) * 100}%` }} />
                  </div>
                  <span className="shrink-0 font-mono text-[11px] tabular-nums text-muted-foreground">{sure}/{fieldKeys.length} fields sure</span>
                </div>
              </div>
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
                {p.tax_amount > 0 && <li className="flex justify-between border-t border-border/60 pt-2 text-xs text-muted-foreground"><span>Tax</span><span>{money(p.tax_amount, p.currency)}</span></li>}
                <li className="flex justify-between border-t border-border/60 pt-2 font-semibold"><span>Total</span><span>{money(p.total, p.currency)}</span></li>
              </ul>
            </div>
          )}
        </div>

        {/* The actions sit in a footer that never moves, whatever the body shows. */}
        <div className="flex shrink-0 flex-col-reverse gap-2 border-t border-border/60 px-5 py-3 sm:flex-row sm:justify-end sm:px-6">
          {p && !busy ? (
            <>
              <Button variant="outline" className={KREPAY_CTA_QUIET} onClick={reset}><ArrowLeft className="h-4 w-4" aria-hidden="true" /> Back</Button>
              <Button className={KREPAY_CTA} onClick={() => { onUse(p); close(false); }}><Sparkles className="h-4 w-4" aria-hidden="true" /> Use in invoice</Button>
            </>
          ) : (
            <>
              <Button variant="outline" className={KREPAY_CTA_QUIET} onClick={() => close(false)} disabled={busy}>Cancel</Button>
              {mode === "text" && <Button className={KREPAY_CTA} disabled={busy || !canRead} onClick={fromText}>Read it</Button>}
              {mode === "photo" && <Button className={KREPAY_CTA} disabled={busy} onClick={() => fileRef.current?.click()}><Camera className="h-4 w-4" aria-hidden="true" /> Choose a photo</Button>}
              {mode === "project" && <Button className={KREPAY_CTA} disabled={busy || !canRead} onClick={() => void fromProject()}>Fill from project</Button>}
            </>
          )}
        </div>
      </DialogContent>
    </Dialog>
    </>
  );
}

export default KretoInvoicePrefillDialog;
