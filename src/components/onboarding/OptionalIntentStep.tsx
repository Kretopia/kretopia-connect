import { Button } from "@/components/ui/button";
import { IntentPicker } from "@/components/intent/IntentPicker";
import type { PrimaryIntent } from "@/lib/intents";

/**
 * "What brings you here?", as an optional step (docs/product/ONBOARDING_V2.md, slice 3). Nothing here is required: choosing
 * nothing and skipping are both fine and neither blocks saving. The copy says what the answer is used for, including that
 * it helps match people looking for the same thing, because other members' home rankings do read it. It does not promise a way
 * to change it later: no screen outside onboarding edits it today (WeeklyIntentCard is not mounted), which slice 4 must fix first.
 */
export function OptionalIntentStep({ value, skipped, onChange, onSkip, onReopen }: {
  value: PrimaryIntent[];
  skipped: boolean;
  onChange: (intents: PrimaryIntent[]) => void;
  onSkip: () => void;
  onReopen: () => void;
}) {
  if (skipped && value.length === 0) {
    return (
      <section aria-labelledby="intent-step-title" className="space-y-1 pt-1" data-testid="intent-skipped">
        <h3 id="intent-step-title" className="text-xs font-semibold text-foreground">What brings you here? <span className="font-normal text-muted-foreground">(optional)</span></h3>
        <p className="text-[11px] text-muted-foreground">Skipped. Nothing is set for you.</p>
        <Button type="button" variant="ghost" size="sm" className="-ml-2 min-h-12 px-3 text-xs" onClick={onReopen}>Choose now</Button>
      </section>
    );
  }
  return (
    <section aria-labelledby="intent-step-title" className="space-y-2 pt-1" data-testid="intent-step">
      <h3 id="intent-step-title" className="text-xs font-semibold text-foreground">What brings you here? <span className="font-normal text-muted-foreground">(optional)</span></h3>
      <IntentPicker value={value} onChange={onChange} compact />
      <p className="text-[11px] text-muted-foreground">
        Kretopia uses this to pick your first steps and to match you with people looking for the same thing. You can leave it empty.
      </p>
      <Button type="button" variant="ghost" size="sm" className="-ml-2 min-h-12 px-3 text-xs" onClick={onSkip}>
        {value.length > 0 ? "Clear and skip" : "Skip for now"}
      </Button>
    </section>
  );
}
