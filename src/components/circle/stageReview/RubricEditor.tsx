import { useState } from "react";
import { Plus, X } from "lucide-react";
import { Button } from "@/components/ui/button";

interface Props { criteria: string[]; locked: boolean; onSave: (criteria: string[]) => Promise<string | null> }

/** The host's rubric: one to six criteria. Locked once any rating exists, so a score never changes meaning. */
export function RubricEditor({ criteria, locked, onSave }: Props) {
  const [draft, setDraft] = useState<string[]>(criteria);
  const [saving, setSaving] = useState(false);
  const [message, setMessage] = useState<{ kind: "ok" | "error"; text: string } | null>(null);
  const clean = draft.map((c) => c.trim());
  const valid = clean.length >= 1 && clean.length <= 6 && clean.every((c) => c.length >= 1 && c.length <= 40) && new Set(clean.map((c) => c.toLowerCase())).size === clean.length;
  const changed = clean.join("\n") !== criteria.join("\n");

  if (locked) {
    return <p className="text-sm text-muted-foreground">Ratings already exist for this stage, so the rubric can't change: a score must keep meaning what it meant when you gave it.</p>;
  }
  return (
    <div className="space-y-3">
      <ul className="space-y-2">
        {draft.map((c, i) => (
          <li key={i} className="flex items-center gap-2">
            <label className="sr-only" htmlFor={`rubric-${i}`}>Criterion {i + 1}</label>
            <input id={`rubric-${i}`} value={c} maxLength={40} onChange={(e) => setDraft(draft.map((x, j) => (j === i ? e.target.value : x)))} className="h-12 min-w-0 flex-1 rounded-xl border border-input bg-background px-3 text-sm text-foreground" />
            <Button type="button" variant="ghost" size="icon" className="h-12 w-12 shrink-0" disabled={draft.length <= 1} onClick={() => setDraft(draft.filter((_, j) => j !== i))} aria-label={`Remove criterion ${i + 1}`}><X className="h-4 w-4" /></Button>
          </li>
        ))}
      </ul>
      <div className="flex flex-wrap gap-2">
        <Button type="button" variant="outline" className="min-h-12 gap-1.5" disabled={draft.length >= 6} onClick={() => setDraft([...draft, ""])}><Plus className="h-4 w-4" aria-hidden /> Add a criterion</Button>
        <Button
          type="button"
          className="min-h-12"
          disabled={!valid || !changed || saving}
          onClick={async () => {
            setSaving(true); setMessage(null);
            const err = await onSave(clean);
            setSaving(false);
            setMessage(err ? { kind: "error", text: err } : { kind: "ok", text: "Rubric saved." });
          }}
        >
          Save rubric
        </Button>
      </div>
      {!valid && <p className="text-xs text-muted-foreground">One to six different criteria, up to 40 characters each.</p>}
      {message && <p role={message.kind === "error" ? "alert" : "status"} className={message.kind === "error" ? "text-sm text-destructive" : "text-sm text-muted-foreground"}>{message.text}</p>}
    </div>
  );
}
