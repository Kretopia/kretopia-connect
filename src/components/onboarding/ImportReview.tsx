import { Check, X } from "lucide-react";
import {
  PROVENANCE_LEGEND, creditNote, provenanceNote,
  type DiscoveredCredit, type Provenance,
} from "@/lib/importProvenance";

/** One line under a field whose value was read from a public page or suggested, with a one-tap way to drop it. */
export function FieldProvenanceNote({ provenance, fieldLabel, onRemove, valuePreview }: {
  provenance: Provenance;
  fieldLabel: string;
  /** Omit when the field already offers its own way to remove single values (skills). */
  onRemove?: () => void;
  /** For a field whose control may not display the value (a location the pickers do not list). */
  valuePreview?: string;
}) {
  return (
    <p className="mt-1 flex items-center gap-2 text-[11px] text-muted-foreground" data-testid={`provenance-${fieldLabel.toLowerCase()}`}>
      <span>{valuePreview ? <>“{valuePreview}”. </> : null}{provenanceNote(provenance)}</span>
      {onRemove && <button
        type="button"
        onClick={onRemove}
        className="-my-3 inline-flex min-h-12 items-center gap-1 rounded-md px-3 font-medium text-foreground underline-offset-2 hover:underline focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-ring"
        aria-label={`Remove the ${fieldLabel.toLowerCase()} we filled in`}
      >
        <X className="h-3 w-3" aria-hidden="true" /> Remove
      </button>}
    </p>
  );
}

export function ProvenanceLegend() {
  return <p className="text-[11px] leading-relaxed text-muted-foreground" data-testid="provenance-legend">{PROVENANCE_LEGEND}</p>;
}

/** Credits read from a page. Nothing is selected for the person: ticking one says "I did this work". */
export function DiscoveredCreditsList({ credits, selected, onToggle }: {
  credits: DiscoveredCredit[];
  selected: Set<number>;
  onToggle: (index: number) => void;
}) {
  if (credits.length === 0) return null;
  return (
    <fieldset className="space-y-2">
      <legend className="text-xs text-muted-foreground">
        We read these credits on your page. Tick only the ones you worked on ({selected.size} ticked).
      </legend>
      <ul className="max-h-48 space-y-1.5 overflow-y-auto">
        {credits.map((credit, i) => {
          const on = selected.has(i);
          return (
            <li key={i}>
              <button
                type="button"
                role="checkbox"
                aria-checked={on}
                onClick={() => onToggle(i)}
                className={`w-full min-h-12 rounded-lg border p-2.5 text-left transition-colors focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-ring ${on ? "border-primary/30 bg-primary/5" : "border-border bg-card"}`}
              >
                <span className="flex items-start gap-2">
                  <span className={`mt-0.5 flex h-4 w-4 shrink-0 items-center justify-center rounded border-2 ${on ? "border-primary bg-primary" : "border-muted-foreground"}`} aria-hidden="true">
                    {on && <Check className="h-3 w-3 text-primary-foreground" />}
                  </span>
                  <span className="min-w-0 flex-1">
                    <span className="block truncate text-sm font-medium">{credit.project_name}</span>
                    <span className="block text-xs text-muted-foreground">
                      {[credit.role, credit.year].filter(Boolean).join(" • ") || "Role not found on the page"}
                    </span>
                    <span className="block text-[11px] text-muted-foreground">{creditNote(credit)}</span>
                  </span>
                </span>
              </button>
            </li>
          );
        })}
      </ul>
    </fieldset>
  );
}
