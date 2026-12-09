import { useState } from "react";
import { Button } from "@/components/ui/button";
import { KretopiaSpinner } from "@/components/brand/KretopiaLoader";
import { EMAIL_REASON_LABEL, EMAIL_TEMPLATES, emailDryRunToCsv, type EmailDryRun, type EmailTemplateId } from "@/lib/foundingCircle/console";

/**
 * A read-only look at who an email to existing accounts WOULD reach, and who it would skip and why. It sends nothing and there is no send button:
 * a real send needs the CEO's explicit approval and a sender that does not exist yet. Addresses are masked.
 */
export function EmailPrepPanel({ run }: { run: (template: EmailTemplateId) => Promise<EmailDryRun> }) {
  const [template, setTemplate] = useState<EmailTemplateId>(EMAIL_TEMPLATES[0].id);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [result, setResult] = useState<EmailDryRun | null>(null);

  const go = async () => {
    setBusy(true); setError(null);
    try { setResult(await run(template)); } catch (e) { setResult(null); setError(e instanceof Error ? e.message : "The dry run could not be completed."); }
    setBusy(false);
  };
  const exportCsv = () => {
    if (!result) return;
    const url = URL.createObjectURL(new Blob([emailDryRunToCsv(result, new Date())], { type: "text/csv;charset=utf-8" }));
    const a = document.createElement("a");
    a.href = url; a.download = `founding-circle-email-dry-run-${result.template}-${new Date().toISOString().slice(0, 10)}.csv`; a.click();
    URL.revokeObjectURL(url);
  };
  const t = result?.totals;
  return (
    <section className="space-y-3 rounded-2xl border border-border bg-card p-4" aria-label="Email preparation">
      <div className="space-y-1">
        <h2 className="text-sm font-semibold text-foreground">Email preparation</h2>
        <p className="text-sm text-muted-foreground">A dry run for emails to existing accounts. It sends nothing, writes nothing and shows masked addresses only.</p>
      </div>
      <div className="flex flex-wrap items-end gap-2">
        <div className="space-y-1">
          <label htmlFor="fc-email-template" className="text-xs text-muted-foreground">Email</label>
          <select id="fc-email-template" value={template} disabled={busy} onChange={(e) => { setTemplate(e.target.value as EmailTemplateId); setResult(null); }} className="h-10 min-h-11 rounded-md border border-input bg-background px-2 text-sm sm:min-h-10">
            {EMAIL_TEMPLATES.map((x) => <option key={x.id} value={x.id}>{x.label}</option>)}
          </select>
        </div>
        <Button size="sm" className="min-h-11 sm:min-h-0" disabled={busy} onClick={() => void go()}>Run dry run</Button>
        {result && <Button size="sm" variant="outline" className="min-h-11 sm:min-h-0" onClick={exportCsv}>Export dry run (CSV)</Button>}
      </div>
      {busy && <KretopiaSpinner />}
      {error && <p role="alert" className="text-sm text-destructive">{error}</p>}
      {result && t && (
        <div className="space-y-2" aria-live="polite">
          <p className="text-sm text-foreground">
            {t.audience} in the audience. <strong>{t.would_send}</strong> would be sent{t.over_daily_cap ? `, ${t.over_daily_cap} held back by the daily cap of ${result.policy.daily_cap}` : ""}. Nothing was sent.
          </p>
          {Object.keys(t.excluded).length > 0 && (
            <ul className="text-xs text-muted-foreground" aria-label="Skipped and why">
              {Object.entries(t.excluded).map(([k, n]) => <li key={k}>{n} · {EMAIL_REASON_LABEL[k] ?? k}</li>)}
            </ul>
          )}
          <p className="text-xs text-muted-foreground">Limits ({result.policy.status.toLowerCase()}): one similar email per person per {result.policy.cooldown_days} days, {result.policy.daily_cap} people a day, each email once per person.{result.truncated ? " The list below is shortened; the CSV holds the same rows." : ""}</p>
          <ul className="max-h-64 space-y-1 overflow-auto text-xs" aria-label="People">
            {result.rows.slice(0, 50).map((r) => (
              <li key={r.user_id} className="flex flex-wrap gap-x-2 text-muted-foreground">
                <span className="text-foreground">{r.username ? `@${r.username}` : "No username"}</span>
                <span>{r.email_masked ?? "no address"}</span>
                <span>{r.decision === "would_send" ? "would be sent" : r.reason ? EMAIL_REASON_LABEL[r.reason] ?? r.reason : r.decision}</span>
              </li>
            ))}
          </ul>
        </div>
      )}
    </section>
  );
}
