import { cn } from "@/lib/utils";

export interface SegmentedOption<T extends string> {
  id: T;
  label: string;
  /** A count drawn after the label, when the choice has one. */
  count?: number;
}

interface SegmentedToggleProps<T extends string> {
  /** What the group chooses, for assistive technology. */
  label: string;
  value: T;
  onChange: (id: T) => void;
  options: readonly SegmentedOption<T>[];
  className?: string;
}

/**
 * Kretopia's one two-or-three-way switch: a quiet track with solid segments. The choice that is on is a solid ink fill with the page
 * colour as its text; the others are muted text that darkens on hover. No gradient and no glow: selection is told by contrast, which
 * holds in Daylight and in Midnight, and each state (rest, hover, focus, pressed) is distinct.
 *
 * Plain <button>s on purpose: the shared Button forces its own glass text colour, which is what made a filled segment unreadable.
 */
export function SegmentedToggle<T extends string>({ label, value, onChange, options, className }: SegmentedToggleProps<T>) {
  return (
    <div role="group" aria-label={label} className={cn("inline-flex max-w-full items-center gap-1 overflow-x-auto rounded-full border border-border bg-card p-1 [scrollbar-width:none]", className)}>
      {options.map((option) => {
        const on = option.id === value;
        return (
          <button
            key={option.id}
            type="button"
            aria-pressed={on}
            onClick={() => onChange(option.id)}
            className={cn(
              "inline-flex min-h-10 shrink-0 items-center gap-1.5 whitespace-nowrap rounded-full px-4 text-xs font-semibold transition-colors duration-200",
              "focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring focus-visible:ring-offset-2 focus-visible:ring-offset-background",
              on ? "bg-foreground text-background" : "text-muted-foreground hover:bg-muted hover:text-foreground active:bg-muted/70",
            )}
          >
            {option.label}
            {typeof option.count === "number" ? <span className={cn("tabular-nums", on ? "text-background/70" : "text-muted-foreground")}>{option.count}</span> : null}
          </button>
        );
      })}
    </div>
  );
}

export default SegmentedToggle;
