import type { LucideIcon } from "lucide-react";
import { ChevronRight } from "lucide-react";
import { BrandLogo } from "@/components/BrandLogo";
import { cn } from "@/lib/utils";

export interface SettingsDomain {
  id: string;
  label: string;
  icon: LucideIcon;
  /** One true line about what is inside, shown from md up. */
  hint?: string;
}

interface SettingsNavProps {
  domains: SettingsDomain[];
  active: string;
  onSelect: (id: string) => void;
}

/**
 * Settings navigation, in the Kretopia feature language (the same cards as Scout and Talent Manager): a branded header (the official K mark and a
 * gradient "Settings" title) over one card per section.
 *
 * Every card has the same height and the same three tracks (icon chip, label and hint, chevron), so icons, labels and chevrons line up in straight
 * columns down the sidebar. On a phone the cards form a two-column grid of equal tracks (nothing hides in a sideways scroll, and each row of the grid
 * lines up); from md the grid is one sticky column beside the content. The active card is lifted by the gradient outline and glow used by every
 * feature tab bar; the rest stay quiet. All colours are semantic tokens, so Daylight and Midnight both read.
 */
export function SettingsNav({ domains, active, onSelect }: SettingsNavProps) {
  return (
    <nav
      aria-label="Settings sections"
      className="relative overflow-hidden rounded-3xl border border-border/70 bg-card p-3 md:sticky md:top-24 md:w-72 md:shrink-0 md:self-start"
    >
      <div aria-hidden className="pointer-events-none absolute inset-x-0 top-0 h-px bg-gradient-to-r from-transparent via-primary/50 to-transparent" />
      <div className="mb-3 flex items-center gap-3 px-1">
        <span aria-hidden="true" className="shrink-0"><BrandLogo iconOnly size="md" /></span>
        <div className="min-w-0">
          <p className="k-gradient-text text-lg font-black leading-tight tracking-tight">Settings</p>
          <p className="truncate text-[11px] text-muted-foreground">Your Kretopia account</p>
        </div>
      </div>
      <ul className="grid grid-cols-2 gap-2 md:grid-cols-1">
        {domains.map((d) => {
          const Icon = d.icon;
          const isActive = d.id === active;
          return (
            <li key={d.id} className="min-w-0">
              <button
                type="button"
                onClick={() => onSelect(d.id)}
                aria-current={isActive ? "page" : undefined}
                aria-labelledby={`settings-nav-${d.id}`}
                aria-describedby={d.hint ? `settings-nav-${d.id}-hint` : undefined}
                className={cn(
                  "group grid min-h-14 w-full grid-cols-[2.25rem_minmax(0,1fr)] items-center gap-3 rounded-2xl border p-2.5 text-left transition-all md:min-h-16 md:grid-cols-[2.25rem_minmax(0,1fr)_1rem]",
                  "focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary/60 focus-visible:ring-offset-2 focus-visible:ring-offset-background",
                  isActive
                    ? "border-transparent shadow-[var(--shadow-glow)] [background:linear-gradient(hsl(var(--card)),hsl(var(--card)))_padding-box,var(--k-text-gradient)_border-box]"
                    : "border-border/70 bg-background/40 hover:border-primary/40",
                )}
              >
                <span
                  className={cn(
                    "grid size-9 place-items-center rounded-xl transition-colors",
                    isActive ? "bg-primary text-primary-foreground" : "bg-muted text-muted-foreground group-hover:text-foreground",
                  )}
                >
                  <Icon className="h-4 w-4" aria-hidden="true" />
                </span>
                <span className="min-w-0">
                  <span id={`settings-nav-${d.id}`} className={cn("block truncate text-sm font-semibold", isActive ? "text-foreground" : "text-foreground/90")}>{d.label}</span>
                  {d.hint && <span id={`settings-nav-${d.id}-hint`} className="hidden truncate text-[11px] text-muted-foreground md:block">{d.hint}</span>}
                </span>
                <ChevronRight
                  aria-hidden="true"
                  className={cn("hidden h-4 w-4 md:block", isActive ? "text-primary" : "text-muted-foreground/60")}
                />
              </button>
            </li>
          );
        })}
      </ul>
    </nav>
  );
}

export default SettingsNav;
