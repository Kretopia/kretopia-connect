import { Link } from "react-router-dom";
import { Button } from "@/components/ui/button";
import { KretoMark } from "@/components/brand/KretoMark";
import type { FirstAction } from "@/lib/firstAction";

/**
 * Right after onboarding saves a Passport (flag FEATURE_ONBOARDING_V2_HANDOFF): what was saved, and one thing to do next.
 * It says "saved", not "live" or "verified": whether the Passport is public is the person's own visibility choice, and nothing
 * here has been confirmed by anyone. The action only opens a destination; it does not perform anything.
 */
export function PassportFirstActionCard({ firstName, action, hasIntent, onTour, onDismiss }: {
  firstName?: string | null;
  action: FirstAction;
  /** Whether the person already said what brings them here; if not, the card points to where to say it. */
  hasIntent: boolean;
  onTour: () => void;
  onDismiss: () => void;
}) {
  const name = firstName?.trim();
  return (
    <section aria-labelledby="first-action-title" className="mb-4 rounded-2xl border border-border bg-card p-5" data-testid="passport-first-action">
      <div className="flex items-start gap-4">
        <KretoMark size="lg" />
        <div className="min-w-0 flex-1">
          <h2 id="first-action-title" className="text-lg font-semibold text-foreground">
            {name ? `${name}, your Passport is saved.` : "Your Passport is saved."}
          </h2>
          <p className="mt-1 text-sm text-muted-foreground">{action.why}</p>
          <div className="mt-3 flex flex-wrap items-center gap-2">
            <Button asChild size="sm" className="min-h-12 px-5">
              <Link to={action.to} onClick={onDismiss}>{action.cta}</Link>
            </Button>
            <Button type="button" size="sm" variant="ghost" className="min-h-12 px-4" onClick={onDismiss}>Not now</Button>
            <Button type="button" size="sm" variant="ghost" className="min-h-12 px-4" onClick={onTour}>How Passport works</Button>
          </div>
          {!hasIntent && (
            <p className="mt-2 text-[11px] text-muted-foreground">
              Optional: <Link to="/settings?section=preferences" className="underline underline-offset-2">say what brings you here</Link> and this suggestion follows it.
            </p>
          )}
        </div>
      </div>
    </section>
  );
}
