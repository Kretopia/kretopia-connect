import { Link } from "react-router-dom";
import { ArrowRight, Building2, User } from "lucide-react";

import { useAccountTone } from "@/hooks/useAccountTone";
import { MODE_ENTRY } from "@/lib/modeEntry";

/**
 * One light row on Today that says which mode this is and opens its door into work: "Find work" for a creator, "Hire talent" for a company.
 * The mode is the account's own (the shared account-tone query), so it matches the nav and the menu. The way to the other door is a hint, not a button.
 */
export function ModeEntryStrip() {
  const { tone } = useAccountTone();
  const entry = MODE_ENTRY[tone];
  const Icon = tone === "business" ? Building2 : User;
  return (
    <section aria-label={entry.modeLabel} className="flex flex-col gap-3 rounded-2xl border border-border bg-card p-3 sm:flex-row sm:items-center sm:justify-between sm:p-4">
      <div className="min-w-0">
        <p className="inline-flex items-center gap-1.5 font-mono text-[10px] font-bold uppercase tracking-[0.18em] text-muted-foreground">
          <Icon className="h-3 w-3" aria-hidden />{entry.modeLabel}
        </p>
        <h2 className="mt-0.5 text-base font-black tracking-tight text-foreground">{entry.question}</h2>
        <p className="text-xs leading-snug text-muted-foreground">{entry.body}</p>
        <p className="mt-1 text-[11px] leading-snug text-muted-foreground">{entry.switchHint}</p>
      </div>
      <div className="grid shrink-0 grid-cols-1 gap-2 min-[380px]:grid-cols-2 sm:flex sm:flex-wrap">
        <Link to={entry.primary.to} className="inline-flex min-h-11 items-center justify-center gap-1.5 rounded-full border border-[hsl(var(--energy)/0.55)] bg-[hsl(var(--energy)/0.14)] px-3 text-[13px] font-semibold text-foreground transition-colors hover:bg-[hsl(var(--energy)/0.24)] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[hsl(var(--energy)/0.6)] whitespace-nowrap sm:px-5 sm:text-sm">
          {entry.primary.label}<ArrowRight className="h-4 w-4" aria-hidden />
        </Link>
        {entry.secondary ? (
          <Link to={entry.secondary.to} className="inline-flex min-h-11 items-center justify-center rounded-full border border-border px-3 text-[13px] font-semibold text-foreground transition-colors hover:border-[hsl(var(--energy)/0.55)] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[hsl(var(--energy)/0.6)] whitespace-nowrap sm:px-5 sm:text-sm">
            {entry.secondary.label}
          </Link>
        ) : null}
      </div>
    </section>
  );
}

export default ModeEntryStrip;
