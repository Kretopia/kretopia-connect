import { cn } from "@/lib/utils";

interface SegmentedControlProps<T extends string> {
  label: string;
  value: T;
  options: readonly (readonly [T, string])[];
  onChange: (value: T) => void;
  className?: string;
}

/** One pill-shaped switch between a few choices; the page's audience and billing controls both use it. */
export const SegmentedControl = <T extends string>({ label, value, options, onChange, className }: SegmentedControlProps<T>) => (
  <div role="group" aria-label={label} className={cn("inline-flex max-w-full flex-wrap justify-center gap-1 rounded-full border border-border bg-card p-1", className)}>
    {options.map(([option, text]) => (
      <button
        key={option}
        type="button"
        aria-pressed={value === option}
        onClick={() => onChange(option)}
        className={cn(
          "inline-flex min-h-11 items-center justify-center gap-2 rounded-full px-4 py-2 text-sm font-semibold transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring motion-reduce:transition-none",
          value === option ? "bg-foreground text-background" : "text-muted-foreground hover:text-foreground",
        )}
      >
        {text}
      </button>
    ))}
  </div>
);
