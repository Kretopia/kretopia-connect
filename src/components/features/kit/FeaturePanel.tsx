import type { ReactNode } from "react";
import { cn } from "@/lib/utils";

interface FeaturePanelProps {
  title: string;
  description?: string;
  /** Controls shown at the panel's right edge (a range switch, a link). */
  action?: ReactNode;
  children: ReactNode;
  className?: string;
  /** The label read by assistive technology when the title alone does not name the panel. */
  label?: string;
  /** Inside another panel: the content alone, with no card of its own (the title and description are the parent's). */
  embedded?: boolean;
}

/** The one surface every feature panel wears (KrePay, Scout): a rounded card with a hairline of light on its top edge, on semantic tokens. */
export function FeaturePanel({ title, description, action, children, className, label, embedded }: FeaturePanelProps) {
  if (embedded) return <div className={className}>{children}</div>;
  return (
    <section aria-label={label ?? title} className={cn("relative overflow-hidden rounded-3xl border border-border/70 bg-card p-4 sm:p-6", className)}>
      <div aria-hidden className="pointer-events-none absolute inset-x-0 top-0 h-px bg-gradient-to-r from-transparent via-primary/50 to-transparent" />
      <div className="mb-4 flex flex-wrap items-start justify-between gap-3">
        <div className="min-w-0">
          <h3 className="text-base font-bold tracking-tight">{title}</h3>
          {description && <p className="mt-0.5 text-xs text-muted-foreground">{description}</p>}
        </div>
        {action && <div className="flex flex-wrap items-center gap-2">{action}</div>}
      </div>
      {children}
    </section>
  );
}
